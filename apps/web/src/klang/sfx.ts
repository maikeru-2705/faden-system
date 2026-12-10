/**
 * Klangeffekte (E-91, E-92): eigene Dateien aus `daten/klaenge/` haben Vorrang (Dateiname = Klangname,
 * Varianten mit -2, -3 …); was fehlt, wird synthetisch über die Web Audio API erzeugt (mit Hall).
 * Lautstärke und „aus“ stellt jeder für sich ein (im Browser gespeichert).
 */
import { useEffect, useState } from 'react'
import type { WeaponType } from '@faden/rules'
import { audioContext, resumeAudio } from './audioContext.ts'

export type Klang =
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

export const KLANG_NAMEN: Klang[] = [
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
export const KLANG_AUSWAHL = ['schlag', ...KLANG_NAMEN] as const
type KlangEinstellung = (typeof KLANG_AUSWAHL)[number]

const SCHLUESSEL = 'faden_sfx'
interface Einstellung {
  laut: number
  stumm: boolean
  einzel: Partial<Record<KlangEinstellung, number>>
}

function lies(): Einstellung {
  try {
    const v = JSON.parse(localStorage.getItem(SCHLUESSEL) ?? 'null') as Partial<Einstellung> | null
    const einzel: Einstellung['einzel'] = {}
    for (const name of KLANG_AUSWAHL) {
      const wert = v?.einzel?.[name]
      if (typeof wert === 'number' && Number.isFinite(wert)) einzel[name] = Math.max(0, Math.min(1, wert))
    }
    return {
      laut: typeof v?.laut === 'number' ? Math.max(0, Math.min(1, v.laut)) : 0.5,
      stumm: !!v?.stumm,
      einzel,
    }
  } catch {
    return { laut: 0.5, stumm: false, einzel: {} }
  }
}

let einstellung = lies()
const hoerer = new Set<(e: Einstellung) => void>()
let ctx: AudioContext | null = null
let master: GainNode | null = null
/** Zielbus für die gerade erzeugte synthetische Klangsequenz. */
let synth: GainNode | null = null
let hall: ConvolverNode | null = null
let sequenzEnde = 0
let rauschen: AudioBuffer | null = null
/** Eigene Dateien: Klangname → Rohdaten (vor dem Dekodieren) bzw. dekodierte Puffer. */
const roh = new Map<string, ArrayBuffer[]>()
const dateien = new Map<string, AudioBuffer[]>()

function kontext(): AudioContext | null {
  if (!ctx) {
    ctx = audioContext()
    if (!ctx) return null
    master = ctx.createGain()
    master.gain.value = einstellung.stumm ? 0 : einstellung.laut
    master.connect(ctx.destination)
    // 1 s weißes Rauschen für Wischer, Einschläge, Feuer
    rauschen = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = rauschen.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    // Hall: 2,4 s abklingendes Stereo-Rauschen als Raumantwort – macht die Synthese „größer“
    const laenge = Math.round(ctx.sampleRate * 2.4)
    const ir = ctx.createBuffer(2, laenge, ctx.sampleRate)
    for (let k = 0; k < 2; k++) {
      const c = ir.getChannelData(k)
      for (let i = 0; i < laenge; i++) c[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / laenge, 3.2)
    }
    hall = ctx.createConvolver()
    hall.buffer = ir
    const hallAnteil = ctx.createGain()
    hallAnteil.gain.value = 0.32
    hall.connect(hallAnteil).connect(master)
    dekodieren()
  }
  return ctx
}

function dekodieren() {
  if (!ctx) return
  for (const [name, puffer] of roh) {
    roh.delete(name)
    for (const p of puffer)
      ctx
        .decodeAudioData(p)
        .then((b) => dateien.set(name, [...(dateien.get(name) ?? []), b]))
        .catch(() => console.warn(`Klang „${name}“ ließ sich nicht dekodieren.`))
  }
}

/**
 * Eigene Klangdateien vom Server holen; Änderungen kommen live über die Spielverbindung.
 * Only a load that finished counts as done (a failed one is retried next time), and a newer load
 * (files changed meanwhile) wins over an older one still in flight.
 */
let geladen = false
let ladung = 0
export async function ladeKlaenge(erneuern = false) {
  if (geladen && !erneuern) return
  const meine = ++ladung
  try {
    const liste = (await (await fetch('/api/klaenge')).json()) as Array<{ datei: string; klang: string; v: number }>
    const neu = new Map<string, ArrayBuffer[]>()
    await Promise.all(
      liste.map(async (k) => {
        const r = await fetch(`/api/klaenge/${encodeURIComponent(k.datei)}?v=${k.v}`)
        if (!r.ok) return
        neu.set(k.klang, [...(neu.get(k.klang) ?? []), await r.arrayBuffer()])
      }),
    )
    if (meine !== ladung) return
    dateien.clear()
    roh.clear()
    for (const [k, v] of neu) roh.set(k, v)
    geladen = true
    dekodieren()
  } catch {
    /* ohne eigene Dateien klingt es synthetisch; beim nächsten Mal neuer Versuch */
  }
}

/** Welche Klänge kommen aus Dateien? (für die Anzeige im Nutzermenü) */
export const eigeneKlaenge = () => [...dateien.keys()]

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
  sequenzEnde = Math.max(sequenzEnde, start + o.dauer + 0.05)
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
  knoten.connect(g).connect(synth!)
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
  sequenzEnde = Math.max(sequenzEnde, start + o.dauer + 0.05)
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
  src.connect(fi).connect(g).connect(synth!)
  src.start(start, Math.random() * 0.4)
  src.stop(start + o.dauer + 0.05)
}

