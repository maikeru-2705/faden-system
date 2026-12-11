/**
 * Figuren-Ansicht der SL (E-122, E-135, E-136): alle Figuren und Gegnervorlagen an einem Ort, nach Kategorien der SL.
 * Figuren (Erben, Begleiter, NSCs) und Vorlagen liegen wie ihre Kategorien in der Datenbank (E-141). Oben stehen die Spielerfiguren (Erschaffung, Freigabe, Bogen).
 *
 * Aufbau: links die Liste, in der Mitte der Eintrag in Abschnitten (Reiter statt einer langen Seite),
 * rechts eine Karte mit dem Ergebnis (Werte, Waffen, Fähigkeiten). Fähigkeiten und Techniken wählt man als
 * Kärtchen mit Suche. Der Entwurf wird beim Tippen mit denselben Regeln wie beim Speichern geprüft.
 * Erben haben zusätzlich „Im Spiel“: der Bogen im laufenden Spiel (Plätze belegen, verleihen, entziehen).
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
import type { Me } from '../api.ts'
import { PlayerCharacterView } from '../figuren/Figuren.tsx'
import { Creation } from '../figuren/Erschaffung.tsx'
import { api, ApiError } from '../api.ts'
import { content, heroOptions, contentFor, checkDraft } from '../inhalt.ts'
import { DialoguesEditor } from './GespraecheEditor.tsx'
import { WEAPON_TYPE_NAME, STAT_LABEL } from '../figuren/bogen.ts'
import { HeirSheet } from '../figuren/ErbeBogen.tsx'
import { FAMILY_NAME, ROLE_NAME } from '../EinheitDetails.tsx'
import { STAT_EXPLANATION } from '../erklaerungen.ts'
import { Symbol } from '../Symbol.tsx'
import { idFromName } from './werkzeuge.ts'

type Kind = 'figuren' | 'gegner'
type Notice = { text: string; probleme?: string[]; gut?: boolean } | null
const MENTAL = ['wissen', 'weisheit', 'wille', 'wunsch'] as const
const LEVEL_NAME: Record<string, string> = {
  grund: 'Grund',
  anfaenger: 'Anfänger',
  spezialist: 'Spezialist',
  fortgeschritten: 'Fortgeschritten',
  meister: 'Meister',
  lore: 'Lore',
}

const HEIR_SECTIONS = [
  { id: 'grund', name: 'Grunddaten' },
  { id: 'klasse', name: 'Klasse & Werte' },
  { id: 'waffen', name: 'Waffen' },
  { id: 'faehigkeiten', name: 'Fähigkeiten' },
  { id: 'steckbrief', name: 'Steckbrief' },
  { id: 'spiel', name: 'Im Spiel' },
] as const
const ENEMY_SECTIONS = [
  { id: 'grund', name: 'Grunddaten' },
  { id: 'werte', name: 'Werte' },
  { id: 'linie', name: 'Klassen & Waffen' },
  { id: 'faehigkeiten', name: 'Fähigkeiten' },
  { id: 'gespraeche', name: 'Gespräche' },
] as const
type Section = (typeof HEIR_SECTIONS)[number]['id'] | (typeof ENEMY_SECTIONS)[number]['id']

/** Welcher Abschnitt ein Problem der Prüfung betrifft (für die Markierung am Reiter). */
function sectionOfProblem(kind: Kind, p: string): Section {
  const t = p.toLowerCase()
  if (kind === 'gegner')
    return /gespräch/.test(t)
      ? 'gespraeche'
      : /linie|klasse|waffe/.test(t)
        ? 'linie'
        : /fähigkeit|faehigkeit/.test(t)
          ? 'faehigkeiten'
          : /basis|wachstum/.test(t)
            ? 'werte'
            : 'grund'
  if (/technik|fähigkeit|faehigkeit|ausgerüstet|ausgeruestet|persoenlich/.test(t)) return 'faehigkeiten'
  if (/waffe|gegenstand|inventar|kann .* nicht führen|braucht rang/.test(t)) return 'waffen'
  if (/pfad|klasse|stufe|basis|wachstum|anlage|erschaffung|rang/.test(t)) return 'klasse'
  if (/steckbrief/.test(t)) return 'steckbrief'
  return 'grund'
}

/** Kategorien in der Reihenfolge der SL. */
const categoriesSorted = (): Category[] => [...content.kategorien.values()].sort((a, b) => a.reihenfolge - b.reihenfolge || a.name.localeCompare(b.name))

/** Erste Grundklasse mit einer Waffe ihrer Hauptart (für leere Vorlagen). */
function startClass() {
  const classId = [...content.klassen.values()].find((k) => k.spielbar && k.stufe === 'grund') ?? [...content.klassen.values()][0]!
  const kind = classId.waffen.haupt[0]!
  const weapon = [...content.waffen.values()]
    .filter((w) => w.art === kind && !w.natuerlich && !w.zauber)
    .sort((a, b) => RANKS.indexOf(a.rang) - RANKS.indexOf(b.rang))[0]
  return { klasse: classId, art: kind, waffe: weapon }
}

/** Leere Figur, die die Erschaffungsregeln schon erfüllt (12 Punkte, 350 % Wachstum, Anlagen 16). */
function emptyCharacter(k: Category): Character {
  const E = CREATION
  const { klasse: classId, art: kind, waffe: weapon } = startClass()
  const base = Object.fromEntries(
    STAT_KEYS.map((s) => [s, s === 'hp' ? E.grundlinie.hp : E.grundlinie.sonst + (['str', 'mag', 'spd', 'dex', 'def', 'res'].includes(s) ? 2 : 0)]),
  ) as Character['basis']
  const growthRates = Object.fromEntries(STAT_KEYS.map((s) => [s, s === 'hp' ? 70 : 35])) as Character['wachstum']
  const aptitudes = Object.fromEntries(MENTAL.map((m) => [m, E.anlagenSumme / MENTAL.length])) as Character['anlagen']
  const personal = [...content.faehigkeiten.values()].find((x) => x.quelle === 'persoenlich' && !x.stufe)
  return {
    id: '',
    name: '',
    kategorie: k.id,
    titel: '',
    beschreibung: '',
    pfad: [classId.id],
    stufe: 1,
    basis: base,
    wachstum: growthRates,
    anlagen: aptitudes,
    persoenlich: personal?.id ?? '',
    zusatzFaehigkeiten: [],
    raenge: { [kind]: weapon?.rang ?? 'E' },
    inventar: weapon ? [weapon.id] : [],
    kampfkuenste: [],
  }
}

