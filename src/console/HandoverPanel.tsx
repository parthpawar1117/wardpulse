import { useEffect, useMemo, useState } from 'react'
import { bedLabel, shiftClock, STATUS_LABEL, STATUS_TEXT } from './format'
import { buildHandover, handoverText } from './handover'
import type { WardState } from './store'

const signed = (x: number | null, unit = '') => (x === null ? '–' : `${x > 0 ? '+' : ''}${Math.round(x)}${unit}`)

/**
 * The shift handover: what the incoming nurse needs to look at first, and a
 * one-line summary of every bed. Taken when the panel opens, so it doesn't
 * shift under the reader; reopen it for a fresh one.
 */
export function HandoverPanel({ state, onClose }: { state: WardState; onClose: () => void }) {
  // Frozen at open time on purpose: a handover is a document, not a live view.
  const [taken] = useState(state)
  const h = useMemo(() => buildHandover(taken), [taken])
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(handoverText(h))
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <aside
      aria-label="Shift handover"
      className="handover fixed inset-y-0 right-0 z-30 flex w-full max-w-[820px] flex-col gap-4 overflow-y-auto border-l border-edge bg-panel p-5 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold">Shift handover</h2>
          <p className="text-xs text-dim">
            Taken at shift {shiftClock(h.t)}. Simulated data, not a medical record. The copied text leaves out patient names.
          </p>
        </div>
        <div className="no-print flex gap-2">
          <button type="button" onClick={copy} className="rounded-md border border-edge px-3 py-1 text-sm hover:bg-edge/50 focus-visible:outline-2 focus-visible:outline-signal">
            {copied ? 'Copied' : 'Copy text'}
          </button>
          <button type="button" onClick={() => window.print()} className="rounded-md border border-edge px-3 py-1 text-sm hover:bg-edge/50 focus-visible:outline-2 focus-visible:outline-signal">
            Print
          </button>
          <button type="button" onClick={onClose} aria-label="Close handover" className="rounded-md border border-edge px-3 py-1 text-sm hover:bg-edge/50 focus-visible:outline-2 focus-visible:outline-signal">
            Close
          </button>
        </div>
      </div>

      <section aria-label="Look at first">
        <h3 className="mb-2 font-display font-semibold">Look at first</h3>
        {h.attention.length === 0 ? (
          <p className="text-sm text-dim">Nothing open.</p>
        ) : (
          <ol className="flex flex-col gap-1.5">
            {h.attention.map((a) => (
              <li key={a.id} className="flex gap-3 rounded-md border border-edge px-3 py-2 text-sm">
                <span className="font-display font-semibold">{bedLabel(a.id)}</span>
                <span>{a.why}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-label="All beds" className="overflow-x-auto">
        <h3 className="mb-2 font-display font-semibold">All beds</h3>
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-dim">
            <tr className="border-b border-edge">
              <th className="py-1.5 pr-3">Bed</th>
              <th className="py-1.5 pr-3">Status</th>
              <th className="py-1.5 pr-3">HR</th>
              <th className="py-1.5 pr-3">SpO₂</th>
              <th className="py-1.5 pr-3">NEWS2</th>
              <th className="py-1.5 pr-3" title="Change over the last 10 minutes of trusted readings">Δ 10 min</th>
              <th className="py-1.5 pr-3">Alarms</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {h.beds.map((b) => (
              <tr key={b.id} className="border-b border-edge/50">
                <td className="py-1.5 pr-3 font-display">
                  {bedLabel(b.id)} <span className="text-dim">{b.patient}</span>
                </td>
                <td className={`py-1.5 pr-3 ${STATUS_TEXT[b.status]}`}>{STATUS_LABEL[b.status]}</td>
                <td className="py-1.5 pr-3">{b.vitals.hr ?? '–'}</td>
                <td className="py-1.5 pr-3">{b.vitals.spo2 ?? '–'}</td>
                <td className="py-1.5 pr-3">{b.vitals.news2 ?? '–'}</td>
                <td className="py-1.5 pr-3">
                  HR {signed(b.change.hr)} · SpO₂ {signed(b.change.spo2, '%')}
                </td>
                <td className="py-1.5 pr-3">
                  {b.alarms.raised} raised · {b.alarms.escalated} esc · {b.alarms.acknowledged} ack
                  {b.alarms.ackBy.length > 0 && <span className="text-dim"> ({b.alarms.ackBy.join(', ')})</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </aside>
  )
}
