/// <reference lib="webworker" />
import { runSeed, type SeedResult } from './lab'

export type ToLab = { type: 'run'; seeds: number[]; duration: number }
export type FromLab = { type: 'seed'; result: SeedResult } | { type: 'done' }

/** Runs the lab off the main thread: about a second per simulated ward-hour. */
const ctx = self as unknown as DedicatedWorkerGlobalScope

ctx.onmessage = (e: MessageEvent<ToLab>) => {
  const { seeds, duration } = e.data
  for (const seed of seeds) ctx.postMessage({ type: 'seed', result: runSeed(seed, duration) } satisfies FromLab)
  ctx.postMessage({ type: 'done' } satisfies FromLab)
}
