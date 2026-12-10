/**
 * Wiedergabe im Browser (E-77): ein <audio>, das dem Serverzustand folgt.
 * Titelwechsel blendet über. Lautstärke und Stumm speichert jeder Browser für sich.
 *
 * Volume: iOS ignores `audio.volume`, so once the shared audio context runs, the element is routed through
 * gain nodes (fade → quiet → user volume) and all fades run on the audio clock. Until then (no gesture yet)
 * `audio.volume` is used, which works everywhere except iOS – and iOS does not play before a gesture anyway.
 *
 * Sync: position = (server time − start) / 1000. Small drift is corrected by playing slightly faster or slower
 * (inaudible), large drift (tab was in the background, network stall) by jumping.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { musikPosition } from '@faden/game'
import type { MusikDaten } from '../verbindung.ts'
import { audioContext, audioRunning, onAudioRunning } from '../klang/audioContext.ts'

const UEBERBLENDEN_MS = 1500
const RUHE_MS = 700
/** Drift (s) below which nothing is done. */
const GLEICH = 0.05
/** Drift (s) up to which the playback rate is nudged; beyond it, jump. */
const SPRUNG_AB = 1.5
/** Largest rate change for nudging (±4 % is not audible as a pitch or tempo change with preservesPitch). */
const HOECHSTE_RATE = 0.04
const NACHZIEH_MS = 1000

/**
 * Musik im Browser kurz verstummen lassen (E-140), z. B. während der Sieg-Einblendung: Die Musik läuft auf dem
 * Server weiter (alle bleiben im Takt), hier wird sie nur ausgeblendet und später wieder eingeblendet.
 */
const ruheHoerer = new Set<(an: boolean) => void>()
let ruhe = false
export function musikRuhe(an: boolean) {
  if (ruhe === an) return
  ruhe = an
  for (const h of ruheHoerer) h(an)
}

function lies<T>(schluessel: string, standard: T): T {
  try {
    const v = localStorage.getItem(schluessel)
    return v === null ? standard : (JSON.parse(v) as T)
  } catch {
    return standard
  }
}
function schreib(schluessel: string, wert: unknown) {
  try {
    localStorage.setItem(schluessel, JSON.stringify(wert))
  } catch {
    /* privates Fenster o. Ä. – dann eben nicht merken */
  }
}

/** A value moving linearly from `von` to `nach`, timed by performance.now(). */
interface Rampe {
  von: number
  nach: number
  t0: number
  ms: number
}
const fest = (v: number): Rampe => ({ von: v, nach: v, t0: 0, ms: 0 })
const wertBei = (r: Rampe, jetzt: number) => (r.ms <= 0 || jetzt >= r.t0 + r.ms ? r.nach : r.von + ((r.nach - r.von) * (jetzt - r.t0)) / r.ms)

/**
 * The volume chain of the music element: fade (track changes), quiet (E-140) and the user's setting.
 * Works with gain nodes once audio runs, with `audio.volume` before that.
 */
export class Lautstaerke {
  private blende = fest(1)
  private still = fest(ruhe ? 0 : 1)
  private nutzer = 1
  private knoten: { blende: GainNode; still: GainNode; nutzer: GainNode } | null = null
  private ticker: ReturnType<typeof setInterval> | undefined

  constructor(private readonly audio: HTMLAudioElement) {}

  /** Route the element through Web Audio (once; cannot be undone for this element). */
  verbinden(ctx: AudioContext) {
    if (this.knoten) return
    try {
      const quelle = ctx.createMediaElementSource(this.audio)
      const blende = ctx.createGain()
      const still = ctx.createGain()
      const nutzer = ctx.createGain()
      quelle.connect(blende).connect(still).connect(nutzer).connect(ctx.destination)
      this.knoten = { blende, still, nutzer }
      this.audio.volume = 1
      clearInterval(this.ticker)
      this.anwenden()
    } catch {
      /* already routed or not allowed: stay with audio.volume */
    }
  }

  blenden(nach: number, ms: number) {
    this.blende = this.rampe(this.blende, nach, ms)
    this.anwenden()
  }
  stillen(nach: number, ms: number) {
    this.still = this.rampe(this.still, nach, ms)
    this.anwenden()
  }
  setNutzer(v: number) {
    this.nutzer = v
    this.anwenden()
  }
  /** Current fade value (0 = silent from a fade). */
  get blendeJetzt() {
    return wertBei(this.blende, performance.now())
  }
  beenden() {
    clearInterval(this.ticker)
  }

