/**
 * Rückmeldung durch Bewegung (E-90): Phasenbanner und Randhinweise für das, was gerade passiert.
 */
import { useEffect, useRef, useState } from 'react'
import type { StoredEvent, GameState } from '@faden/game'
import { describe } from './inhalt.ts'
import { sfx, type Sound } from './klang/sfx.ts'

/** „Spielerphase“ / „Gegnerphase“ fegt über den Bildschirm, wenn die Phase wechselt. */
export function PhaseBanner({ stand: gameState }: { stand: GameState }) {
  const before = useRef<string | null | undefined>(undefined)
  const [banner, setBanner] = useState<{ phase: string; runde: number; n: number } | null>(null)
  useEffect(() => {
    // Erst nach Aufstellung und Zielansage (E-125): das Banner kommt mit der Musik
    const now = gameState.begegnung && !gameState.aufstellung && !gameState.zielAnsage ? `${gameState.begegnung}:${gameState.runde}:${gameState.phase}` : null
    if (before.current !== undefined && now && now !== before.current) {
      setBanner((b) => ({ phase: gameState.phase, runde: gameState.runde, n: (b?.n ?? 0) + 1 }))
      sfx(gameState.phase === 'spieler' ? 'phase_spieler' : 'phase_gegner')
    }
    before.current = now
  }, [gameState.begegnung, gameState.runde, gameState.phase, gameState.aufstellung, gameState.zielAnsage])
  useEffect(() => {
    if (!banner) return
    const t = setTimeout(() => setBanner(null), 1700)
    return () => clearTimeout(t)
  }, [banner])
  if (!banner) return null
  return (
    <div className={`phasen-banner ${banner.phase}`} key={banner.n} role="status" aria-live="polite">
      <div className="phasen-band">
        <span className="phasen-titel">{banner.phase === 'spieler' ? 'Spielerphase' : 'Gegnerphase'}</span>
        <span className="phasen-runde">Runde {banner.runde}</span>
      </div>
    </div>
  )
}

/** Klang je Ereignis (Kämpfe klingen in der Szene bzw. beim Treffer auf der Karte). */
const EVENT_SOUND: Record<string, Sound> = {
  'einheit/bewegt': 'schritt',
  heilung: 'heilen',
  'gegenstand/benutzt': 'heilen',
  wachgeruettelt: 'heilen',
  'objekt/geoeffnet': 'tuer',
  'verstaerkung/eingetroffen': 'verstaerkung',
  'figur/aufstieg': 'aufstieg',
  'figur/gelernt': 'aufstieg',
  'einheit/gerettet': 'waehlen',
  'einheit/abgesetzt': 'waehlen',
  'einheit/versetzt': 'schritt',
  'einheit/zurueckgenommen': 'zurueck',
  'aktion/eingesetzt': 'hinweis',
  'aktion/wirkung': 'hinweis',
  'einheit/erschienen': 'verstaerkung',
  'einheit/zustand': 'hinweis',
  chat: 'hinweis',
  probe: 'hinweis',
}

/** Spielt zu live eintreffenden Ereignissen einen Klang (höchstens einen je Art und Schub). */
export function useEventSounds(log: StoredEvent[]) {
  const seen = useRef<number | null>(null)
  useEffect(() => {
    const last = log.at(-1)?.seq ?? 0
    if (seen.current === null) {
      seen.current = last
      return
    }
    // Nach „Zurücknehmen“ ist das Protokoll kürzer: dort weiterzählen
    if (last < seen.current) seen.current = last
    const isNew = log.filter((e) => e.seq > seen.current!)
    seen.current = Math.max(seen.current, last)
    // Sieg/Niederlage klingen mit ihrer Einblendung (E-139, Spiel.tsx), nicht schon hier mitten in der Kampfszene
    const sounds = new Set(isNew.map((e) => EVENT_SOUND[e.ereignis.typ]).filter((k): k is Sound => !!k))
    // Phasenwechsel hat seinen eigenen Klang im Banner; Schritte der Gegnerphase nicht stapeln
    let i = 0
    for (const k of sounds) sfx(k, i++ * 0.12)
  }, [log])
}

/** Ereignisse, die als Randhinweis erscheinen (Kämpfe zeigt die Szene, Bewegung sieht man auf der Karte). */
const HINT_TYPES = new Set([
  'begegnung/gestartet',
  'begegnung/beendet',
  'heilung',
  'wachgeruettelt',
  'gegenstand/benutzt',
  'einheit/gerettet',
  'einheit/abgesetzt',
  'objekt/geoeffnet',
  'aktion/eingesetzt',
  'aktion/wirkung',
  'einheit/erschienen',
  'einheit/zustand',
  'verstaerkung/eingetroffen',
  'phase/effekte',
  'probe',
  'chat',
  'figur/freigegeben',
  'figur/eingereicht',
])

interface Hint {
  seq: number
  text: string
  art: string
}

/** Randhinweise oben rechts: kommen herein, bleiben ein paar Sekunden, gleiten hinaus. */
export function EdgeHints({ protokoll: log, stand: gameState, ichName: myName }: { protokoll: StoredEvent[]; stand: GameState; ichName: string | undefined }) {
  const seen = useRef<number | null>(null)
  const [list, setList] = useState<Hint[]>([])
  useEffect(() => {
    const last = log.at(-1)?.seq ?? 0
    if (seen.current === null) {
      seen.current = last
      return
    }
    // Nach „Zurücknehmen“ ist das Protokoll kürzer: dort weiterzählen
    if (last < seen.current) seen.current = last
    const isNew = log.filter((e) => e.seq > seen.current! && HINT_TYPES.has(e.ereignis.typ) && !(e.ereignis.typ === 'chat' && e.von === myName))
    seen.current = Math.max(seen.current, last)
    if (isNew.length === 0) return
    setList((l) => [...l, ...isNew.map((e) => ({ seq: e.seq, text: describe(e, gameState), art: e.ereignis.typ.split('/')[0]! }))].slice(-4))
    // stand absichtlich nicht als Abhängigkeit: Texte mit dem Stand beim Eintreffen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log])
  useEffect(() => {
    if (list.length === 0) return
    const t = setTimeout(() => setList((l) => l.slice(1)), 4500)
    return () => clearTimeout(t)
  }, [list])
  if (list.length === 0) return null
  return (
    <div className="randhinweise" aria-live="polite">
      {list.map((h) => (
        <div key={h.seq} className={`randhinweis art-${h.art}`} onClick={() => setList((l) => l.filter((x) => x.seq !== h.seq))}>
          {h.text}
        </div>
      ))}
    </div>
  )
}
