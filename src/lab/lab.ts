import type { Packet } from '../schema/packet'
import { createWardStore } from '../console/store'
import { createDemoWard, createWardSimulator } from '../sim/ward'
import { vitalsAt } from '../sim/scenario'

/**
 * Validation lab: replays the demo ward headlessly through the real engine and
 * alarm pipeline, once per seed, and measures what the README claims. Nobody
 * acknowledges anything, so it also exercises escalation.
 */

/** Beds whose patients are not deteriorating: any clinical alarm here is a false alarm. */
export const STABLE_BEDS = ['bed-01', 'bed-02', 'bed-03', 'bed-04', 'bed-07', 'bed-08']
const SLOW_BED = 'bed-06'
const HYPOXIA_BED = 'bed-05'
const MOTION_BED = 'bed-03'
/** Two naive crossings closer than this count as one alarm episode. */
const EPISODE_GAP = 30
const START_TS = 1_795_000_000_000

/** The conventional bedside alarm the lab compares against. */
export const naiveAlarm = (hr: number | null, spo2: number | null) =>
  (hr !== null && hr > 110) || (spo2 !== null && spo2 < 92)

export interface SeedResult {
  seed: number
  /** Seconds between WardPulse's first deterioration alarm on the slow bed and the naive threshold on the true vitals. */
  leadTime: number | null
  /** Seconds from the start of the acute hypoxia to its first P1. */
  hypoxiaP1After: number | null
  /** Clinical alarm episodes on stable beds. */
  falseAlarms: { wardpulse: number; naive: number }
  /** Share of motion-window readings that were held as untrusted. */
  motionHeld: number
  /** Share of readings outside any artefact window that were trusted. */
  cleanTrusted: number
}

export interface LabReport {
  seeds: SeedResult[]
  duration: number
  bedHours: number
  summary: {
    leadTime: { mean: number; min: number }
    hypoxiaP1After: { mean: number; max: number }
    falseAlarmsPerBedHour: { wardpulse: number; naive: number }
    motionHeld: number
    cleanTrusted: number
  }
}

export function runSeed(seed: number, duration = 3600): SeedResult {
  const beds = createDemoWard()
  const byId = Object.fromEntries(beds.map((b) => [b.id, b]))
  const sim = createWardSimulator(beds, { hub: 'ward-a', startTs: START_TS, seed })
  const store = createWardStore(beds.map(({ id, patient }) => ({ id, patient })))

  const seen = new Set<string>()
  let firstDeterioration: number | null = null
  let firstHypoxiaP1: number | null = null
  let wardpulseFalse = 0
  const naiveLast: Record<string, number> = {}
  let naiveFalse = 0
  let motion = { held: 0, total: 0 }
  let clean = { trusted: 0, total: 0 }

  for (let i = 0; i < duration; i++) {
    const { simTime, packets } = sim.tick()
    store.ingest({ simTime, packets })
    const state = store.getState()

    for (const a of state.alarms) {
      if (a.bed === SLOW_BED && a.kind !== 'technical' && firstDeterioration === null) firstDeterioration = simTime
      if (a.bed === HYPOXIA_BED && a.priority === 'P1' && firstHypoxiaP1 === null) firstHypoxiaP1 = simTime
      if (seen.has(a.id)) continue
      seen.add(a.id)
      if (a.kind !== 'technical' && STABLE_BEDS.includes(a.bed)) wardpulseFalse++
    }

    for (const p of packets as Packet[]) {
      const truth = vitalsAt(byId[p.node].scenario, simTime)
      if (STABLE_BEDS.includes(p.node) && naiveAlarm(p.hr, p.spo2)) {
        const last = naiveLast[p.node]
        if (last === undefined || simTime - last > EPISODE_GAP) naiveFalse++
        naiveLast[p.node] = simTime
      }
      const trusted = state.beds[p.node].latest?.trusted ?? false
      if (p.node === MOTION_BED && truth.motion) motion = { held: motion.held + (trusted ? 0 : 1), total: motion.total + 1 }
      // Clean: a stable bed with no artefact and enough time for the SQI window to settle.
      const settled = simTime >= 30 && !truth.motion && !truth.sensorOff && !vitalsAt(byId[p.node].scenario, simTime - 15).motion
      if (STABLE_BEDS.includes(p.node) && settled && truth.lossProbability === 0) {
        clean = { trusted: clean.trusted + (trusted ? 1 : 0), total: clean.total + 1 }
      }
    }
  }

  const scenario = byId[SLOW_BED].scenario
  let thresholdAt: number | null = null
  for (let t = 0; t < duration && thresholdAt === null; t++) {
    const v = vitalsAt(scenario, t)
    if (naiveAlarm(v.hr, v.spo2)) thresholdAt = t
  }
  const hypoxiaStart = byId[HYPOXIA_BED].scenario.events.find((e) => e.kind === 'hypoxia')!.start

  return {
    seed,
    leadTime: firstDeterioration !== null && thresholdAt !== null ? thresholdAt - firstDeterioration : null,
    hypoxiaP1After: firstHypoxiaP1 !== null ? firstHypoxiaP1 - hypoxiaStart : null,
    falseAlarms: { wardpulse: wardpulseFalse, naive: naiveFalse },
    motionHeld: motion.total ? motion.held / motion.total : 0,
    cleanTrusted: clean.total ? clean.trusted / clean.total : 0,
  }
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

export function runLab(seeds: number[] = [1, 2, 3, 4, 5], duration = 3600): LabReport {
  return summarise(seeds.map((s) => runSeed(s, duration)), duration)
}

/** Builds the report from per-seed results, so a worker can stream seeds and the page can summarise as they land. */
export function summarise(results: SeedResult[], duration: number): LabReport {
  const seeds = results
  const bedHours = (seeds.length * createDemoWard().length * duration) / 3600
  const stableHours = (seeds.length * STABLE_BEDS.length * duration) / 3600
  const leads = results.map((r) => r.leadTime).filter((x): x is number => x !== null)
  const p1 = results.map((r) => r.hypoxiaP1After).filter((x): x is number => x !== null)
  return {
    seeds,
    duration,
    bedHours,
    summary: {
      leadTime: { mean: mean(leads), min: leads.length ? Math.min(...leads) : 0 },
      hypoxiaP1After: { mean: mean(p1), max: p1.length ? Math.max(...p1) : 0 },
      falseAlarmsPerBedHour: {
        wardpulse: results.reduce((a, r) => a + r.falseAlarms.wardpulse, 0) / stableHours,
        naive: results.reduce((a, r) => a + r.falseAlarms.naive, 0) / stableHours,
      },
      motionHeld: mean(results.map((r) => r.motionHeld)),
      cleanTrusted: mean(results.map((r) => r.cleanTrusted)),
    },
  }
}
