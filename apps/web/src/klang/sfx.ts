/**
 * Klangeffekte (E-91, E-92): eigene Dateien aus `daten/klaenge/` haben Vorrang (Dateiname = Klangname,
 * Varianten mit -2, -3 …); was fehlt, wird synthetisch über die Web Audio API erzeugt (mit Hall).
 * Lautstärke und „aus“ stellt jeder für sich ein (im Browser gespeichert).
 */
import { useEffect, useState } from 'react'
import type { WeaponType } from '@faden/rules'
import { audioContext, resumeAudio } from './audioContext.ts'

export type Sound =
  | 'kampf_start'
  | 'zielansage'
  | `schlag_${WeaponType}`
  | 'treffer'
  | 'krit'
  | 'krit_ansage'
  | 'krit_aufladen'
  | 'verfehlt'
  | 'faellt'
  | 'phase_spieler'
  | 'phase_gegner'
  | 'menue'
  | 'waehlen'
  | 'zurueck'
  | 'schritt'
  | 'heilen'
  | 'tuer'
  | 'verstaerkung'
  | 'hinweis'
  | 'aufstieg'
  | 'sieg'
  | 'niederlage'

export const SOUND_NAMES: Sound[] = [
  'kampf_start',
  'zielansage',
  'schlag_schwert',
  'schlag_lanze',
  'schlag_axt',
  'schlag_bogen',
  'schlag_faust',
  'schlag_wunschmagie',
  'schlag_willensmagie',
  'schlag_stab',
  'treffer',
  'krit',
  'krit_ansage',
  'krit_aufladen',
  'verfehlt',
  'faellt',
  'phase_spieler',
  'phase_gegner',
  'menue',
  'waehlen',
  'zurueck',
  'schritt',
  'heilen',
  'tuer',
  'verstaerkung',
  'hinweis',
  'aufstieg',
  'sieg',
  'niederlage',
]
export const SOUND_CHOICES = ['schlag', ...SOUND_NAMES] as const
type SoundSetting = (typeof SOUND_CHOICES)[number]

const KEY = 'faden_sfx'
interface Setting {
  laut: number
  stumm: boolean
  einzel: Partial<Record<SoundSetting, number>>
}

