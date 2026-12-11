/**
 * Klangeffekte (E-91, E-92): eigene Dateien aus `daten/klaenge/` haben Vorrang (Dateiname = Klangname,
 * Varianten mit -2, -3 …); was fehlt, wird synthetisch über die Web Audio API erzeugt (mit Hall).
 * Lautstärke und „aus“ stellt jeder für sich ein (im Browser gespeichert).
 */
import { useEffect, useState } from 'react'
import { LEGACY_SOUND_NAMES, SOUND_NAMES, soundName, type SoundName } from '@faden/shared'
import { audioContext, resumeAudio } from './audioContext.ts'

export type Sound = SoundName
export { SOUND_NAMES as SOUND_CHOICES }
type SoundSetting = SoundName

const KEY = 'faden_sfx'
interface Setting {
  volume: number
  muted: boolean
  single: Partial<Record<SoundSetting, number>>
}

function read(): Setting {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Setting> | null
    const single: Setting['single'] = {}
    // Volumes saved before the English rename are keyed by the old sound names
    for (const [key, value] of Object.entries((v?.single ?? {}) as Record<string, unknown>)) {
      const name = soundName(key)
      if (name && typeof value === 'number' && Number.isFinite(value) && (!(name in single) || !(key in LEGACY_SOUND_NAMES)))
        single[name] = Math.max(0, Math.min(1, value))
    }
    return {
      volume: typeof v?.volume === 'number' ? Math.max(0, Math.min(1, v.volume)) : 0.5,
      muted: !!v?.muted,
      single: single,
    }
  } catch {
    return { volume: 0.5, muted: false, single: {} }
  }
}

let setting = read()
const listener = new Set<(e: Setting) => void>()
let ctx: AudioContext | null = null
let master: GainNode | null = null
/** Zielbus für die gerade erzeugte synthetische Klangsequenz. */
let synth: GainNode | null = null
let reverb: ConvolverNode | null = null
let sequenceEnd = 0
let noise: AudioBuffer | null = null
/** Eigene Dateien: Klangname → Rohdaten (vor dem Dekodieren) bzw. dekodierte Puffer. */
const raw = new Map<string, ArrayBuffer[]>()
const files = new Map<string, AudioBuffer[]>()

function ctxAudio(): AudioContext | null {
  if (!ctx) {
    ctx = audioContext()
    if (!ctx) return null
    master = ctx.createGain()
    master.gain.value = setting.muted ? 0 : setting.volume
    master.connect(ctx.destination)
    // 1 s weißes Rauschen für Wischer, Einschläge, Feuer
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    // Hall: 2,4 s abklingendes Stereo-Rauschen als Raumantwort – macht die Synthese „größer“
    const length = Math.round(ctx.sampleRate * 2.4)
    const ir = ctx.createBuffer(2, length, ctx.sampleRate)
    for (let k = 0; k < 2; k++) {
      const c = ir.getChannelData(k)
      for (let i = 0; i < length; i++) c[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3.2)
    }
    reverb = ctx.createConvolver()
    reverb.buffer = ir
    const reverbShare = ctx.createGain()
    reverbShare.gain.value = 0.32
    reverb.connect(reverbShare).connect(master)
    decode()
  }
  return ctx
}

function decode() {
  if (!ctx) return
  for (const [name, buffer] of raw) {
    raw.delete(name)
    for (const p of buffer)
      ctx
        .decodeAudioData(p)
        .then((b) => files.set(name, [...(files.get(name) ?? []), b]))
        .catch(() => console.warn(`Klang „${name}“ ließ sich nicht dekodieren.`))
  }
}

/**
 * Eigene Klangdateien vom Server holen; Änderungen kommen live über die Spielverbindung.
 * Only a load that finished counts as done (a failed one is retried next time), and a newer load
 * (files changed meanwhile) wins over an older one still in flight.
 */
let loaded = false
let charge = 0
export async function loadSounds(renew = false) {
  if (loaded && !renew) return
  const mine = ++charge
  try {
    const list = (await (await fetch('/api/klaenge')).json()) as Array<{ file: string; sound: string; v: number }>
    const isNew = new Map<string, ArrayBuffer[]>()
    await Promise.all(
      list.map(async (k) => {
        const r = await fetch(`/api/klaenge/${encodeURIComponent(k.file)}?v=${k.v}`)
        if (!r.ok) return
        isNew.set(k.sound, [...(isNew.get(k.sound) ?? []), await r.arrayBuffer()])
      }),
    )
    if (mine !== charge) return
    files.clear()
    raw.clear()
    for (const [k, v] of isNew) raw.set(k, v)
    loaded = true
    decode()
  } catch {
    /* ohne eigene Dateien klingt es synthetisch; beim nächsten Mal neuer Versuch */
  }
}