  private rampe(alt: Rampe, nach: number, ms: number): Rampe {
    const jetzt = performance.now()
    return { von: wertBei(alt, jetzt), nach, t0: jetzt, ms }
  }

  private anwenden() {
    const k = this.knoten
    if (k) {
      const ctx = k.blende.context
      const t = ctx.currentTime
      const jetzt = performance.now()
      for (const [gain, r] of [
        [k.blende.gain, this.blende],
        [k.still.gain, this.still],
      ] as const) {
        gain.cancelScheduledValues(t)
        gain.setValueAtTime(wertBei(r, jetzt), t)
        const rest = Math.max(0, r.t0 + r.ms - jetzt) / 1000
        if (rest > 0) gain.linearRampToValueAtTime(r.nach, t + rest)
      }
      k.nutzer.gain.setTargetAtTime(this.nutzer, t, 0.02)
      return
    }
    // Fallback: step audio.volume while a ramp is running
    const schritt = () => {
      const jetzt = performance.now()
      const v = this.nutzer * wertBei(this.blende, jetzt) * wertBei(this.still, jetzt)
      this.audio.volume = Math.max(0, Math.min(1, v))
      const fertig = jetzt >= this.blende.t0 + this.blende.ms && jetzt >= this.still.t0 + this.still.ms
      if (fertig) clearInterval(this.ticker)
    }
    clearInterval(this.ticker)
    schritt()
    this.ticker = setInterval(schritt, 40)
  }
}

