import { describe, expect, it } from 'vitest'
import { createDemoWard, createWardSimulator } from '../sim/ward'
import { buildHandover, handoverText } from './handover'
import { createWardStore } from './store'

/** The demo ward after `seconds` of simulated shift, nobody acknowledging. */
function wardAfter(seconds: number) {
  const beds = createDemoWard()
  const sim = createWardSimulator(beds, { hub: 'ward-a', startTs: 1_795_000_000_000, seed: 7 })
  const store = createWardStore(beds.map(({ id, patient }) => ({ id, patient })))
  for (let i = 0; i < seconds; i++) store.ingest(sim.tick())
  return store
}

describe('shift handover', () => {
  const store = wardAfter(420)
  const h = buildHandover(store.getState())

  it('covers every bed in ward order', () => {
    expect(h.beds.map((b) => b.id)).toEqual(createDemoWard().map((b) => b.id))
  })

  it('puts beds with an open emergency first in the attention list', () => {
    expect(h.attention[0].id).toBe('bed-05')
    expect(h.attention[0].why).toMatch(/P1/)
  })

  it('counts alarms raised and escalated this shift from the audit log', () => {
    const b5 = h.beds.find((b) => b.id === 'bed-05')!
    expect(b5.alarms.raised).toBeGreaterThanOrEqual(1)
    expect(b5.alarms.escalated).toBeGreaterThanOrEqual(1)
    expect(b5.alarms.acknowledged).toBe(0)
  })

  it('flags a node whose battery needs changing', () => {
    expect(h.attention.some((a) => a.id === 'bed-07' && /battery/.test(a.why))).toBe(true)
  })

  it('reports the last trusted vitals and their change over the recent window', () => {
    const b5 = h.beds.find((b) => b.id === 'bed-05')!
    expect(b5.vitals.spo2).not.toBeNull()
    expect(b5.change.spo2).toBeLessThan(0)
    const b1 = h.beds.find((b) => b.id === 'bed-01')!
    expect(Math.abs(b1.change.hr ?? 99)).toBeLessThan(10)
  })

  it('leaves stable beds out of the attention list', () => {
    expect(h.attention.some((a) => a.id === 'bed-01')).toBe(false)
  })

  it('exports plain text a nurse can paste or print, with no patient names', () => {
    const text = handoverText(h)
    expect(text).toMatch(/^WardPulse shift handover/)
    expect(text).toMatch(/Bed 05: P1/)
    expect(text).not.toMatch(/Wankhede/)
    expect(text).toMatch(/simulated/i)
  })
})