/** Welche Klänge kommen aus Dateien? (für die Anzeige im Nutzermenü) */
export const ownSounds = () => [...files.keys()]

export function sfxEinstellung(): Setting {
  return setting
}
export function setSfx(e: Partial<Setting>) {
  setting = { ...setting, ...e }
  try {
    localStorage.setItem(KEY, JSON.stringify(setting))
  } catch {
    /* privat: dann eben nur für diese Sitzung */
  }
  if (master && ctx) master.gain.setTargetAtTime(setting.muted ? 0 : setting.volume, ctx.currentTime, 0.02)
  listener.forEach((h) => h(setting))
}
export function useSfxSetting() {
  const [e, setE] = useState(setting)
  useEffect(() => {
    listener.add(setE)
    return () => void listener.delete(setE)
  }, [])
  return e
}

// ── Bausteine ────────────────────────────────────────────────────────────────

interface Tone {
  type?: OscillatorType
  f: number
  until?: number
  start?: number
  duration: number
  volume?: number
  attack?: number
  filter?: { type: BiquadFilterType; f: number; q?: number }
}
function tone(c: AudioContext, t0: number, o: Tone) {
  const start = t0 + (o.start ?? 0)
  sequenceEnd = Math.max(sequenceEnd, start + o.duration + 0.05)
  const osc = c.createOscillator()
  osc.type = o.type ?? 'sine'
  osc.frequency.setValueAtTime(o.f, start)
  if (o.until) osc.frequency.exponentialRampToValueAtTime(o.until, start + o.duration)
  const g = c.createGain()
  const a = o.attack ?? 0.005
  g.gain.setValueAtTime(0.0001, start)
  g.gain.exponentialRampToValueAtTime(o.volume ?? 0.3, start + a)
  g.gain.exponentialRampToValueAtTime(0.0001, start + o.duration)
  let node: AudioNode = osc
  if (o.filter) {
    const fi = c.createBiquadFilter()
    fi.type = o.filter.type
    fi.frequency.value = o.filter.f
    fi.Q.value = o.filter.q ?? 1
    osc.connect(fi)
    node = fi
  }
  node.connect(g).connect(synth!)
  osc.start(start)
  osc.stop(start + o.duration + 0.05)
}

interface Noise {
  start?: number
  duration: number
  volume?: number
  attack?: number
  filter: BiquadFilterType
  f: number
  until?: number
  q?: number
}
function noiseSound(c: AudioContext, t0: number, o: Noise) {
  const start = t0 + (o.start ?? 0)
  sequenceEnd = Math.max(sequenceEnd, start + o.duration + 0.05)
  const src = c.createBufferSource()
  src.buffer = noise
  const fi = c.createBiquadFilter()
  fi.type = o.filter
  fi.Q.value = o.q ?? 1
  fi.frequency.setValueAtTime(o.f, start)
  if (o.until) fi.frequency.exponentialRampToValueAtTime(o.until, start + o.duration)
  const g = c.createGain()
  const a = o.attack ?? 0.01
  g.gain.setValueAtTime(0.0001, start)
  g.gain.exponentialRampToValueAtTime(o.volume ?? 0.3, start + a)
  g.gain.exponentialRampToValueAtTime(0.0001, start + o.duration)
  src.connect(fi).connect(g).connect(synth!)
  src.start(start, Math.random() * 0.4)
  src.stop(start + o.duration + 0.05)
}

const arpeggio = (c: AudioContext, t: number, freqs: number[], gap: number, duration: number, type: OscillatorType = 'triangle', volume = 0.18) =>
  freqs.forEach((f, i) => tone(c, t, { type: type, f, start: i * gap, duration: duration, volume: volume, attack: 0.01 }))

