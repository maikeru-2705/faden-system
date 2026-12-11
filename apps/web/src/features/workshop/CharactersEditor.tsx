/**
 * Characters view of the GM (E-122, E-135, E-136): all characters and enemy templates in one place, by the GM's categories.
 * Characters (heirs, companions, NPCs) and templates are stored in the database like their categories (E-141). The player characters are at the top (creation, approval, sheet).
 *
 * Layout: the list on the left, the entry in sections in the middle (tabs instead of one long page),
 * on the right a card with the result (stats, weapons, abilities). Abilities and combat arts are chosen as
 * small cards with search. The draft is validated while typing with the same rules as on save.
 * Heirs additionally have “In game”: the sheet in the running game (occupy slots, grant, revoke).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  classCap,
  enemyUnit,
  characterUnit,
  characterAbilities,
  characterMental,
  characterWeapons,
  CharacterSchema,
  learnedAbilities,
  learnedArts,
  EnemySchema,
  CREATION,
  SLOTS,
  spellsOf,
  type Content,
  type Character,
  type Enemy,
  type Category,
} from '@faden/content'
import {
  attackPower,
  attackSpeed,
  avoid,
  critAvoid,
  critRate,
  hitRate,
  protection,
  RANKS,
  STAT_KEYS,
  WEAPON_TYPES,
  type CombatUnit,
  type Rank,
} from '@faden/rules'
import type { Command, GameState } from '@faden/game'
import type { CSSProperties } from 'react'
import type { Me } from '../../lib/api.ts'
import { PlayerCharacterView } from '../characters/Characters.tsx'
import { Creation } from '../characters/Creation.tsx'
import { api, ApiError } from '../../lib/api.ts'
import { content, heroOptions, contentFor, checkDraft } from '../../lib/content.ts'
import { DialoguesEditor } from './DialoguesEditor.tsx'
import { WEAPON_TYPE_NAME, STAT_LABEL } from '../characters/sheetData.ts'
import { HeirSheet } from '../characters/HeirSheet.tsx'
import { FAMILY_NAME, ROLE_NAME } from '../game/UnitDetails.tsx'
import { STAT_EXPLANATION } from '../../lib/explanations.ts'
import { Symbol } from '../../components/Symbol.tsx'
import { idFromName } from './mapTools.ts'
import { characterImageKey } from '@faden/shared'

type Kind = 'characters' | 'enemies'
type Notice = { text: string; problems?: string[]; good?: boolean } | null
const MENTAL = ['knowledge', 'wisdom', 'will', 'wish'] as const
const LEVEL_NAME: Record<string, string> = {
  base: 'Grund',
  beginner: 'Anfänger',
  specialist: 'Spezialist',
  advanced: 'Fortgeschritten',
  master: 'Meister',
  lore: 'Lore',
}

const HEIR_SECTIONS = [
  { id: 'base', name: 'Grunddaten' },
  { id: 'class', name: 'Klasse & Werte' },
  { id: 'weapons', name: 'Waffen' },
  { id: 'abilities', name: 'Fähigkeiten' },
  { id: 'profile', name: 'Steckbrief' },
  { id: 'game', name: 'Im Spiel' },
] as const
const ENEMY_SECTIONS = [
  { id: 'base', name: 'Grunddaten' },
  { id: 'stats', name: 'Werte' },
  { id: 'line', name: 'Klassen & Waffen' },
  { id: 'abilities', name: 'Fähigkeiten' },
  { id: 'dialogues', name: 'Gespräche' },
] as const
type Section = (typeof HEIR_SECTIONS)[number]['id'] | (typeof ENEMY_SECTIONS)[number]['id']

/** Which section a validation problem concerns (for the marker on the tab). */
function sectionOfProblem(kind: Kind, p: string): Section {
  const t = p.toLowerCase()
  if (kind === 'enemies')
    return /gespräch/.test(t)
      ? 'dialogues'
      : /linie|klasse|waffe/.test(t)
        ? 'line'
        : /fähigkeit|faehigkeit/.test(t)
          ? 'abilities'
          : /basis|wachstum/.test(t)
            ? 'stats'
            : 'base'
  if (/technik|fähigkeit|faehigkeit|ausgerüstet|ausgeruestet|persoenlich/.test(t)) return 'abilities'
  if (/waffe|gegenstand|inventar|kann .* nicht führen|braucht rang/.test(t)) return 'weapons'
  if (/pfad|klasse|stufe|basis|wachstum|anlage|erschaffung|rang/.test(t)) return 'class'
  if (/steckbrief/.test(t)) return 'profile'
  return 'base'
}

/** Categories in the GM's order. */
const categoriesSorted = (): Category[] => [...content.categories.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))

/** First base class with a weapon of its main type (for empty templates). */
function startClass() {
  const classId = [...content.classes.values()].find((k) => k.playable && k.level === 'base') ?? [...content.classes.values()][0]!
  const kind = classId.weapons.main[0]!
  const weapon = [...content.weapons.values()]
    .filter((w) => w.kind === kind && !w.natural && !w.spell)
    .sort((a, b) => RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank))[0]
  return { classId: classId, kind: kind, weapon: weapon }
}

/** Empty character that already satisfies the creation rules (12 points, 350 % growth, aptitudes 16). */
function emptyCharacter(k: Category): Character {
  const E = CREATION
  const { classId: classId, kind: kind, weapon: weapon } = startClass()
  const base = Object.fromEntries(
    STAT_KEYS.map((s) => [s, s === 'hp' ? E.baseline.hp : E.baseline.other + (['str', 'mag', 'spd', 'dex', 'def', 'res'].includes(s) ? 2 : 0)]),
  ) as Character['base']
  const growthRates = Object.fromEntries(STAT_KEYS.map((s) => [s, s === 'hp' ? 70 : 35])) as Character['growthRates']
  const aptitudes = Object.fromEntries(MENTAL.map((m) => [m, E.aptitudeSum / MENTAL.length])) as Character['aptitudes']
  const personal = [...content.abilities.values()].find((x) => x.source === 'personal' && !x.level)
  return {
    id: '',
    name: '',
    category: k.id,
    title: '',
    description: '',
    path: [classId.id],
    level: 1,
    base: base,
    growthRates: growthRates,
    aptitudes: aptitudes,
    personal: personal?.id ?? '',
    extraAbilities: [],
    ranks: { [kind]: weapon?.rank ?? 'E' },
    inventory: weapon ? [weapon.id] : [],
    combatArts: [],
  }
}

/** Empty enemy template: stats like a freshly created character, one tier of the line. */
function emptyEnemy(k: Category): Enemy {
  const f = emptyCharacter(k)
  const { classId: classId, weapon: weapon } = startClass()
  return {
    id: '',
    name: '',
    category: k.id,
    family: 'human',
    role: 'standard',
    base: f.base,
    growthRates: f.growthRates,
    line: [{ fromLevel: 1, classId: classId.id, weapon: weapon?.id ?? '' }],
    tags: [],
    actionsPerPhase: 1,
    abilities: [],
    dialogues: [],
    description: '',
  }
}

