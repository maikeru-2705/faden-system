/**
 * Level-up display for everyone at the table (06 M2): appears when a `figur/aufstieg` arrives live.
 * Newly learned things (E-112) are part of the level-up of the same character or get their own display (e.g. after training).
 */
import { useEffect, useRef, useState } from 'react'
import { STAT_KEYS, type Stats } from '@faden/rules'
import type { StoredEvent, GameState } from '@faden/game'
import { content, artName } from '../../lib/content.ts'
import { STAT_LABEL } from './sheetData.ts'
import { useDialogFocus } from '../../hooks/useDialogFocus.ts'
import { useKeyLayer } from '../../hooks/useKeyLayer.ts'

interface Display {
  seq: number
  character: string
  name: string
  level: number
  classId: string
  /** Missing for pure learning (without a level-up). */
  gains?: Stats
  stats?: Stats
  learned: string[]
}

type Ev<T extends string> = Extract<StoredEvent['event'], { type: T }>

export function LevelUp({ log: log, state: gameState }: { log: StoredEvent[]; state: GameState }) {
  const seen = useRef<number | null>(null)
  const [queue, setQueue] = useState<Display[]>([])

  useEffect(() => {
    const last = log.at(-1)?.seq ?? 0
    // Show nothing on first load: only what happens live from now on
    if (seen.current === null) {
      seen.current = last
      return
    }
    // After "take back" the log is shorter: continue counting from there
    if (last < seen.current) seen.current = last
    const isNew = log.filter((e) => e.seq > seen.current! && (e.event.type === 'character/leveled_up' || e.event.type === 'character/learned'))
    seen.current = Math.max(seen.current, last)
    if (isNew.length === 0) return
    const show: Display[] = []
    for (const e of isNew) {
      const id = (e.event as Ev<'character/leveled_up' | 'character/learned'>).character
      const f = gameState.characters[id]
      const heir = f ? undefined : content.characters.get(id)
      const base = {
        seq: e.seq,
        character: id,
        name: f?.creation.name ?? heir?.name ?? id,
        level: f?.level ?? heir?.level ?? 0,
        classId: content.classes.get(f?.classId ?? heir?.path.at(-1) ?? '')?.name ?? '',
      }
      if (e.event.type === 'character/learned') {
        const ev = e.event as Ev<'character/learned'>
        const names = [...ev.abilities.map((id) => content.abilities.get(id)?.name ?? id), ...ev.arts.map((id) => `Technik: ${artName(id)}`)]
        // Belongs to the last level-up of the same character in this batch
        const add = [...show].reverse().find((a) => a.character === ev.character && a.gains)
        if (add) add.learned.push(...names)
        else show.push({ ...base, learned: names })
        continue
      }
      const ev = e.event as Ev<'character/leveled_up'>
      // Stats at the time of this level-up: current state minus all later level-ups of the same character
      const stats = { ...(f?.stats ?? ev.gains) }
      for (const later of log) {
        const x = later.event
        if (later.seq <= e.seq || x.type !== 'character/leveled_up' || x.character !== ev.character) continue
        for (const k of STAT_KEYS) stats[k] -= x.gains[k]
      }
      show.push({ ...base, level: ev.level, gains: ev.gains, stats: stats, learned: [] })
    }
    setQueue((s) => [...s, ...show])
  }, [log, gameState])

  const a = queue[0]
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef, !!a)
  useKeyLayer(
    (e) => {
      if (e.key !== 'Escape') return false
      setQueue((q) => q.slice(1))
      return true
    },
    { level: 'dialog', active: !!a },
  )
  if (!a) return null
  const close = () => setQueue((s) => s.slice(1))
  return (
    <div className="aufstieg-hintergrund" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="aufstieg-titel" onClick={close}>
      <div className="aufstieg" onClick={(e) => e.stopPropagation()}>
        <p className="aufstieg-oben">{a.gains ? 'Stufenaufstieg!' : 'Neu gelernt!'}</p>
        <h2 id="aufstieg-titel">
          {a.name}{' '}
          <span>
            · {a.classId}
            {a.gains ? ` · Stufe ${a.level}` : ''}
          </span>
        </h2>
        {a.gains && a.stats && (
          <ul className="aufstieg-werte">
            {STAT_KEYS.map((k, i) => (
              <li key={k} className={a.gains![k] > 0 ? 'gestiegen' : ''} style={{ animationDelay: `${200 + i * 120}ms` }}>
                <span>{STAT_LABEL[k]}</span>
                <strong>{a.stats![k]}</strong>
                <em>{a.gains![k] > 0 ? `+${a.gains![k]}` : ''}</em>
              </li>
            ))}
          </ul>
        )}
        {a.learned.length > 0 && (
          <div className="aufstieg-gelernt">
            {a.gains && <p className="aufstieg-oben">Neu gelernt</p>}
            <ul>
              {a.learned.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
            <p className="hinweis">Ausrüsten im Lager auf dem Figurenbogen.</p>
          </div>
        )}
        <button className="primaer" onClick={close} autoFocus>
          Weiter{queue.length > 1 ? ` (${queue.length - 1} mehr)` : ''}
        </button>
      </div>
    </div>
  )
}
