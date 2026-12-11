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
import { musicPosition } from '@faden/game'
import type { MusicData } from '../verbindung.ts'
import { audioContext, audioRunning, onAudioRunning } from '../klang/audioContext.ts'

const CROSSFADE_MS = 1500
const QUIET_MS = 700
/** Drift (s) below which nothing is done. */
const SAME = 0.05
/** Drift (s) up to which the playback rate is nudged; beyond it, jump. */
const JUMP_FROM = 1.5
/** Largest rate change for nudging (±4 % is not audible as a pitch or tempo change with preservesPitch). */
const MAX_RATE = 0.04
const CATCHUP_MS = 1000

/**
 * Musik im Browser kurz verstummen lassen (E-140), z. B. während der Sieg-Einblendung: Die Musik läuft auf dem
 * Server weiter (alle bleiben im Takt), hier wird sie nur ausgeblendet und später wieder eingeblendet.
 */
const quietListeners = new Set<(an: boolean) => void>()
let quiet = false
export function musicQuiet(an: boolean) {
  if (quiet === an) return
  quiet = an
  for (const h of quietListeners) h(an)
}

function read<T>(key: string, standardValue: T): T {
  try {
    const v = localStorage.getItem(key)
    return v === null ? standardValue : (JSON.parse(v) as T)
  } catch {
    return standardValue
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* privates Fenster o. Ä. – dann eben nicht merken */
  }
}

/** A value moving linearly from `von` to `nach`, timed by performance.now(). */
interface Ramp {
  von: number
  nach: number
  t0: number
  ms: number
}
const fixed = (v: number): Ramp => ({ von: v, nach: v, t0: 0, ms: 0 })
const valueAt = (r: Ramp, now: number) => (r.ms <= 0 || now >= r.t0 + r.ms ? r.nach : r.von + ((r.nach - r.von) * (now - r.t0)) / r.ms)

/**
 * The volume chain of the music element: fade (track changes), quiet (E-140) and the user's setting.
 * Works with gain nodes once audio runs, with `audio.volume` before that.
 */
export class Volume {
  private fade = fixed(1)
  private silent = fixed(quiet ? 0 : 1)
  private user = 1
  private node: { blende: GainNode; still: GainNode; nutzer: GainNode } | null = null
  private ticker: ReturnType<typeof setInterval> | undefined

  constructor(private readonly audio: HTMLAudioElement) {}

  /** Route the element through Web Audio (once; cannot be undone for this element). */
  connect(ctx: AudioContext) {
    if (this.node) return
    try {
      const source = ctx.createMediaElementSource(this.audio)
      const fade = ctx.createGain()
      const silent = ctx.createGain()
      const user = ctx.createGain()
      source.connect(fade).connect(silent).connect(user).connect(ctx.destination)
      this.node = { blende: fade, still: silent, nutzer: user }
      this.audio.volume = 1
      clearInterval(this.ticker)
      this.apply()
    } catch {
      /* already routed or not allowed: stay with audio.volume */
    }
  }

  fadeTo(after: number, ms: number) {
    this.fade = this.ramp(this.fade, after, ms)
    this.apply()
  }
  silence(after: number, ms: number) {
    this.silent = this.ramp(this.silent, after, ms)
    this.apply()
  }
  setUser(v: number) {
    this.user = v
    this.apply()
  }
  /** Current fade value (0 = silent from a fade). */
  get blendeJetzt() {
    return valueAt(this.fade, performance.now())
  }
  end() {
    clearInterval(this.ticker)
  }

  private ramp(old: Ramp, after: number, ms: number): Ramp {
    const now = performance.now()
    return { von: valueAt(old, now), nach: after, t0: now, ms }
  }

  private apply() {
    const k = this.node
    if (k) {
      const ctx = k.blende.context
      const t = ctx.currentTime
      const now = performance.now()
      for (const [gain, r] of [
        [k.blende.gain, this.fade],
        [k.still.gain, this.silent],
      ] as const) {
        gain.cancelScheduledValues(t)
        gain.setValueAtTime(valueAt(r, now), t)
        const rest = Math.max(0, r.t0 + r.ms - now) / 1000
        if (rest > 0) gain.linearRampToValueAtTime(r.nach, t + rest)
      }
      k.nutzer.gain.setTargetAtTime(this.user, t, 0.02)
      return
    }
    // Fallback: step audio.volume while a ramp is running
    const step = () => {
      const now = performance.now()
      const v = this.user * valueAt(this.fade, now) * valueAt(this.silent, now)
      this.audio.volume = Math.max(0, Math.min(1, v))
      const done = now >= this.fade.t0 + this.fade.ms && now >= this.silent.t0 + this.silent.ms
      if (done) clearInterval(this.ticker)
    }
    clearInterval(this.ticker)
    step()
    this.ticker = setInterval(step, 40)
  }
}

