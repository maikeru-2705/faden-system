import { useCallback, useEffect, useRef, useState } from 'react'
import type { Strike } from '@faden/rules'
import type { StoredEvent } from '@faden/game'
import { sfx } from '../audio/sfx.ts'
import { readSceneSetting } from '../combat/CombatScene.tsx'

/**
 * Briefly show hits on the markers (flash and number, E-90). Fights only once dialogue and combat scene are over
 * (`bis` = shown up to then, null = not yet), gambits immediately.
 */
export function useHits(log: StoredEvent[], until: number | null) {
  const seen = useRef<number | null>(null)
  const [hits, setHits] = useState<Record<string, { text: string; crit: boolean; n: number }>>({})
  // One timer for hiding the markers: a new hit restarts it (the old one would wipe the new markers early)
  const away = useRef<ReturnType<typeof setTimeout>>()
  const show = useCallback((x: Record<string, { text: string; crit: boolean; n: number }>) => {
    setHits(x)
    clearTimeout(away.current)
    away.current = setTimeout(() => setHits({}), 1300)
  }, [])
  useEffect(() => () => clearTimeout(away.current), [])
  useEffect(() => {
    const last = log.at(-1)?.seq ?? 0
    if (seen.current === null) {
      seen.current = last
      return
    }
    // After "take back" the log is shorter: continue counting from there
    if (last < seen.current) seen.current = last
    // Gambits (E-96) show their hits on the map immediately
    const gambits = log.filter((e) => e.seq > seen.current! && e.event.type === 'action/effect' && !!e.event.hits?.length)
    if (gambits.length) {
      const x: Record<string, { text: string; crit: boolean; n: number }> = {}
      for (const e of gambits) {
        const w = e.event as Extract<typeof e.event, { type: 'action/effect' }>
        for (const t of w.hits ?? []) x[t.id] = { text: t.hit ? (t.damage > 0 ? `−${t.damage}` : (t.status ?? 'Treffer')) : 'Verfehlt', crit: false, n: e.seq }
      }
      show(x)
      sfx(Object.values(x).some((t) => t.text !== 'Verfehlt') ? 'hit' : 'miss')
    }
    seen.current = Math.max(seen.current, last)
  }, [log, show])

  // Fights: as soon as the map catches up (after dialogue and combat scene)
  const combatUntil = useRef<number | null>(null)
  useEffect(() => {
    if (until === null) return
    const before = combatUntil.current
    combatUntil.current = until
    if (before === null) return // first state: show nothing old
    const isNew = log.filter((e) => e.seq > before && e.seq <= until && e.event.type === 'combat')
    if (isNew.length === 0) return
    // With a combat scene it sounded there; without one the hit sounds on the map
    const withoutScene = readSceneSetting() === 'off'
    const t = setTimeout(() => {
      const x: Record<string, { text: string; crit: boolean; n: number }> = {}
      for (const e of isNew) {
        const k = e.event as Extract<typeof e.event, { type: 'combat' }>
        for (const [who, id] of [
          ['attacker', k.defender],
          ['defender', k.attacker],
        ] as const) {
          const strikesList = k.strikes.filter((s: Strike) => s.by === who)
          if (!strikesList.length) continue
          const damage = strikesList.reduce((a: number, s: Strike) => a + (s.hit ? s.damage : 0), 0)
          x[id] = { text: damage > 0 ? `−${damage}` : 'Verfehlt', crit: strikesList.some((s: Strike) => s.crit && s.hit), n: e.seq }
        }
      }
      show(x)
      // Without a combat scene the hit sounds on the map
      if (withoutScene) {
        const stats = Object.values(x)
        sfx(stats.some((w) => w.crit) ? 'crit' : stats.some((w) => w.text !== 'Verfehlt') ? 'hit' : 'miss')
      }
    }, 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [until])
  return hits
}
