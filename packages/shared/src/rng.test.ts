import { describe, expect, it } from 'vitest'
import { rollD100, rollDie, scriptedRng, seededRng } from './rng.ts'

describe('rng', () => {
  it('seededRng is deterministic', () => {
    const a = seededRng(42)
    const b = seededRng(42)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })

  it('rollD100 stays within 1–100 over many rolls', () => {
    const rng = seededRng(7)
    let min = 101
    let max = 0
    for (let i = 0; i < 20000; i++) {
      const r = rollD100(rng)
      min = Math.min(min, r)
      max = Math.max(max, r)
    }
    expect(min).toBe(1)
    expect(max).toBe(100)
  })

  it('scripted values pass through', () => {
    const rng = scriptedRng([37, 100, 4])
    expect(rollD100(rng)).toBe(37)
    expect(rollD100(rng)).toBe(100)
    expect(rollDie(rng, 4)).toBe(4)
    expect(() => rng()).toThrow('exhausted')
  })
})
