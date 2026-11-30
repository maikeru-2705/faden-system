/**
 * Live-Verbindung zum Server: hält den Spielstand aktuell, schickt Befehle, verbindet neu.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { anwenden, leererStand, type Befehl, type GespeichertesEreignis, type Spielstand } from '@faden/game'
import type { Ich } from './api.ts'
import { inhaltSetzen } from './inhalt.ts'

export interface Anwesenheit {
  online: Array<{ id: string; name: string }>
  spieler: Array<{ id: string; name: string; widerrufen: boolean }>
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
  const ws = useRef<WebSocket | null>(null)
  const warter = useRef(new Map<string, Warter>())
  const zaehler = useRef(0)

  useEffect(() => {
    let aktiv = true
    let versuch = 0
    let timer: ReturnType<typeof setTimeout> | undefined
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
            if (id) warter.current.get(id)?.(null), warter.current.delete(id)
            break
          }
          case 'inhalt':
            inhaltSetzen(m.inhalt as Parameters<typeof inhaltSetzen>[0])
            setInhaltVersion((n) => n + 1)
            break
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

  const rueckgaengig = useCallback(() => {
    ws.current?.send(JSON.stringify({ typ: 'rueckgaengig' }))
  }, [])

  return { verbunden, ich, stand, protokoll, anwesenheit, fehler, inhaltVersion, befehl, rueckgaengig, fehlerLoeschen: () => setFehler(null) }
}
