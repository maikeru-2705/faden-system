/**
 * Live-Verbindung zum Server: hält den Spielstand aktuell, schickt Befehle, verbindet neu.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  anwenden,
  leererStand,
  type Befehl,
  type GespeichertesEreignis,
  type MusikAktion,
  type MusikTitel,
  type MusikZustand,
  type Spielstand,
} from '@faden/game'
import type { KritAnimationenAntwort } from '@faden/shared'
import type { Ich } from './api.ts'
import { inhaltSetzen } from './inhalt.ts'
import { ladeKlaenge } from './klang/sfx.ts'

export interface Anwesenheit {
  online: Array<{ id: string; name: string }>
  spieler: Array<{ id: string; name: string; widerrufen: boolean }>
}

export interface MusikDaten {
  zustand: MusikZustand
  titel: MusikTitel[]
}

export interface Spiel {
  verbunden: boolean
  ich: Ich | null
  stand: Spielstand
  protokoll: GespeichertesEreignis[]
  anwesenheit: Anwesenheit
  fehler: string | null
  /** Zählt hoch, sobald neue Karten/Begegnungen vom Server da sind. */
  inhaltVersion: number
  /** Musik am Tisch (null = auf dem Server nicht eingerichtet). */
  musik: MusikDaten | null
  /** Serverzeit minus eigene Uhr in ms (für den Gleichlauf der Musik). */
  uhrVersatz: number
  musikBefehl: (a: MusikAktion) => Promise<string | null>
  /** Bilder der Kampfszene: Schlüssel → Version (E-81). */
  bilder: Record<string, number>
  /** Geteilte, von der SL gestaltete kritische Animationen. */
  kritAnimationen: KritAnimationenAntwort
  /** Schickt einen Befehl; löst mit dem Fehlertext auf oder mit null bei Erfolg. */
  befehl: (b: Befehl) => Promise<string | null>
  rueckgaengig: () => void
  fehlerLoeschen: () => void
}

type Warter = (fehler: string | null) => void

/** Client heartbeat: ping this often; without any message for STILLE_MS the connection counts as dead. */
const PING_MS = 20_000
const STILLE_MS = 45_000
/** After waking up (tab visible again, back online): this long for a sign of life before reconnecting. */
const WACH_MS = 5_000
/** A request without an answer after this long is given up. */
const ANFRAGE_MS = 15_000

