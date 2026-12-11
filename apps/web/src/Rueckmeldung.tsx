/**
 * Rückmeldung durch Bewegung (E-90): Phasenbanner und Randhinweise für das, was gerade passiert.
 */
import { useEffect, useRef, useState } from 'react'
import type { StoredEvent, GameState } from '@faden/game'
import { describe } from './inhalt.ts'
import { sfx, type Sound } from './klang/sfx.ts'

/** „Spielerphase“ / „Gegnerphase“ fegt über den Bildschirm, wenn die Phase wechselt. */
export function PhaseBanner({ state: gameState }: { state: GameState }) {
  const before = useRef<string | null | undefined>(undefined)
  const [banner, setBanner] = useState<{ phase: string; round: number; n: number } | null>(null)
  useEffect(() => {
    // Erst nach Aufstellung und Zielansage (E-125): das Banner kommt mit der Musik
    const now =
      gameState.encounter && !gameState.deployment && !gameState.targetAnnouncement ? `${gameState.encounter}:${gameState.round}:${gameState.phase}` : null
    if (before.current !== undefined && now && now !== before.current) {
      setBanner((b) => ({ phase: gameState.phase, round: gameState.round, n: (b?.n ?? 0) + 1 }))
      sfx(gameState.phase === 'player' ? 'phase_player' : 'phase_enemy')
    }
    before.current = now
  }, [gameState.encounter, gameState.round, gameState.phase, gameState.deployment, gameState.targetAnnouncement])
  useEffect(() => {
    if (!banner) return
    const t = setTimeout(() => setBanner(null), 1700)
    return () => clearTimeout(t)
  }, [banner])
  if (!banner) return null
  return (
    <div className={`phasen-banner ${banner.phase}`} key={banner.n} role="status" aria-live="polite">
      <div className="phasen-band">
        <span className="phasen-titel">{banner.phase === 'player' ? 'Spielerphase' : 'Gegnerphase'}</span>
        <span className="phasen-runde">Runde {banner.round}</span>
      </div>
    </div>
  )
}

/** Klang je Ereignis (Kämpfe klingen in der Szene bzw. beim Treffer auf der Karte). */
const EVENT_SOUND: Record<string, Sound> = {
  'unit/moved': 'step',
  healing: 'heal',
  'item/used': 'heal',
  roused: 'heal',
  'object/opened': 'door',
  'reinforcement/arrived': 'reinforcement',
  'character/leveled_up': 'level_up',
  'character/learned': 'level_up',
  'unit/rescued': 'select',
  'unit/dropped': 'select',
  'unit/relocated': 'step',
  'unit/withdrawn': 'back',
  'action/used': 'hint',
  'action/effect': 'hint',
  'unit/appeared': 'reinforcement',
  'unit/status': 'hint',
  chat: 'hint',
  check: 'hint',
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
    const sounds = new Set(isNew.map((e) => EVENT_SOUND[e.event.type]).filter((k): k is Sound => !!k))
    // Phasenwechsel hat seinen eigenen Klang im Banner; Schritte der Gegnerphase nicht stapeln
    let i = 0
    for (const k of sounds) sfx(k, i++ * 0.12)
  }, [log])
}

/** Ereignisse, die als Randhinweis erscheinen (Kämpfe zeigt die Szene, Bewegung sieht man auf der Karte). */
const HINT_TYPES = new Set([
  'encounter/started',
  'encounter/ended',
  'healing',
  'roused',
  'item/used',
  'unit/rescued',
  'unit/dropped',
  'object/opened',
  'action/used',
  'action/effect',
  'unit/appeared',
  'unit/status',
  'reinforcement/arrived',
  'phase/effects',
  'check',
  'chat',
  'character/released',
  'character/submitted',
])

interface Hint {
  seq: number
  text: string
  kind: string
}

/** Randhinweise oben rechts: kommen herein, bleiben ein paar Sekunden, gleiten hinaus. */
export function EdgeHints({ log: log, state: gameState, myName: myName }: { log: StoredEvent[]; state: GameState; myName: string | undefined }) {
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
    const isNew = log.filter((e) => e.seq > seen.current! && HINT_TYPES.has(e.event.type) && !(e.event.type === 'chat' && e.from === myName))
    seen.current = Math.max(seen.current, last)
    if (isNew.length === 0) return
    setList((l) => [...l, ...isNew.map((e) => ({ seq: e.seq, text: describe(e, gameState), kind: e.event.type.split('/')[0]! }))].slice(-4))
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
        <div key={h.seq} className={`randhinweis art-${h.kind}`} onClick={() => setList((l) => l.filter((x) => x.seq !== h.seq))}>
          {h.text}
        </div>
      ))}
    </div>
  )
}
