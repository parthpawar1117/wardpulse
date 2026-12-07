import { useEffect, useRef, useState } from 'react'
import { summarise, type SeedResult } from './lab'
import type { FromLab, ToLab } from './lab.worker'

const SEEDS = [1, 2, 3, 4, 5]
const DURATION = 3600

const pct = (x: number) => `${(x * 100).toFixed(1)}%`
const minutes = (s: number) => `${(s / 60).toFixed(1)} min`

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-lg border border-edge bg-panel px-4 py-3">
      <div className="text-xs text-dim">{label}</div>
      <div className="font-mono text-2xl font-semibold">{value}</div>
      <div className="mt-1 text-xs text-dim">{note}</div>
    </div>
  )
}

/**
 * The validation lab: replays the simulated ward headlessly, once per seed,
 * through the same engine and alarm pipeline the console uses, and shows the
 * numbers the README claims. Runs in a worker; every run is fresh.
 */
export function LabView() {
  const [results, setResults] = useState<SeedResult[]>([])
  const [running, setRunning] = useState(true)
  const worker = useRef<Worker | null>(null)

  /** Starts a fresh worker; results stream in as each seed finishes. */
  const start = () => {
    worker.current?.terminate()
    const w = new Worker(new URL('./lab.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    w.onmessage = (e: MessageEvent<FromLab>) => {
      if (e.data.type === 'seed') {
        const r = e.data.result
        setResults((rs) => [...rs, r])
      } else setRunning(false)
    }
    w.postMessage({ type: 'run', seeds: SEEDS, duration: DURATION } satisfies ToLab)
  }

  const run = () => {
    setResults([])
    setRunning(true)
    start()
  }

  useEffect(() => {
    start()
    return () => worker.current?.terminate()
  }, [])

  const report = results.length ? summarise(results, DURATION) : null
  const live = `${location.origin}${location.pathname}`

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-5 px-4 py-5">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Ward<span className="text-signal">Pulse</span>
          </h1>
          <span className="text-sm text-dim">Validation lab</span>
        </div>
        <div className="flex gap-2">
          <button
            onClick={run}
            disabled={running}
            className="rounded-md border border-edge px-3 py-1 text-sm hover:bg-edge/50 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-signal"
          >
            {running ? `Running seed ${results.length + 1} of ${SEEDS.length}…` : 'Run again'}
          </button>
          <a href={live} className="rounded-md border border-edge px-3 py-1 text-sm hover:bg-edge/50 focus-visible:outline-2 focus-visible:outline-signal">
            Open live console
          </a>
        </div>
      </header>

      <p className="rounded-lg border border-watch/50 px-4 py-2 text-sm text-watch">
        Simulated data. Each seed replays one hour of the 8-bed demo ward through the real signal engine and alarm pipeline, with
        nobody acknowledging anything. It compares WardPulse with a naive bedside monitor that alarms on HR above 110 or SpO₂ below 92.
      </p>

      {report && (
        <section aria-label="Summary" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Tile
            label="Early warning, slow deterioration"
            value={minutes(report.summary.leadTime.mean)}
            note={`before the naive threshold alarm · worst seed ${minutes(report.summary.leadTime.min)}`}
          />
          <Tile
            label="Acute hypoxia to P1 page"
            value={`${report.summary.hypoxiaP1After.mean.toFixed(0)} s`}
            note={`after onset · worst seed ${report.summary.hypoxiaP1After.max} s`}
          />
          <Tile
            label="False alarms per bed-hour"
            value={report.summary.falseAlarmsPerBedHour.wardpulse.toFixed(2)}
            note={`naive monitor: ${report.summary.falseAlarmsPerBedHour.naive.toFixed(2)} on the same stable beds`}
          />
          <Tile
            label="Readings held during motion"
            value={pct(report.summary.motionHeld)}
            note={`clean readings trusted: ${pct(report.summary.cleanTrusted)}`}
          />
        </section>
      )}

      <section aria-label="Results per seed" className="overflow-x-auto rounded-lg border border-edge">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-dim">
            <tr className="border-b border-edge">
              <th className="px-3 py-2">Seed</th>
              <th className="px-3 py-2">Early warning</th>
              <th className="px-3 py-2">Hypoxia → P1</th>
              <th className="px-3 py-2">False alarms (WardPulse / naive)</th>
              <th className="px-3 py-2">Held in motion</th>
              <th className="px-3 py-2">Clean trusted</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {results.map((r) => (
              <tr key={r.seed} className="border-b border-edge/50">
                <td className="px-3 py-2">{r.seed}</td>
                <td className="px-3 py-2">{r.leadTime === null ? 'missed' : minutes(r.leadTime)}</td>
                <td className="px-3 py-2">{r.hypoxiaP1After === null ? 'missed' : `${r.hypoxiaP1After} s`}</td>
                <td className="px-3 py-2">
                  {r.falseAlarms.wardpulse} / {r.falseAlarms.naive}
                </td>
                <td className="px-3 py-2">{pct(r.motionHeld)}</td>
                <td className="px-3 py-2">{pct(r.cleanTrusted)}</td>
              </tr>
            ))}
            {running && (
              <tr>
                <td colSpan={6} className="px-3 py-2 text-dim">
                  simulating seed {results.length + 1}…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="text-sm text-dim">
        <h2 className="font-display text-base font-semibold text-ink">How each number is measured</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Early warning: when the naive alarm would fire on the patient's true vitals, minus when WardPulse first raised a deterioration alarm.</li>
          <li>Hypoxia → P1: seconds from the start of the scripted hypoxia to the first P1 emergency on that bed.</li>
          <li>False alarms: clinical alarm episodes on the six beds whose patients are not deteriorating. Sensor-off technical alarms are correct and not counted.</li>
          <li>Held in motion: share of the restless patient's readings during movement that were kept out of scoring.</li>
        </ul>
        <p className="mt-3">Clinical decision support for evaluation only. Not a medical device. Patients and readings are simulated.</p>
      </section>
    </main>
  )
}
