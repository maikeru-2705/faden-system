import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Lautstaerke } from './wiedergabe.ts'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance'] })
})
afterEach(() => {
  vi.useRealTimers()
})

const fakeAudio = () => ({ volume: 1 }) as unknown as HTMLAudioElement

describe('music volume without Web Audio (audio.volume)', () => {
  it('multiplies the user volume with the fade and follows the fade over time', () => {
    const audio = fakeAudio()
    const l = new Lautstaerke(audio)
    l.setNutzer(0.5)
    expect(audio.volume).toBe(0.5)
    l.blenden(0, 100)
    vi.advanceTimersByTime(50)
    expect(audio.volume).toBeCloseTo(0.25, 1)
    vi.advanceTimersByTime(80)
    expect(audio.volume).toBe(0)
    l.beenden()
  })

  it('a new fade starts from where the running one is', () => {
    const audio = fakeAudio()
    const l = new Lautstaerke(audio)
    l.blenden(0, 100)
    vi.advanceTimersByTime(50)
    l.blenden(1, 100)
    expect(audio.volume).toBeCloseTo(0.5, 1)
    vi.advanceTimersByTime(120)
    expect(audio.volume).toBe(1)
    l.beenden()
  })
})

describe('music volume through gain nodes (needed for iOS)', () => {
  function fakeContext() {
    const calls: string[] = []
    const ctx = {
      currentTime: 10,
      destination: {},
      createMediaElementSource: () => ({ connect: (n: unknown) => n }),
      createGain: () => {
        const name = ['blende', 'still', 'nutzer'][gains++]!
        return {
          context: ctx,
          connect: (n: unknown) => n,
          gain: {
            cancelScheduledValues: () => {},
            setValueAtTime: (v: number, t: number) => calls.push(`${name} set ${v} @${t}`),
            linearRampToValueAtTime: (v: number, t: number) => calls.push(`${name} ramp ${v} @${t}`),
            setTargetAtTime: (v: number) => calls.push(`${name} target ${v}`),
          },
        }
      },
    }
    let gains = 0
    return { ctx: ctx as unknown as AudioContext, calls }
  }

  it('routes the element through Web Audio and schedules fades on the audio clock', () => {
    const audio = fakeAudio()
    const l = new Lautstaerke(audio)
    l.setNutzer(0.6)
    const { ctx, calls } = fakeContext()
    l.verbinden(ctx)
    expect(audio.volume).toBe(1) // the element itself stays at full volume; the gain nodes do the work
    expect(calls).toContain('nutzer target 0.6')
    calls.length = 0
    l.blenden(0, 1500)
    expect(calls).toContain('blende set 1 @10')
    expect(calls).toContain('blende ramp 0 @11.5')
  })
})