const SOUNDS: Record<Exclude<Sound, 'strike'>, (c: AudioContext, t: number) => void> = {
  combat_start: (c, t) => {
    // Paukenschlag, anschwellendes Becken, tiefer Blechakkord
    tone(c, t, { f: 90, until: 38, duration: 0.9, volume: 0.8 })
    noiseSound(c, t, { filter: 'lowpass', f: 300, duration: 0.5, volume: 0.4, attack: 0.003 })
    noiseSound(c, t, { filter: 'highpass', f: 3000, until: 6000, q: 0.5, duration: 0.7, volume: 0.12, attack: 0.35 })
    for (const [f, l] of [
      [73.4, 0.12],
      [110, 0.1],
      [146.8, 0.08],
      [220, 0.05],
    ] as const)
      tone(c, t, { type: 'sawtooth', f, start: 0.08, duration: 1.1, volume: l, attack: 0.12, filter: { type: 'lowpass', f: 900, q: 1.5 } })
  },
  objective: (c, t) => {
    arpeggio(c, t, [392, 523, 659, 784], 0.09, 0.32, 'triangle', 0.14)
    for (const f of [523, 659, 784]) tone(c, t, { type: 'triangle', f, start: 0.42, duration: 0.8, volume: 0.1 })
  },
  strike_sword: (c, t) => noiseSound(c, t, { filter: 'bandpass', f: 3200, until: 700, q: 2, duration: 0.18, volume: 0.35 }),
  strike_lance: (c, t) => noiseSound(c, t, { filter: 'highpass', f: 1500, until: 4000, q: 0.7, duration: 0.22, volume: 0.3, attack: 0.08 }),
  strike_axe: (c, t) => {
    noiseSound(c, t, { filter: 'bandpass', f: 1400, until: 280, q: 1.5, duration: 0.28, volume: 0.4, attack: 0.06 })
    tone(c, t, { f: 90, until: 60, start: 0.1, duration: 0.2, volume: 0.25 })
  },
  strike_bow: (c, t) => {
    tone(c, t, { type: 'sawtooth', f: 240, until: 180, duration: 0.16, volume: 0.18, filter: { type: 'lowpass', f: 1800 } })
    tone(c, t, { f: 2600, until: 1600, start: 0.04, duration: 0.26, volume: 0.06 })
  },
  strike_fist: (c, t) => noiseSound(c, t, { filter: 'lowpass', f: 1600, until: 500, duration: 0.14, volume: 0.3 }),
  strike_wish_magic: (c, t) => {
    arpeggio(c, t, [1047, 1319, 1568, 2093], 0.05, 0.4, 'sine', 0.1)
    noiseSound(c, t, { filter: 'highpass', f: 5000, duration: 0.4, volume: 0.06, attack: 0.15 })
  },
  strike_will_magic: (c, t) => {
    noiseSound(c, t, { filter: 'lowpass', f: 400, until: 2500, duration: 0.45, volume: 0.4, attack: 0.12 })
    tone(c, t, { type: 'sawtooth', f: 80, until: 55, duration: 0.45, volume: 0.12, filter: { type: 'lowpass', f: 400 } })
  },
  strike_staff: (c, t) => arpeggio(c, t, [880, 1320], 0.06, 0.35, 'sine', 0.12),
  hit: (c, t) => {
    tone(c, t, { f: 120, until: 40, duration: 0.32, volume: 0.75 })
    noiseSound(c, t, { filter: 'lowpass', f: 2200, until: 400, duration: 0.16, volume: 0.55, attack: 0.002 })
    noiseSound(c, t, { filter: 'bandpass', f: 900, q: 2, duration: 0.08, volume: 0.25, attack: 0.001 })
  },
  crit: (c, t) => {
    // Erst ein Zischen, dann Einschlag mit Nachhall und hellem Klirren
    noiseSound(c, t - 0.0, { filter: 'highpass', f: 1500, until: 7000, duration: 0.12, volume: 0.2, attack: 0.08 })
    tone(c, t, { f: 150, until: 30, start: 0.08, duration: 0.8, volume: 0.9 })
    noiseSound(c, t, { filter: 'lowpass', f: 4000, until: 300, start: 0.08, duration: 0.4, volume: 0.65, attack: 0.002 })
    tone(c, t, { type: 'square', f: 1250, start: 0.08, duration: 0.6, volume: 0.06, filter: { type: 'bandpass', f: 1250, q: 10 } })
    tone(c, t, { type: 'square', f: 1873, start: 0.08, duration: 0.5, volume: 0.045, filter: { type: 'bandpass', f: 1873, q: 10 } })
  },
  crit_callout: (c, t) => {
    // Aufziehendes Rauschen, dann ein heller Akkord-Stich
    noiseSound(c, t, { filter: 'bandpass', f: 400, until: 5000, q: 1.2, duration: 0.45, volume: 0.3, attack: 0.35 })
    for (const f of [523, 659, 784, 1047]) tone(c, t, { type: 'sawtooth', f, start: 0.4, duration: 0.35, volume: 0.06, filter: { type: 'lowpass', f: 3000 } })
    tone(c, t, { f: 110, until: 55, start: 0.4, duration: 0.4, volume: 0.5 })
  },
  crit_charge: (c, t) => {
    // Anschwellendes Surren, darüber ein heller Glanz-„Ting“
    noiseSound(c, t, { filter: 'bandpass', f: 700, until: 6500, q: 3, duration: 0.42, volume: 0.2, attack: 0.32 })
    tone(c, t, { type: 'sawtooth', f: 110, until: 330, duration: 0.45, volume: 0.09, attack: 0.3, filter: { type: 'lowpass', f: 1200 } })
    tone(c, t, { f: 2637, start: 0.28, duration: 0.55, volume: 0.12 })
    tone(c, t, { f: 3951, start: 0.28, duration: 0.4, volume: 0.06 })
  },
  miss: (c, t) => noiseSound(c, t, { filter: 'highpass', f: 2500, until: 6000, duration: 0.16, volume: 0.12, attack: 0.05 }),
  fall: (c, t) => {
    tone(c, t, { type: 'sawtooth', f: 220, until: 55, duration: 1.1, volume: 0.12, filter: { type: 'lowpass', f: 800 } })
    tone(c, t, { f: 70, until: 35, start: 0.3, duration: 0.7, volume: 0.6 })
    noiseSound(c, t, { filter: 'lowpass', f: 400, start: 0.3, duration: 0.6, volume: 0.35 })
  },
  phase_player: (c, t) => {
    // Blechfanfare: Quinte, dann Dur-Akkord über Pauke
    tone(c, t, { f: 98, until: 45, duration: 0.7, volume: 0.6 })
    const brass = (f: number, start: number, duration: number, l: number) =>
      tone(c, t, { type: 'sawtooth', f, start, duration: duration, volume: l, attack: 0.04, filter: { type: 'lowpass', f: 1600, q: 1.2 } })
    brass(196, 0, 0.22, 0.12)
    brass(294, 0.14, 0.22, 0.12)
    for (const f of [196, 247, 294, 392]) brass(f, 0.3, 1.1, 0.07)
  },
  phase_enemy: (c, t) => {
    // Zwei dumpfe Paukenschläge, darunter ein bedrohlicher Tritonus
    tone(c, t, { f: 80, until: 35, duration: 0.8, volume: 0.8 })
    tone(c, t, { f: 80, until: 35, start: 0.32, duration: 0.9, volume: 0.8 })
    for (const [f, l] of [
      [55, 0.14],
      [77.8, 0.11],
      [110, 0.07],
    ] as const)
      tone(c, t, { type: 'sawtooth', f, start: 0.05, duration: 1.6, volume: l, attack: 0.4, filter: { type: 'lowpass', f: 600, q: 2 } })
  },
  menu: (c, t) => tone(c, t, { f: 660, until: 990, duration: 0.08, volume: 0.12 }),
  select: (c, t) => tone(c, t, { type: 'triangle', f: 1047, duration: 0.07, volume: 0.12 }),
  back: (c, t) => tone(c, t, { f: 700, until: 440, duration: 0.08, volume: 0.1 }),
  step: (c, t) => {
    noiseSound(c, t, { filter: 'lowpass', f: 700, duration: 0.05, volume: 0.12, attack: 0.002 })
    noiseSound(c, t, { filter: 'lowpass', f: 600, start: 0.13, duration: 0.05, volume: 0.1, attack: 0.002 })
  },
  heal: (c, t) => arpeggio(c, t, [659, 880, 1319, 1760], 0.07, 0.5, 'sine', 0.11),
  door: (c, t) => {
    tone(c, t, { type: 'sawtooth', f: 85, until: 140, duration: 0.4, volume: 0.08, filter: { type: 'bandpass', f: 600, q: 4 }, attack: 0.1 })
    tone(c, t, { f: 120, until: 60, start: 0.38, duration: 0.15, volume: 0.35 })
  },
  reinforcement: (c, t) => {
    tone(c, t, { type: 'sawtooth', f: 98, duration: 0.9, volume: 0.12, attack: 0.3, filter: { type: 'lowpass', f: 600 } })
    tone(c, t, { type: 'sawtooth', f: 147, start: 0.15, duration: 0.8, volume: 0.08, attack: 0.3, filter: { type: 'lowpass', f: 600 } })
  },
  hint: (c, t) => tone(c, t, { f: 1175, duration: 0.3, volume: 0.08 }),
  level_up: (c, t) => arpeggio(c, t, [523, 659, 784, 1047, 1319], 0.07, 0.45, 'triangle', 0.14),
  victory: (c, t) => {
    arpeggio(c, t, [523, 659, 784], 0.12, 0.35, 'triangle', 0.16)
    arpeggio(c, t + 0.4, [1047, 1319, 1568], 0, 1.1, 'triangle', 0.12)
  },
  // Niederlage (E-138): fallende Moll-Linie, tief und gedämpft
  defeat: (c, t) => {
    arpeggio(c, t, [392, 311, 262], 0.28, 0.6, 'triangle', 0.14)
    tone(c, t + 0.84, { type: 'sawtooth', f: 131, until: 98, duration: 1.6, volume: 0.1, attack: 0.08, filter: { type: 'lowpass', f: 500 } })
    tone(c, t + 0.84, { f: 196, until: 147, duration: 1.6, volume: 0.07 })
  },
}

