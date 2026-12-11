/**
 * Live-Verbindung zum Server: hält den Spielstand aktuell, schickt Befehle, verbindet neu.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { apply, emptyState, type Command, type StoredEvent, type MusicAction, type MusicTrack, type MusicState, type GameState } from '@faden/game'
import type { CritAnimationsResponse } from '@faden/shared'
import type { Me } from './api.ts'
import { setContent } from './inhalt.ts'
import { loadSounds } from './klang/sfx.ts'

export interface Presence {
  online: Array<{ id: string; name: string }>
  spieler: Array<{ id: string; name: string; widerrufen: boolean }>
}

export interface MusicData {
  zustand: MusicState
  titel: MusicTrack[]
}

export interface Game {
  verbunden: boolean
  ich: Me | null
  stand: GameState
  protokoll: StoredEvent[]
  anwesenheit: Presence
  fehler: string | null
  /** Zählt hoch, sobald neue Karten/Begegnungen vom Server da sind. */
  inhaltVersion: number
  /** Musik am Tisch (null = auf dem Server nicht eingerichtet). */
  musik: MusicData | null
  /** Serverzeit minus eigene Uhr in ms (für den Gleichlauf der Musik). */
  uhrVersatz: number
  musikBefehl: (a: MusicAction) => Promise<string | null>
  /** Bilder der Kampfszene: Schlüssel → Version (E-81). */
  bilder: Record<string, number>
  /** Geteilte, von der SL gestaltete kritische Animationen. */
  kritAnimationen: CritAnimationsResponse
  /** Schickt einen Befehl; löst mit dem Fehlertext auf oder mit null bei Erfolg. */
  befehl: (b: Command) => Promise<string | null>
  rueckgaengig: () => void
  fehlerLoeschen: () => void
}

type Waiter = (error: string | null) => void

/** Client heartbeat: ping this often; without any message for STILLE_MS the connection counts as dead. */
const PING_MS = 20_000
const SILENCE_MS = 45_000
/** After waking up (tab visible again, back online): this long for a sign of life before reconnecting. */
const WAKE_MS = 5_000
/** A request without an answer after this long is given up. */
const REQUEST_MS = 15_000

