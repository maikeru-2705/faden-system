/** Left column of the characters view: search, the player characters, and the GM's categories with their entries. */
import { useState, type CSSProperties, type ReactNode } from 'react'
import { GameIcon } from '../../../components/GameIcon.tsx'
import { classIcon, familyIcon } from '../../../lib/gameIcons.ts'
import { type Character, type Enemy, type Category, ENEMY_ROLE_LABEL } from '@faden/content'
import type { GameState } from '@faden/game'
import { content } from '../../../lib/content.ts'
import { Icon } from '../../../components/Icon.tsx'
import type { Notice } from '../Notice.tsx'
import { Kind, categoriesSorted } from './model.ts'
import { CategoryForm } from './CategoryForm.tsx'

/** The picture of a character's latest class; a plain person when it has none or the class is unknown. */
const classIconById = (id: string | undefined) => {
  const k = id ? content.classes.get(id) : undefined
  return k ? classIcon(k) : 'broadsword'
}

export function CharacterList({
  collapseButton,
  state: gameState,
  playerNames,
  kind,
  id,
  isNew,
  player,
  newPlayer,
  changed,
  choose,
  choosePlayer,
  create,
  setMessage,
}: {
  /** Collapses the list (SideList). */
  collapseButton: ReactNode
  state: GameState
  playerNames: Record<string, string>
  kind: Kind
  id: string | null
  isNew: boolean
  player: string | null
  newPlayer: boolean
  /** Unsaved changes: switching to another entry is blocked */
  changed: boolean
  choose: (kind: Kind, id: string) => void
  /** null: a new player character */
  choosePlayer: (id: string | null) => void
  create: (category: Category) => void
  setMessage: (m: Notice) => void
}) {
  /** Collapsed categories and the one being edited (`''` = new). */
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [catEditing, setCatEditing] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  // A handful of entries: cheap enough to sort on every render (and always current)
  const categories = categoriesSorted()

  const fits = (name: string) => !search || name.toLowerCase().includes(search.toLowerCase())
  const playerCharacters = Object.values(gameState.characters).filter((x) => fits(x.creation.name))
  const groups = categories.map((k) => ({
    k,
    entries: ((k.kind === 'character' ? [...content.characters.values()] : [...content.enemies.values()]) as Array<Character | Enemy>).filter(
      (x) => x.category === k.id && fits(x.name),
    ),
    total: (k.kind === 'character' ? [...content.characters.values()] : [...content.enemies.values()]).filter((x) => x.category === k.id).length,
  }))
  const toggle = (kid: string) => setClosed((s) => (s.has(kid) ? new Set([...s].filter((x) => x !== kid)) : new Set([...s, kid])))

  return (
    <section className="panel characters-workshop-list">
      <div className="ability-search side-list-top">
        <input type="search" placeholder="Alle Figuren durchsuchen …" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Suchen" />
        {collapseButton}
      </div>
      {/* Player characters: fixed group at the top (creation, approval, sheet) */}
      <div className="category-group" style={{ '--category': 'var(--player)' } as CSSProperties}>
        <div className="category-header">
          <button className="category-toggle" aria-expanded={!closed.has('__spieler')} onClick={() => toggle('__spieler')}>
            <span className="category-pointer-arrow" aria-hidden="true">
              {closed.has('__spieler') ? '▸' : '▾'}
            </span>
            <span className="category-name">Spielerfiguren</span>
            <span className="category-number">{Object.keys(gameState.characters).length}</span>
          </button>
          <button
            className="quiet symbol"
            title="Neue Spielerfigur erschaffen"
            aria-label="Neue Spielerfigur"
            disabled={changed}
            onClick={() => choosePlayer(null)}
          >
            <Icon name="plus" />
          </button>
        </div>
        {!closed.has('__spieler') && (
          <ul className="workshop-entries">
            {playerCharacters.length === 0 && (
              <li className="hint small category-empty">
                {search ? 'Kein Treffer.' : 'Noch keine. Spieler erschaffen ihre Figuren selbst und reichen sie ein.'}
              </li>
            )}
            {playerCharacters.map((x) => (
              <li key={x.id}>
                <button className={`ability-entry ${x.id === player ? 'selected' : ''}`} disabled={changed} onClick={() => choosePlayer(x.id)}>
                  <span className="ability-entry-header">
                    <strong>{x.creation.name}</strong>
                    {x.status !== 'released' && <span className="badge gold">{x.status === 'submitted' ? 'wartet' : 'zurück'}</span>}
                  </span>
                  <span className="ability-entry-text">
                    {[x.status === 'released' ? `${content.classes.get(x.classId)?.name ?? ''} · Stufe ${x.level}` : null, x.ownerName]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {groups.map(({ k, entries, total }) => (
        <div key={k.id} className="category-group" style={{ '--category': k.color } as CSSProperties}>
          <div className="category-header">
            <button className="category-toggle" aria-expanded={!closed.has(k.id)} onClick={() => toggle(k.id)} title={k.name}>
              <span className="category-pointer-arrow" aria-hidden="true">
                {closed.has(k.id) ? '▸' : '▾'}
              </span>
              <span className="category-name">{k.name}</span>
              <span className="category-number" title={k.kind === 'character' ? 'Figuren' : 'Gegnervorlagen'}>
                {total}
              </span>
            </button>
            <button className="quiet symbol" title={`Neu in „${k.name}“`} aria-label={`Neu in ${k.name}`} disabled={changed} onClick={() => create(k)}>
              <Icon name="plus" />
            </button>
            <button
              className="quiet symbol"
              title="Kategorie bearbeiten"
              aria-label={`${k.name} bearbeiten`}
              aria-pressed={catEditing === k.id}
              onClick={() => setCatEditing(catEditing === k.id ? null : k.id)}
            >
              <Icon name="gear" />
            </button>
          </div>
          {catEditing === k.id && <CategoryForm k={k} count={total} all={categories} done={() => setCatEditing(null)} report={setMessage} />}
          {!closed.has(k.id) && (
            <ul className="workshop-entries">
              {entries.length === 0 && <li className="hint small category-empty">{search ? 'Kein Treffer.' : 'Leer – mit + etwas anlegen.'}</li>}
              {entries.map((x) => {
                const a: Kind = k.kind === 'character' ? 'characters' : 'enemies'
                const selected = !player && !newPlayer && !isNew && a === kind && x.id === id
                return (
                  <li key={x.id}>
                    <button
                      className={`ability-entry ${selected ? 'selected' : ''}`}
                      disabled={changed && !selected}
                      title={changed && !selected ? 'Erst speichern oder verwerfen' : undefined}
                      onClick={() => choose(a, x.id)}
                    >
                      <span className="ability-entry-header">
                        <GameIcon name={'title' in x ? classIconById(x.path.at(-1)) : familyIcon(x.family)} size={20} />
                        <strong>{x.name}</strong>
                        {'title' in x && gameState.assignment[x.id] && <span className="badge">{playerNames[gameState.assignment[x.id]!] ?? 'zugeteilt'}</span>}
                      </span>
                      <span className="ability-entry-text">
                        {'title' in x
                          ? [x.title, `Stufe ${x.level}`, content.classes.get(x.path.at(-1) ?? '')?.name].filter(Boolean).join(' · ')
                          : `${ENEMY_ROLE_LABEL[x.role]} · ${x.line.map((l) => content.classes.get(l.classId)?.name ?? l.classId).join(' → ')}`}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      ))}
      {catEditing === '' ? (
        <CategoryForm k={null} count={0} all={categories} done={() => setCatEditing(null)} report={setMessage} />
      ) : (
        <button className="quiet" onClick={() => setCatEditing('')}>
          <Icon name="plus" /> Kategorie
        </button>
      )}
    </section>
  )
}
