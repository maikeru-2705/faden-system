/**
 * Characters view of the GM (E-122, E-135, E-136): all characters and enemy templates in one place, by the GM's categories.
 * Characters (heirs, companions, NPCs) and templates are stored in the database like their categories (E-141). The player characters are at the top (creation, approval, sheet).
 *
 * Layout: the list on the left, the entry in sections in the middle (tabs instead of one long page),
 * on the right a card with the result (stats, weapons, abilities). Abilities and combat arts are chosen as
 * small cards with search. The draft is validated while typing with the same rules as on save.
 * Heirs additionally have “In game”: the sheet in the running game (occupy slots, grant, revoke).
 */
import { useImages } from '../../../lib/gameContext.tsx'
import { useEffect, useRef, useState } from 'react'
import { CharacterSchema, EnemySchema, type Character, type Enemy, type Category } from '@faden/content'
import type { GameState } from '@faden/game'
import type { CSSProperties } from 'react'
import type { Me } from '../../../lib/api.ts'
import { PlayerCharacterView } from '../../characters/Characters.tsx'
import { Creation } from '../../characters/Creation.tsx'
import { api, ApiError } from '../../../lib/api.ts'
import { content, contentFor, checkDraft } from '../../../lib/content.ts'
import { HeirSheet } from '../../characters/HeirSheet.tsx'
import { ROLE_NAME } from '../../game/UnitDetails.tsx'
import { Symbol } from '../../../components/Symbol.tsx'
import { idFromName } from '../mapTools.ts'
import { characterImageKey } from '@faden/shared'
import { Kind, Notice, Section, categoriesSorted, emptyCharacter, emptyEnemy, HEIR_SECTIONS, ENEMY_SECTIONS, sectionOfProblem } from './model.ts'
import { EnemyPreview, HeirPreview } from './previews.tsx'
import { HeirForm } from './HeirForm.tsx'
import { EnemyForm } from './EnemyForm.tsx'
import { CategoryForm } from './CategoryForm.tsx'

