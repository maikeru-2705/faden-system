/** A roll card for everyone: the latest check, group verdict, comparison or dice roll shows for a few seconds. */
import { useEffect, useRef, useState } from 'react'
import type { StoredEvent } from '@faden/game'

const SHOW_MS = 7000

interface Card {
  seq: number
  title: string
  lines: string[]
  tone: 'good' | 'bad' | 'plain'
}

function cardOf(e: StoredEvent): Card | null {
  const ev = e.event
  switch (ev.type) {
    case 'check': {
      const result = ev.large ? 'Großer Erfolg' : ev.success ? 'Erfolg' : ev.patzer ? 'Patzer' : 'Fehlschlag'
      return {
        seq: e.seq,
        title: `${ev.who}: ${ev.value}${ev.note ? ` (${ev.note})` : ''}`,
        lines: [`Gewürfelt ${ev.roll} · Chance ${ev.chance} %`, result],
        tone: ev.success ? 'good' : 'bad',
      }
    }
    case 'check/opposed':
      return {
        seq: e.seq,
        title: `Vergleichsprobe${ev.note ? `: ${ev.note}` : ''}`,
        lines: [
          `${ev.a.who} ${ev.a.roll} gegen ${ev.a.chance} % – ${ev.a.success ? 'Erfolg' : 'Fehlschlag'}`,
          `${ev.b.who} ${ev.b.roll} gegen ${ev.b.chance} % – ${ev.b.success ? 'Erfolg' : 'Fehlschlag'}`,
          `${ev.winner === 'a' ? ev.a.who : ev.b.who} gewinnt`,
        ],
        tone: 'plain',
      }
    case 'check/group':
      return {
        seq: e.seq,
        title: `Gruppenprobe${ev.note ? `: ${ev.note}` : ''}`,
        lines: [`${ev.successes} von ${ev.size} gelungen`, ev.success ? 'Die Gruppe schafft es' : 'Die Gruppe scheitert'],
        tone: ev.success ? 'good' : 'bad',
      }
    case 'dice/rolled':
      return {
        seq: e.seq,
        title: `${ev.from}: ${ev.results.length}W${ev.sides}`,
        lines: [ev.results.length > 1 ? `${ev.results.join(' + ')} = ${ev.total}` : String(ev.total)],
        tone: 'plain',
      }
    default:
      return null
  }
}

export function RollCard({ log }: { log: StoredEvent[] }) {
  // Only rolls that arrive while the page is open: what happened before is history, not news
  const since = useRef(log.at(-1)?.seq ?? 0)
  const [card, setCard] = useState<Card | null>(null)
  const last = log.at(-1)?.seq ?? 0
  useEffect(() => {
    const fresh = log.filter((e) => e.seq > since.current)
    since.current = last
    const next = fresh
      .map(cardOf)
      .filter((x): x is Card => !!x)
      .at(-1)
    if (next) setCard(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last])
  useEffect(() => {
    if (!card) return
    const t = setTimeout(() => setCard(null), SHOW_MS)
    return () => clearTimeout(t)
  }, [card])
  if (!card) return null
  return (
    <div className={`roll-card ${card.tone}`} role="status" aria-live="polite" onClick={() => setCard(null)}>
      <strong>{card.title}</strong>
      {card.lines.map((l, i) => (
        <p key={i}>{l}</p>
      ))}
    </div>
  )
}