export function useMusicPlayback(music: MusicData | null, clockOffset: number) {
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null)
  const volumeLevel = useRef<Volume | null>(null)
  const [volume, setVolumeRaw] = useState(() => read('faden_lautstaerke', 0.6))
  const [muted, setMutedRaw] = useState(() => read('faden_stumm', false))
  const [blocked, setBlocked] = useState(false)
  /** Pending "after the fade" work (pause, switch track); a newer decision cancels it. */
  const afterFade = useRef<ReturnType<typeof setTimeout>>()

  // The element lives as long as the component (created here, not during render: StrictMode-safe)
  useEffect(() => {
    if (typeof Audio === 'undefined') return
    const a = new Audio()
    a.preload = 'auto'
    // Unsichtbar ins Dokument hängen: hilft beim Nachsehen (DevTools) und in Tests
    a.id = 'faden-musik'
    a.hidden = true
    document.body.appendChild(a)
    const l = new Volume(a)
    volumeLevel.current = l
    const route = () => {
      const ctx = audioContext()
      if (ctx && audioRunning()) l.connect(ctx)
    }
    route()
    const logout = onAudioRunning(route)
    setAudio(a)
    return () => {
      logout()
      clearTimeout(afterFade.current)
      l.end()
      a.pause()
      a.removeAttribute('src')
      a.load()
      a.remove()
      volumeLevel.current = null
      setAudio(null)
    }
  }, [])

  useEffect(() => {
    volumeLevel.current?.setUser(muted ? 0 : volume)
    write('faden_lautstaerke', volume)
    write('faden_stumm', muted)
  }, [volume, muted, audio])

  useEffect(() => {
    const h = (an: boolean) => volumeLevel.current?.silence(an ? 0 : 1, QUIET_MS)
    quietListeners.add(h)
    return () => void quietListeners.delete(h)
  }, [])

  /** Fade, then (if still current) do something. */
  const fadeTo = useCallback((after: 0 | 1, ms: number, afterwards?: () => void) => {
    clearTimeout(afterFade.current)
    volumeLevel.current?.fadeTo(after, ms)
    if (afterwards) afterFade.current = setTimeout(afterwards, ms)
  }, [])

  const play = useCallback(() => {
    if (!audio) return
    audio
      .play()
      .then(() => setBlocked(false))
      .catch((e: Error) => {
        // Browser spielen Ton erst nach einem Klick auf der Seite
        if (e.name === 'NotAllowedError') setBlocked(true)
      })
  }, [audio])

  const status = music?.zustand
  const trackTitle = status?.titel ? music?.titel.find((t) => t.id === status.titel) : undefined
  const target = useCallback(() => (status ? musicPosition(status, Date.now() + clockOffset) : 0), [status, clockOffset])

  // Dem Serverzustand folgen
  useEffect(() => {
    const a = audio
    if (!a) return
    // Listeners of an earlier decision (e.g. metadata of the previous track) must not act any more
    const abort = new AbortController()
    const done = () => abort.abort()
    if (!status || !trackTitle) {
      if (a.dataset.titel) {
        fadeTo(0, 800, () => {
          a.pause()
          a.removeAttribute('src')
          a.load()
          a.dataset.titel = ''
        })
      }
      return done
    }
    const running = status.start !== null
    const atPosition = () => {
      try {
        a.currentTime = trackTitle.dauer > 0 ? Math.min(target(), trackTitle.dauer) : target()
      } catch {
        /* noch nicht ladebereit */
      }
      if (running) {
        play()
        fadeTo(1, CROSSFADE_MS)
      } else a.pause()
    }
    if (a.dataset.titel !== trackTitle.id) {
      const switchTo = () => {
        if (abort.signal.aborted) return
        a.playbackRate = 1
        a.src = `/api/musik/${trackTitle.id}`
        a.dataset.titel = trackTitle.id
        volumeLevel.current?.fadeTo(0, 0)
        if (a.readyState >= 1) atPosition()
        else a.addEventListener('loadedmetadata', atPosition, { once: true, signal: abort.signal })
      }
      if (!a.paused && a.dataset.titel) fadeTo(0, CROSSFADE_MS, switchTo)
      else switchTo()
      return done
    }
    if (!running) {
      fadeTo(0, 300, () => a.pause())
      try {
        a.currentTime = status.position
      } catch {
        /* egal */
      }
      return done
    }
    if (Math.abs(a.currentTime - target()) > JUMP_FROM) a.currentTime = target()
    if (a.paused) {
      play()
      fadeTo(1, 600)
    } else if ((volumeLevel.current?.blendeJetzt ?? 1) < 1) fadeTo(1, 600)
    return done
  }, [audio, status, trackTitle, target, play, fadeTo])

  // Nachziehen gegen Drift: sanft über die Abspielrate, bei großem Abstand per Sprung
  useEffect(() => {
    const a = audio
    if (!a || !status || status.start === null || !trackTitle) return
    const catchUp = () => {
      if (a.paused || a.dataset.titel !== trackTitle.id || a.readyState < 2) return
      const targetPos = target()
      if (trackTitle.dauer > 0 && targetPos > trackTitle.dauer) return // der Server schaltet gleich weiter
      const gap = targetPos - a.currentTime // > 0: we are behind
      if (Math.abs(gap) > JUMP_FROM) {
        a.playbackRate = 1
        a.currentTime = targetPos
      } else if (Math.abs(gap) > SAME) {
        a.playbackRate = 1 + Math.max(-MAX_RATE, Math.min(MAX_RATE, gap * 0.1))
      } else if (a.playbackRate !== 1) a.playbackRate = 1
    }
    const t = setInterval(catchUp, CATCHUP_MS)
    // Back from the background: timers were throttled there, so check at once
    const visible = () => {
      if (document.visibilityState === 'visible') catchUp()
    }
    document.addEventListener('visibilitychange', visible)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', visible)
      a.playbackRate = 1
    }
  }, [audio, status, trackTitle, target])

  return {
    titel: trackTitle,
    laeuft: !!status && status.start !== null && !!trackTitle,
    blockiert: blocked,
    /** „Ton an“: braucht einen Klick, danach darf der Browser abspielen. */
    tonAn: play,
    lautstaerke: volume,
    setLautstaerke: (v: number) => setVolumeRaw(Math.max(0, Math.min(1, v))),
    stumm: muted,
    setStumm: setMutedRaw,
    /** Aktuelle Sollposition in Sekunden (stable between server updates, so intervals using it keep running). */
    position: target,
  }
}

export const mmss = (s: number) => {
  if (!Number.isFinite(s) || s < 0) return '–'
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}