export function CharactersEditor({
  contentVersion,
  state: gameState,
  me,
  playerNames,
}: {
  contentVersion: number
  state: GameState
  me: Me
  playerNames: Record<string, string>
}) {
  const images = useImages()
  const [kind, setKind] = useState<Kind>('characters')
  /** Selected player character (instead of a content entry) or a new player character. */
  const [player, setPlayer] = useState<string | null>(null)
  const [newPlayer, setNewPlayer] = useState(false)
  /** Collapsed categories and the one being edited (`''` = new). */
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [catEditing, setCatEditing] = useState<string | null>(null)
  const [id, setId] = useState<string | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [character, setCharacter] = useState<Character | null>(null)
  const [enemy, setEnemy] = useState<Enemy | null>(null)
  const [saved, setSaved] = useState('')
  const [message, setMessage] = useState<Notice>(null)
  const [search, setSearch] = useState('')
  const [currentSection, setCurrentSection] = useState<Section>('base')
  const [problemList, setProblemList] = useState<string[]>([])

  // A handful of entries: cheap enough to sort on every render (and always current)
  const categories = categoriesSorted()
  const current = player || newPlayer ? null : kind === 'characters' ? character : enemy
  const changed = isNew || (!!current && JSON.stringify(current) !== saved)

  // Load the entry; if only new content arrives (e.g. a category was saved), an unsaved draft is kept
  const loaded = useRef<string | null>(null)
  useEffect(() => {
    if (isNew) return
    const key = `${kind}:${id}`
    const x = id ? (kind === 'characters' ? content.characters.get(id) : content.enemies.get(id)) : undefined
    // Same entry, unchanged on the server, but a draft is open: leave it
    if (loaded.current === key && changed && JSON.stringify(x ?? null) === saved) return
    loaded.current = key
    const copy = x ? structuredClone(x) : null
    if (kind === 'characters') setCharacter(copy as Character | null)
    else setEnemy(copy as Enemy | null)
    setSaved(JSON.stringify(copy))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isNew, kind, contentVersion])

  // Validation while typing (slightly delayed): same rules as on save
  useEffect(() => {
    if (!current || !changed) return setProblemList([])
    const t = setTimeout(() => {
      const pid = current.id || '__entwurf'
      const schema = kind === 'characters' ? CharacterSchema : EnemySchema
      const checked = schema.safeParse({ ...current, id: pid })
      setProblemList(checked.success ? checkDraft(kind, checked.data) : checked.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`))
    }, 350)
    return () => clearTimeout(t)
  }, [current, changed, kind])

  const choose = (a: Kind, x: string) => {
    if (a !== kind) setCurrentSection('base')
    setKind(a)
    setPlayer(null)
    setNewPlayer(false)
    setIsNew(false)
    setId(x)
    setMessage(null)
  }
  const choosePlayer = (x: string | null) => {
    setPlayer(x)
    setNewPlayer(x === null)
    setIsNew(false)
    setMessage(null)
  }
  /** New in a category: empty template of the matching kind. */
  const create = (k: Category) => {
    const a: Kind = k.kind === 'character' ? 'characters' : 'enemies'
    setKind(a)
    setPlayer(null)
    setNewPlayer(false)
    if (a === 'characters') setCharacter(emptyCharacter(k))
    else setEnemy(emptyEnemy(k))
    setIsNew(true)
    setCurrentSection('base')
    setMessage({ text: `Neu in „${k.name}“ – Namen eingeben, anpassen und speichern.`, good: true })
  }
  const copyItem = () => {
    if (!current) return
    const copy = structuredClone(current) as Character & Enemy
    copy.id = ''
    copy.name = `${current.name} (Kopie)`
    if (kind === 'characters') setCharacter(copy)
    else setEnemy(copy)
    setIsNew(true)
    setCurrentSection('base')
    setMessage({ text: 'Kopie – Namen ändern und speichern.', good: true })
  }
  const save = async () => {
    if (!current) return
    if (!current.name.trim()) return setMessage({ text: 'Bitte einen Namen eingeben.' })
    const assigned = [...content.characters.keys(), ...content.enemies.keys()]
    const nid = isNew ? idFromName(current.name, assigned) : current.id
    const schema = kind === 'characters' ? CharacterSchema : EnemySchema
    const checked = schema.safeParse({ ...current, id: nid })
    if (!checked.success)
      return setMessage({ text: 'Die Eingaben passen noch nicht.', problems: checked.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) })
    try {
      await api.saveContent([{ kind, id: nid, data: checked.data }])
      setIsNew(false)
      setId(nid)
      setMessage({ text: `Gespeichert („${nid}“). Gilt ab der nächsten Begegnung.`, good: true })
    } catch (err) {
      setMessage({ text: (err as Error).message, problems: err instanceof ApiError ? err.problemList : undefined })
    }
  }
  const discard = () => {
    if (isNew) {
      setIsNew(false)
      setMessage(null)
    } else if (kind === 'characters') setCharacter(JSON.parse(saved))
    else setEnemy(JSON.parse(saved))
  }
  const remove = async () => {
    if (!current) return
    try {
      await api.saveContent([{ kind, id: current.id, data: null }])
      setId(null)
      setMessage({ text: `„${current.name}“ gelöscht.`, good: true })
    } catch (err) {
      setMessage({ text: (err as Error).message, problems: err instanceof ApiError ? err.problemList : undefined })
    }
  }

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
  const category = current ? content.categories.get(current.category) : undefined
  const sections =
    kind === 'characters'
      ? HEIR_SECTIONS.filter((a) => a.id !== 'game' || (!isNew && !!character && content.characters.has(character.id) && !gameState.characters[character.id]))
      : ENEMY_SECTIONS
  const shown: Section = sections.some((a) => a.id === currentSection) ? currentSection : 'base'
  const problemSections = new Set(problemList.map((p) => sectionOfProblem(kind, p)))

  return (
    <main className="characters-workshop">
      <section className="panel characters-workshop-list">
        <div className="ability-search">
          <input type="search" placeholder="Alle Figuren durchsuchen …" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Suchen" />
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
              <Symbol name="plus" />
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
              <button className="category-toggle" aria-expanded={!closed.has(k.id)} onClick={() => toggle(k.id)}>
                <span className="category-pointer-arrow" aria-hidden="true">
                  {closed.has(k.id) ? '▸' : '▾'}
                </span>
                <span className="category-name">{k.name}</span>
                <span className="category-number" title={k.kind === 'character' ? 'Figuren' : 'Gegnervorlagen'}>
                  {total}
                </span>
              </button>
              <button className="quiet symbol" title={`Neu in „${k.name}“`} aria-label={`Neu in ${k.name}`} disabled={changed} onClick={() => create(k)}>
                <Symbol name="plus" />
              </button>
              <button
                className="quiet symbol"
                title="Kategorie bearbeiten"
                aria-label={`${k.name} bearbeiten`}
                aria-pressed={catEditing === k.id}
                onClick={() => setCatEditing(catEditing === k.id ? null : k.id)}
              >
                <Symbol name="gear" />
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
                          <strong>{x.name}</strong>
                          {'title' in x && gameState.assignment[x.id] && (
                            <span className="badge">{playerNames[gameState.assignment[x.id]!] ?? 'zugeteilt'}</span>
                          )}
                        </span>
                        <span className="ability-entry-text">
                          {'title' in x
                            ? [x.title, `Stufe ${x.level}`, content.classes.get(x.path.at(-1) ?? '')?.name].filter(Boolean).join(' · ')
                            : `${ROLE_NAME[x.role]} · ${x.line.map((l) => content.classes.get(l.classId)?.name ?? l.classId).join(' → ')}`}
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
            <Symbol name="plus" /> Kategorie
          </button>
        )}
      </section>

      {player || newPlayer ? (
        <section className="characters-workshop-player">
          {newPlayer ? (
            <Creation done={(newId) => (newId ? choosePlayer(newId) : setNewPlayer(false))} />
          ) : gameState.characters[player!] ? (
            <PlayerCharacterView key={player} f={gameState.characters[player!]!} state={gameState} me={me} />
          ) : (
            <p className="hint panel">Diese Spielerfigur gibt es nicht mehr.</p>
          )}
        </section>
      ) : !current ? (
        <section className="panel characters-workshop-empty">
          <p className="hint">
            Links eine Figur oder Gegnervorlage wählen, oder mit <strong>+</strong> neben einer Kategorie etwas Neues anlegen. Kategorien legst du unten mit „+
            Kategorie“ an; das Zahnrad ändert Name, Farbe und Reihenfolge.
          </p>
          <p className="hint">
            <strong>Figuren</strong> (Erben, Begleiter, NSCs) sind einzelne Personen mit fester Stufe und Inventar. <strong>Gegnervorlagen</strong> wachsen mit
            der Stufe und können beliebig oft in Begegnungen stehen.
          </p>
        </section>
      ) : (
        <>
          <section className="panel characters-workshop-form">
            <header className="workshop-header">
              <div>
                <span className="hint small workshop-header-kind">
                  {category && (
                    <span className="category-marker" style={{ '--category': category.color } as CSSProperties}>
                      {category.name}
                    </span>
                  )}
                  {kind === 'characters' ? 'Figur' : 'Gegnervorlage'}
                  {isNew ? ' · neu' : ` · ${current.id}`}
                </span>
                <h2>{current.name || 'Ohne Namen'}</h2>
              </div>
              <div className="button-row">
                {changed && <span className="badge gold">ungespeichert</span>}
                <button onClick={discard} disabled={!changed}>
                  Verwerfen
                </button>
                {!isNew && (
                  <button onClick={copyItem} disabled={changed} title="Als neuen Eintrag in derselben Kategorie kopieren">
                    Kopieren
                  </button>
                )}
                {!isNew && (
                  <button
                    className="danger"
                    onClick={remove}
                    disabled={changed}
                    title="Löschen (nicht, solange eine Begegnung sie nutzt oder ein Spieler sie spielt)"
                  >
                    Löschen
                  </button>
                )}
                <button
                  className="primary"
                  onClick={save}
                  disabled={!changed}
                  title={problemList.length ? 'Die Prüfung meldet noch Probleme; der Server lehnt sie ab.' : undefined}
                >
                  Speichern
                </button>
              </div>
              <div role="tablist" className="tab section-tab" aria-label="Abschnitte">
                {sections.map((a) => (
                  <button key={a.id} role="tab" aria-selected={shown === a.id} onClick={() => setCurrentSection(a.id)}>
                    {a.name}
                    {problemSections.has(a.id) && (
                      <span className="problem-dot" title="Hier passt noch etwas nicht" aria-label="Problem">
                        !
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </header>
            {message && (
              <div className={message.good ? 'hint' : 'warn'} role="status">
                {message.text}
                {message.problems?.length ? (
                  <ul className="rules">
                    {message.problems.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
            {problemList.length > 0 && (
              <details className="validation warn" open={problemList.length <= 3}>
                <summary>
                  {problemList.length === 1 ? 'Eine Sache passt noch nicht' : `${problemList.length} Dinge passen noch nicht`} – so würde der Server nicht
                  speichern.
                </summary>
                <ul className="rules">
                  {problemList.map((p) => (
                    <li key={p}>
                      <button className="quiet reference" onClick={() => setCurrentSection(sectionOfProblem(kind, p))}>
                        {p.replace(/^Figur [^:]+: |^Gegner [^:]+: /, '')}
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {kind === 'characters' && character && shown !== 'game' && <HeirForm f={character} setF={setCharacter} section={shown} />}
            {kind === 'characters' && character && shown === 'game' && (
              <div className="workshop-in-game">
                <p className="hint small">
                  Der Bogen im laufenden Spiel: Hier belegst du Fähigkeiten und Techniken (im Lager), verleihst und entziehst. Änderungen gelten sofort, ohne
                  Speichern.
                  {changed && ' Ungespeicherte Änderungen oben gelten hier noch nicht.'}
                </p>
                <HeirSheet
                  key={character.id}
                  c={contentFor(gameState)}
                  state={gameState}
                  id={character.id}
                  isGm
                  playing={false}
                  playerName={gameState.assignment[character.id] ? (playerNames[gameState.assignment[character.id]!] ?? 'ein Spieler') : null}
                  {...(images[characterImageKey(character.id)] ? { image: images[characterImageKey(character.id)] } : {})}
                />
              </div>
            )}
            {kind === 'enemies' && enemy && <EnemyForm g={enemy} setG={setEnemy} section={shown} state={gameState} />}
          </section>
          <aside className="panel characters-workshop-preview">
            {kind === 'characters' && character && (
              <HeirPreview f={{ ...character, id: character.id || '__neu' }} image={character.id ? images[characterImageKey(character.id)] : undefined} />
            )}
            {kind === 'enemies' && enemy && <EnemyPreview g={{ ...enemy, id: enemy.id || '__neu' }} />}
          </aside>
        </>
      )}
    </main>
  )
}