/** At most this many sounds at once; more would only be noise (and cost CPU on phones). */
const VOICES = 12
/** The same sound again within this time is swallowed (e.g. one step sound per tile of a fast move). */
const THROTTLE_MS = 40
/** A sound that has to wait for the audio to unlock is only worth playing if it is not late. */
const MAX_LATE_MS = 250
let voices = 0
const lastPlayed = new Map<string, number>()

/** Spielt einen Klang (still, wenn aus oder noch keine Geste erlaubt hat). */
export function sfx(name: Sound, delay = 0) {
  if (import.meta.env.DEV) {
    const w = window as unknown as { __sfxLog?: string[] }
    w.__sfxLog?.push(name)
  }
  if (setting.muted || setting.volume <= 0) return
  const now = performance.now()
  if (now - (lastPlayed.get(name) ?? -Infinity) < THROTTLE_MS) return
  lastPlayed.set(name, now)
  const c = ctxAudio()
  if (!c || !master) return
  if (c.state === 'running') return play(c, name, delay)
  // First sound after a reload or after iOS suspended the audio: wait for it to resume instead of dropping it
  void resumeAudio(MAX_LATE_MS).then((running) => {
    if (running) play(c, name, delay)
  })
}

function play(c: AudioContext, name: Sound, delay: number) {
  if (!master || voices >= VOICES) return
  voices++
  let free = false
  const release = () => {
    if (free) return
    free = true
    voices--
  }
  try {
    const buffer = files.get(name) ?? (name.startsWith('strike_') ? files.get('strike') : undefined)
    const volumeKey = name.startsWith('strike_') && !files.has(name) && files.has('strike') ? 'strike' : name
    const bus = c.createGain()
    bus.gain.setValueAtTime(setting.single[volumeKey] ?? 1, c.currentTime)
    bus.connect(master)
    if (reverb) bus.connect(reverb)
    synth = bus
    if (buffer?.length) {
      const src = c.createBufferSource()
      src.buffer = buffer[Math.floor(Math.random() * buffer.length)]!
      src.connect(bus)
      src.onended = () => {
        bus.disconnect()
        release()
      }
      src.start(c.currentTime + 0.01 + delay)
      return
    }
    sequenceEnd = c.currentTime
    SOUNDS[name === 'strike' ? 'strike_sword' : name]?.(c, c.currentTime + 0.01 + delay)
    const timer = Math.max(100, (sequenceEnd - c.currentTime + 0.1) * 1000)
    window.setTimeout(() => {
      bus.disconnect()
      release()
    }, timer)
  } catch {
    /* Klang ist Beiwerk */
    release()
  }
}
