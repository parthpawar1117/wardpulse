import type { Alarm } from './alarms'
import { bedLabel, shiftClock, STATUS_LABEL } from './format'
import type { BedStatus, WardState } from './store'

/** A node below this battery fraction should be swapped before the next shift ends. */
export const LOW_BATTERY = 0.25

export interface HandoverBed {
  id: string
  patient: string
  status: BedStatus
  /** Last trusted vitals, null when there is no trusted reading. */
  vitals: { hr: number | null; spo2: number | null; news2: number | null }
  /** Trusted vitals now minus the oldest trusted value in the recent history window. */
  change: { hr: number | null; spo2: number | null }
  alarms: { raised: number; escalated: number; acknowledged: number; ackBy: string[] }
  open: Pick<Alarm, 'priority' | 'reason' | 'state'> | null
  battery: number | null
  lost: number
}

export interface Handover {
  /** Simulation second the handover was taken at. */
  t: number
  beds: HandoverBed[]
  /** Beds the incoming nurse should look at first, most urgent first. */
  attention: { id: string; why: string }[]
}

const firstLast = (xs: (number | null)[]) => {
  const vals = xs.filter((x): x is number => x !== null)
  return vals.length >= 2 ? vals[vals.length - 1] - vals[0] : null
}

const PRIORITY_RANK = { P1: 0, P2: 1, P3: 2 } as const

/** Summarises the shift so far for the incoming nurse, from the live ward state and its audit log. */
export function buildHandover(state: WardState): Handover {
  const beds: HandoverBed[] = state.order.map((id) => {
    const b = state.beds[id]
    const audit = state.audit.filter((e) => e.bed === id)
    const open = state.alarms.find((a) => a.bed === id) ?? null
    const trusted = b.latest?.trusted ? b.latest : null
    return {
      id,
      patient: b.patient,
      status: b.status,
      vitals: { hr: trusted?.hr ?? null, spo2: trusted?.spo2 ?? null, news2: trusted?.news2?.score ?? null },
      change: { hr: firstLast(b.hrHistory), spo2: firstLast(b.spo2History) },
      alarms: {
        raised: audit.filter((e) => e.event === 'raised').length,
        escalated: audit.filter((e) => e.event === 'escalated').length,
        acknowledged: audit.filter((e) => e.event === 'acknowledged').length,
        ackBy: [...new Set(audit.filter((e) => e.event === 'acknowledged').map((e) => e.actor))],
      },
      open: open && { priority: open.priority, reason: open.reason, state: open.state },
      battery: b.batt,
      lost: b.lost,
    }
  })

  const ranked: { id: string; why: string; rank: number }[] = []
  for (const b of beds) {
    const why: string[] = []
    let rank = 9
    if (b.open) {
      why.push(`${b.open.priority} open (${b.open.state}): ${b.open.reason}`)
      rank = PRIORITY_RANK[b.open.priority]
    } else if (b.status !== 'stable') {
      why.push(STATUS_LABEL[b.status])
      rank = 3
    }
    if (b.battery !== null && b.battery < LOW_BATTERY) {
      why.push(`battery ${Math.round(b.battery * 100)}%, swap the node`)
      rank = Math.min(rank, 4)
    }
    if (why.length) ranked.push({ id: b.id, why: why.join('; '), rank })
  }
  ranked.sort((a, b) => a.rank - b.rank)

  return { t: state.simTime, beds, attention: ranked.map(({ id, why }) => ({ id, why })) }
}

const signed = (x: number | null, unit: string) => (x === null ? 'n/a' : `${x > 0 ? '+' : ''}${Math.round(x)}${unit}`)

/** Plain text for pasting or printing. Patient names are left out, as in staff alerts. */
export function handoverText(h: Handover): string {
  const lines = [`WardPulse shift handover · shift ${shiftClock(h.t)} · simulated data, not a medical record`, '']
  lines.push('Look at first:')
  if (!h.attention.length) lines.push('  nothing open')
  for (const a of h.attention) lines.push(`  ${bedLabel(a.id)}: ${a.why}`)
  lines.push('', 'All beds:')
  for (const b of h.beds) {
    const v = b.vitals
    const vitals = v.hr === null ? 'no trusted reading' : `HR ${v.hr}, SpO2 ${v.spo2}%, NEWS2 ${v.news2 ?? 'n/a'}`
    const alarms = `${b.alarms.raised} raised, ${b.alarms.escalated} escalated, ${b.alarms.acknowledged} acknowledged`
    lines.push(
      `  ${bedLabel(b.id)} · ${STATUS_LABEL[b.status]} · ${vitals} · change HR ${signed(b.change.hr, '')}, SpO2 ${signed(b.change.spo2, '%')} · alarms: ${alarms}`,
    )
  }
  return lines.join('\n')
}