function read(): Setting {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Setting> | null
    const single: Setting['einzel'] = {}
    for (const name of SOUND_CHOICES) {
      const value = v?.einzel?.[name]
      if (typeof value === 'number' && Number.isFinite(value)) single[name] = Math.max(0, Math.min(1, value))
    }
    return {
      laut: typeof v?.laut === 'number' ? Math.max(0, Math.min(1, v.laut)) : 0.5,
      stumm: !!v?.stumm,
      einzel: single,
    }
  } catch {
    return { laut: 0.5, stumm: false, einzel: {} }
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
    master.gain.value = setting.stumm ? 0 : setting.laut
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
    const list = (await (await fetch('/api/klaenge')).json()) as Array<{ datei: string; klang: string; v: number }>
    const isNew = new Map<string, ArrayBuffer[]>()
    await Promise.all(
      list.map(async (k) => {
        const r = await fetch(`/api/klaenge/${encodeURIComponent(k.datei)}?v=${k.v}`)
        if (!r.ok) return
        isNew.set(k.klang, [...(isNew.get(k.klang) ?? []), await r.arrayBuffer()])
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
  if (master && ctx) master.gain.setTargetAtTime(setting.stumm ? 0 : setting.laut, ctx.currentTime, 0.02)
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
  typ?: OscillatorType
  f: number
  bis?: number
  start?: number
  dauer: number
  laut?: number
  angriff?: number
  filter?: { typ: BiquadFilterType; f: number; q?: number }
}
function tone(c: AudioContext, t0: number, o: Tone) {
  const start = t0 + (o.start ?? 0)
  sequenceEnd = Math.max(sequenceEnd, start + o.dauer + 0.05)
  const osc = c.createOscillator()
  osc.type = o.typ ?? 'sine'
  osc.frequency.setValueAtTime(o.f, start)
  if (o.bis) osc.frequency.exponentialRampToValueAtTime(o.bis, start + o.dauer)
  const g = c.createGain()
  const a = o.angriff ?? 0.005
  g.gain.setValueAtTime(0.0001, start)
  g.gain.exponentialRampToValueAtTime(o.laut ?? 0.3, start + a)
  g.gain.exponentialRampToValueAtTime(0.0001, start + o.dauer)
  let node: AudioNode = osc
  if (o.filter) {
    const fi = c.createBiquadFilter()
    fi.type = o.filter.typ
    fi.frequency.value = o.filter.f
    fi.Q.value = o.filter.q ?? 1
    osc.connect(fi)
    node = fi
  }
  node.connect(g).connect(synth!)
  osc.start(start)
  osc.stop(start + o.dauer + 0.05)
}

interface Noise {
  start?: number
  dauer: number
  laut?: number
  angriff?: number
  filter: BiquadFilterType
  f: number
  bis?: number
  q?: number
}
function noiseSound(c: AudioContext, t0: number, o: Noise) {
  const start = t0 + (o.start ?? 0)
  sequenceEnd = Math.max(sequenceEnd, start + o.dauer + 0.05)
  const src = c.createBufferSource()
  src.buffer = noise
  const fi = c.createBiquadFilter()
  fi.type = o.filter
  fi.Q.value = o.q ?? 1
  fi.frequency.setValueAtTime(o.f, start)
  if (o.bis) fi.frequency.exponentialRampToValueAtTime(o.bis, start + o.dauer)
  const g = c.createGain()
  const a = o.angriff ?? 0.01
  g.gain.setValueAtTime(0.0001, start)
  g.gain.exponentialRampToValueAtTime(o.laut ?? 0.3, start + a)
  g.gain.exponentialRampToValueAtTime(0.0001, start + o.dauer)
  src.connect(fi).connect(g).connect(synth!)
  src.start(start, Math.random() * 0.4)
  src.stop(start + o.dauer + 0.05)
}

const arpeggio = (c: AudioContext, t: number, freqs: number[], gap: number, duration: number, type: OscillatorType = 'triangle', volume = 0.18) =>
  freqs.forEach((f, i) => tone(c, t, { typ: type, f, start: i * gap, dauer: duration, laut: volume, angriff: 0.01 }))

const SOUNDS: Record<Sound, (c: AudioContext, t: number) => void> = {
  kampf_start: (c, t) => {
    // Paukenschlag, anschwellendes Becken, tiefer Blechakkord
    tone(c, t, { f: 90, bis: 38, dauer: 0.9, laut: 0.8 })
    noiseSound(c, t, { filter: 'lowpass', f: 300, dauer: 0.5, laut: 0.4, angriff: 0.003 })
    noiseSound(c, t, { filter: 'highpass', f: 3000, bis: 6000, q: 0.5, dauer: 0.7, laut: 0.12, angriff: 0.35 })
    for (const [f, l] of [
      [73.4, 0.12],
      [110, 0.1],
      [146.8, 0.08],
      [220, 0.05],
    ] as const)
      tone(c, t, { typ: 'sawtooth', f, start: 0.08, dauer: 1.1, laut: l, angriff: 0.12, filter: { typ: 'lowpass', f: 900, q: 1.5 } })
  },
  zielansage: (c, t) => {
    arpeggio(c, t, [392, 523, 659, 784], 0.09, 0.32, 'triangle', 0.14)
    for (const f of [523, 659, 784]) tone(c, t, { typ: 'triangle', f, start: 0.42, dauer: 0.8, laut: 0.1 })
  },
  schlag_schwert: (c, t) => noiseSound(c, t, { filter: 'bandpass', f: 3200, bis: 700, q: 2, dauer: 0.18, laut: 0.35 }),
  schlag_lanze: (c, t) => noiseSound(c, t, { filter: 'highpass', f: 1500, bis: 4000, q: 0.7, dauer: 0.22, laut: 0.3, angriff: 0.08 }),
  schlag_axt: (c, t) => {
    noiseSound(c, t, { filter: 'bandpass', f: 1400, bis: 280, q: 1.5, dauer: 0.28, laut: 0.4, angriff: 0.06 })
    tone(c, t, { f: 90, bis: 60, start: 0.1, dauer: 0.2, laut: 0.25 })
  },
  schlag_bogen: (c, t) => {
    tone(c, t, { typ: 'sawtooth', f: 240, bis: 180, dauer: 0.16, laut: 0.18, filter: { typ: 'lowpass', f: 1800 } })
    tone(c, t, { f: 2600, bis: 1600, start: 0.04, dauer: 0.26, laut: 0.06 })
  },
  schlag_faust: (c, t) => noiseSound(c, t, { filter: 'lowpass', f: 1600, bis: 500, dauer: 0.14, laut: 0.3 }),
  schlag_wunschmagie: (c, t) => {
    arpeggio(c, t, [1047, 1319, 1568, 2093], 0.05, 0.4, 'sine', 0.1)
    noiseSound(c, t, { filter: 'highpass', f: 5000, dauer: 0.4, laut: 0.06, angriff: 0.15 })
  },
  schlag_willensmagie: (c, t) => {
    noiseSound(c, t, { filter: 'lowpass', f: 400, bis: 2500, dauer: 0.45, laut: 0.4, angriff: 0.12 })
    tone(c, t, { typ: 'sawtooth', f: 80, bis: 55, dauer: 0.45, laut: 0.12, filter: { typ: 'lowpass', f: 400 } })
  },
  schlag_stab: (c, t) => arpeggio(c, t, [880, 1320], 0.06, 0.35, 'sine', 0.12),
  treffer: (c, t) => {
    tone(c, t, { f: 120, bis: 40, dauer: 0.32, laut: 0.75 })
    noiseSound(c, t, { filter: 'lowpass', f: 2200, bis: 400, dauer: 0.16, laut: 0.55, angriff: 0.002 })
    noiseSound(c, t, { filter: 'bandpass', f: 900, q: 2, dauer: 0.08, laut: 0.25, angriff: 0.001 })
  },
  krit: (c, t) => {
    // Erst ein Zischen, dann Einschlag mit Nachhall und hellem Klirren
    noiseSound(c, t - 0.0, { filter: 'highpass', f: 1500, bis: 7000, dauer: 0.12, laut: 0.2, angriff: 0.08 })
    tone(c, t, { f: 150, bis: 30, start: 0.08, dauer: 0.8, laut: 0.9 })
    noiseSound(c, t, { filter: 'lowpass', f: 4000, bis: 300, start: 0.08, dauer: 0.4, laut: 0.65, angriff: 0.002 })
    tone(c, t, { typ: 'square', f: 1250, start: 0.08, dauer: 0.6, laut: 0.06, filter: { typ: 'bandpass', f: 1250, q: 10 } })
    tone(c, t, { typ: 'square', f: 1873, start: 0.08, dauer: 0.5, laut: 0.045, filter: { typ: 'bandpass', f: 1873, q: 10 } })
  },
  krit_ansage: (c, t) => {
    // Aufziehendes Rauschen, dann ein heller Akkord-Stich
    noiseSound(c, t, { filter: 'bandpass', f: 400, bis: 5000, q: 1.2, dauer: 0.45, laut: 0.3, angriff: 0.35 })
    for (const f of [523, 659, 784, 1047]) tone(c, t, { typ: 'sawtooth', f, start: 0.4, dauer: 0.35, laut: 0.06, filter: { typ: 'lowpass', f: 3000 } })
    tone(c, t, { f: 110, bis: 55, start: 0.4, dauer: 0.4, laut: 0.5 })
  },
  krit_aufladen: (c, t) => {
    // Anschwellendes Surren, darüber ein heller Glanz-„Ting“
    noiseSound(c, t, { filter: 'bandpass', f: 700, bis: 6500, q: 3, dauer: 0.42, laut: 0.2, angriff: 0.32 })
    tone(c, t, { typ: 'sawtooth', f: 110, bis: 330, dauer: 0.45, laut: 0.09, angriff: 0.3, filter: { typ: 'lowpass', f: 1200 } })
    tone(c, t, { f: 2637, start: 0.28, dauer: 0.55, laut: 0.12 })
    tone(c, t, { f: 3951, start: 0.28, dauer: 0.4, laut: 0.06 })
  },
  verfehlt: (c, t) => noiseSound(c, t, { filter: 'highpass', f: 2500, bis: 6000, dauer: 0.16, laut: 0.12, angriff: 0.05 }),
  faellt: (c, t) => {
    tone(c, t, { typ: 'sawtooth', f: 220, bis: 55, dauer: 1.1, laut: 0.12, filter: { typ: 'lowpass', f: 800 } })
    tone(c, t, { f: 70, bis: 35, start: 0.3, dauer: 0.7, laut: 0.6 })
    noiseSound(c, t, { filter: 'lowpass', f: 400, start: 0.3, dauer: 0.6, laut: 0.35 })
  },
  phase_spieler: (c, t) => {
    // Blechfanfare: Quinte, dann Dur-Akkord über Pauke
    tone(c, t, { f: 98, bis: 45, dauer: 0.7, laut: 0.6 })
    const brass = (f: number, start: number, duration: number, l: number) =>
      tone(c, t, { typ: 'sawtooth', f, start, dauer: duration, laut: l, angriff: 0.04, filter: { typ: 'lowpass', f: 1600, q: 1.2 } })
    brass(196, 0, 0.22, 0.12)
    brass(294, 0.14, 0.22, 0.12)
    for (const f of [196, 247, 294, 392]) brass(f, 0.3, 1.1, 0.07)
  },
  phase_gegner: (c, t) => {
    // Zwei dumpfe Paukenschläge, darunter ein bedrohlicher Tritonus
    tone(c, t, { f: 80, bis: 35, dauer: 0.8, laut: 0.8 })
    tone(c, t, { f: 80, bis: 35, start: 0.32, dauer: 0.9, laut: 0.8 })
    for (const [f, l] of [
      [55, 0.14],
      [77.8, 0.11],
      [110, 0.07],
    ] as const)
      tone(c, t, { typ: 'sawtooth', f, start: 0.05, dauer: 1.6, laut: l, angriff: 0.4, filter: { typ: 'lowpass', f: 600, q: 2 } })
  },
  menue: (c, t) => tone(c, t, { f: 660, bis: 990, dauer: 0.08, laut: 0.12 }),
  waehlen: (c, t) => tone(c, t, { typ: 'triangle', f: 1047, dauer: 0.07, laut: 0.12 }),
  zurueck: (c, t) => tone(c, t, { f: 700, bis: 440, dauer: 0.08, laut: 0.1 }),
  schritt: (c, t) => {
    noiseSound(c, t, { filter: 'lowpass', f: 700, dauer: 0.05, laut: 0.12, angriff: 0.002 })
    noiseSound(c, t, { filter: 'lowpass', f: 600, start: 0.13, dauer: 0.05, laut: 0.1, angriff: 0.002 })
  },
  heilen: (c, t) => arpeggio(c, t, [659, 880, 1319, 1760], 0.07, 0.5, 'sine', 0.11),
  tuer: (c, t) => {
    tone(c, t, { typ: 'sawtooth', f: 85, bis: 140, dauer: 0.4, laut: 0.08, filter: { typ: 'bandpass', f: 600, q: 4 }, angriff: 0.1 })
    tone(c, t, { f: 120, bis: 60, start: 0.38, dauer: 0.15, laut: 0.35 })
  },
  verstaerkung: (c, t) => {
    tone(c, t, { typ: 'sawtooth', f: 98, dauer: 0.9, laut: 0.12, angriff: 0.3, filter: { typ: 'lowpass', f: 600 } })
    tone(c, t, { typ: 'sawtooth', f: 147, start: 0.15, dauer: 0.8, laut: 0.08, angriff: 0.3, filter: { typ: 'lowpass', f: 600 } })
  },
  hinweis: (c, t) => tone(c, t, { f: 1175, dauer: 0.3, laut: 0.08 }),
  aufstieg: (c, t) => arpeggio(c, t, [523, 659, 784, 1047, 1319], 0.07, 0.45, 'triangle', 0.14),
  sieg: (c, t) => {
    arpeggio(c, t, [523, 659, 784], 0.12, 0.35, 'triangle', 0.16)
    arpeggio(c, t + 0.4, [1047, 1319, 1568], 0, 1.1, 'triangle', 0.12)
  },
  // Niederlage (E-138): fallende Moll-Linie, tief und gedämpft
  niederlage: (c, t) => {
    arpeggio(c, t, [392, 311, 262], 0.28, 0.6, 'triangle', 0.14)
    tone(c, t + 0.84, { typ: 'sawtooth', f: 131, bis: 98, dauer: 1.6, laut: 0.1, angriff: 0.08, filter: { typ: 'lowpass', f: 500 } })
    tone(c, t + 0.84, { f: 196, bis: 147, dauer: 1.6, laut: 0.07 })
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
export function sfx(name: Sound | 'schlag', delay = 0) {
  if (import.meta.env.DEV) {
    const w = window as unknown as { __sfxLog?: string[] }
    w.__sfxLog?.push(name)
  }
  if (setting.stumm || setting.laut <= 0) return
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

function play(c: AudioContext, name: Sound | 'schlag', delay: number) {
  if (!master || voices >= VOICES) return
  voices++
  let free = false
  const release = () => {
    if (free) return
    free = true
    voices--
  }
  try {
    const buffer = files.get(name) ?? (name.startsWith('schlag_') ? files.get('schlag') : undefined)
    const volumeKey = name.startsWith('schlag_') && !files.has(name) && files.has('schlag') ? 'schlag' : name
    const bus = c.createGain()
    bus.gain.setValueAtTime(setting.einzel[volumeKey] ?? 1, c.currentTime)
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
    SOUNDS[name === 'schlag' ? 'schlag_schwert' : name]?.(c, c.currentTime + 0.01 + delay)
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
