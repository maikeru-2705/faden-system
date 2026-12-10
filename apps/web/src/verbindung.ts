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
    const musikUebernehmen = (x: unknown) => {
      const d = x as (MusikDaten & { jetzt: number }) | null
      if (!d) return setMusik(null)
      setUhrVersatz(d.jetzt - Date.now())
      setMusik({ zustand: d.zustand, titel: d.titel })
    }
    const verbinden = () => {
      const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`
      const sock = new WebSocket(url)
      ws.current = sock
      sock.onopen = () => {
        versuch = 0
        setVerbunden(true)
      }
      sock.onmessage = (msg) => {
        const m = JSON.parse(String(msg.data)) as Record<string, unknown>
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
        setVerbunden(false)
        for (const w of warter.current.values()) w('Verbindung unterbrochen.')
        warter.current.clear()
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
    verbinden()
    return () => {
      aktiv = false
      clearTimeout(timer)
      ws.current?.close()
    }
  }, [])

  const befehl = useCallback((b: Befehl) => {
    const sock = ws.current
    if (!sock || sock.readyState !== WebSocket.OPEN) return Promise.resolve('Keine Verbindung zum Server.')
    const anfrage = `a${++zaehler.current}`
    return new Promise<string | null>((resolve) => {
      warter.current.set(anfrage, resolve)
      sock.send(JSON.stringify({ typ: 'befehl', befehl: b, anfrage }))
    })
  }, [])

  const musikBefehl = useCallback((aktion: MusikAktion) => {
    const sock = ws.current
    if (!sock || sock.readyState !== WebSocket.OPEN) return Promise.resolve('Keine Verbindung zum Server.')
    const anfrage = `m${++zaehler.current}`
    return new Promise<string | null>((resolve) => {
      warter.current.set(anfrage, resolve)
      sock.send(JSON.stringify({ typ: 'musik', aktion, anfrage }))
    })
  }, [])

  const rueckgaengig = useCallback(() => {
    ws.current?.send(JSON.stringify({ typ: 'rueckgaengig' }))
  }, [])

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
