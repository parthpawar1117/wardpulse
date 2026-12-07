import { describe, expect, it } from 'vitest'
import { runLab, runSeed } from './lab'

// One full simulated hour of the 8-bed demo ward per seed, through the real
// engine and alarm pipeline. Slow-ish, so the lab runs once and is shared.
const report = runLab([1, 2, 3, 4, 5], 3600)

describe('validation lab', () => {
  it('reports one result per seed over 8 bed-hours each', () => {
    expect(report.seeds.map((s) => s.seed)).toEqual([1, 2, 3, 4, 5])
    expect(report.bedHours).toBe(40)
  })

  it('warns about the slow deterioration at least ten minutes before a threshold alarm, on every seed', () => {
    for (const s of report.seeds) {
      expect(s.leadTime, `seed ${s.seed}`).not.toBeNull()
      expect(s.leadTime!, `seed ${s.seed}`).toBeGreaterThanOrEqual(600)
    }
    expect(report.summary.leadTime.min).toBe(Math.min(...report.seeds.map((s) => s.leadTime!)))
  })

  it('pages P1 for the acute hypoxia on every seed', () => {
    for (const s of report.seeds) expect(s.hypoxiaP1After, `seed ${s.seed}`).not.toBeNull()
  })

  it('raises fewer clinical alarms on stable patients than a naive threshold monitor', () => {
    const { wardpulse, naive } = report.summary.falseAlarmsPerBedHour
    expect(naive).toBeGreaterThan(0)
    expect(wardpulse).toBeLessThan(naive)
  })

  it('holds readings taken while a patient moves, and trusts clean ones', () => {
    expect(report.summary.motionHeld).toBeGreaterThan(0.9)
    expect(report.summary.cleanTrusted).toBeGreaterThan(0.95)
  })

  it('is deterministic for a seed', () => {
    expect(runSeed(3, 600)).toEqual(runSeed(3, 600))
  })
})
