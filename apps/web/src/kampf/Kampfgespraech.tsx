/**
 * Kampfgespräch (E-133): Vor dem ersten Kampf eines Helden mit einem Gegner spricht man – wie in Fire Emblem.
 * Gesicht neben der Sprechblase: Helden links, Gegner rechts; mit jedem Sprecher wechselt die Seite.
 * Klick, Enter oder Leertaste: Text ganz zeigen bzw. weiter; Esc überspringt das Gespräch.
 * Die Kampfszene wartet, bis das Gespräch vorbei ist. Gesicht = Porträt wie auf der Marke (E-137);
 * spricht dieselbe Figur weiter, bleibt die Blase stehen und nur der Text wechselt.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { UnitState, StoredEvent, GameState } from '@faden/game'
import { cropStyle, dialogueImage } from '../Ausschnitt.tsx'
import { sfx } from '../klang/sfx.ts'
import { useKeyLayer } from '../hooks/useKeyLayer.ts'
import { useDialogFocus } from '../hooks/useDialogFocus.ts'

type DialogueEvent = Extract<StoredEvent['event'], { type: 'dialogue/shown' }>
interface Speaker {
  name: string
  abbreviation: string
  side: 'player' | 'enemy'
  image: ReturnType<typeof dialogueImage>
}
export interface RunningDialogue {
  seq: number
  rows: Array<{ who: Speaker; text: string }>
}

const imageKey = (e: UnitState) => (e.source.kind === 'character' ? `figur_${e.source.id}` : `gegner_${e.source.template}`)

function speaker(e: UnitState | undefined, images: Record<string, number>, gameState: GameState, fallback: string): Speaker {
  if (!e) return { name: fallback, abbreviation: fallback.slice(0, 2), side: 'enemy', image: null }
  return { name: e.name, abbreviation: e.abbreviation, side: e.side, image: dialogueImage(imageKey(e), images, gameState) }
}

/** Neue Gespräche aus dem Protokoll in eine Schlange (nur was ab jetzt live passiert). */
export function useCombatDialogues(log: StoredEvent[], gameState: GameState, images: Record<string, number>) {
  const seen = useRef<number | null>(null)
  const [queue, setQueue] = useState<RunningDialogue[]>([])
  useEffect(() => {
    const last = log.at(-1)?.seq ?? 0
    if (seen.current === null) {
      seen.current = last
      return
    }
    if (last < seen.current) seen.current = last
    const isNew = log.filter((e) => e.seq > seen.current! && e.event.type === 'dialogue/shown')
    seen.current = Math.max(seen.current, last)
    if (!isNew.length) return
    const dialogues = isNew.map((e) => {
      const ev = e.event as DialogueEvent
      const g = speaker(gameState.units[ev.enemies], images, gameState, 'Gegner')
      const h = speaker(gameState.units[ev.hero], images, gameState, 'Held')
      return { seq: e.seq, rows: ev.rows.map((z) => ({ who: z.speaker === 'enemy' ? g : h, text: z.text })) }
    })
    setQueue((s) => [...s, ...dialogues])
  }, [log, gameState, images])
  const further = useCallback(() => setQueue((s) => s.slice(1)), [])
  return { current: queue[0] ?? null, further: further }
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

export function CombatDialogue({ dialogue: dialogue, done: done }: { dialogue: RunningDialogue; done: () => void }) {
  const [i, setI] = useState(0)
  const [visible, setVisible] = useState(0)
  const line = dialogue.rows[i]!
  const whole = visible >= line.text.length

  // Schreibmaschine: Buchstabe für Buchstabe (ohne Bewegung: sofort ganz)
  useEffect(() => {
    if (reduced()) return setVisible(line.text.length)
    setVisible(0)
    const t = setInterval(() => setVisible((n) => (n >= line.text.length ? (clearInterval(t), n) : n + 1)), 22)
    return () => clearInterval(t)
  }, [line])
  useEffect(() => {
    sfx('objective')
  }, [i])

  const further = useCallback(() => {
    if (!whole) return setVisible(line.text.length)
    if (i + 1 < dialogue.rows.length) setI(i + 1)
    else done()
  }, [whole, i, dialogue.rows.length, line.text.length, done])

  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef)
  useKeyLayer(
    (e) => {
      if (e.key === 'Escape') done()
      else if (e.key === 'Enter' || e.key === ' ') further()
      else return false
      return true
    },
    { level: 'scene' },
  )

  const side = line.who.side === 'player' ? 'links' : 'rechts'
  // Erste Zeile dieses Sprechers in Folge: solange er spricht, bleibt die Blase (kein neues Hereinfahren)
  let run = i
  while (run > 0 && dialogue.rows[run - 1]!.who === line.who) run--
  return (
    <div className="gespraech-hintergrund" ref={dialogRef} role="dialog" aria-modal="true" aria-label={`Gespräch: ${line.who.name}`} onClick={further}>
      <div className={`gespraech ${side} ${line.who.side}`} key={run}>
        <div
          className={`gespraech-gesicht ${line.who.image?.crop?.form ?? 'square'} ${line.who.image ? '' : 'ohne-bild'}`}
          style={line.who.image ? cropStyle(line.who.image.url, line.who.image.crop) : undefined}
        >
          {!line.who.image && line.who.abbreviation}
        </div>
        <div className="gespraech-blase">
          <div className="gespraech-name">{line.who.name}</div>
          <p className="gespraech-text" aria-live="polite">
            {line.text.slice(0, visible)}
            <span className="gespraech-rest" aria-hidden="true">
              {line.text.slice(visible)}
            </span>
          </p>
          <div className="gespraech-fuss">
            <span className="hinweis">Esc überspringt</span>
            <span className={`gespraech-weiter ${whole ? 'bereit' : ''}`} aria-hidden="true">
              ▶
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
