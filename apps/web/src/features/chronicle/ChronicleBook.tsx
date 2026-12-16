/** The chronicle as a reader: open quests first, then everything else, newest first. What the GM keeps hidden is not here. */
import { useState } from 'react'
import type { ChronicleEntry, ChronicleKind, GameState, QuestState } from '@faden/game'
import { Dialog } from '../../components/Dialog.tsx'

export const KIND_LABEL: Record<ChronicleKind, string> = { event: 'Ereignis', quest: 'Auftrag', place: 'Ort', person: 'Person' }
export const QUEST_LABEL: Record<QuestState, string> = { open: 'offen', done: 'erledigt', failed: 'gescheitert' }

const visible = (s: GameState) => (s.chronicle ?? []).filter((e) => !e.hidden)

export const openQuests = (s: GameState) => visible(s).filter((e) => e.kind === 'quest' && e.quest === 'open')
export const newestEntry = (s: GameState): ChronicleEntry | null => visible(s).at(-1) ?? null

function Entry({ e }: { e: ChronicleEntry }) {
  return (
    <article className="chronicle-entry">
      <header className="line-row">
        <strong className="grow">{e.title}</strong>
        <span className="badge">{KIND_LABEL[e.kind]}</span>
        {e.kind === 'quest' && e.quest && <span className={`badge quest-${e.quest}`}>{QUEST_LABEL[e.quest]}</span>}
        {e.hidden && <span className="badge enemy">versteckt</span>}
      </header>
      {e.when && <p className="muted small">{e.when}</p>}
      {e.text && <p className="chronicle-text">{e.text}</p>}
    </article>
  )
}

export function ChronicleBook({ state }: { state: GameState }) {
  const [filter, setFilter] = useState<ChronicleKind | 'all'>('all')
  const all = visible(state)
  const quests = all.filter((e) => e.kind === 'quest' && e.quest === 'open')
  const rest = all
    .filter((e) => !quests.includes(e))
    .filter((e) => filter === 'all' || e.kind === filter)
    .reverse()
  if (all.length === 0) return <p className="hint">Noch nichts aufgeschrieben. Die Spielleitung hält hier fest, was die Gruppe erlebt hat.</p>
  return (
    <div className="chronicle-book">
      {quests.length > 0 && (
        <section>
          <h3>Offene Aufträge</h3>
          {quests.map((e) => (
            <Entry key={e.id} e={e} />
          ))}
        </section>
      )}
      <section>
        <h3>Chronik</h3>
        <div className="line-row" role="group" aria-label="Filter">
          {(['all', 'event', 'quest', 'place', 'person'] as const).map((k) => (
            <button key={k} className="quiet" aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {k === 'all' ? 'Alle' : KIND_LABEL[k]}
            </button>
          ))}
        </div>
        {rest.map((e) => (
          <Entry key={e.id} e={e} />
        ))}
        {rest.length === 0 && <p className="hint">Nichts in dieser Auswahl.</p>}
      </section>
    </div>
  )
}

/** A card for the Start view: open quests at a glance and the whole chronicle on a click. */
export function ChronicleCard({ state, extra }: { state: GameState; extra?: React.ReactNode }) {
  const [shown, setShown] = useState(false)
  const quests = openQuests(state)
  const last = newestEntry(state)
  return (
    <section className="panel">
      <h2>Chronik</h2>
      {quests.length > 0 && (
        <ul className="list small">
          {quests.map((q) => (
            <li key={q.id}>
              <strong>{q.title}</strong>
            </li>
          ))}
        </ul>
      )}
      {last ? <p className="hint">Zuletzt: {last.title}</p> : <p className="hint">Noch nichts aufgeschrieben.</p>}
      <div className="button-row">
        <button onClick={() => setShown(true)}>Chronik lesen</button>
        {extra}
      </div>
      {shown && (
        <Dialog title="Chronik" onClose={() => setShown(false)} size="large" className="chronicle-dialog">
          <ChronicleBook state={state} />
        </Dialog>
      )}
    </section>
  )
}
