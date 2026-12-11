/**
 * Aufstiegsanzeige für alle am Tisch (06 M2): erscheint, wenn ein `figur/aufstieg` live eintrifft.
 * Neu Gelerntes (E-112) steht mit im Aufstieg derselben Figur oder bekommt eine eigene Anzeige (z. B. nach Training).
 */
import { useEffect, useRef, useState } from 'react'
import { STAT_KEYS, type Stats } from '@faden/rules'
import type { StoredEvent, GameState } from '@faden/game'
import { content, artName } from '../inhalt.ts'
import { STAT_LABEL } from './bogen.ts'
import { useDialogFocus } from '../hooks/useDialogFocus.ts'
import { useKeyLayer } from '../hooks/useKeyLayer.ts'

interface Display {
  seq: number
  figur: string
  name: string
  stufe: number
  klasse: string
  /** Fehlt bei reinem Lernen (ohne Aufstieg). */
  gewinne?: Stats
  werte?: Stats
  gelernt: string[]
}

type Ev<T extends string> = Extract<StoredEvent['ereignis'], { typ: T }>

export function LevelUp({ protokoll: log, stand: gameState }: { protokoll: StoredEvent[]; stand: GameState }) {
  const seen = useRef<number | null>(null)
  const [queue, setQueue] = useState<Display[]>([])

  useEffect(() => {
    const last = log.at(-1)?.seq ?? 0
    // Beim ersten Laden nichts zeigen: nur, was ab jetzt live passiert
    if (seen.current === null) {
      seen.current = last
      return
    }
    // Nach „Zurücknehmen“ ist das Protokoll kürzer: dort weiterzählen
    if (last < seen.current) seen.current = last
    const isNew = log.filter((e) => e.seq > seen.current! && (e.ereignis.typ === 'figur/aufstieg' || e.ereignis.typ === 'figur/gelernt'))
    seen.current = Math.max(seen.current, last)
    if (isNew.length === 0) return
    const show: Display[] = []
    for (const e of isNew) {
      const id = (e.ereignis as Ev<'figur/aufstieg' | 'figur/gelernt'>).figur
      const f = gameState.figuren[id]
      const heir = f ? undefined : content.figuren.get(id)
      const base = {
        seq: e.seq,
        figur: id,
        name: f?.erschaffung.name ?? heir?.name ?? id,
        stufe: f?.stufe ?? heir?.stufe ?? 0,
        klasse: content.klassen.get(f?.klasse ?? heir?.pfad.at(-1) ?? '')?.name ?? '',
      }
      if (e.ereignis.typ === 'figur/gelernt') {
        const ev = e.ereignis as Ev<'figur/gelernt'>
        const names = [...ev.faehigkeiten.map((id) => content.faehigkeiten.get(id)?.name ?? id), ...ev.kuenste.map((id) => `Technik: ${artName(id)}`)]
        // Gehört zum letzten Aufstieg derselben Figur in diesem Schub
        const add = [...show].reverse().find((a) => a.figur === ev.figur && a.gewinne)
        if (add) add.gelernt.push(...names)
        else show.push({ ...base, gelernt: names })
        continue
      }
      const ev = e.ereignis as Ev<'figur/aufstieg'>
      // Werte zum Zeitpunkt dieses Aufstiegs: aktueller Stand minus alle späteren Aufstiege derselben Figur
      const stats = { ...(f?.werte ?? ev.gewinne) }
      for (const later of log) {
        const x = later.ereignis
        if (later.seq <= e.seq || x.typ !== 'figur/aufstieg' || x.figur !== ev.figur) continue
        for (const k of STAT_KEYS) stats[k] -= x.gewinne[k]
      }
      show.push({ ...base, stufe: ev.stufe, gewinne: ev.gewinne, werte: stats, gelernt: [] })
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
        <p className="aufstieg-oben">{a.gewinne ? 'Stufenaufstieg!' : 'Neu gelernt!'}</p>
        <h2 id="aufstieg-titel">
          {a.name}{' '}
          <span>
            · {a.klasse}
            {a.gewinne ? ` · Stufe ${a.stufe}` : ''}
          </span>
        </h2>
        {a.gewinne && a.werte && (
          <ul className="aufstieg-werte">
            {STAT_KEYS.map((k, i) => (
              <li key={k} className={a.gewinne![k] > 0 ? 'gestiegen' : ''} style={{ animationDelay: `${200 + i * 120}ms` }}>
                <span>{STAT_LABEL[k]}</span>
                <strong>{a.werte![k]}</strong>
                <em>{a.gewinne![k] > 0 ? `+${a.gewinne![k]}` : ''}</em>
              </li>
            ))}
          </ul>
        )}
        {a.gelernt.length > 0 && (
          <div className="aufstieg-gelernt">
            {a.gewinne && <p className="aufstieg-oben">Neu gelernt</p>}
            <ul>
              {a.gelernt.map((n) => (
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