export function useGame(): Game {
  const [connected, setConnected] = useState(false)
  const [me, setMe] = useState<Me | null>(null)
  const [gameState, setGameState] = useState<GameState>(emptyState())
  const [log, setLog] = useState<StoredEvent[]>([])
  const [presence, setPresence] = useState<Presence>({ online: [], spieler: [] })
  const [error, setError] = useState<string | null>(null)
  /** Zählt hoch, wenn Karten/Begegnungen neu vom Server kommen (für Neuberechnungen). */
  const [contentVersion, setContentVersion] = useState(0)
  const [music, setMusic] = useState<MusicData | null>(null)
  const [clockOffset, setClockOffset] = useState(0)
  const [images, setImages] = useState<Record<string, number>>({})
  const [critAnimations, setCritAnimations] = useState<CritAnimationsResponse>({ typen: {}, waffen: {}, bilder: [] })
  const ws = useRef<WebSocket | null>(null)
  const waiter = useRef(new Map<string, Waiter>())
  const counter = useRef(0)

  useEffect(() => {
    let active = true
    let attempt = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let wakeTimer: ReturnType<typeof setTimeout> | undefined
    /** When the server was last heard from. */
    let last = Date.now()
    /**
     * Clock offset samples from ping/pong (server time − own time, corrected by half the round trip).
     * The sample with the shortest round trip is the most accurate one.
     */
    let clockSamples: Array<{ rtt: number; versatz: number }> = []
    const applyMusic = (x: unknown) => {
      const d = x as (MusicData & { jetzt: number }) | null
      if (!d) return setMusic(null)
      // Rough estimate until the first ping/pong measured the round trip
      if (!clockSamples.length) setClockOffset(d.jetzt - Date.now())
      setMusic({ zustand: d.zustand, titel: d.titel })
    }
    const connect = () => {
      const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`
      const sock = new WebSocket(url)
      ws.current = sock
      sock.onopen = () => {
        attempt = 0
        last = Date.now()
        clockSamples = []
        setConnected(true)
        // A few quick samples for the clock offset right away
        for (const ms of [0, 400, 1200]) setTimeout(ping, ms)
      }
      sock.onmessage = (msg) => {
        last = Date.now()
        clearTimeout(wakeTimer)
        let m: Record<string, unknown>
        try {
          m = JSON.parse(String(msg.data)) as Record<string, unknown>
        } catch {
          return
        }
        switch (m.typ) {
          case 'willkommen':
            setContent(m.inhalt as Parameters<typeof setContent>[0])
            setContentVersion((n) => n + 1)
            applyMusic(m.musik)
            setImages((m.bilder as Record<string, number>) ?? {})
            setCritAnimations((m.kritAnimationen as CritAnimationsResponse) ?? { typen: {}, waffen: {}, bilder: [] })
            setMe(m.ich as Me)
            setGameState(m.stand as GameState)
            setLog(m.ereignisse as StoredEvent[])
            break
          case 'stand':
            setGameState(m.stand as GameState)
            setLog(m.ereignisse as StoredEvent[])
            break
          case 'ereignisse': {
            const list = m.liste as StoredEvent[]
            setGameState((s) => list.reduce((acc, e) => apply(acc, e.ereignis), s))
            setLog((p) => [...p, ...list].slice(-400))
            const id = m.anfrage as string | undefined
            if (id) {
              waiter.current.get(id)?.(null)
              waiter.current.delete(id)
            }
            break
          }
          case 'inhalt':
            setContent(m.inhalt as Parameters<typeof setContent>[0])
            setContentVersion((n) => n + 1)
            break
          case 'bilder':
            setImages((m.bilder as Record<string, number>) ?? {})
            break
          case 'kritAnimationen':
            setCritAnimations({
              typen: m.typen as CritAnimationsResponse['typen'],
              waffen: m.waffen as CritAnimationsResponse['waffen'],
              bilder: m.bilder as CritAnimationsResponse['bilder'],
            })
            break
          case 'musik':
            applyMusic(m.musik)
            break
          case 'klaenge':
            void loadSounds(true)
            break
          case 'pong': {
            const t = m.t as number | undefined
            if (typeof t !== 'number' || typeof m.jetzt !== 'number') break
            const arrival = Date.now()
            const rtt = arrival - t
            clockSamples = [...clockSamples, { rtt, versatz: m.jetzt + rtt / 2 - arrival }].slice(-8)
            const best = clockSamples.reduce((a, b) => (b.rtt < a.rtt ? b : a))
            setClockOffset((old) => (Math.abs(old - best.versatz) > 5 ? best.versatz : old))
            break
          }
          case 'ok': {
            const id = m.anfrage as string | undefined
            if (id) {
              waiter.current.get(id)?.(null)
              waiter.current.delete(id)
            }
            break
          }
          case 'anwesenheit':
            setPresence({ online: m.online as Presence['online'], spieler: m.spieler as Presence['spieler'] })
            break
          case 'fehler': {
            const id = m.anfrage as string | undefined
            const text = String(m.text)
            if (id && waiter.current.has(id)) {
              waiter.current.get(id)!(text)
              waiter.current.delete(id)
            } else setError(text)
            break
          }
        }
      }
      sock.onclose = (ev) => {
        if (ws.current !== sock) return // replaced by neuVerbinden; that already cleaned up
        disconnected()
        if (!active) return
        if (ev.code === 4401 || ev.code === 4001) {
          // nicht (mehr) angemeldet: zur Anmeldeseite
          location.href = '/'
          return
        }
        attempt++
        timer = setTimeout(connect, Math.min(10_000, 500 * 2 ** attempt))
      }
    }
    const disconnected = () => {
      setConnected(false)
      for (const w of waiter.current.values()) w('Verbindung unterbrochen.')
      waiter.current.clear()
    }
    /**
     * Gives up on a connection that looks open but is dead (phone slept, Wi-Fi switched): the browser may take
     * minutes to notice. A fresh connection brings the full state again.
     */
    const reconnect = () => {
      const old = ws.current
      ws.current = null
      if (old) {
        old.onclose = null
        old.onmessage = null
        old.close()
      }
      disconnected()
      clearTimeout(timer)
      attempt = 0
      if (active) connect()
    }
    const ping = () => {
      const sock = ws.current
      if (sock?.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ typ: 'ping', t: Date.now() }))
    }
    const heartbeat = setInterval(() => {
      const sock = ws.current
      if (!sock || sock.readyState !== WebSocket.OPEN) return
      if (Date.now() - last > SILENCE_MS) reconnect()
      else ping()
    }, PING_MS)
    /** Back from the background or offline: check at once instead of waiting for the next heartbeat. */
    const wokeUp = () => {
      if (document.visibilityState === 'hidden') return
      const sock = ws.current
      if (!sock || sock.readyState === WebSocket.CLOSED || sock.readyState === WebSocket.CLOSING) {
        clearTimeout(timer)
        attempt = 0
        connect()
        return
      }
      if (sock.readyState !== WebSocket.OPEN) return
      ping()
      clearTimeout(wakeTimer)
      wakeTimer = setTimeout(reconnect, WAKE_MS)
    }
    document.addEventListener('visibilitychange', wokeUp)
    window.addEventListener('online', wokeUp)
    connect()
    return () => {
      active = false
      clearTimeout(timer)
      clearTimeout(wakeTimer)
      clearInterval(heartbeat)
      document.removeEventListener('visibilitychange', wokeUp)
      window.removeEventListener('online', wokeUp)
      ws.current?.close()
    }
  }, [])

  /** Sends a message that the server answers; resolves with the error text, or null on success. */
  const sendRequest = useCallback((msgText: Record<string, unknown>): Promise<string | null> => {
    const sock = ws.current
    if (!sock || sock.readyState !== WebSocket.OPEN) return Promise.resolve('Keine Verbindung zum Server.')
    const request = `a${++counter.current}`
    return new Promise<string | null>((resolve) => {
      const deadline = setTimeout(() => {
        waiter.current.delete(request)
        resolve('Keine Antwort vom Server – bitte noch einmal versuchen.')
      }, REQUEST_MS)
      waiter.current.set(request, (error) => {
        clearTimeout(deadline)
        resolve(error)
      })
      sock.send(JSON.stringify({ ...msgText, anfrage: request }))
    })
  }, [])

  const command = useCallback((b: Command) => sendRequest({ typ: 'befehl', befehl: b }), [sendRequest])
  const musicCommand = useCallback((action: MusicAction) => sendRequest({ typ: 'musik', aktion: action }), [sendRequest])
  const undoStep = useCallback(() => {
    void sendRequest({ typ: 'rueckgaengig' }).then((f) => f && setError(f))
  }, [sendRequest])

  return {
    verbunden: connected,
    ich: me,
    stand: gameState,
    protokoll: log,
    anwesenheit: presence,
    fehler: error,
    inhaltVersion: contentVersion,
    musik: music,
    uhrVersatz: clockOffset,
    musikBefehl: musicCommand,
    bilder: images,
    kritAnimationen: critAnimations,
    befehl: command,
    rueckgaengig: undoStep,
    fehlerLoeschen: () => setError(null),
  }
}