export function useSpiel(): Spiel {
  const [verbunden, setVerbunden] = useState(false)
  const [ich, setIch] = useState<Ich | null>(null)
  const [stand, setStand] = useState<Spielstand>(leererStand())
  const [protokoll, setProtokoll] = useState<GespeichertesEreignis[]>([])
  const [anwesenheit, setAnwesenheit] = useState<Anwesenheit>({ online: [], spieler: [] })
  const [fehler, setFehler] = useState<string | null>(null)
  /** Zählt hoch, wenn Karten/Begegnungen neu vom Server kommen (für Neuberechnungen). */
  const [inhaltVersion, setInhaltVersion] = useState(0)
  const [musik, setMusik] = useState<MusikDaten | null>(null)
  const [uhrVersatz, setUhrVersatz] = useState(0)
  const [bilder, setBilder] = useState<Record<string, number>>({})
  const [kritAnimationen, setKritAnimationen] = useState<KritAnimationenAntwort>({ typen: {}, waffen: {}, bilder: [] })
  const ws = useRef<WebSocket | null>(null)
  const warter = useRef(new Map<string, Warter>())
  const zaehler = useRef(0)

  useEffect(() => {
    let aktiv = true
    let versuch = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let wachTimer: ReturnType<typeof setTimeout> | undefined
    /** When the server was last heard from. */
    let zuletzt = Date.now()
    /**
     * Clock offset samples from ping/pong (server time − own time, corrected by half the round trip).
     * The sample with the shortest round trip is the most accurate one.
     */
    let uhrProben: Array<{ rtt: number; versatz: number }> = []
    const musikUebernehmen = (x: unknown) => {
      const d = x as (MusikDaten & { jetzt: number }) | null
      if (!d) return setMusik(null)
      // Rough estimate until the first ping/pong measured the round trip
      if (!uhrProben.length) setUhrVersatz(d.jetzt - Date.now())
      setMusik({ zustand: d.zustand, titel: d.titel })
    }
    const verbinden = () => {
      const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`
      const sock = new WebSocket(url)
      ws.current = sock
      sock.onopen = () => {
        versuch = 0
        zuletzt = Date.now()
        uhrProben = []
        setVerbunden(true)
        // A few quick samples for the clock offset right away
        for (const ms of [0, 400, 1200]) setTimeout(ping, ms)
      }
      sock.onmessage = (msg) => {
        zuletzt = Date.now()
        clearTimeout(wachTimer)
        let m: Record<string, unknown>
        try {
          m = JSON.parse(String(msg.data)) as Record<string, unknown>
        } catch {
          return
        }
        switch (m.typ) {
          case 'willkommen':
            inhaltSetzen(m.inhalt as Parameters<typeof inhaltSetzen>[0])
            setInhaltVersion((n) => n + 1)
            musikUebernehmen(m.musik)
            setBilder((m.bilder as Record<string, number>) ?? {})
            setKritAnimationen((m.kritAnimationen as KritAnimationenAntwort) ?? { typen: {}, waffen: {}, bilder: [] })
            setIch(m.ich as Ich)
            setStand(m.stand as Spielstand)
            setProtokoll(m.ereignisse as GespeichertesEreignis[])
            break
          case 'stand':
            setStand(m.stand as Spielstand)
            setProtokoll(m.ereignisse as GespeichertesEreignis[])
            break
          case 'ereignisse': {
            const liste = m.liste as GespeichertesEreignis[]
            setStand((s) => liste.reduce((acc, e) => anwenden(acc, e.ereignis), s))
            setProtokoll((p) => [...p, ...liste].slice(-400))
            const id = m.anfrage as string | undefined
            if (id) {
              warter.current.get(id)?.(null)
              warter.current.delete(id)
            }
            break
          }
          case 'inhalt':
            inhaltSetzen(m.inhalt as Parameters<typeof inhaltSetzen>[0])
            setInhaltVersion((n) => n + 1)
            break
          case 'bilder':
            setBilder((m.bilder as Record<string, number>) ?? {})
            break
          case 'kritAnimationen':
            setKritAnimationen({
              typen: m.typen as KritAnimationenAntwort['typen'],
              waffen: m.waffen as KritAnimationenAntwort['waffen'],
              bilder: m.bilder as KritAnimationenAntwort['bilder'],
            })
            break
          case 'musik':
            musikUebernehmen(m.musik)
            break
          case 'klaenge':
            void ladeKlaenge(true)
            break
          case 'pong': {
            const t = m.t as number | undefined
            if (typeof t !== 'number' || typeof m.jetzt !== 'number') break
            const ankunft = Date.now()
            const rtt = ankunft - t
            uhrProben = [...uhrProben, { rtt, versatz: m.jetzt + rtt / 2 - ankunft }].slice(-8)
            const beste = uhrProben.reduce((a, b) => (b.rtt < a.rtt ? b : a))
            setUhrVersatz((alt) => (Math.abs(alt - beste.versatz) > 5 ? beste.versatz : alt))
            break
          }
          case 'ok': {
            const id = m.anfrage as string | undefined
            if (id) {
              warter.current.get(id)?.(null)
              warter.current.delete(id)
            }
            break
          }
          case 'anwesenheit':
            setAnwesenheit({ online: m.online as Anwesenheit['online'], spieler: m.spieler as Anwesenheit['spieler'] })
            break
          case 'fehler': {
            const id = m.anfrage as string | undefined
            const text = String(m.text)
            if (id && warter.current.has(id)) {
              warter.current.get(id)!(text)
              warter.current.delete(id)
            } else setFehler(text)
            break
          }
        }
      }
      sock.onclose = (ev) => {
        if (ws.current !== sock) return // replaced by neuVerbinden; that already cleaned up
        getrennt()
        if (!aktiv) return
        if (ev.code === 4401 || ev.code === 4001) {
          // nicht (mehr) angemeldet: zur Anmeldeseite
          location.href = '/'
          return
        }
        versuch++
        timer = setTimeout(verbinden, Math.min(10_000, 500 * 2 ** versuch))
      }
    }
    const getrennt = () => {
      setVerbunden(false)
      for (const w of warter.current.values()) w('Verbindung unterbrochen.')
      warter.current.clear()
    }
    /**
     * Gives up on a connection that looks open but is dead (phone slept, Wi-Fi switched): the browser may take
     * minutes to notice. A fresh connection brings the full state again.
     */
    const neuVerbinden = () => {
      const alt = ws.current
      ws.current = null
      if (alt) {
        alt.onclose = null
        alt.onmessage = null
        alt.close()
      }
      getrennt()
      clearTimeout(timer)
      versuch = 0
      if (aktiv) verbinden()
    }
    const ping = () => {
      const sock = ws.current
      if (sock?.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ typ: 'ping', t: Date.now() }))
    }
    const herzschlag = setInterval(() => {
      const sock = ws.current
      if (!sock || sock.readyState !== WebSocket.OPEN) return
      if (Date.now() - zuletzt > STILLE_MS) neuVerbinden()
      else ping()
    }, PING_MS)
    /** Back from the background or offline: check at once instead of waiting for the next heartbeat. */
    const aufgewacht = () => {
      if (document.visibilityState === 'hidden') return
      const sock = ws.current
      if (!sock || sock.readyState === WebSocket.CLOSED || sock.readyState === WebSocket.CLOSING) {
        clearTimeout(timer)
        versuch = 0
        verbinden()
        return
      }
      if (sock.readyState !== WebSocket.OPEN) return
      ping()
      clearTimeout(wachTimer)
      wachTimer = setTimeout(neuVerbinden, WACH_MS)
    }
    document.addEventListener('visibilitychange', aufgewacht)
    window.addEventListener('online', aufgewacht)
    verbinden()
    return () => {
      aktiv = false
      clearTimeout(timer)
      clearTimeout(wachTimer)
      clearInterval(herzschlag)
      document.removeEventListener('visibilitychange', aufgewacht)
      window.removeEventListener('online', aufgewacht)
      ws.current?.close()
    }
  }, [])

  /** Sends a message that the server answers; resolves with the error text, or null on success. */
  const anfragen = useCallback((nachricht: Record<string, unknown>): Promise<string | null> => {
    const sock = ws.current
    if (!sock || sock.readyState !== WebSocket.OPEN) return Promise.resolve('Keine Verbindung zum Server.')
    const anfrage = `a${++zaehler.current}`
    return new Promise<string | null>((resolve) => {
      const frist = setTimeout(() => {
        warter.current.delete(anfrage)
        resolve('Keine Antwort vom Server – bitte noch einmal versuchen.')
      }, ANFRAGE_MS)
      warter.current.set(anfrage, (fehler) => {
        clearTimeout(frist)
        resolve(fehler)
      })
      sock.send(JSON.stringify({ ...nachricht, anfrage }))
    })
  }, [])

  const befehl = useCallback((b: Befehl) => anfragen({ typ: 'befehl', befehl: b }), [anfragen])
  const musikBefehl = useCallback((aktion: MusikAktion) => anfragen({ typ: 'musik', aktion }), [anfragen])
  const rueckgaengig = useCallback(() => {
    void anfragen({ typ: 'rueckgaengig' }).then((f) => f && setFehler(f))
  }, [anfragen])

  return {
    verbunden,
    ich,
    stand,
    protokoll,
    anwesenheit,
    fehler,
    inhaltVersion,
    musik,
    uhrVersatz,
    musikBefehl,
    bilder,
    kritAnimationen,
    befehl,
    rueckgaengig,
    fehlerLoeschen: () => setFehler(null),
  }
}