const arpeggio = (c: AudioContext, t: number, freqs: number[], abstand: number, dauer: number, typ: OscillatorType = 'triangle', laut = 0.18) =>
  freqs.forEach((f, i) => ton(c, t, { typ, f, start: i * abstand, dauer, laut, angriff: 0.01 }))

const KLAENGE: Record<Klang, (c: AudioContext, t: number) => void> = {
  kampf_start: (c, t) => {
    // Paukenschlag, anschwellendes Becken, tiefer Blechakkord
    ton(c, t, { f: 90, bis: 38, dauer: 0.9, laut: 0.8 })
    geraeusch(c, t, { filter: 'lowpass', f: 300, dauer: 0.5, laut: 0.4, angriff: 0.003 })
    geraeusch(c, t, { filter: 'highpass', f: 3000, bis: 6000, q: 0.5, dauer: 0.7, laut: 0.12, angriff: 0.35 })
    for (const [f, l] of [
      [73.4, 0.12],
      [110, 0.1],
      [146.8, 0.08],
      [220, 0.05],
    ] as const)
      ton(c, t, { typ: 'sawtooth', f, start: 0.08, dauer: 1.1, laut: l, angriff: 0.12, filter: { typ: 'lowpass', f: 900, q: 1.5 } })
  },
  zielansage: (c, t) => {
    arpeggio(c, t, [392, 523, 659, 784], 0.09, 0.32, 'triangle', 0.14)
    for (const f of [523, 659, 784]) ton(c, t, { typ: 'triangle', f, start: 0.42, dauer: 0.8, laut: 0.1 })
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
    ton(c, t, { f: 120, bis: 40, dauer: 0.32, laut: 0.75 })
    geraeusch(c, t, { filter: 'lowpass', f: 2200, bis: 400, dauer: 0.16, laut: 0.55, angriff: 0.002 })
    geraeusch(c, t, { filter: 'bandpass', f: 900, q: 2, dauer: 0.08, laut: 0.25, angriff: 0.001 })
  },
  krit: (c, t) => {
    // Erst ein Zischen, dann Einschlag mit Nachhall und hellem Klirren
    geraeusch(c, t - 0.0, { filter: 'highpass', f: 1500, bis: 7000, dauer: 0.12, laut: 0.2, angriff: 0.08 })
    ton(c, t, { f: 150, bis: 30, start: 0.08, dauer: 0.8, laut: 0.9 })
    geraeusch(c, t, { filter: 'lowpass', f: 4000, bis: 300, start: 0.08, dauer: 0.4, laut: 0.65, angriff: 0.002 })
    ton(c, t, { typ: 'square', f: 1250, start: 0.08, dauer: 0.6, laut: 0.06, filter: { typ: 'bandpass', f: 1250, q: 10 } })
    ton(c, t, { typ: 'square', f: 1873, start: 0.08, dauer: 0.5, laut: 0.045, filter: { typ: 'bandpass', f: 1873, q: 10 } })
  },
  krit_ansage: (c, t) => {
    // Aufziehendes Rauschen, dann ein heller Akkord-Stich
    geraeusch(c, t, { filter: 'bandpass', f: 400, bis: 5000, q: 1.2, dauer: 0.45, laut: 0.3, angriff: 0.35 })
    for (const f of [523, 659, 784, 1047]) ton(c, t, { typ: 'sawtooth', f, start: 0.4, dauer: 0.35, laut: 0.06, filter: { typ: 'lowpass', f: 3000 } })
    ton(c, t, { f: 110, bis: 55, start: 0.4, dauer: 0.4, laut: 0.5 })
  },
  krit_aufladen: (c, t) => {
    // Anschwellendes Surren, darüber ein heller Glanz-„Ting“
    geraeusch(c, t, { filter: 'bandpass', f: 700, bis: 6500, q: 3, dauer: 0.42, laut: 0.2, angriff: 0.32 })
    ton(c, t, { typ: 'sawtooth', f: 110, bis: 330, dauer: 0.45, laut: 0.09, angriff: 0.3, filter: { typ: 'lowpass', f: 1200 } })
    ton(c, t, { f: 2637, start: 0.28, dauer: 0.55, laut: 0.12 })
    ton(c, t, { f: 3951, start: 0.28, dauer: 0.4, laut: 0.06 })
  },
  verfehlt: (c, t) => geraeusch(c, t, { filter: 'highpass', f: 2500, bis: 6000, dauer: 0.16, laut: 0.12, angriff: 0.05 }),
  faellt: (c, t) => {
    ton(c, t, { typ: 'sawtooth', f: 220, bis: 55, dauer: 1.1, laut: 0.12, filter: { typ: 'lowpass', f: 800 } })
    ton(c, t, { f: 70, bis: 35, start: 0.3, dauer: 0.7, laut: 0.6 })
    geraeusch(c, t, { filter: 'lowpass', f: 400, start: 0.3, dauer: 0.6, laut: 0.35 })
  },
  phase_spieler: (c, t) => {
    // Blechfanfare: Quinte, dann Dur-Akkord über Pauke
    ton(c, t, { f: 98, bis: 45, dauer: 0.7, laut: 0.6 })
    const blech = (f: number, start: number, dauer: number, l: number) =>
      ton(c, t, { typ: 'sawtooth', f, start, dauer, laut: l, angriff: 0.04, filter: { typ: 'lowpass', f: 1600, q: 1.2 } })
    blech(196, 0, 0.22, 0.12)
    blech(294, 0.14, 0.22, 0.12)
    for (const f of [196, 247, 294, 392]) blech(f, 0.3, 1.1, 0.07)
  },
  phase_gegner: (c, t) => {
    // Zwei dumpfe Paukenschläge, darunter ein bedrohlicher Tritonus
    ton(c, t, { f: 80, bis: 35, dauer: 0.8, laut: 0.8 })
    ton(c, t, { f: 80, bis: 35, start: 0.32, dauer: 0.9, laut: 0.8 })
    for (const [f, l] of [
      [55, 0.14],
      [77.8, 0.11],
      [110, 0.07],
    ] as const)
      ton(c, t, { typ: 'sawtooth', f, start: 0.05, dauer: 1.6, laut: l, angriff: 0.4, filter: { typ: 'lowpass', f: 600, q: 2 } })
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
  // Niederlage (E-138): fallende Moll-Linie, tief und gedämpft
  niederlage: (c, t) => {
    arpeggio(c, t, [392, 311, 262], 0.28, 0.6, 'triangle', 0.14)
    ton(c, t + 0.84, { typ: 'sawtooth', f: 131, bis: 98, dauer: 1.6, laut: 0.1, angriff: 0.08, filter: { typ: 'lowpass', f: 500 } })
    ton(c, t + 0.84, { f: 196, bis: 147, dauer: 1.6, laut: 0.07 })
  },
}

/** At most this many sounds at once; more would only be noise (and cost CPU on phones). */
const STIMMEN = 12
/** The same sound again within this time is swallowed (e.g. one step sound per tile of a fast move). */
const SPERRE_MS = 40
/** A sound that has to wait for the audio to unlock is only worth playing if it is not late. */
const HOECHSTENS_SPAET_MS = 250
let stimmen = 0
const zuletztGespielt = new Map<string, number>()

/** Spielt einen Klang (still, wenn aus oder noch keine Geste erlaubt hat). */
export function sfx(name: Klang | 'schlag', verzoegerung = 0) {
  if (import.meta.env.DEV) {
    const w = window as unknown as { __sfxLog?: string[] }
    w.__sfxLog?.push(name)
  }
  if (einstellung.stumm || einstellung.laut <= 0) return
  const jetzt = performance.now()
  if (jetzt - (zuletztGespielt.get(name) ?? -Infinity) < SPERRE_MS) return
  zuletztGespielt.set(name, jetzt)
  const c = kontext()
  if (!c || !master) return
  if (c.state === 'running') return spielen(c, name, verzoegerung)
  // First sound after a reload or after iOS suspended the audio: wait for it to resume instead of dropping it
  void resumeAudio(HOECHSTENS_SPAET_MS).then((laeuft) => {
    if (laeuft) spielen(c, name, verzoegerung)
  })
}

function spielen(c: AudioContext, name: Klang | 'schlag', verzoegerung: number) {
  if (!master || stimmen >= STIMMEN) return
  stimmen++
  let frei = false
  const freigeben = () => {
    if (frei) return
    frei = true
    stimmen--
  }
  try {
    const puffer = dateien.get(name) ?? (name.startsWith('schlag_') ? dateien.get('schlag') : undefined)
    const lautKey = name.startsWith('schlag_') && !dateien.has(name) && dateien.has('schlag') ? 'schlag' : name
    const bus = c.createGain()
    bus.gain.setValueAtTime(einstellung.einzel[lautKey] ?? 1, c.currentTime)
    bus.connect(master)
    if (hall) bus.connect(hall)
    synth = bus
    if (puffer?.length) {
      const src = c.createBufferSource()
      src.buffer = puffer[Math.floor(Math.random() * puffer.length)]!
      src.connect(bus)
      src.onended = () => {
        bus.disconnect()
        freigeben()
      }
      src.start(c.currentTime + 0.01 + verzoegerung)
      return
    }
    sequenzEnde = c.currentTime
    KLAENGE[name === 'schlag' ? 'schlag_schwert' : name]?.(c, c.currentTime + 0.01 + verzoegerung)
    const timer = Math.max(100, (sequenzEnde - c.currentTime + 0.1) * 1000)
    window.setTimeout(() => {
      bus.disconnect()
      freigeben()
    }, timer)
  } catch {
    /* Klang ist Beiwerk */
    freigeben()
  }
}