const num = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? 0 : Math.trunc(Number(v)))
const list = (v: string) =>
  v
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)

export function CharactersEditor({
  contentVersion: contentVersion,
  state: gameState,
  me: me,
  command: command,
  images: images,
  playerNames: playerNames,
}: {
  contentVersion: number
  state: GameState
  me: Me
  command: (b: Command) => Promise<string | null>
  images: Record<string, number>
  playerNames: Record<string, string>
}) {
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
      await api.saveContent([{ kind: kind, id: nid, data: checked.data }])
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
      await api.saveContent([{ kind: kind, id: current.id, data: null }])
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
    <main className="figuren-werkstatt">
      <section className="panel figuren-werkstatt-liste">
        <div className="faeh-suche">
          <input type="search" placeholder="Alle Figuren durchsuchen …" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Suchen" />
        </div>
        {/* Player characters: fixed group at the top (creation, approval, sheet) */}
        <div className="kategorie-gruppe" style={{ '--kat': 'var(--spieler)' } as CSSProperties}>
          <div className="kategorie-kopf">
            <button className="kategorie-umschalter" aria-expanded={!closed.has('__spieler')} onClick={() => toggle('__spieler')}>
              <span className="kategorie-pfeil" aria-hidden="true">
                {closed.has('__spieler') ? '▸' : '▾'}
              </span>
              <span className="kategorie-name">Spielerfiguren</span>
              <span className="kategorie-zahl">{Object.keys(gameState.characters).length}</span>
            </button>
            <button
              className="leise symbol"
              title="Neue Spielerfigur erschaffen"
              aria-label="Neue Spielerfigur"
              disabled={changed}
              onClick={() => choosePlayer(null)}
            >
              <Symbol name="plus" />
            </button>
          </div>
          {!closed.has('__spieler') && (
            <ul className="werkstatt-eintraege">
              {playerCharacters.length === 0 && (
                <li className="hinweis klein kategorie-leer">
                  {search ? 'Kein Treffer.' : 'Noch keine. Spieler erschaffen ihre Figuren selbst und reichen sie ein.'}
                </li>
              )}
              {playerCharacters.map((x) => (
                <li key={x.id}>
                  <button className={`faeh-eintrag ${x.id === player ? 'gewaehlt' : ''}`} disabled={changed} onClick={() => choosePlayer(x.id)}>
                    <span className="faeh-eintrag-kopf">
                      <strong>{x.creation.name}</strong>
                      {x.status !== 'released' && <span className="abzeichen gold">{x.status === 'submitted' ? 'wartet' : 'zurück'}</span>}
                    </span>
                    <span className="faeh-eintrag-text">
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
        {groups.map(({ k, entries: entries, total: total }) => (
          <div key={k.id} className="kategorie-gruppe" style={{ '--kat': k.color } as CSSProperties}>
            <div className="kategorie-kopf">
              <button className="kategorie-umschalter" aria-expanded={!closed.has(k.id)} onClick={() => toggle(k.id)}>
                <span className="kategorie-pfeil" aria-hidden="true">
                  {closed.has(k.id) ? '▸' : '▾'}
                </span>
                <span className="kategorie-name">{k.name}</span>
                <span className="kategorie-zahl" title={k.kind === 'character' ? 'Figuren' : 'Gegnervorlagen'}>
                  {total}
                </span>
              </button>
              <button className="leise symbol" title={`Neu in „${k.name}“`} aria-label={`Neu in ${k.name}`} disabled={changed} onClick={() => create(k)}>
                <Symbol name="plus" />
              </button>
              <button
                className="leise symbol"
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
              <ul className="werkstatt-eintraege">
                {entries.length === 0 && <li className="hinweis klein kategorie-leer">{search ? 'Kein Treffer.' : 'Leer – mit + etwas anlegen.'}</li>}
                {entries.map((x) => {
                  const a: Kind = k.kind === 'character' ? 'characters' : 'enemies'
                  const selected = !player && !newPlayer && !isNew && a === kind && x.id === id
                  return (
                    <li key={x.id}>
                      <button
                        className={`faeh-eintrag ${selected ? 'gewaehlt' : ''}`}
                        disabled={changed && !selected}
                        title={changed && !selected ? 'Erst speichern oder verwerfen' : undefined}
                        onClick={() => choose(a, x.id)}
                      >
                        <span className="faeh-eintrag-kopf">
                          <strong>{x.name}</strong>
                          {'title' in x && gameState.assignment[x.id] && (
                            <span className="abzeichen">{playerNames[gameState.assignment[x.id]!] ?? 'zugeteilt'}</span>
                          )}
                        </span>
                        <span className="faeh-eintrag-text">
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
          <button className="leise" onClick={() => setCatEditing('')}>
            <Symbol name="plus" /> Kategorie
          </button>
        )}
      </section>

      {player || newPlayer ? (
        <section className="figuren-werkstatt-spieler">
          {newPlayer ? (
            <Creation command={command} done={(newId) => (newId ? choosePlayer(newId) : setNewPlayer(false))} />
          ) : gameState.characters[player!] ? (
            <PlayerCharacterView key={player} f={gameState.characters[player!]!} state={gameState} me={me} command={command} images={images} />
          ) : (
            <p className="hinweis panel">Diese Spielerfigur gibt es nicht mehr.</p>
          )}
        </section>
      ) : !current ? (
        <section className="panel figuren-werkstatt-leer">
          <p className="hinweis">
            Links eine Figur oder Gegnervorlage wählen, oder mit <strong>+</strong> neben einer Kategorie etwas Neues anlegen. Kategorien legst du unten mit „+
            Kategorie“ an; das Zahnrad ändert Name, Farbe und Reihenfolge.
          </p>
          <p className="hinweis">
            <strong>Figuren</strong> (Erben, Begleiter, NSCs) sind einzelne Personen mit fester Stufe und Inventar. <strong>Gegnervorlagen</strong> wachsen mit
            der Stufe und können beliebig oft in Begegnungen stehen.
          </p>
        </section>
      ) : (
        <>
          <section className="panel figuren-werkstatt-form">
            <header className="werkstatt-kopf">
              <div>
                <span className="hinweis klein werkstatt-kopf-art">
                  {category && (
                    <span className="kategorie-marke" style={{ '--kat': category.color } as CSSProperties}>
                      {category.name}
                    </span>
                  )}
                  {kind === 'characters' ? 'Figur' : 'Gegnervorlage'}
                  {isNew ? ' · neu' : ` · ${current.id}`}
                </span>
                <h2>{current.name || 'Ohne Namen'}</h2>
              </div>
              <div className="knopf-reihe">
                {changed && <span className="abzeichen gold">ungespeichert</span>}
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
                    className="gefahr"
                    onClick={remove}
                    disabled={changed}
                    title="Löschen (nicht, solange eine Begegnung sie nutzt oder ein Spieler sie spielt)"
                  >
                    Löschen
                  </button>
                )}
                <button
                  className="primaer"
                  onClick={save}
                  disabled={!changed}
                  title={problemList.length ? 'Die Prüfung meldet noch Probleme; der Server lehnt sie ab.' : undefined}
                >
                  Speichern
                </button>
              </div>
              <div role="tablist" className="reiter abschnitt-reiter" aria-label="Abschnitte">
                {sections.map((a) => (
                  <button key={a.id} role="tab" aria-selected={shown === a.id} onClick={() => setCurrentSection(a.id)}>
                    {a.name}
                    {problemSections.has(a.id) && (
                      <span className="problem-punkt" title="Hier passt noch etwas nicht" aria-label="Problem">
                        !
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </header>
            {message && (
              <div className={message.good ? 'hinweis' : 'warn'} role="status">
                {message.text}
                {message.problems?.length ? (
                  <ul className="regeln">
                    {message.problems.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
            {problemList.length > 0 && (
              <details className="pruefung warn" open={problemList.length <= 3}>
                <summary>
                  {problemList.length === 1 ? 'Eine Sache passt noch nicht' : `${problemList.length} Dinge passen noch nicht`} – so würde der Server nicht
                  speichern.
                </summary>
                <ul className="regeln">
                  {problemList.map((p) => (
                    <li key={p}>
                      <button className="leise verweis" onClick={() => setCurrentSection(sectionOfProblem(kind, p))}>
                        {p.replace(/^Figur [^:]+: |^Gegner [^:]+: /, '')}
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {kind === 'characters' && character && shown !== 'game' && <HeirForm f={character} setF={setCharacter} section={shown} />}
            {kind === 'characters' && character && shown === 'game' && (
              <div className="werkstatt-im-spiel">
                <p className="hinweis klein">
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
                  command={command}
                  {...(images[characterImageKey(character.id)] ? { image: images[characterImageKey(character.id)] } : {})}
                />
              </div>
            )}
            {kind === 'enemies' && enemy && <EnemyForm g={enemy} setG={setEnemy} section={shown} state={gameState} />}
          </section>
          <aside className="panel figuren-werkstatt-vorschau">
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

// ── Building blocks ────────────────────────────────────────────────────────────────

/** Choose the category of a character or template (only categories of the same kind). */
function CategorySelect({ kind: kind, value: value, set: set }: { kind: Category['kind']; value: string; set: (k: string) => void }) {
  const fitting = categoriesSorted().filter((k) => k.kind === kind)
  return (
    <select value={value} onChange={(e) => set(e.target.value)}>
      {!fitting.some((k) => k.id === value) && <option value={value}>{value || '– wählen –'}</option>}
      {fitting.map((k) => (
        <option key={k.id} value={k.id}>
          {k.name}
        </option>
      ))}
    </select>
  )
}

/** Create or change a category: name, kind (only while empty), color, order, delete (only when empty). */
function CategoryForm({
  k,
  count: count,
  all: all,
  done: done,
  report: report,
}: {
  k: Category | null
  count: number
  all: Category[]
  done: () => void
  report: (m: Notice) => void
}) {
  const [name, setName] = useState(k?.name ?? '')
  const [kind, setKind] = useState<Category['kind']>(k?.kind ?? 'template')
  const [color, setColor] = useState(k?.color ?? '#8a8f98')
  const error = (err: unknown) => report({ text: (err as Error).message, problems: err instanceof ApiError ? err.problemList : undefined })
  const data = (x: Category, order = x.order) => ({ name: x.name, kind: x.kind, color: x.color, order: order })
  const save = async () => {
    if (!name.trim()) return report({ text: 'Bitte einen Namen für die Kategorie eingeben.' })
    const id =
      k?.id ??
      idFromName(
        name,
        all.map((x) => x.id),
      )
    const order = k?.order ?? Math.max(0, ...all.map((x) => x.order)) + 1
    try {
      await api.saveContent([{ kind: 'categories', id, data: { name: name.trim(), kind: kind, color: color, order: order } }])
      report({ text: k ? `Kategorie „${name.trim()}“ gespeichert.` : `Kategorie „${name.trim()}“ angelegt.`, good: true })
      done()
    } catch (err) {
      error(err)
    }
  }
  const shift = async (d: -1 | 1) => {
    if (!k) return
    const i = all.findIndex((x) => x.id === k.id)
    const j = i + d
    if (j < 0 || j >= all.length) return
    const isNew = [...all]
    ;[isNew[i], isNew[j]] = [isNew[j]!, isNew[i]!]
    try {
      await api.saveContent(isNew.map((x, n) => ({ kind: 'categories' as const, id: x.id, data: data(x, n) })))
    } catch (err) {
      error(err)
    }
  }
  const remove = async () => {
    if (!k) return
    try {
      await api.saveContent([{ kind: 'categories', id: k.id, data: null }])
      report({ text: `Kategorie „${k.name}“ gelöscht.`, good: true })
      done()
    } catch (err) {
      error(err)
    }
  }
  const i = k ? all.findIndex((x) => x.id === k.id) : -1
  return (
    <div className="kategorie-formular">
      <label>
        Name
        <input
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void save()}
          placeholder="z. B. Banditen, NSCs Ostmark"
        />
      </label>
      <div className="kategorie-formular-zeile">
        <label>
          Art
          <select
            value={kind}
            disabled={!!k && count > 0}
            title={k && count > 0 ? 'Erst leeren, dann die Art ändern' : undefined}
            onChange={(e) => setKind(e.target.value as Category['kind'])}
          >
            <option value="template">Gegnervorlagen</option>
            <option value="character">Figuren</option>
          </select>
        </label>
        <label>
          Farbe
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        </label>
      </div>
      <div className="knopf-reihe">
        <button className="primaer" onClick={save}>
          {k ? 'Speichern' : 'Anlegen'}
        </button>
        <button className="leise" onClick={done}>
          Abbrechen
        </button>
        {k && (
          <>
            <button className="leise symbol" aria-label="Nach oben" title="Nach oben" disabled={i <= 0} onClick={() => shift(-1)}>
              ↑
            </button>
            <button className="leise symbol" aria-label="Nach unten" title="Nach unten" disabled={i === all.length - 1} onClick={() => shift(1)}>
              ↓
            </button>
            <button className="gefahr" disabled={count > 0} title={count > 0 ? 'Nur leere Kategorien lassen sich löschen' : undefined} onClick={remove}>
              Löschen
            </button>
          </>
        )}
      </div>
    </div>
  )
}

function Tile({ title: trackTitle, children, wide: wide, help: helpText }: { title: string; children: ReactNode; wide?: boolean; help?: string }) {
  return (
    <label className={wide ? 'breit' : ''}>
      {trackTitle}
      {children}
      {helpText && <span className="hinweis klein">{helpText}</span>}
    </label>
  )
}

function GameMap({ title: trackTitle, children, hint: hint }: { title: string; children: ReactNode; hint?: string }) {
  return (
    <fieldset className="werkstatt-karte">
      <legend>{trackTitle}</legend>
      {hint && <p className="hinweis klein">{hint}</p>}
      {children}
    </fieldset>
  )
}

/** Table of the nine stats: base and growth (same for heirs and enemies). */
function StatsTable({
  base: base,
  growthRates: growthRates,
  setBase: setBase,
  setGrowthRates: setGrowthRates,
  result: result,
  limit: limit,
}: {
  base: Record<string, number>
  growthRates: Record<string, number>
  setBase: (k: string, v: number) => void
  setGrowthRates: (k: string, v: number) => void
  result?: Record<string, number>
  limit?: Record<string, number>
}) {
  return (
    <div className="werte-editor-huelle">
      <table className="werte-editor">
        <thead>
          <tr>
            <th />
            {STAT_KEYS.map((s) => (
              <th key={s} title={STAT_EXPLANATION[s]}>
                {STAT_LABEL[s]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>Basis (Stufe 1)</th>
            {STAT_KEYS.map((s) => (
              <td key={s}>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={base[s] ?? 0}
                  onChange={(e) => setBase(s, num(e.target.value))}
                  aria-label={`Basis ${STAT_LABEL[s]}`}
                />
              </td>
            ))}
          </tr>
          <tr>
            <th>Wachstum %</th>
            {STAT_KEYS.map((s) => (
              <td key={s}>
                <input
                  type="number"
                  min={0}
                  max={300}
                  step={5}
                  value={growthRates[s] ?? 0}
                  onChange={(e) => setGrowthRates(s, num(e.target.value))}
                  aria-label={`Wachstum ${STAT_LABEL[s]}`}
                />
              </td>
            ))}
          </tr>
          {result && (
            <tr className="werte-ergebnis">
              <th>Auf der Stufe</th>
              {STAT_KEYS.map((s) => (
                <td key={s} className={limit && result[s]! >= limit[s]! ? 'am-limit' : ''} title={limit ? `Grenze ${limit[s]}` : ''}>
                  {result[s]}
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

type Option = { id: string; name: string; text?: string; marker?: string }

/**
 * Selection of several IDs as small cards: chosen ones are at the top (with ×), below them a search field
 * that shows matching entries to add (Enter takes the first). Replaces the long checkbox lists.
 */
function ChipSelect({
  options: options,
  selected: selected,
  set: set,
  max,
  empty: empty,
  placeholder: placeholder,
}: {
  options: Option[]
  selected: readonly string[]
  set: (ids: string[]) => void
  max?: number
  empty?: string
  placeholder?: string
}) {
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const byId = new Map(options.map((o) => [o.id, o]))
  const full = max !== undefined && selected.length >= max
  const q = search.trim().toLowerCase()
  const hits = options.filter((o) => !selected.includes(o.id) && (!q || `${o.name} ${o.text ?? ''} ${o.marker ?? ''}`.toLowerCase().includes(q)))
  const add = (oid: string) => {
    set([...selected, oid])
    setSearch('')
  }
  return (
    <div className="chip-wahl">
      <div className="chip-kopf">
        {max !== undefined && (
          <span className={`abzeichen ${full ? 'gold' : ''}`}>
            {selected.length}/{max} belegt
          </span>
        )}
      </div>
      {selected.length > 0 ? (
        <ul className="chips">
          {selected.map((gid) => {
            const o = byId.get(gid)
            return (
              <li key={gid} className={`chip ${o ? '' : 'unbekannt'}`} title={o?.text}>
                <span className="chip-name">
                  <strong>{o?.name ?? gid}</strong>
                  {o?.marker && <span className="abzeichen">{o.marker}</span>}
                </span>
                {o?.text ? <span className="chip-text">{o.text}</span> : !o && <span className="chip-text warn">nicht (mehr) verfügbar</span>}
                <button className="leise symbol" aria-label={`${o?.name ?? gid} entfernen`} onClick={() => set(selected.filter((x) => x !== gid))}>
                  <Symbol name="close" />
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="hinweis klein">Noch nichts gewählt.</p>
      )}
      {!options.length ? (
        <p className="hinweis klein">{empty ?? 'Nichts zur Auswahl.'}</p>
      ) : full ? (
        <p className="hinweis klein">Alle Plätze belegt. Zum Tauschen erst eins entfernen.</p>
      ) : (
        <div className="chip-suche">
          <Symbol name="plus" />
          <input
            type="search"
            placeholder={placeholder ?? 'Hinzufügen: Name oder Wirkung suchen …'}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && hits[0]) {
                e.preventDefault()
                add(hits[0].id)
              } else if (e.key === 'Escape') setOpen(false)
            }}
            aria-label={placeholder ?? 'Hinzufügen'}
          />
          {open && (
            <ul className="chip-treffer" role="listbox">
              {hits.slice(0, 60).map((o) => (
                <li key={o.id} role="option" aria-selected={false}>
                  <button onMouseDown={(e) => e.preventDefault()} onClick={() => add(o.id)}>
                    <span className="chip-name">
                      <strong>{o.name}</strong>
                      {o.marker && <span className="abzeichen">{o.marker}</span>}
                    </span>
                    {o.text && <span className="chip-text">{o.text}</span>}
                  </button>
                </li>
              ))}
              {hits.length === 0 && <li className="hinweis klein">Kein Treffer.</li>}
              {hits.length > 60 && <li className="hinweis klein">… weiter eingrenzen ({hits.length} Treffer)</li>}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

// ── Heirs ────────────────────────────────────────────────────────────────────

function HeirForm({ f, setF, section: currentSection }: { f: Character; setF: (f: Character) => void; section: Section }) {
  const c = content
  const set = <K extends keyof Character>(k: K, v: Character[K]) => setF({ ...f, [k]: v })
  const sb = f.profile ?? { story: [], mag: [], notMag: [], interests: [], important: [] }
  const setSb = (patch: Partial<typeof sb>) => set('profile', { ...sb, ...patch })
  const classes = [...c.classes.values()].filter((k) => k.level !== 'lore')
  const active = c.classes.get(f.path.at(-1) ?? '')
  const learned = learnedAbilities(c, f)
  const arts = learnedArts(c, f)
  const artMax = SLOTS.arts + (active?.artSlots ?? 0)
  const wieldable = new Set([...(active?.weapons.main ?? []), ...(active?.weapons.beside ?? [])])
  const weapons = [...c.weapons.values()].filter((w) => !w.natural && !w.spell)
  const spell = spellsOf(c, f)
  const items = [...c.items.values()]
  const [newPart, setNewPart] = useState('')
  const name = (id: string) => c.weapons.get(id)?.name ?? c.items.get(id)?.name ?? id
  const personal = c.abilities.get(f.personal)

  if (currentSection === 'base')
    return (
      <div className="werkstatt-formular">
        <GameMap title="Grunddaten">
          <div className="feld-raster">
            <Tile title="Name">
              <input value={f.name} onChange={(e) => set('name', e.target.value)} />
            </Tile>
            <Tile title="Kategorie">
              <CategorySelect kind="character" value={f.category} set={(k) => set('category', k)} />
            </Tile>
            <Tile title="Titel">
              <input value={f.title} onChange={(e) => set('title', e.target.value)} />
            </Tile>
            <Tile title="Stufe">
              <input type="number" min={1} max={99} value={f.level} onChange={(e) => set('level', Math.max(1, num(e.target.value)))} />
            </Tile>
            <Tile title="Tiergestalt">
              <input value={f.beastForm ?? ''} onChange={(e) => setF({ ...f, beastForm: e.target.value || undefined } as Character)} />
            </Tile>
            <Tile title="Beschreibung" wide>
              <textarea rows={3} value={f.description} onChange={(e) => set('description', e.target.value)} />
            </Tile>
          </div>
        </GameMap>
      </div>
    )

  if (currentSection === 'class')
    return (
      <div className="werkstatt-formular">
        <GameMap
          title="Klassenweg"
          hint="In der Reihenfolge, in der die Figur die Klassen durchlaufen hat. Die letzte ist aktiv; alle davor gelten als gemeistert."
        >
          <ol className="pfad-liste">
            {f.path.map((kid, i) => {
              const before = f.path[i - 1]
              const possible = i === 0 ? classes.filter((k) => k.level === 'base') : classes.filter((k) => before && k.from.includes(before))
              const list = possible.some((k) => k.id === kid) ? possible : [...possible, ...classes.filter((k) => k.id === kid)]
              return (
                <li key={`${kid}${i}`}>
                  <select value={kid} onChange={(e) => set('path', [...f.path.slice(0, i), e.target.value])} aria-label={`Klasse ${i + 1}`}>
                    {list.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name} ({LEVEL_NAME[k.level]})
                      </option>
                    ))}
                  </select>
                  {i === f.path.length - 1 && <span className="abzeichen gold">aktiv</span>}
                  {i === f.path.length - 1 && f.path.length > 1 && (
                    <button className="leise symbol" aria-label="Letzte Klasse entfernen" onClick={() => set('path', f.path.slice(0, -1))}>
                      <Symbol name="close" />
                    </button>
                  )}
                </li>
              )
            })}
          </ol>
          {(() => {
            const nextOne = classes.filter((k) => k.from.includes(f.path.at(-1) ?? ''))
            return nextOne.length ? (
              <button onClick={() => set('path', [...f.path, nextOne[0]!.id])}>
                <Symbol name="plus" /> Nächste Klasse
              </button>
            ) : (
              <p className="hinweis klein">Von hier geht es nicht weiter.</p>
            )
          })()}
          <p className="hinweis klein">Ändert man eine Klasse, fallen die danach weg: Jede Stufe zeigt nur, was auf die vorige folgen kann.</p>
        </GameMap>

        <GameMap
          title="Werte"
          hint="Basis auf Stufe 1 und Wachstum; der Wert auf der Stufe ergibt sich entlang des Klassenwegs (Erwartungswert, wie bei den Erben üblich)."
        >
          <StatsTable
            base={f.base}
            growthRates={f.growthRates}
            setBase={(k, v) => set('base', { ...f.base, [k]: v })}
            setGrowthRates={(k, v) => set('growthRates', { ...f.growthRates, [k]: v })}
            {...previewStats(f)}
          />
          <div className="feld-raster schmal">
            {MENTAL.map((m) => (
              <Tile key={m} title={`Anlage ${m[0]!.toUpperCase() + m.slice(1)}`}>
                <input type="number" min={0} max={10} value={f.aptitudes[m]} onChange={(e) => set('aptitudes', { ...f.aptitudes, [m]: num(e.target.value) })} />
              </Tile>
            ))}
          </div>
        </GameMap>

        <GameMap
          title="Waffenränge"
          hint="Bestimmen Waffen, Kampftechniken, Waffenrang-Fähigkeiten und Zauber (Magie und Stab). Golden: Waffenarten, die die aktive Klasse führen kann."
        >
          <div className="rang-editor">
            {WEAPON_TYPES.map((a) => (
              <Tile key={a} title={WEAPON_TYPE_NAME[a]}>
                <select
                  className={wieldable.has(a) ? 'fuehrbar' : ''}
                  value={f.ranks[a] ?? ''}
                  onChange={(e) => {
                    const r = { ...f.ranks }
                    if (e.target.value) r[a] = e.target.value as Rank
                    else delete r[a]
                    set('ranks', r)
                  }}
                >
                  <option value="">—</option>
                  {RANKS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </Tile>
            ))}
          </div>
        </GameMap>
      </div>
    )

  if (currentSection === 'weapons')
    return (
      <div className="werkstatt-formular">
        <GameMap
          title="Inventar"
          hint={`Höchstens 5 Dinge. Die erste Waffe ist zu Kampfbeginn ausgerüstet, wenn unten nichts anderes steht. ${active ? `${active.name} führt: ${[...wieldable].map((a) => WEAPON_TYPE_NAME[a]).join(', ')}.` : ''}`}
        >
          <ol className="inventar-editor">
            {f.inventory.map((x, i) => {
              const w = c.weapons.get(x)
              const fits = !w || wieldable.has(w.kind)
              return (
                <li key={`${x}${i}`}>
                  <span>
                    <strong>{name(x)}</strong>
                    {w && (
                      <span className="hinweis klein">
                        {' '}
                        {WEAPON_TYPE_NAME[w.kind]} {w.rank} · Mt {w.mt} · Rw {w.range[0] === w.range[1] ? w.range[0] : `${w.range[0]}–${w.range[1]}`}
                      </span>
                    )}
                    {!fits && <span className="abzeichen warn">Klasse kann sie nicht führen</span>}
                  </span>
                  <span className="knopf-reihe">
                    {i > 0 && (
                      <button
                        className="leise symbol"
                        aria-label="Nach oben"
                        onClick={() => set('inventory', [x, ...f.inventory.filter((_, j) => j !== i)])}
                        title="An die erste Stelle"
                      >
                        <Symbol name="arrow" />
                      </button>
                    )}
                    {f.inventory.length > 1 && (
                      <button
                        className="leise symbol"
                        aria-label="Entfernen"
                        onClick={() =>
                          set(
                            'inventory',
                            f.inventory.filter((_, j) => j !== i),
                          )
                        }
                      >
                        <Symbol name="close" />
                      </button>
                    )}
                  </span>
                </li>
              )
            })}
          </ol>
          {f.inventory.length < 5 && (
            <div className="zeile">
              <select value={newPart} onChange={(e) => setNewPart(e.target.value)} aria-label="Hinzufügen">
                <option value="">Hinzufügen …</option>
                <optgroup label="Waffen, die die Klasse führt">
                  {weapons
                    .filter((w) => wieldable.has(w.kind))
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({WEAPON_TYPE_NAME[w.kind]} {w.rank})
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Gegenstände">
                  {items.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Andere Waffen">
                  {weapons
                    .filter((w) => !wieldable.has(w.kind))
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({WEAPON_TYPE_NAME[w.kind]} {w.rank})
                      </option>
                    ))}
                </optgroup>
              </select>
              <button disabled={!newPart} onClick={() => (set('inventory', [...f.inventory, newPart]), setNewPart(''))}>
                Hinzufügen
              </button>
            </div>
          )}
        </GameMap>
        <GameMap title="Zu Kampfbeginn">
          <Tile title="Ausgerüstete Waffe">
            <select value={f.weapon ?? ''} onChange={(e) => setF({ ...f, weapon: e.target.value || undefined } as Character)}>
              <option value="">erste Waffe im Inventar</option>
              {[...f.inventory.filter((x) => c.weapons.has(x)), ...spell].map((x) => (
                <option key={x} value={x}>
                  {name(x)}
                  {c.weapons.get(x)?.spell ? ' (Zauber)' : ''}
                </option>
              ))}
            </select>
          </Tile>
          <p className="hinweis klein">
            {spell.length > 0
              ? `Gelernte Zauber (über die Ränge, nicht im Inventar): ${spell.map(name).join(', ')}.`
              : 'Keine Zauber: Die kommen über Ränge in Magie oder Stab.'}
          </p>
        </GameMap>
      </div>
    )

  if (currentSection === 'abilities')
    return (
      <div className="werkstatt-formular">
        <GameMap
          title="Persönlich"
          hint="Gilt immer. Die Stufen der persönlichen Linie (ab 20 und 35) lernt der Erbe von selbst; man belegt sie unten wie andere Fähigkeiten."
        >
          <select value={f.personal} onChange={(e) => set('personal', e.target.value)} aria-label="Persönliche Fähigkeit">
            {[...c.abilities.values()]
              .filter((x) => x.source === 'personal' && !x.level)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
          {personal && <p className="hinweis">{personal.description}</p>}
        </GameMap>
        <GameMap
          title={`Ausgerüstet (${SLOTS.abilities} Plätze)`}
          hint="Aus allem, was der Erbe gelernt hat: Meisterungen des Klassenwegs, Waffenrang-Fähigkeiten, die persönliche Linie."
        >
          <ChipSelect
            options={learned.map((id) => {
              const x = c.abilities.get(id)
              return { id, name: x?.name ?? id, text: x?.description ?? '', marker: x ? SOURCE_NAME[x.source] : '' }
            })}
            selected={(f.equipped ?? learned.slice(0, SLOTS.abilities)).filter((x) => learned.includes(x))}
            set={(ids) => set('equipped', ids)}
            max={SLOTS.abilities}
            empty="Noch nichts gelernt: Meisterungen kommen aus dem Klassenweg, Waffenrang-Fähigkeiten aus den Rängen."
          />
        </GameMap>
        <GameMap title={`Kampftechniken (${artMax} Plätze)`} hint="Gelernt über die Waffenränge (ab D) und die Klasse.">
          <ChipSelect
            options={arts.map((id) => {
              const k = c.combatArts.get(id)
              return { id, name: k?.name ?? id, text: k?.description ?? '', marker: k ? `${WEAPON_TYPE_NAME[k.kind]} ${k.rank}` : '' }
            })}
            selected={f.combatArts.filter((x) => arts.includes(x))}
            set={(ids) => set('combatArts', ids)}
            max={artMax}
            empty="Keine Kampftechniken gelernt (ab Waffenrang D)."
          />
        </GameMap>
        <GameMap title="Lore und Zusatz" hint="Lore-Fähigkeiten gelten immer (z. B. Unberechenbar); Meisterungen hier kommen zu den gelernten dazu.">
          <ChipSelect
            options={[...c.abilities.values()]
              .filter((x) => x.source === 'lore' || x.source === 'mastery')
              .map((x) => ({ id: x.id, name: x.name, text: x.description, marker: SOURCE_NAME[x.source] }))}
            selected={f.extraAbilities}
            set={(ids) => set('extraAbilities', ids)}
          />
        </GameMap>
      </div>
    )

  return (
    <div className="werkstatt-formular">
      <GameMap title="Steckbrief" hint="Erscheint im Statusbild (Seiten 4 und 5). Alles freiwillig.">
        <div className="feld-raster">
          <Tile title="Alter">
            <input value={sb.age ?? ''} onChange={(e) => setSb({ age: e.target.value || undefined })} />
          </Tile>
          <Tile title="Geburtstag">
            <input value={sb.birthday ?? ''} onChange={(e) => setSb({ birthday: e.target.value || undefined })} />
          </Tile>
          <Tile title="Größe">
            <input value={sb.size ?? ''} onChange={(e) => setSb({ size: e.target.value || undefined })} />
          </Tile>
          <Tile title="Herkunft">
            <input value={sb.origin ?? ''} onChange={(e) => setSb({ origin: e.target.value || undefined })} />
          </Tile>
          <Tile title="Familie" wide>
            <input value={sb.family ?? ''} onChange={(e) => setSb({ family: e.target.value || undefined })} />
          </Tile>
          <Tile title="Zitat" wide>
            <input value={sb.quote ?? ''} onChange={(e) => setSb({ quote: e.target.value || undefined })} />
          </Tile>
        </div>
      </GameMap>
      <GameMap title="Vorlieben">
        <div className="feld-raster">
          <Tile title="Mag" wide help="Mit Komma getrennt">
            <input defaultValue={sb.mag.join(', ')} onBlur={(e) => setSb({ mag: list(e.target.value) })} />
          </Tile>
          <Tile title="Mag nicht" wide help="Mit Komma getrennt">
            <input defaultValue={sb.notMag.join(', ')} onBlur={(e) => setSb({ notMag: list(e.target.value) })} />
          </Tile>
          <Tile title="Interessen" wide help="Mit Komma getrennt">
            <input defaultValue={sb.interests.join(', ')} onBlur={(e) => setSb({ interests: list(e.target.value) })} />
          </Tile>
        </div>
      </GameMap>
      <GameMap title="Geschichte">
        <LineList
          rows={sb.story.map((g) => [g.when, g.text])}
          title={['Wann', 'Was']}
          set={(z) => setSb({ story: z.map(([when, text]) => ({ when: when, text })) })}
        />
      </GameMap>
      <GameMap title="Wichtige Gegenstände">
        <LineList
          rows={sb.important.map((g) => [g.name, g.text])}
          title={['Name', 'Beschreibung']}
          set={(z) => setSb({ important: z.map(([name, text]) => ({ name, text })) })}
        />
      </GameMap>
    </div>
  )
}

const SOURCE_NAME: Record<string, string> = {
  class: 'Klasse',
  mastery: 'Meisterung',
  weapon_rank: 'Waffenrang',
  personal: 'Persönlich',
  lore: 'Lore',
  enemy: 'Gegner',
}

/** List of rows with two text fields (history, important items). */
function LineList({
  rows: lines,
  title: trackTitle,
  set: set,
}: {
  rows: Array<[string, string]>
  title: [string, string]
  set: (z: Array<[string, string]>) => void
}) {
  return (
    <div className="zeilen-liste">
      {lines.map(([a, b], i) => (
        <div key={i} className="zeilen-zeile">
          <input
            value={a}
            placeholder={trackTitle[0]}
            aria-label={trackTitle[0]}
            onChange={(e) => set(lines.map((z, j) => (j === i ? [e.target.value, z[1]] : z)))}
          />
          <input
            value={b}
            placeholder={trackTitle[1]}
            aria-label={trackTitle[1]}
            onChange={(e) => set(lines.map((z, j) => (j === i ? [z[0], e.target.value] : z)))}
          />
          <button className="leise symbol" aria-label="Entfernen" onClick={() => set(lines.filter((_, j) => j !== i))}>
            <Symbol name="close" />
          </button>
        </div>
      ))}
      <button className="leise" onClick={() => set([...lines, ['', '']])}>
        <Symbol name="plus" /> Zeile
      </button>
    </div>
  )
}

/** Content with the draft instead of the saved entry (for the preview). */
function withCharacter(f: Character): Content {
  return { ...content, characters: new Map(content.characters).set(f.id, f) }
}
function withEnemy(g: Enemy): Content {
  return { ...content, enemies: new Map(content.enemies).set(g.id, g) }
}

function previewStats(f: Character): { result?: Record<string, number>; limit?: Record<string, number> } {
  try {
    const c = withCharacter({ ...f, id: f.id || '__neu' })
    const u = characterUnit(c, f.id || '__neu', { withoutAbilities: [...c.abilities.keys()] })
    const k = c.classes.get(f.path.at(-1) ?? '')
    return { result: u.stats, ...(k ? { limit: Object.fromEntries(STAT_KEYS.map((s) => [s, classCap(k, s)])) } : {}) }
  } catch {
    return {}
  }
}

function CombatPreview({ u, mov }: { u: CombatUnit; mov?: number }) {
  const stats: Array<[string, number]> = [
    ['Angriff', attackPower(u)],
    ['AT', attackSpeed(u)],
    ['Treffer', hitRate(u)],
    ['Ausweichen', avoid(u)],
    ['Krit', critRate(u)],
    ['Krit-Ausw.', critAvoid(u)],
    ['Schutz', protection(u, 'physical')],
    ['Abwehr', protection(u, 'magical')],
    ...(mov !== undefined ? ([['Mov', mov]] as Array<[string, number]>) : []),
  ]
  return (
    <>
      <h3>Werte</h3>
      <dl className="details-werte">
        {STAT_KEYS.map((s) => (
          <div key={s}>
            <dt>{STAT_LABEL[s]}</dt>
            <dd>{u.stats[s]}</dd>
          </div>
        ))}
      </dl>
      <h3>Kampf{u.weapon ? ` · ${u.weapon.name}` : ''}</h3>
      <dl className="details-werte">
        {stats.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}

function HeirPreview({ f, image: image }: { f: Character; image?: number }) {
  let contentData: ReactNode
  try {
    const c = withCharacter(f)
    const u = characterUnit(c, f.id)
    const m = characterMental(c, f.id)
    const k = c.classes.get(f.path.at(-1) ?? '')
    const weapons = characterWeapons(c, f)
    const abl = characterAbilities(c, f.id)
    contentData = (
      <>
        <div className="vorschau-kopf">
          <div className="vorschau-bild">
            {image ? <img src={`/api/images/${characterImageKey(f.id)}?v=${image}`} alt="" /> : <span>{f.name[0] ?? '?'}</span>}
          </div>
          <div>
            <strong>{f.name || 'Ohne Namen'}</strong>
            <span className="hinweis klein">{[f.title, k?.name, `Stufe ${f.level}`].filter(Boolean).join(' · ')}</span>
            <span className="hinweis klein">
              {Object.entries(f.ranks)
                .map(([a, r]) => `${WEAPON_TYPE_NAME[a as keyof typeof WEAPON_TYPE_NAME] ?? a} ${r}`)
                .join(' · ') || 'keine Ränge'}
            </span>
          </div>
        </div>
        <CombatPreview u={u} mov={k?.mov} />
        <h3>Mental</h3>
        <dl className="details-werte">
          {MENTAL.map((x) => (
            <div key={x}>
              <dt>{x[0]!.toUpperCase() + x.slice(1)}</dt>
              <dd>{m[x]}</dd>
            </div>
          ))}
        </dl>
        <h3>Waffen und Zauber</h3>
        <ul className="vorschau-marken">
          {weapons.map((w) => (
            <li key={w} className={w === (f.weapon ?? weapons[0]) ? 'an' : ''}>
              {c.weapons.get(w)?.name ?? w}
            </li>
          ))}
        </ul>
        <h3>Fähigkeiten im Kampf</h3>
        <ul className="vorschau-marken">
          {abl.map((x) => (
            <li key={x} title={c.abilities.get(x)?.description}>
              {c.abilities.get(x)?.name ?? x}
            </li>
          ))}
        </ul>
        {f.combatArts.length > 0 && (
          <>
            <h3>Kampftechniken</h3>
            <ul className="vorschau-marken">
              {f.combatArts.map((x) => (
                <li key={x} title={c.combatArts.get(x)?.description}>
                  {c.combatArts.get(x)?.name ?? x}
                </li>
              ))}
            </ul>
          </>
        )}
      </>
    )
  } catch (err) {
    contentData = <p className="warn">Vorschau nicht möglich: {(err as Error).message}</p>
  }
  return (
    <>
      <h2>Vorschau</h2>
      <p className="hinweis klein">Mit Fähigkeiten und ausgerüsteter Waffe, so wie im Kampf.</p>
      {contentData}
    </>
  )
}

// ── Enemies ───────────────────────────────────────────────────────────────────

function EnemyForm({ g, setG, section: currentSection, state: gameState }: { g: Enemy; setG: (g: Enemy) => void; section: Section; state: GameState }) {
  const c = content
  const set = <K extends keyof Enemy>(k: K, v: Enemy[K]) => setG({ ...g, [k]: v })
  const classes = [...c.classes.values()]
  const weapons = [...c.weapons.values()]
  const [allAbilities, setAll] = useState(false)

  if (currentSection === 'stats')
    return (
      <div className="werkstatt-formular">
        <GameMap
          title="Werte"
          hint="Wert auf Stufe n = Basis + ⌊(n − 1) × Wachstum ÷ 100⌋, gedeckelt durch die Klasse. Die Vorschau rechts zeigt eine Stufe deiner Wahl."
        >
          <StatsTable
            base={g.base}
            growthRates={g.growthRates}
            setBase={(k, v) => set('base', { ...g.base, [k]: v })}
            setGrowthRates={(k, v) => set('growthRates', { ...g.growthRates, [k]: v })}
          />
        </GameMap>
      </div>
    )

  if (currentSection === 'line')
    return (
      <div className="werkstatt-formular">
        <GameMap title="Klassen und Waffen je Stufe" hint="Ab welcher Stufe der Vorlage welche Klasse und Waffe gilt (aufsteigend).">
          <table className="linie-editor">
            <thead>
              <tr>
                <th>ab Stufe</th>
                <th>Klasse</th>
                <th>Waffe</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {g.line.map((l, i) => {
                const k = c.classes.get(l.classId)
                const kinds = new Set([...(k?.weapons.main ?? []), ...(k?.weapons.beside ?? [])])
                const fitting = weapons.filter((w) => kinds.has(w.kind) || w.natural || w.id === l.weapon)
                return (
                  <tr key={i}>
                    <td>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={l.fromLevel}
                        onChange={(e) =>
                          set(
                            'line',
                            g.line.map((x, j) => (j === i ? { ...x, fromLevel: Math.max(1, num(e.target.value)) } : x)),
                          )
                        }
                        aria-label="ab Stufe"
                      />
                    </td>
                    <td>
                      <select
                        value={l.classId}
                        onChange={(e) =>
                          set(
                            'line',
                            g.line.map((x, j) => (j === i ? { ...x, classId: e.target.value } : x)),
                          )
                        }
                        aria-label="Klasse"
                      >
                        {classes.map((kl) => (
                          <option key={kl.id} value={kl.id}>
                            {kl.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        value={l.weapon}
                        onChange={(e) =>
                          set(
                            'line',
                            g.line.map((x, j) => (j === i ? { ...x, weapon: e.target.value } : x)),
                          )
                        }
                        aria-label="Waffe"
                      >
                        {fitting.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({WEAPON_TYPE_NAME[w.kind]} {w.rank}
                            {w.natural ? ', natürlich' : w.spell ? ', Zauber' : ''})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      {g.line.length > 1 && (
                        <button
                          className="leise symbol"
                          aria-label="Entfernen"
                          onClick={() =>
                            set(
                              'line',
                              g.line.filter((_, j) => j !== i),
                            )
                          }
                        >
                          <Symbol name="close" />
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <button onClick={() => set('line', [...g.line, { ...g.line.at(-1)!, fromLevel: (g.line.at(-1)?.fromLevel ?? 1) + 10 }])}>
            <Symbol name="plus" /> Stufe anhängen
          </button>
          <p className="hinweis klein">Die Waffenliste zeigt nur, was die gewählte Klasse führen kann (und natürliche Waffen).</p>
        </GameMap>
      </div>
    )

  if (currentSection === 'dialogues')
    return (
      <div className="werkstatt-formular">
        <GameMap
          title="Kampfgespräche"
          hint="Wie in Fire Emblem: Vor dem ersten Kampf mit einem Helden erscheint das Gesicht mit Sprechblase. Gilt überall, wo diese Vorlage kämpft; in einer Begegnung lässt es sich je Gegner ersetzen."
        >
          <DialoguesEditor value={g.dialogues} set={(gs) => set('dialogues', gs)} characters={heroOptions(gameState)} enemyName={g.name} />
        </GameMap>
      </div>
    )

  if (currentSection === 'abilities')
    return (
      <div className="werkstatt-formular">
        <GameMap title="Fähigkeiten" hint="Gelten auf jeder Stufe der Vorlage.">
          <label className="zeile">
            <input type="checkbox" checked={allAbilities} onChange={(e) => setAll(e.target.checked)} /> auch Fähigkeiten von Figuren anbieten
          </label>
          <ChipSelect
            options={[...c.abilities.values()]
              .filter((x) => allAbilities || x.source === 'enemy' || x.source === 'lore' || g.abilities.includes(x.id))
              .map((x) => ({ id: x.id, name: x.name, text: x.description, marker: SOURCE_NAME[x.source] ?? x.source }))}
            selected={g.abilities}
            set={(ids) => set('abilities', ids)}
          />
        </GameMap>
      </div>
    )

  return (
    <div className="werkstatt-formular">
      <GameMap title="Grunddaten">
        <div className="feld-raster">
          <Tile title="Name">
            <input value={g.name} onChange={(e) => set('name', e.target.value)} />
          </Tile>
          <Tile title="Kategorie">
            <CategorySelect kind="template" value={g.category} set={(k) => set('category', k)} />
          </Tile>
          <Tile title="Familie (Regeln)" help="Für Regeln wie „Tröstende Hand“ (heilt Geschriebene). Die Gruppierung in der Liste macht die Kategorie.">
            <select value={g.family} onChange={(e) => set('family', e.target.value as Enemy['family'])}>
              {Object.entries(FAMILY_NAME).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          </Tile>
          <Tile title="Rolle">
            <select value={g.role} onChange={(e) => set('role', e.target.value as Enemy['role'])}>
              {Object.entries(ROLE_NAME).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          </Tile>
          <Tile title="Aktionen pro Gegnerphase">
            <input
              type="number"
              min={1}
              max={3}
              value={g.actionsPerPhase}
              onChange={(e) => set('actionsPerPhase', Math.min(3, Math.max(1, num(e.target.value))))}
            />
          </Tile>
          <Tile title="Tags" wide help="Mit Komma getrennt, z. B. flier, armored">
            <input defaultValue={g.tags.join(', ')} onBlur={(e) => set('tags', list(e.target.value))} />
          </Tile>
          <Tile title="Beschreibung" wide>
            <textarea rows={3} value={g.description} onChange={(e) => set('description', e.target.value)} />
          </Tile>
        </div>
      </GameMap>
    </div>
  )
}

function EnemyPreview({ g }: { g: Enemy }) {
  const [level, setLevel] = useState(g.line.at(-1)?.fromLevel ?? 1)
  let contentData: ReactNode
  try {
    const c = withEnemy(g)
    const u = enemyUnit(c, g.id, level)
    const step = [...g.line].reverse().find((l) => l.fromLevel <= level) ?? g.line[0]!
    const k = c.classes.get(step.classId)
    contentData = (
      <>
        <div className="vorschau-kopf">
          <div className="vorschau-bild">
            <span>{g.name[0] ?? '?'}</span>
          </div>
          <div>
            <strong>{g.name || 'Ohne Namen'}</strong>
            <span className="hinweis klein">
              {[FAMILY_NAME[g.family], ROLE_NAME[g.role], k?.name, c.weapons.get(step.weapon)?.name].filter(Boolean).join(' · ')}
            </span>
          </div>
        </div>
        <CombatPreview u={u} mov={k?.mov} />
        {g.abilities.length > 0 && (
          <>
            <h3>Fähigkeiten</h3>
            <ul className="vorschau-marken">
              {g.abilities.map((x) => (
                <li key={x} title={c.abilities.get(x)?.description}>
                  {c.abilities.get(x)?.name ?? x}
                </li>
              ))}
            </ul>
          </>
        )}
      </>
    )
  } catch (err) {
    contentData = <p className="warn">Vorschau nicht möglich: {(err as Error).message}</p>
  }
  return (
    <>
      <h2>Vorschau</h2>
      <label className="zeile">
        Auf Stufe
        <input type="number" min={1} max={99} value={level} onChange={(e) => setLevel(Math.max(1, num(e.target.value)))} className="schmal" />
      </label>
      {contentData}
    </>
  )
}
