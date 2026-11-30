/**
 * Random numbers for the rules engine.
 *
 * Ported from ttrpg-aldgrove (src/shared/lib/dice/rng.ts). The engine never
 * calls Math.random directly: every roll goes through an injected Rng so that
 * the server can seed it per session and tests can script exact results.
 */

/** Returns a float in [0, 1). */
export type Rng = () => number

/** Mulberry32 – small deterministic PRNG, good enough for game rolls. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Test helper: the caller supplies the exact d100 results (1–100) in order.
 * `rollD100` recognises these values (>= 1) and returns them unchanged.
 */
export function scriptedRng(d100Results: number[]): Rng {
  let i = 0
  return () => {
    const r = d100Results[i++]
    if (r === undefined) throw new Error('scriptedRng exhausted')
    return r
  }
}

/** Rolls 1–100. Scripted values (>= 1) pass through unchanged. */
export function rollD100(rng: Rng): number {
  const v = rng()
  if (v >= 1) return Math.trunc(v)
  return Math.floor(v * 100) + 1
}

/** Rolls 1–n. Scripted values (>= 1) pass through unchanged. */
export function rollDie(rng: Rng, sides: number): number {
  const v = rng()
  if (v >= 1) return Math.trunc(v)
  return Math.floor(v * sides) + 1
}