/** Leere Gegnervorlage: Werte wie eine frisch erschaffene Figur, eine Stufe der Linie. */
function emptyEnemy(k: Category): Enemy {
  const f = emptyCharacter(k)
  const { klasse: classId, waffe: weapon } = startClass()
  return {
    id: '',
    name: '',
    kategorie: k.id,
    familie: 'mensch',
    rolle: 'standard',
    basis: f.basis,
    wachstum: f.wachstum,
    linie: [{ abStufe: 1, klasse: classId.id, waffe: weapon?.id ?? '' }],
    tags: [],
    aktionenProPhase: 1,
    faehigkeiten: [],
    gespraeche: [],
    beschreibung: '',
  }
}

const num = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? 0 : Math.trunc(Number(v)))
const list = (v: string) =>
  v
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)

export function CharactersEditor({
  inhaltVersion: contentVersion,
  stand: gameState,
  ich: me,
  befehl: command,
  bilder: images,
  spielerNamen: playerNames,
}: {
  inhaltVersion: number
  stand: GameState
  ich: Me
  befehl: (b: Command) => Promise<string | null>
  bilder: Record<string, number>
  spielerNamen: Record<string, string>
}) {
  const [kind, setKind] = useState<Kind>('figuren')
  /** Gewählte Spielerfigur (statt eines Inhalts) bzw. neue Spielerfigur. */
  const [player, setPlayer] = useState<string | null>(null)
  const [newPlayer, setNewPlayer] = useState(false)
  /** Zugeklappte Kategorien und die gerade bearbeitete (`''` = neue). */
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [catEditing, setCatEditing] = useState<string | null>(null)
  const [id, setId] = useState<string | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [character, setCharacter] = useState<Character | null>(null)
  const [enemy, setEnemy] = useState<Enemy | null>(null)
  const [saved, setSaved] = useState('')
  const [message, setMessage] = useState<Notice>(null)
  const [search, setSearch] = useState('')
  const [currentSection, setCurrentSection] = useState<Section>('grund')
  const [problemList, setProblemList] = useState<string[]>([])

  // A handful of entries: cheap enough to sort on every render (and always current)
  const categories = categoriesSorted()
  const current = player || newPlayer ? null : kind === 'figuren' ? character : enemy
  const changed = isNew || (!!current && JSON.stringify(current) !== saved)

  // Eintrag laden; kommen nur neue Inhalte (z. B. eine Kategorie gespeichert), bleibt ein ungespeicherter Entwurf stehen
  const loaded = useRef<string | null>(null)
  useEffect(() => {
    if (isNew) return
    const key = `${kind}:${id}`
    const x = id ? (kind === 'figuren' ? content.figuren.get(id) : content.gegner.get(id)) : undefined
    // Derselbe Eintrag, unverändert auf dem Server, aber ein Entwurf offen: stehen lassen
    if (loaded.current === key && changed && JSON.stringify(x ?? null) === saved) return
    loaded.current = key
    const copy = x ? structuredClone(x) : null
    if (kind === 'figuren') setCharacter(copy as Character | null)
    else setEnemy(copy as Enemy | null)
    setSaved(JSON.stringify(copy))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isNew, kind, contentVersion])

  // Prüfung beim Tippen (kurz verzögert): dieselben Regeln wie beim Speichern
  useEffect(() => {
    if (!current || !changed) return setProblemList([])
    const t = setTimeout(() => {
      const pid = current.id || '__entwurf'
      const schema = kind === 'figuren' ? CharacterSchema : EnemySchema
      const checked = schema.safeParse({ ...current, id: pid })
      setProblemList(checked.success ? checkDraft(kind, checked.data) : checked.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`))
    }, 350)
    return () => clearTimeout(t)
  }, [current, changed, kind])

  const choose = (a: Kind, x: string) => {
    if (a !== kind) setCurrentSection('grund')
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
  /** Neu in einer Kategorie: leere Vorlage der passenden Art. */
  const create = (k: Category) => {
    const a: Kind = k.art === 'figur' ? 'figuren' : 'gegner'
    setKind(a)
    setPlayer(null)
    setNewPlayer(false)
    if (a === 'figuren') setCharacter(emptyCharacter(k))
    else setEnemy(emptyEnemy(k))
    setIsNew(true)
    setCurrentSection('grund')
    setMessage({ text: `Neu in „${k.name}“ – Namen eingeben, anpassen und speichern.`, gut: true })
  }
  const copyItem = () => {
    if (!current) return
    const copy = structuredClone(current) as Character & Enemy
    copy.id = ''
    copy.name = `${current.name} (Kopie)`
    if (kind === 'figuren') setCharacter(copy)
    else setEnemy(copy)
    setIsNew(true)
    setCurrentSection('grund')
    setMessage({ text: 'Kopie – Namen ändern und speichern.', gut: true })
  }
  const save = async () => {
    if (!current) return
    if (!current.name.trim()) return setMessage({ text: 'Bitte einen Namen eingeben.' })
    const assigned = [...content.figuren.keys(), ...content.gegner.keys()]
    const nid = isNew ? idFromName(current.name, assigned) : current.id
    const schema = kind === 'figuren' ? CharacterSchema : EnemySchema
    const checked = schema.safeParse({ ...current, id: nid })
    if (!checked.success)
      return setMessage({ text: 'Die Eingaben passen noch nicht.', probleme: checked.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) })
    try {
      await api.inhalteSpeichern([{ art: kind, id: nid, daten: checked.data }])
      setIsNew(false)
      setId(nid)
      setMessage({ text: `Gespeichert („${nid}“). Gilt ab der nächsten Begegnung.`, gut: true })
    } catch (err) {
      setMessage({ text: (err as Error).message, probleme: err instanceof ApiError ? err.problemList : undefined })
    }
  }
  const discard = () => {
    if (isNew) {
      setIsNew(false)
      setMessage(null)
    } else if (kind === 'figuren') setCharacter(JSON.parse(saved))
    else setEnemy(JSON.parse(saved))
  }
  const remove = async () => {
    if (!current) return
    try {
      await api.inhalteSpeichern([{ art: kind, id: current.id, daten: null }])
      setId(null)
      setMessage({ text: `„${current.name}“ gelöscht.`, gut: true })
    } catch (err) {
      setMessage({ text: (err as Error).message, probleme: err instanceof ApiError ? err.problemList : undefined })
    }
  }

  const fits = (name: string) => !search || name.toLowerCase().includes(search.toLowerCase())
  const playerCharacters = Object.values(gameState.figuren).filter((x) => fits(x.erschaffung.name))
  const groups = categories.map((k) => ({
    k,
    eintraege: ((k.art === 'figur' ? [...content.figuren.values()] : [...content.gegner.values()]) as Array<Character | Enemy>).filter(
      (x) => x.kategorie === k.id && fits(x.name),
    ),
    gesamt: (k.art === 'figur' ? [...content.figuren.values()] : [...content.gegner.values()]).filter((x) => x.kategorie === k.id).length,
  }))
  const toggle = (kid: string) => setClosed((s) => (s.has(kid) ? new Set([...s].filter((x) => x !== kid)) : new Set([...s, kid])))
  const category = current ? content.kategorien.get(current.kategorie) : undefined
  const sections =
    kind === 'figuren'
      ? HEIR_SECTIONS.filter((a) => a.id !== 'spiel' || (!isNew && !!character && content.figuren.has(character.id) && !gameState.figuren[character.id]))
      : ENEMY_SECTIONS
  const shown: Section = sections.some((a) => a.id === currentSection) ? currentSection : 'grund'
  const problemSections = new Set(problemList.map((p) => sectionOfProblem(kind, p)))

  return (
    <main className="figuren-werkstatt">
      <section className="panel figuren-werkstatt-liste">
        <div className="faeh-suche">
          <input type="search" placeholder="Alle Figuren durchsuchen …" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Suchen" />
        </div>
        {/* Spielerfiguren: feste Gruppe oben (Erschaffung, Freigabe, Bogen) */}
        <div className="kategorie-gruppe" style={{ '--kat': 'var(--spieler)' } as CSSProperties}>
          <div className="kategorie-kopf">
            <button className="kategorie-umschalter" aria-expanded={!closed.has('__spieler')} onClick={() => toggle('__spieler')}>
              <span className="kategorie-pfeil" aria-hidden="true">
                {closed.has('__spieler') ? '▸' : '▾'}
              </span>
              <span className="kategorie-name">Spielerfiguren</span>
              <span className="kategorie-zahl">{Object.keys(gameState.figuren).length}</span>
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
                      <strong>{x.erschaffung.name}</strong>
                      {x.status !== 'freigegeben' && <span className="abzeichen gold">{x.status === 'eingereicht' ? 'wartet' : 'zurück'}</span>}
                    </span>
                    <span className="faeh-eintrag-text">
                      {[x.status === 'freigegeben' ? `${content.klassen.get(x.klasse)?.name ?? ''} · Stufe ${x.stufe}` : null, x.besitzerName]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {groups.map(({ k, eintraege: entries, gesamt: total }) => (
          <div key={k.id} className="kategorie-gruppe" style={{ '--kat': k.farbe } as CSSProperties}>
            <div className="kategorie-kopf">
              <button className="kategorie-umschalter" aria-expanded={!closed.has(k.id)} onClick={() => toggle(k.id)}>
                <span className="kategorie-pfeil" aria-hidden="true">
                  {closed.has(k.id) ? '▸' : '▾'}
                </span>
                <span className="kategorie-name">{k.name}</span>
                <span className="kategorie-zahl" title={k.art === 'figur' ? 'Figuren' : 'Gegnervorlagen'}>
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
                <Symbol name="zahnrad" />
              </button>
            </div>
            {catEditing === k.id && <CategoryForm k={k} anzahl={total} alle={categories} fertig={() => setCatEditing(null)} melde={setMessage} />}
            {!closed.has(k.id) && (
              <ul className="werkstatt-eintraege">
                {entries.length === 0 && <li className="hinweis klein kategorie-leer">{search ? 'Kein Treffer.' : 'Leer – mit + etwas anlegen.'}</li>}
                {entries.map((x) => {
                  const a: Kind = k.art === 'figur' ? 'figuren' : 'gegner'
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
                          {'titel' in x && gameState.zuteilung[x.id] && (
                            <span className="abzeichen">{playerNames[gameState.zuteilung[x.id]!] ?? 'zugeteilt'}</span>
                          )}
                        </span>
                        <span className="faeh-eintrag-text">
                          {'titel' in x
                            ? [x.titel, `Stufe ${x.stufe}`, content.klassen.get(x.pfad.at(-1) ?? '')?.name].filter(Boolean).join(' · ')
                            : `${ROLE_NAME[x.rolle]} · ${x.linie.map((l) => content.klassen.get(l.klasse)?.name ?? l.klasse).join(' → ')}`}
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
          <CategoryForm k={null} anzahl={0} alle={categories} fertig={() => setCatEditing(null)} melde={setMessage} />
        ) : (
          <button className="leise" onClick={() => setCatEditing('')}>
            <Symbol name="plus" /> Kategorie
          </button>
        )}
      </section>

      {player || newPlayer ? (
        <section className="figuren-werkstatt-spieler">
          {newPlayer ? (
            <Creation befehl={command} fertig={(newId) => (newId ? choosePlayer(newId) : setNewPlayer(false))} />
          ) : gameState.figuren[player!] ? (
            <PlayerCharacterView key={player} f={gameState.figuren[player!]!} stand={gameState} ich={me} befehl={command} bilder={images} />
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
                    <span className="kategorie-marke" style={{ '--kat': category.farbe } as CSSProperties}>
                      {category.name}
                    </span>
                  )}
                  {kind === 'figuren' ? 'Figur' : 'Gegnervorlage'}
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
              <div className={message.gut ? 'hinweis' : 'warn'} role="status">
                {message.text}
                {message.probleme?.length ? (
                  <ul className="regeln">
                    {message.probleme.map((p) => (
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
            {kind === 'figuren' && character && shown !== 'spiel' && <HeirForm f={character} setF={setCharacter} abschnitt={shown} />}
            {kind === 'figuren' && character && shown === 'spiel' && (
              <div className="werkstatt-im-spiel">
                <p className="hinweis klein">
                  Der Bogen im laufenden Spiel: Hier belegst du Fähigkeiten und Techniken (im Lager), verleihst und entziehst. Änderungen gelten sofort, ohne
                  Speichern.
                  {changed && ' Ungespeicherte Änderungen oben gelten hier noch nicht.'}
                </p>
                <HeirSheet
                  key={character.id}
                  c={contentFor(gameState)}
                  stand={gameState}
                  id={character.id}
                  istSl
                  spielt={false}
                  spielerName={gameState.zuteilung[character.id] ? (playerNames[gameState.zuteilung[character.id]!] ?? 'ein Spieler') : null}
                  befehl={command}
                  {...(images[`figur_${character.id}`] ? { bild: images[`figur_${character.id}`] } : {})}
                />
              </div>
            )}
            {kind === 'gegner' && enemy && <EnemyForm g={enemy} setG={setEnemy} abschnitt={shown} stand={gameState} />}
          </section>
          <aside className="panel figuren-werkstatt-vorschau">
            {kind === 'figuren' && character && (
              <HeirPreview f={{ ...character, id: character.id || '__neu' }} bild={character.id ? images[`figur_${character.id}`] : undefined} />
            )}
            {kind === 'gegner' && enemy && <EnemyPreview g={{ ...enemy, id: enemy.id || '__neu' }} />}
          </aside>
        </>
      )}
    </main>
  )
}

// ── Bausteine ────────────────────────────────────────────────────────────────

/** Kategorie einer Figur bzw. Vorlage wählen (nur Kategorien derselben Art). */
function CategorySelect({ art: kind, wert: value, setze: set }: { art: Category['art']; wert: string; setze: (k: string) => void }) {
  const fitting = categoriesSorted().filter((k) => k.art === kind)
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

/** Kategorie anlegen bzw. ändern: Name, Art (nur solange leer), Farbe, Reihenfolge, Löschen (nur leer). */
function CategoryForm({
  k,
  anzahl: count,
  alle: all,
  fertig: done,
  melde: report,
}: {
  k: Category | null
  anzahl: number
  alle: Category[]
  fertig: () => void
  melde: (m: Notice) => void
}) {
  const [name, setName] = useState(k?.name ?? '')
  const [kind, setKind] = useState<Category['art']>(k?.art ?? 'vorlage')
  const [color, setColor] = useState(k?.farbe ?? '#8a8f98')
  const error = (err: unknown) => report({ text: (err as Error).message, probleme: err instanceof ApiError ? err.problemList : undefined })
  const data = (x: Category, order = x.reihenfolge) => ({ name: x.name, art: x.art, farbe: x.farbe, reihenfolge: order })
  const save = async () => {
    if (!name.trim()) return report({ text: 'Bitte einen Namen für die Kategorie eingeben.' })
    const id =
      k?.id ??
      idFromName(
        name,
        all.map((x) => x.id),
      )
    const order = k?.reihenfolge ?? Math.max(0, ...all.map((x) => x.reihenfolge)) + 1
    try {
      await api.inhalteSpeichern([{ art: 'kategorien', id, daten: { name: name.trim(), art: kind, farbe: color, reihenfolge: order } }])
      report({ text: k ? `Kategorie „${name.trim()}“ gespeichert.` : `Kategorie „${name.trim()}“ angelegt.`, gut: true })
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
      await api.inhalteSpeichern(isNew.map((x, n) => ({ art: 'kategorien' as const, id: x.id, daten: data(x, n) })))
    } catch (err) {
      error(err)
    }
  }
  const remove = async () => {
    if (!k) return
    try {
      await api.inhalteSpeichern([{ art: 'kategorien', id: k.id, daten: null }])
      report({ text: `Kategorie „${k.name}“ gelöscht.`, gut: true })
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
            onChange={(e) => setKind(e.target.value as Category['art'])}
          >
            <option value="vorlage">Gegnervorlagen</option>
            <option value="figur">Figuren</option>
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

function Tile({ titel: trackTitle, children, breit: wide, hilfe: helpText }: { titel: string; children: ReactNode; breit?: boolean; hilfe?: string }) {
  return (
    <label className={wide ? 'breit' : ''}>
      {trackTitle}
      {children}
      {helpText && <span className="hinweis klein">{helpText}</span>}
    </label>
  )
}

function GameMap({ titel: trackTitle, children, hinweis: hint }: { titel: string; children: ReactNode; hinweis?: string }) {
  return (
    <fieldset className="werkstatt-karte">
      <legend>{trackTitle}</legend>
      {hint && <p className="hinweis klein">{hint}</p>}
      {children}
    </fieldset>
  )
}

/** Tabelle der neun Werte: Basis und Wachstum (für Erben und Gegner gleich). */
function StatsTable({
  basis: base,
  wachstum: growthRates,
  setBasis: setBase,
  setWachstum: setGrowthRates,
  ergebnis: result,
  grenze: limit,
}: {
  basis: Record<string, number>
  wachstum: Record<string, number>
  setBasis: (k: string, v: number) => void
  setWachstum: (k: string, v: number) => void
  ergebnis?: Record<string, number>
  grenze?: Record<string, number>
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

type Option = { id: string; name: string; text?: string; marke?: string }

/**
 * Auswahl mehrerer IDs als Kärtchen: Gewählte stehen oben (mit ×), darunter ein Suchfeld,
 * das passende Einträge zum Hinzufügen zeigt (Enter nimmt den ersten). Ersetzt die langen Häkchen-Listen.
 */
function ChipSelect({
  optionen: options,
  gewaehlt: selected,
  setze: set,
  max,
  leer: empty,
  platzhalter: placeholder,
}: {
  optionen: Option[]
  gewaehlt: readonly string[]
  setze: (ids: string[]) => void
  max?: number
  leer?: string
  platzhalter?: string
}) {
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const byId = new Map(options.map((o) => [o.id, o]))
  const full = max !== undefined && selected.length >= max
  const q = search.trim().toLowerCase()
  const hits = options.filter((o) => !selected.includes(o.id) && (!q || `${o.name} ${o.text ?? ''} ${o.marke ?? ''}`.toLowerCase().includes(q)))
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
                  {o?.marke && <span className="abzeichen">{o.marke}</span>}
                </span>
                {o?.text ? <span className="chip-text">{o.text}</span> : !o && <span className="chip-text warn">nicht (mehr) verfügbar</span>}
                <button className="leise symbol" aria-label={`${o?.name ?? gid} entfernen`} onClick={() => set(selected.filter((x) => x !== gid))}>
                  <Symbol name="schliessen" />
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
                      {o.marke && <span className="abzeichen">{o.marke}</span>}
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

// ── Erben ────────────────────────────────────────────────────────────────────

function HeirForm({ f, setF, abschnitt: currentSection }: { f: Character; setF: (f: Character) => void; abschnitt: Section }) {
  const c = content
  const set = <K extends keyof Character>(k: K, v: Character[K]) => setF({ ...f, [k]: v })
  const sb = f.steckbrief ?? { geschichte: [], mag: [], magNicht: [], interessen: [], wichtig: [] }
  const setSb = (patch: Partial<typeof sb>) => set('steckbrief', { ...sb, ...patch })
  const classes = [...c.klassen.values()].filter((k) => k.stufe !== 'lore')
  const active = c.klassen.get(f.pfad.at(-1) ?? '')
  const learned = learnedAbilities(c, f)
  const arts = learnedArts(c, f)
  const artMax = SLOTS.kuenste + (active?.kunstSlots ?? 0)
  const wieldable = new Set([...(active?.waffen.haupt ?? []), ...(active?.waffen.neben ?? [])])
  const weapons = [...c.waffen.values()].filter((w) => !w.natuerlich && !w.zauber)
  const spell = spellsOf(c, f)
  const items = [...c.gegenstaende.values()]
  const [newPart, setNewPart] = useState('')
  const name = (id: string) => c.waffen.get(id)?.name ?? c.gegenstaende.get(id)?.name ?? id
  const personal = c.faehigkeiten.get(f.persoenlich)

  if (currentSection === 'grund')
    return (
      <div className="werkstatt-formular">
        <GameMap titel="Grunddaten">
          <div className="feld-raster">
            <Tile titel="Name">
              <input value={f.name} onChange={(e) => set('name', e.target.value)} />
            </Tile>
            <Tile titel="Kategorie">
              <CategorySelect art="figur" wert={f.kategorie} setze={(k) => set('kategorie', k)} />
            </Tile>
            <Tile titel="Titel">
              <input value={f.titel} onChange={(e) => set('titel', e.target.value)} />
            </Tile>
            <Tile titel="Stufe">
              <input type="number" min={1} max={99} value={f.stufe} onChange={(e) => set('stufe', Math.max(1, num(e.target.value)))} />
            </Tile>
            <Tile titel="Tiergestalt">
              <input value={f.tierform ?? ''} onChange={(e) => setF({ ...f, tierform: e.target.value || undefined } as Character)} />
            </Tile>
            <Tile titel="Beschreibung" breit>
              <textarea rows={3} value={f.beschreibung} onChange={(e) => set('beschreibung', e.target.value)} />
            </Tile>
          </div>
        </GameMap>
      </div>
    )

  if (currentSection === 'klasse')
    return (
      <div className="werkstatt-formular">
        <GameMap
          titel="Klassenweg"
          hinweis="In der Reihenfolge, in der die Figur die Klassen durchlaufen hat. Die letzte ist aktiv; alle davor gelten als gemeistert."
        >
          <ol className="pfad-liste">
            {f.pfad.map((kid, i) => {
              const before = f.pfad[i - 1]
              const possible = i === 0 ? classes.filter((k) => k.stufe === 'grund') : classes.filter((k) => before && k.von.includes(before))
              const list = possible.some((k) => k.id === kid) ? possible : [...possible, ...classes.filter((k) => k.id === kid)]
              return (
                <li key={`${kid}${i}`}>
                  <select value={kid} onChange={(e) => set('pfad', [...f.pfad.slice(0, i), e.target.value])} aria-label={`Klasse ${i + 1}`}>
                    {list.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name} ({LEVEL_NAME[k.stufe]})
                      </option>
                    ))}
                  </select>
                  {i === f.pfad.length - 1 && <span className="abzeichen gold">aktiv</span>}
                  {i === f.pfad.length - 1 && f.pfad.length > 1 && (
                    <button className="leise symbol" aria-label="Letzte Klasse entfernen" onClick={() => set('pfad', f.pfad.slice(0, -1))}>
                      <Symbol name="schliessen" />
                    </button>
                  )}
                </li>
              )
            })}
          </ol>
          {(() => {
            const nextOne = classes.filter((k) => k.von.includes(f.pfad.at(-1) ?? ''))
            return nextOne.length ? (
              <button onClick={() => set('pfad', [...f.pfad, nextOne[0]!.id])}>
                <Symbol name="plus" /> Nächste Klasse
              </button>
            ) : (
              <p className="hinweis klein">Von hier geht es nicht weiter.</p>
            )
          })()}
          <p className="hinweis klein">Ändert man eine Klasse, fallen die danach weg: Jede Stufe zeigt nur, was auf die vorige folgen kann.</p>
        </GameMap>

        <GameMap
          titel="Werte"
          hinweis="Basis auf Stufe 1 und Wachstum; der Wert auf der Stufe ergibt sich entlang des Klassenwegs (Erwartungswert, wie bei den Erben üblich)."
        >
          <StatsTable
            basis={f.basis}
            wachstum={f.wachstum}
            setBasis={(k, v) => set('basis', { ...f.basis, [k]: v })}
            setWachstum={(k, v) => set('wachstum', { ...f.wachstum, [k]: v })}
            {...previewStats(f)}
          />
          <div className="feld-raster schmal">
            {MENTAL.map((m) => (
              <Tile key={m} titel={`Anlage ${m[0]!.toUpperCase() + m.slice(1)}`}>
                <input type="number" min={0} max={10} value={f.anlagen[m]} onChange={(e) => set('anlagen', { ...f.anlagen, [m]: num(e.target.value) })} />
              </Tile>
            ))}
          </div>
        </GameMap>

        <GameMap
          titel="Waffenränge"
          hinweis="Bestimmen Waffen, Kampftechniken, Waffenrang-Fähigkeiten und Zauber (Magie und Stab). Golden: Waffenarten, die die aktive Klasse führen kann."
        >
          <div className="rang-editor">
            {WEAPON_TYPES.map((a) => (
              <Tile key={a} titel={WEAPON_TYPE_NAME[a]}>
                <select
                  className={wieldable.has(a) ? 'fuehrbar' : ''}
                  value={f.raenge[a] ?? ''}
                  onChange={(e) => {
                    const r = { ...f.raenge }
                    if (e.target.value) r[a] = e.target.value as Rank
                    else delete r[a]
                    set('raenge', r)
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

  if (currentSection === 'waffen')
    return (
      <div className="werkstatt-formular">
        <GameMap
          titel="Inventar"
          hinweis={`Höchstens 5 Dinge. Die erste Waffe ist zu Kampfbeginn ausgerüstet, wenn unten nichts anderes steht. ${active ? `${active.name} führt: ${[...wieldable].map((a) => WEAPON_TYPE_NAME[a]).join(', ')}.` : ''}`}
        >
          <ol className="inventar-editor">
            {f.inventar.map((x, i) => {
              const w = c.waffen.get(x)
              const fits = !w || wieldable.has(w.art)
              return (
                <li key={`${x}${i}`}>
                  <span>
                    <strong>{name(x)}</strong>
                    {w && (
                      <span className="hinweis klein">
                        {' '}
                        {WEAPON_TYPE_NAME[w.art]} {w.rang} · Mt {w.mt} · Rw {w.rw[0] === w.rw[1] ? w.rw[0] : `${w.rw[0]}–${w.rw[1]}`}
                      </span>
                    )}
                    {!fits && <span className="abzeichen warn">Klasse kann sie nicht führen</span>}
                  </span>
                  <span className="knopf-reihe">
                    {i > 0 && (
                      <button
                        className="leise symbol"
                        aria-label="Nach oben"
                        onClick={() => set('inventar', [x, ...f.inventar.filter((_, j) => j !== i)])}
                        title="An die erste Stelle"
                      >
                        <Symbol name="pfeil" />
                      </button>
                    )}
                    {f.inventar.length > 1 && (
                      <button
                        className="leise symbol"
                        aria-label="Entfernen"
                        onClick={() =>
                          set(
                            'inventar',
                            f.inventar.filter((_, j) => j !== i),
                          )
                        }
                      >
                        <Symbol name="schliessen" />
                      </button>
                    )}
                  </span>
                </li>
              )
            })}
          </ol>
          {f.inventar.length < 5 && (
            <div className="zeile">
              <select value={newPart} onChange={(e) => setNewPart(e.target.value)} aria-label="Hinzufügen">
                <option value="">Hinzufügen …</option>
                <optgroup label="Waffen, die die Klasse führt">
                  {weapons
                    .filter((w) => wieldable.has(w.art))
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({WEAPON_TYPE_NAME[w.art]} {w.rang})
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
                    .filter((w) => !wieldable.has(w.art))
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({WEAPON_TYPE_NAME[w.art]} {w.rang})
                      </option>
                    ))}
                </optgroup>
              </select>
              <button disabled={!newPart} onClick={() => (set('inventar', [...f.inventar, newPart]), setNewPart(''))}>
                Hinzufügen
              </button>
            </div>
          )}
        </GameMap>
        <GameMap titel="Zu Kampfbeginn">
          <Tile titel="Ausgerüstete Waffe">
            <select value={f.waffe ?? ''} onChange={(e) => setF({ ...f, waffe: e.target.value || undefined } as Character)}>
              <option value="">erste Waffe im Inventar</option>
              {[...f.inventar.filter((x) => c.waffen.has(x)), ...spell].map((x) => (
                <option key={x} value={x}>
                  {name(x)}
                  {c.waffen.get(x)?.zauber ? ' (Zauber)' : ''}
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

  if (currentSection === 'faehigkeiten')
    return (
      <div className="werkstatt-formular">
        <GameMap
          titel="Persönlich"
          hinweis="Gilt immer. Die Stufen der persönlichen Linie (ab 20 und 35) lernt der Erbe von selbst; man belegt sie unten wie andere Fähigkeiten."
        >
          <select value={f.persoenlich} onChange={(e) => set('persoenlich', e.target.value)} aria-label="Persönliche Fähigkeit">
            {[...c.faehigkeiten.values()]
              .filter((x) => x.quelle === 'persoenlich' && !x.stufe)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
          {personal && <p className="hinweis">{personal.beschreibung}</p>}
        </GameMap>
        <GameMap
          titel={`Ausgerüstet (${SLOTS.faehigkeiten} Plätze)`}
          hinweis="Aus allem, was der Erbe gelernt hat: Meisterungen des Klassenwegs, Waffenrang-Fähigkeiten, die persönliche Linie."
        >
          <ChipSelect
            optionen={learned.map((id) => {
              const x = c.faehigkeiten.get(id)
              return { id, name: x?.name ?? id, text: x?.beschreibung ?? '', marke: x ? SOURCE_NAME[x.quelle] : '' }
            })}
            gewaehlt={(f.ausgeruestet ?? learned.slice(0, SLOTS.faehigkeiten)).filter((x) => learned.includes(x))}
            setze={(ids) => set('ausgeruestet', ids)}
            max={SLOTS.faehigkeiten}
            leer="Noch nichts gelernt: Meisterungen kommen aus dem Klassenweg, Waffenrang-Fähigkeiten aus den Rängen."
          />
        </GameMap>
        <GameMap titel={`Kampftechniken (${artMax} Plätze)`} hinweis="Gelernt über die Waffenränge (ab D) und die Klasse.">
          <ChipSelect
            optionen={arts.map((id) => {
              const k = c.kampfkuenste.get(id)
              return { id, name: k?.name ?? id, text: k?.beschreibung ?? '', marke: k ? `${WEAPON_TYPE_NAME[k.art]} ${k.rang}` : '' }
            })}
            gewaehlt={f.kampfkuenste.filter((x) => arts.includes(x))}
            setze={(ids) => set('kampfkuenste', ids)}
            max={artMax}
            leer="Keine Kampftechniken gelernt (ab Waffenrang D)."
          />
        </GameMap>
        <GameMap titel="Lore und Zusatz" hinweis="Lore-Fähigkeiten gelten immer (z. B. Unberechenbar); Meisterungen hier kommen zu den gelernten dazu.">
          <ChipSelect
            optionen={[...c.faehigkeiten.values()]
              .filter((x) => x.quelle === 'lore' || x.quelle === 'meisterung')
              .map((x) => ({ id: x.id, name: x.name, text: x.beschreibung, marke: SOURCE_NAME[x.quelle] }))}
            gewaehlt={f.zusatzFaehigkeiten}
            setze={(ids) => set('zusatzFaehigkeiten', ids)}
          />
        </GameMap>
      </div>
    )

  return (
    <div className="werkstatt-formular">
      <GameMap titel="Steckbrief" hinweis="Erscheint im Statusbild (Seiten 4 und 5). Alles freiwillig.">
        <div className="feld-raster">
          <Tile titel="Alter">
            <input value={sb.alter ?? ''} onChange={(e) => setSb({ alter: e.target.value || undefined })} />
          </Tile>
          <Tile titel="Geburtstag">
            <input value={sb.geburtstag ?? ''} onChange={(e) => setSb({ geburtstag: e.target.value || undefined })} />
          </Tile>
          <Tile titel="Größe">
            <input value={sb.groesse ?? ''} onChange={(e) => setSb({ groesse: e.target.value || undefined })} />
          </Tile>
          <Tile titel="Herkunft">
            <input value={sb.herkunft ?? ''} onChange={(e) => setSb({ herkunft: e.target.value || undefined })} />
          </Tile>
          <Tile titel="Familie" breit>
            <input value={sb.familie ?? ''} onChange={(e) => setSb({ familie: e.target.value || undefined })} />
          </Tile>
          <Tile titel="Zitat" breit>
            <input value={sb.zitat ?? ''} onChange={(e) => setSb({ zitat: e.target.value || undefined })} />
          </Tile>
        </div>
      </GameMap>
      <GameMap titel="Vorlieben">
        <div className="feld-raster">
          <Tile titel="Mag" breit hilfe="Mit Komma getrennt">
            <input defaultValue={sb.mag.join(', ')} onBlur={(e) => setSb({ mag: list(e.target.value) })} />
          </Tile>
          <Tile titel="Mag nicht" breit hilfe="Mit Komma getrennt">
            <input defaultValue={sb.magNicht.join(', ')} onBlur={(e) => setSb({ magNicht: list(e.target.value) })} />
          </Tile>
          <Tile titel="Interessen" breit hilfe="Mit Komma getrennt">
            <input defaultValue={sb.interessen.join(', ')} onBlur={(e) => setSb({ interessen: list(e.target.value) })} />
          </Tile>
        </div>
      </GameMap>
      <GameMap titel="Geschichte">
        <LineList
          zeilen={sb.geschichte.map((g) => [g.wann, g.text])}
          titel={['Wann', 'Was']}
          setze={(z) => setSb({ geschichte: z.map(([when, text]) => ({ wann: when, text })) })}
        />
      </GameMap>
      <GameMap titel="Wichtige Gegenstände">
        <LineList
          zeilen={sb.wichtig.map((g) => [g.name, g.text])}
          titel={['Name', 'Beschreibung']}
          setze={(z) => setSb({ wichtig: z.map(([name, text]) => ({ name, text })) })}
        />
      </GameMap>
    </div>
  )
}

const SOURCE_NAME: Record<string, string> = {
  klasse: 'Klasse',
  meisterung: 'Meisterung',
  waffenrang: 'Waffenrang',
  persoenlich: 'Persönlich',
  lore: 'Lore',
  gegner: 'Gegner',
}

/** Liste aus Zeilen mit zwei Textfeldern (Geschichte, wichtige Gegenstände). */
function LineList({
  zeilen: lines,
  titel: trackTitle,
  setze: set,
}: {
  zeilen: Array<[string, string]>
  titel: [string, string]
  setze: (z: Array<[string, string]>) => void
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
            <Symbol name="schliessen" />
          </button>
        </div>
      ))}
      <button className="leise" onClick={() => set([...lines, ['', '']])}>
        <Symbol name="plus" /> Zeile
      </button>
    </div>
  )
}

/** Inhalt mit dem Entwurf statt des gespeicherten Eintrags (für die Vorschau). */
function withCharacter(f: Character): Content {
  return { ...content, figuren: new Map(content.figuren).set(f.id, f) }
}
function withEnemy(g: Enemy): Content {
  return { ...content, gegner: new Map(content.gegner).set(g.id, g) }
}

function previewStats(f: Character): { ergebnis?: Record<string, number>; grenze?: Record<string, number> } {
  try {
    const c = withCharacter({ ...f, id: f.id || '__neu' })
    const u = characterUnit(c, f.id || '__neu', { ohneFaehigkeiten: [...c.faehigkeiten.keys()] })
    const k = c.klassen.get(f.pfad.at(-1) ?? '')
    return { ergebnis: u.stats, ...(k ? { grenze: Object.fromEntries(STAT_KEYS.map((s) => [s, classCap(k, s)])) } : {}) }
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
    ['Schutz', protection(u, 'physisch')],
    ['Abwehr', protection(u, 'magisch')],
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

function HeirPreview({ f, bild: image }: { f: Character; bild?: number }) {
  let contentData: ReactNode
  try {
    const c = withCharacter(f)
    const u = characterUnit(c, f.id)
    const m = characterMental(c, f.id)
    const k = c.klassen.get(f.pfad.at(-1) ?? '')
    const weapons = characterWeapons(c, f)
    const abl = characterAbilities(c, f.id)
    contentData = (
      <>
        <div className="vorschau-kopf">
          <div className="vorschau-bild">{image ? <img src={`/api/bilder/figur_${f.id}?v=${image}`} alt="" /> : <span>{f.name[0] ?? '?'}</span>}</div>
          <div>
            <strong>{f.name || 'Ohne Namen'}</strong>
            <span className="hinweis klein">{[f.titel, k?.name, `Stufe ${f.stufe}`].filter(Boolean).join(' · ')}</span>
            <span className="hinweis klein">
              {Object.entries(f.raenge)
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
            <li key={w} className={w === (f.waffe ?? weapons[0]) ? 'an' : ''}>
              {c.waffen.get(w)?.name ?? w}
            </li>
          ))}
        </ul>
        <h3>Fähigkeiten im Kampf</h3>
        <ul className="vorschau-marken">
          {abl.map((x) => (
            <li key={x} title={c.faehigkeiten.get(x)?.beschreibung}>
              {c.faehigkeiten.get(x)?.name ?? x}
            </li>
          ))}
        </ul>
        {f.kampfkuenste.length > 0 && (
          <>
            <h3>Kampftechniken</h3>
            <ul className="vorschau-marken">
              {f.kampfkuenste.map((x) => (
                <li key={x} title={c.kampfkuenste.get(x)?.beschreibung}>
                  {c.kampfkuenste.get(x)?.name ?? x}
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

// ── Gegner ───────────────────────────────────────────────────────────────────

function EnemyForm({ g, setG, abschnitt: currentSection, stand: gameState }: { g: Enemy; setG: (g: Enemy) => void; abschnitt: Section; stand: GameState }) {
  const c = content
  const set = <K extends keyof Enemy>(k: K, v: Enemy[K]) => setG({ ...g, [k]: v })
  const classes = [...c.klassen.values()]
  const weapons = [...c.waffen.values()]
  const [allAbilities, setAll] = useState(false)

  if (currentSection === 'werte')
    return (
      <div className="werkstatt-formular">
        <GameMap
          titel="Werte"
          hinweis="Wert auf Stufe n = Basis + ⌊(n − 1) × Wachstum ÷ 100⌋, gedeckelt durch die Klasse. Die Vorschau rechts zeigt eine Stufe deiner Wahl."
        >
          <StatsTable
            basis={g.basis}
            wachstum={g.wachstum}
            setBasis={(k, v) => set('basis', { ...g.basis, [k]: v })}
            setWachstum={(k, v) => set('wachstum', { ...g.wachstum, [k]: v })}
          />
        </GameMap>
      </div>
    )

  if (currentSection === 'linie')
    return (
      <div className="werkstatt-formular">
        <GameMap titel="Klassen und Waffen je Stufe" hinweis="Ab welcher Stufe der Vorlage welche Klasse und Waffe gilt (aufsteigend).">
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
              {g.linie.map((l, i) => {
                const k = c.klassen.get(l.klasse)
                const kinds = new Set([...(k?.waffen.haupt ?? []), ...(k?.waffen.neben ?? [])])
                const fitting = weapons.filter((w) => kinds.has(w.art) || w.natuerlich || w.id === l.waffe)
                return (
                  <tr key={i}>
                    <td>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={l.abStufe}
                        onChange={(e) =>
                          set(
                            'linie',
                            g.linie.map((x, j) => (j === i ? { ...x, abStufe: Math.max(1, num(e.target.value)) } : x)),
                          )
                        }
                        aria-label="ab Stufe"
                      />
                    </td>
                    <td>
                      <select
                        value={l.klasse}
                        onChange={(e) =>
                          set(
                            'linie',
                            g.linie.map((x, j) => (j === i ? { ...x, klasse: e.target.value } : x)),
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
                        value={l.waffe}
                        onChange={(e) =>
                          set(
                            'linie',
                            g.linie.map((x, j) => (j === i ? { ...x, waffe: e.target.value } : x)),
                          )
                        }
                        aria-label="Waffe"
                      >
                        {fitting.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({WEAPON_TYPE_NAME[w.art]} {w.rang}
                            {w.natuerlich ? ', natürlich' : w.zauber ? ', Zauber' : ''})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      {g.linie.length > 1 && (
                        <button
                          className="leise symbol"
                          aria-label="Entfernen"
                          onClick={() =>
                            set(
                              'linie',
                              g.linie.filter((_, j) => j !== i),
                            )
                          }
                        >
                          <Symbol name="schliessen" />
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <button onClick={() => set('linie', [...g.linie, { ...g.linie.at(-1)!, abStufe: (g.linie.at(-1)?.abStufe ?? 1) + 10 }])}>
            <Symbol name="plus" /> Stufe anhängen
          </button>
          <p className="hinweis klein">Die Waffenliste zeigt nur, was die gewählte Klasse führen kann (und natürliche Waffen).</p>
        </GameMap>
      </div>
    )

  if (currentSection === 'gespraeche')
    return (
      <div className="werkstatt-formular">
        <GameMap
          titel="Kampfgespräche"
          hinweis="Wie in Fire Emblem: Vor dem ersten Kampf mit einem Helden erscheint das Gesicht mit Sprechblase. Gilt überall, wo diese Vorlage kämpft; in einer Begegnung lässt es sich je Gegner ersetzen."
        >
          <DialoguesEditor wert={g.gespraeche} setze={(gs) => set('gespraeche', gs)} figuren={heroOptions(gameState)} gegnerName={g.name} />
        </GameMap>
      </div>
    )

  if (currentSection === 'faehigkeiten')
    return (
      <div className="werkstatt-formular">
        <GameMap titel="Fähigkeiten" hinweis="Gelten auf jeder Stufe der Vorlage.">
          <label className="zeile">
            <input type="checkbox" checked={allAbilities} onChange={(e) => setAll(e.target.checked)} /> auch Fähigkeiten von Figuren anbieten
          </label>
          <ChipSelect
            optionen={[...c.faehigkeiten.values()]
              .filter((x) => allAbilities || x.quelle === 'gegner' || x.quelle === 'lore' || g.faehigkeiten.includes(x.id))
              .map((x) => ({ id: x.id, name: x.name, text: x.beschreibung, marke: SOURCE_NAME[x.quelle] ?? x.quelle }))}
            gewaehlt={g.faehigkeiten}
            setze={(ids) => set('faehigkeiten', ids)}
          />
        </GameMap>
      </div>
    )

  return (
    <div className="werkstatt-formular">
      <GameMap titel="Grunddaten">
        <div className="feld-raster">
          <Tile titel="Name">
            <input value={g.name} onChange={(e) => set('name', e.target.value)} />
          </Tile>
          <Tile titel="Kategorie">
            <CategorySelect art="vorlage" wert={g.kategorie} setze={(k) => set('kategorie', k)} />
          </Tile>
          <Tile titel="Familie (Regeln)" hilfe="Für Regeln wie „Tröstende Hand“ (heilt Geschriebene). Die Gruppierung in der Liste macht die Kategorie.">
            <select value={g.familie} onChange={(e) => set('familie', e.target.value as Enemy['familie'])}>
              {Object.entries(FAMILY_NAME).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          </Tile>
          <Tile titel="Rolle">
            <select value={g.rolle} onChange={(e) => set('rolle', e.target.value as Enemy['rolle'])}>
              {Object.entries(ROLE_NAME).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          </Tile>
          <Tile titel="Aktionen pro Gegnerphase">
            <input
              type="number"
              min={1}
              max={3}
              value={g.aktionenProPhase}
              onChange={(e) => set('aktionenProPhase', Math.min(3, Math.max(1, num(e.target.value))))}
            />
          </Tile>
          <Tile titel="Tags" breit hilfe="Mit Komma getrennt, z. B. flieger, gepanzert">
            <input defaultValue={g.tags.join(', ')} onBlur={(e) => set('tags', list(e.target.value))} />
          </Tile>
          <Tile titel="Beschreibung" breit>
            <textarea rows={3} value={g.beschreibung} onChange={(e) => set('beschreibung', e.target.value)} />
          </Tile>
        </div>
      </GameMap>
    </div>
  )
}

function EnemyPreview({ g }: { g: Enemy }) {
  const [level, setLevel] = useState(g.linie.at(-1)?.abStufe ?? 1)
  let contentData: ReactNode
  try {
    const c = withEnemy(g)
    const u = enemyUnit(c, g.id, level)
    const step = [...g.linie].reverse().find((l) => l.abStufe <= level) ?? g.linie[0]!
    const k = c.klassen.get(step.klasse)
    contentData = (
      <>
        <div className="vorschau-kopf">
          <div className="vorschau-bild">
            <span>{g.name[0] ?? '?'}</span>
          </div>
          <div>
            <strong>{g.name || 'Ohne Namen'}</strong>
            <span className="hinweis klein">
              {[FAMILY_NAME[g.familie], ROLE_NAME[g.rolle], k?.name, c.waffen.get(step.waffe)?.name].filter(Boolean).join(' · ')}
            </span>
          </div>
        </div>
        <CombatPreview u={u} mov={k?.mov} />
        {g.faehigkeiten.length > 0 && (
          <>
            <h3>Fähigkeiten</h3>
            <ul className="vorschau-marken">
              {g.faehigkeiten.map((x) => (
                <li key={x} title={c.faehigkeiten.get(x)?.beschreibung}>
                  {c.faehigkeiten.get(x)?.name ?? x}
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
