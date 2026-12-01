/**
 * Klangeffekte (E-91): alles synthetisch über die Web Audio API, keine Tondateien.
 * Lautstärke und „aus“ stellt jeder für sich ein (im Browser gespeichert).
 */
import { useEffect, useState } from 'react'
import type { WeaponType } from '@faden/rules'

export type Klang =
  | 'kampf_start'
  | `schlag_${WeaponType}`
  | 'treffer'
  | 'krit'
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

const SCHLUESSEL = 'faden_sfx'
interface Einstellung {
  laut: number
  stumm: boolean
}

function lies(): Einstellung {
  try {
    const v = JSON.parse(localStorage.getItem(SCHLUESSEL) ?? 'null') as Partial<Einstellung> | null
    return { laut: typeof v?.laut === 'number' ? v.laut : 0.5, stumm: !!v?.stumm }
  } catch {
    return { laut: 0.5, stumm: false }
  }
}

let einstellung = lies()
const hoerer = new Set<(e: Einstellung) => void>()
let ctx: AudioContext | null = null
let master: GainNode | null = null
let rauschen: AudioBuffer | null = null

function kontext(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.gain.value = einstellung.stumm ? 0 : einstellung.laut
    master.connect(ctx.destination)
    // 1 s weißes Rauschen für Wischer, Einschläge, Feuer
    rauschen = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = rauschen.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

// Browser erlauben Ton erst nach einer Geste: beim ersten Klick/Tastendruck freischalten
if (typeof window !== 'undefined') {
  const frei = () => {
    kontext()
    window.removeEventListener('pointerdown', frei)
    window.removeEventListener('keydown', frei)
  }
  window.addEventListener('pointerdown', frei)
  window.addEventListener('keydown', frei)
}

export function sfxEinstellung(): Einstellung {
  return einstellung
}
export function setzeSfx(e: Partial<Einstellung>) {
  einstellung = { ...einstellung, ...e }
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify(einstellung))
  } catch {
    /* privat: dann eben nur für diese Sitzung */
  }
  if (master && ctx) master.gain.setTargetAtTime(einstellung.stumm ? 0 : einstellung.laut, ctx.currentTime, 0.02)
  hoerer.forEach((h) => h(einstellung))
}
export function useSfxEinstellung() {
  const [e, setE] = useState(einstellung)
  useEffect(() => {
    hoerer.add(setE)
    return () => void hoerer.delete(setE)
  }, [])
  return e
}

// ── Bausteine ────────────────────────────────────────────────────────────────

interface Ton {
  typ?: OscillatorType
  f: number
  bis?: number
  start?: number
  dauer: number
  laut?: number
  angriff?: number
  filter?: { typ: BiquadFilterType; f: number; q?: number }
}
function ton(c: AudioContext, t0: number, o: Ton) {
  const start = t0 + (o.start ?? 0)
  const osc = c.createOscillator()
  osc.type = o.typ ?? 'sine'
  osc.frequency.setValueAtTime(o.f, start)
  if (o.bis) osc.frequency.exponentialRampToValueAtTime(o.bis, start + o.dauer)
  const g = c.createGain()
  const a = o.angriff ?? 0.005
  g.gain.setValueAtTime(0.0001, start)
  g.gain.exponentialRampToValueAtTime(o.laut ?? 0.3, start + a)
  g.gain.exponentialRampToValueAtTime(0.0001, start + o.dauer)
  let knoten: AudioNode = osc
  if (o.filter) {
    const fi = c.createBiquadFilter()
    fi.type = o.filter.typ
    fi.frequency.value = o.filter.f
    fi.Q.value = o.filter.q ?? 1
    osc.connect(fi)
    knoten = fi
  }
  knoten.connect(g).connect(master!)
  osc.start(start)
  osc.stop(start + o.dauer + 0.05)
}

interface Rauschen {
  start?: number
  dauer: number
  laut?: number
  angriff?: number
  filter: BiquadFilterType
  f: number
  bis?: number
  q?: number
}
function geraeusch(c: AudioContext, t0: number, o: Rauschen) {
  const start = t0 + (o.start ?? 0)
  const src = c.createBufferSource()
  src.buffer = rauschen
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
  src.connect(fi).connect(g).connect(master!)
  src.start(start, Math.random() * 0.4)
  src.stop(start + o.dauer + 0.05)
}