export function useMusikWiedergabe(musik: MusikDaten | null, uhrVersatz: number) {
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null)
  const laut = useRef<Lautstaerke | null>(null)
  const [lautstaerke, setLautstaerkeRoh] = useState(() => lies('faden_lautstaerke', 0.6))
  const [stumm, setStummRoh] = useState(() => lies('faden_stumm', false))
  const [blockiert, setBlockiert] = useState(false)
  /** Pending "after the fade" work (pause, switch track); a newer decision cancels it. */
  const nachBlende = useRef<ReturnType<typeof setTimeout>>()

  // The element lives as long as the component (created here, not during render: StrictMode-safe)
  useEffect(() => {
    if (typeof Audio === 'undefined') return
    const a = new Audio()
    a.preload = 'auto'
    // Unsichtbar ins Dokument hängen: hilft beim Nachsehen (DevTools) und in Tests
    a.id = 'faden-musik'
    a.hidden = true
    document.body.appendChild(a)
    const l = new Lautstaerke(a)
    laut.current = l
    const routen = () => {
      const ctx = audioContext()
      if (ctx && audioRunning()) l.verbinden(ctx)
    }
    routen()
    const abmelden = onAudioRunning(routen)
    setAudio(a)
    return () => {
      abmelden()
      clearTimeout(nachBlende.current)
      l.beenden()
      a.pause()
      a.removeAttribute('src')
      a.load()
      a.remove()
      laut.current = null
      setAudio(null)
    }
  }, [])

  useEffect(() => {
    laut.current?.setNutzer(stumm ? 0 : lautstaerke)
    schreib('faden_lautstaerke', lautstaerke)
    schreib('faden_stumm', stumm)
  }, [lautstaerke, stumm, audio])

  useEffect(() => {
    const h = (an: boolean) => laut.current?.stillen(an ? 0 : 1, RUHE_MS)
    ruheHoerer.add(h)
    return () => void ruheHoerer.delete(h)
  }, [])

  /** Fade, then (if still current) do something. */
  const blenden = useCallback((nach: 0 | 1, ms: number, danach?: () => void) => {
    clearTimeout(nachBlende.current)
    laut.current?.blenden(nach, ms)
    if (danach) nachBlende.current = setTimeout(danach, ms)
  }, [])

  const abspielen = useCallback(() => {
    if (!audio) return
    audio
      .play()
      .then(() => setBlockiert(false))
      .catch((e: Error) => {
        // Browser spielen Ton erst nach einem Klick auf der Seite
        if (e.name === 'NotAllowedError') setBlockiert(true)
      })
  }, [audio])

  const zustand = musik?.zustand
  const titel = zustand?.titel ? musik?.titel.find((t) => t.id === zustand.titel) : undefined
  const soll = useCallback(() => (zustand ? musikPosition(zustand, Date.now() + uhrVersatz) : 0), [zustand, uhrVersatz])

  // Dem Serverzustand folgen
  useEffect(() => {
    const a = audio
    if (!a) return
    // Listeners of an earlier decision (e.g. metadata of the previous track) must not act any more
    const abbruch = new AbortController()
    const fertig = () => abbruch.abort()
    if (!zustand || !titel) {
      if (a.dataset.titel) {
        blenden(0, 800, () => {
          a.pause()
          a.removeAttribute('src')
          a.load()
          a.dataset.titel = ''
        })
      }
      return fertig
    }
    const laeuft = zustand.start !== null
    const anStelle = () => {
      try {
        a.currentTime = titel.dauer > 0 ? Math.min(soll(), titel.dauer) : soll()
      } catch {
        /* noch nicht ladebereit */
      }
      if (laeuft) {
        abspielen()
        blenden(1, UEBERBLENDEN_MS)
      } else a.pause()
    }
    if (a.dataset.titel !== titel.id) {
      const wechseln = () => {
        if (abbruch.signal.aborted) return
        a.playbackRate = 1
        a.src = `/api/musik/${titel.id}`
        a.dataset.titel = titel.id
        laut.current?.blenden(0, 0)
        if (a.readyState >= 1) anStelle()
        else a.addEventListener('loadedmetadata', anStelle, { once: true, signal: abbruch.signal })
      }
      if (!a.paused && a.dataset.titel) blenden(0, UEBERBLENDEN_MS, wechseln)
      else wechseln()
      return fertig
    }
    if (!laeuft) {
      blenden(0, 300, () => a.pause())
      try {
        a.currentTime = zustand.position
      } catch {
        /* egal */
      }
      return fertig
    }
    if (Math.abs(a.currentTime - soll()) > SPRUNG_AB) a.currentTime = soll()
    if (a.paused) {
      abspielen()
      blenden(1, 600)
    } else if ((laut.current?.blendeJetzt ?? 1) < 1) blenden(1, 600)
    return fertig
  }, [audio, zustand, titel, soll, abspielen, blenden])

  // Nachziehen gegen Drift: sanft über die Abspielrate, bei großem Abstand per Sprung
  useEffect(() => {
    const a = audio
    if (!a || !zustand || zustand.start === null || !titel) return
    const nachziehen = () => {
      if (a.paused || a.dataset.titel !== titel.id || a.readyState < 2) return
      const ziel = soll()
      if (titel.dauer > 0 && ziel > titel.dauer) return // der Server schaltet gleich weiter
      const abstand = ziel - a.currentTime // > 0: we are behind
      if (Math.abs(abstand) > SPRUNG_AB) {
        a.playbackRate = 1
        a.currentTime = ziel
      } else if (Math.abs(abstand) > GLEICH) {
        a.playbackRate = 1 + Math.max(-HOECHSTE_RATE, Math.min(HOECHSTE_RATE, abstand * 0.1))
      } else if (a.playbackRate !== 1) a.playbackRate = 1
    }
    const t = setInterval(nachziehen, NACHZIEH_MS)
    // Back from the background: timers were throttled there, so check at once
    const sichtbar = () => {
      if (document.visibilityState === 'visible') nachziehen()
    }
    document.addEventListener('visibilitychange', sichtbar)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', sichtbar)
      a.playbackRate = 1
    }
  }, [audio, zustand, titel, soll])

  return {
    titel,
    laeuft: !!zustand && zustand.start !== null && !!titel,
    blockiert,
    /** „Ton an“: braucht einen Klick, danach darf der Browser abspielen. */
    tonAn: abspielen,
    lautstaerke,
    setLautstaerke: (v: number) => setLautstaerkeRoh(Math.max(0, Math.min(1, v))),
    stumm,
    setStumm: setStummRoh,
    /** Aktuelle Sollposition in Sekunden (stable between server updates, so intervals using it keep running). */
    position: soll,
  }
}

export const mmss = (s: number) => {
  if (!Number.isFinite(s) || s < 0) return '–'
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}