const arpeggio = (c: AudioContext, t: number, freqs: number[], abstand: number, dauer: number, typ: OscillatorType = 'triangle', laut = 0.18) =>
  freqs.forEach((f, i) => ton(c, t, { typ, f, start: i * abstand, dauer, laut, angriff: 0.01 }))

const KLAENGE: Record<Klang, (c: AudioContext, t: number) => void> = {
  kampf_start: (c, t) => {
    ton(c, t, { f: 140, bis: 45, dauer: 0.35, laut: 0.6 })
    geraeusch(c, t, { filter: 'bandpass', f: 300, bis: 2400, q: 0.8, dauer: 0.45, laut: 0.25, angriff: 0.2 })
    ton(c, t, { typ: 'sawtooth', f: 196, start: 0.12, dauer: 0.5, laut: 0.08, filter: { typ: 'lowpass', f: 1200 } })
    ton(c, t, { typ: 'sawtooth', f: 294, start: 0.12, dauer: 0.5, laut: 0.06, filter: { typ: 'lowpass', f: 1200 } })
  },
  schlag_schwert: (c, t) => geraeusch(c, t, { filter: 'bandpass', f: 3200, bis: 700, q: 2, dauer: 0.18, laut: 0.35 }),
  schlag_lanze: (c, t) => geraeusch(c, t, { filter: 'highpass', f: 1500, bis: 4000, q: 0.7, dauer: 0.22, laut: 0.3, angriff: 0.08 }),
  schlag_axt: (c, t) => {
    geraeusch(c, t, { filter: 'bandpass', f: 1400, bis: 280, q: 1.5, dauer: 0.28, laut: 0.4, angriff: 0.06 })
    ton(c, t, { f: 90, bis: 60, start: 0.1, dauer: 0.2, laut: 0.25 })
  },
  schlag_bogen: (c, t) => {
    ton(c, t, { typ: 'sawtooth', f: 240, bis: 180, dauer: 0.16, laut: 0.18, filter: { typ: 'lowpass', f: 1800 } })
    ton(c, t, { f: 2600, bis: 1600, start: 0.04, dauer: 0.26, laut: 0.06 })
  },
  schlag_faust: (c, t) => geraeusch(c, t, { filter: 'lowpass', f: 1600, bis: 500, dauer: 0.14, laut: 0.3 }),
  schlag_wunschmagie: (c, t) => {
    arpeggio(c, t, [1047, 1319, 1568, 2093], 0.05, 0.4, 'sine', 0.1)
    geraeusch(c, t, { filter: 'highpass', f: 5000, dauer: 0.4, laut: 0.06, angriff: 0.15 })
  },
  schlag_willensmagie: (c, t) => {
    geraeusch(c, t, { filter: 'lowpass', f: 400, bis: 2500, dauer: 0.45, laut: 0.4, angriff: 0.12 })
    ton(c, t, { typ: 'sawtooth', f: 80, bis: 55, dauer: 0.45, laut: 0.12, filter: { typ: 'lowpass', f: 400 } })
  },
  schlag_stab: (c, t) => arpeggio(c, t, [880, 1320], 0.06, 0.35, 'sine', 0.12),
  treffer: (c, t) => {
    ton(c, t, { f: 170, bis: 55, dauer: 0.18, laut: 0.55 })
    geraeusch(c, t, { filter: 'lowpass', f: 1800, dauer: 0.09, laut: 0.4, angriff: 0.002 })
  },
  krit: (c, t) => {
    ton(c, t, { f: 200, bis: 40, dauer: 0.35, laut: 0.7 })
    geraeusch(c, t, { filter: 'lowpass', f: 3000, dauer: 0.15, laut: 0.5, angriff: 0.002 })
    ton(c, t, { typ: 'square', f: 1250, dauer: 0.35, laut: 0.07, filter: { typ: 'bandpass', f: 1250, q: 8 } })
    ton(c, t, { typ: 'square', f: 1870, dauer: 0.3, laut: 0.05, filter: { typ: 'bandpass', f: 1870, q: 8 } })
  },
  verfehlt: (c, t) => geraeusch(c, t, { filter: 'highpass', f: 2500, bis: 6000, dauer: 0.16, laut: 0.12, angriff: 0.05 }),
  faellt: (c, t) => {
    ton(c, t, { typ: 'triangle', f: 440, bis: 110, dauer: 0.7, laut: 0.2 })
    geraeusch(c, t, { filter: 'lowpass', f: 500, start: 0.25, dauer: 0.4, laut: 0.25 })
  },
  phase_spieler: (c, t) => {
    arpeggio(c, t, [523, 784, 1047], 0.09, 0.6, 'triangle', 0.16)
    ton(c, t, { typ: 'sawtooth', f: 262, start: 0.18, dauer: 0.6, laut: 0.05, filter: { typ: 'lowpass', f: 1500 }, angriff: 0.05 })
  },
  phase_gegner: (c, t) => {
    ton(c, t, { f: 110, bis: 50, dauer: 0.4, laut: 0.5 })
    ton(c, t, { typ: 'sawtooth', f: 110, start: 0.05, dauer: 0.9, laut: 0.1, angriff: 0.25, filter: { typ: 'lowpass', f: 700 } })
    ton(c, t, { typ: 'sawtooth', f: 155.6, start: 0.05, dauer: 0.9, laut: 0.08, angriff: 0.25, filter: { typ: 'lowpass', f: 700 } })
  },
  menue: (c, t) => ton(c, t, { f: 660, bis: 990, dauer: 0.08, laut: 0.12 }),
  waehlen: (c, t) => ton(c, t, { typ: 'triangle', f: 1047, dauer: 0.07, laut: 0.12 }),
  zurueck: (c, t) => ton(c, t, { f: 700, bis: 440, dauer: 0.08, laut: 0.1 }),
  schritt: (c, t) => {
    geraeusch(c, t, { filter: 'lowpass', f: 700, dauer: 0.05, laut: 0.12, angriff: 0.002 })
    geraeusch(c, t, { filter: 'lowpass', f: 600, start: 0.13, dauer: 0.05, laut: 0.1, angriff: 0.002 })
  },
  heilen: (c, t) => arpeggio(c, t, [659, 880, 1319, 1760], 0.07, 0.5, 'sine', 0.11),
  tuer: (c, t) => {
    ton(c, t, { typ: 'sawtooth', f: 85, bis: 140, dauer: 0.4, laut: 0.08, filter: { typ: 'bandpass', f: 600, q: 4 }, angriff: 0.1 })
    ton(c, t, { f: 120, bis: 60, start: 0.38, dauer: 0.15, laut: 0.35 })
  },
  verstaerkung: (c, t) => {
    ton(c, t, { typ: 'sawtooth', f: 98, dauer: 0.9, laut: 0.12, angriff: 0.3, filter: { typ: 'lowpass', f: 600 } })
    ton(c, t, { typ: 'sawtooth', f: 147, start: 0.15, dauer: 0.8, laut: 0.08, angriff: 0.3, filter: { typ: 'lowpass', f: 600 } })
  },
  hinweis: (c, t) => ton(c, t, { f: 1175, dauer: 0.3, laut: 0.08 }),
  aufstieg: (c, t) => arpeggio(c, t, [523, 659, 784, 1047, 1319], 0.07, 0.45, 'triangle', 0.14),
  sieg: (c, t) => {
    arpeggio(c, t, [523, 659, 784], 0.12, 0.35, 'triangle', 0.16)
    arpeggio(c, t + 0.4, [1047, 1319, 1568], 0, 1.1, 'triangle', 0.12)
  },
}

/** Spielt einen Klang (still, wenn aus oder noch keine Geste erlaubt hat). */
export function sfx(name: Klang, verzoegerung = 0) {
  const w = window as unknown as { __sfxLog?: string[] }
  w.__sfxLog?.push(name)
  if (einstellung.stumm || einstellung.laut <= 0) return
  const c = kontext()
  if (!c || c.state !== 'running' || !master) return
  try {
    KLAENGE[name]?.(c, c.currentTime + 0.01 + verzoegerung)
  } catch {
    /* Klang ist Beiwerk */
  }
}
