/**
 * Figuren-Ansicht der SL (E-122, E-135, E-136): alle Figuren und Gegnervorlagen an einem Ort, nach Kategorien der SL.
 * Figuren (Erben, Begleiter, NSCs) und Vorlagen liegen wie ihre Kategorien in der Datenbank (E-141). Oben stehen die Spielerfiguren (Erschaffung, Freigabe, Bogen).
 *
 * Aufbau: links die Liste, in der Mitte der Eintrag in Abschnitten (Reiter statt einer langen Seite),
 * rechts eine Karte mit dem Ergebnis (Werte, Waffen, Fähigkeiten). Fähigkeiten und Techniken wählt man als
 * Kärtchen mit Suche. Der Entwurf wird beim Tippen mit denselben Regeln wie beim Speichern geprüft.
 * Erben haben zusätzlich „Im Spiel“: der Bogen im laufenden Spiel (Plätze belegen, verleihen, entziehen).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  classCap,
  enemyUnit,
  figurEinheit,
  figurFaehigkeiten,
  figurMental,
  figurWaffen,
  FigurSchema,
  gelernteFaehigkeiten,
  gelernteKuenste,
  GegnerSchema,
  ERSCHAFFUNG,
  SLOTS,
  zauberVon,
  type Content,
  type Figur,
  type Gegner,
  type Kategorie,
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
import type { Befehl, Spielstand } from '@faden/game'
import type { CSSProperties } from 'react'
import type { Ich } from '../api.ts'
import { SpielerfigurAnsicht } from '../figuren/Figuren.tsx'
import { Erschaffung } from '../figuren/Erschaffung.tsx'
import { api, ApiFehler } from '../api.ts'
import { content, heldenAuswahl, inhaltFuer, pruefeEntwurf } from '../inhalt.ts'
import { GespraecheEditor } from './GespraecheEditor.tsx'
import { WAFFENART_NAME, WERT_NAME } from '../figuren/bogen.ts'
import { ErbeBogen } from '../figuren/ErbeBogen.tsx'
import { FAMILIE_NAME, ROLLE_NAME } from '../EinheitDetails.tsx'
import { WERT_ERKLAERUNG } from '../erklaerungen.ts'
import { Symbol } from '../Symbol.tsx'
import { idAusName } from './werkzeuge.ts'

type Art = 'figuren' | 'gegner'
type Meldung = { text: string; probleme?: string[]; gut?: boolean } | null
const MENTAL = ['wissen', 'weisheit', 'wille', 'wunsch'] as const
const STUFE_NAME: Record<string, string> = {
  grund: 'Grund',
  anfaenger: 'Anfänger',
  spezialist: 'Spezialist',
  fortgeschritten: 'Fortgeschritten',
  meister: 'Meister',
  lore: 'Lore',
}

const ERBE_ABSCHNITTE = [
  { id: 'grund', name: 'Grunddaten' },
  { id: 'klasse', name: 'Klasse & Werte' },
  { id: 'waffen', name: 'Waffen' },
  { id: 'faehigkeiten', name: 'Fähigkeiten' },
  { id: 'steckbrief', name: 'Steckbrief' },
  { id: 'spiel', name: 'Im Spiel' },
] as const
const GEGNER_ABSCHNITTE = [
  { id: 'grund', name: 'Grunddaten' },
  { id: 'werte', name: 'Werte' },
  { id: 'linie', name: 'Klassen & Waffen' },
  { id: 'faehigkeiten', name: 'Fähigkeiten' },
  { id: 'gespraeche', name: 'Gespräche' },
] as const
type Abschnitt = (typeof ERBE_ABSCHNITTE)[number]['id'] | (typeof GEGNER_ABSCHNITTE)[number]['id']

/** Welcher Abschnitt ein Problem der Prüfung betrifft (für die Markierung am Reiter). */
function abschnittVonProblem(art: Art, p: string): Abschnitt {
  const t = p.toLowerCase()
  if (art === 'gegner')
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
const kategorienSortiert = (): Kategorie[] => [...content.kategorien.values()].sort((a, b) => a.reihenfolge - b.reihenfolge || a.name.localeCompare(b.name))

/** Erste Grundklasse mit einer Waffe ihrer Hauptart (für leere Vorlagen). */
function startKlasse() {
  const klasse = [...content.klassen.values()].find((k) => k.spielbar && k.stufe === 'grund') ?? [...content.klassen.values()][0]!
  const art = klasse.waffen.haupt[0]!
  const waffe = [...content.waffen.values()]
    .filter((w) => w.art === art && !w.natuerlich && !w.zauber)
    .sort((a, b) => RANKS.indexOf(a.rang) - RANKS.indexOf(b.rang))[0]
  return { klasse, art, waffe }
}

/** Leere Figur, die die Erschaffungsregeln schon erfüllt (12 Punkte, 350 % Wachstum, Anlagen 16). */
function leereFigur(k: Kategorie): Figur {
  const E = ERSCHAFFUNG
  const { klasse, art, waffe } = startKlasse()
  const basis = Object.fromEntries(
    STAT_KEYS.map((s) => [s, s === 'hp' ? E.grundlinie.hp : E.grundlinie.sonst + (['str', 'mag', 'spd', 'dex', 'def', 'res'].includes(s) ? 2 : 0)]),
  ) as Figur['basis']
  const wachstum = Object.fromEntries(STAT_KEYS.map((s) => [s, s === 'hp' ? 70 : 35])) as Figur['wachstum']
  const anlagen = Object.fromEntries(MENTAL.map((m) => [m, E.anlagenSumme / MENTAL.length])) as Figur['anlagen']
  const persoenlich = [...content.faehigkeiten.values()].find((x) => x.quelle === 'persoenlich' && !x.stufe)
  return {
    id: '',
    name: '',
    kategorie: k.id,
    titel: '',
    beschreibung: '',
    pfad: [klasse.id],
    stufe: 1,
    basis,
    wachstum,
    anlagen,
    persoenlich: persoenlich?.id ?? '',
    zusatzFaehigkeiten: [],
    raenge: { [art]: waffe?.rang ?? 'E' },
    inventar: waffe ? [waffe.id] : [],
    kampfkuenste: [],
  }
}

/** Leere Gegnervorlage: Werte wie eine frisch erschaffene Figur, eine Stufe der Linie. */
function leererGegner(k: Kategorie): Gegner {
  const f = leereFigur(k)
  const { klasse, waffe } = startKlasse()
  return {
    id: '',
    name: '',
    kategorie: k.id,
    familie: 'mensch',
    rolle: 'standard',
    basis: f.basis,
    wachstum: f.wachstum,
    linie: [{ abStufe: 1, klasse: klasse.id, waffe: waffe?.id ?? '' }],
    tags: [],
    aktionenProPhase: 1,
    faehigkeiten: [],
    gespraeche: [],
    beschreibung: '',
  }
}

const zahl = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? 0 : Math.trunc(Number(v)))
const liste = (v: string) =>
  v
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)

export function FigurenEditor({
  inhaltVersion,
  stand,
  ich,
  befehl,
  bilder,
  spielerNamen,
}: {
  inhaltVersion: number
  stand: Spielstand
  ich: Ich
  befehl: (b: Befehl) => Promise<string | null>
  bilder: Record<string, number>
  spielerNamen: Record<string, string>
}) {
  const [art, setArt] = useState<Art>('figuren')
  /** Gewählte Spielerfigur (statt eines Inhalts) bzw. neue Spielerfigur. */
  const [spieler, setSpieler] = useState<string | null>(null)
  const [spielerNeu, setSpielerNeu] = useState(false)
  /** Zugeklappte Kategorien und die gerade bearbeitete (`''` = neue). */
  const [zu, setZu] = useState<Set<string>>(new Set())
  const [katBearbeiten, setKatBearbeiten] = useState<string | null>(null)
  const [id, setId] = useState<string | null>(null)
  const [neu, setNeu] = useState(false)
  const [figur, setFigur] = useState<Figur | null>(null)
  const [gegner, setGegner] = useState<Gegner | null>(null)
  const [gespeichert, setGespeichert] = useState('')
  const [meldung, setMeldung] = useState<Meldung>(null)
  const [suche, setSuche] = useState('')
  const [abschnitt, setAbschnitt] = useState<Abschnitt>('grund')
  const [probleme, setProbleme] = useState<string[]>([])

  const kategorien = useMemo(
    () => kategorienSortiert(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inhaltVersion],
  )
  const aktuell = spieler || spielerNeu ? null : art === 'figuren' ? figur : gegner
  const geaendert = neu || (!!aktuell && JSON.stringify(aktuell) !== gespeichert)

  // Eintrag laden; kommen nur neue Inhalte (z. B. eine Kategorie gespeichert), bleibt ein ungespeicherter Entwurf stehen
  const geladen = useRef<string | null>(null)
  useEffect(() => {
    if (neu) return
    const schluessel = `${art}:${id}`
    const x = id ? (art === 'figuren' ? content.figuren.get(id) : content.gegner.get(id)) : undefined
    // Derselbe Eintrag, unverändert auf dem Server, aber ein Entwurf offen: stehen lassen
    if (geladen.current === schluessel && geaendert && JSON.stringify(x ?? null) === gespeichert) return
    geladen.current = schluessel
    const kopie = x ? structuredClone(x) : null
    if (art === 'figuren') setFigur(kopie as Figur | null)
    else setGegner(kopie as Gegner | null)
    setGespeichert(JSON.stringify(kopie))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, neu, art, inhaltVersion])

  // Prüfung beim Tippen (kurz verzögert): dieselben Regeln wie beim Speichern
  useEffect(() => {
    if (!aktuell || !geaendert) return setProbleme([])
    const t = setTimeout(() => {
      const pid = aktuell.id || '__entwurf'
      const schema = art === 'figuren' ? FigurSchema : GegnerSchema
      const geprueft = schema.safeParse({ ...aktuell, id: pid })
      setProbleme(geprueft.success ? pruefeEntwurf(art, geprueft.data) : geprueft.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`))
    }, 350)
    return () => clearTimeout(t)
  }, [aktuell, geaendert, art])

  const waehle = (a: Art, x: string) => {
    if (a !== art) setAbschnitt('grund')
    setArt(a)
    setSpieler(null)
    setSpielerNeu(false)
    setNeu(false)
    setId(x)
    setMeldung(null)
  }
  const waehleSpieler = (x: string | null) => {
    setSpieler(x)
    setSpielerNeu(x === null)
    setNeu(false)
    setMeldung(null)
  }
  /** Neu in einer Kategorie: leere Vorlage der passenden Art. */
  const anlegen = (k: Kategorie) => {
    const a: Art = k.art === 'figur' ? 'figuren' : 'gegner'
    setArt(a)
    setSpieler(null)
    setSpielerNeu(false)
    if (a === 'figuren') setFigur(leereFigur(k))
    else setGegner(leererGegner(k))
    setNeu(true)
    setAbschnitt('grund')
    setMeldung({ text: `Neu in „${k.name}“ – Namen eingeben, anpassen und speichern.`, gut: true })
  }
  const kopieren = () => {
    if (!aktuell) return
    const kopie = structuredClone(aktuell) as Figur & Gegner
    kopie.id = ''
    kopie.name = `${aktuell.name} (Kopie)`
    if (art === 'figuren') setFigur(kopie)
    else setGegner(kopie)
    setNeu(true)
    setAbschnitt('grund')
    setMeldung({ text: 'Kopie – Namen ändern und speichern.', gut: true })
  }
  const speichern = async () => {
    if (!aktuell) return
    if (!aktuell.name.trim()) return setMeldung({ text: 'Bitte einen Namen eingeben.' })
    const vergeben = [...content.figuren.keys(), ...content.gegner.keys()]
    const nid = neu ? idAusName(aktuell.name, vergeben) : aktuell.id
    const schema = art === 'figuren' ? FigurSchema : GegnerSchema
    const geprueft = schema.safeParse({ ...aktuell, id: nid })
    if (!geprueft.success)
      return setMeldung({ text: 'Die Eingaben passen noch nicht.', probleme: geprueft.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) })
    try {
      await api.inhalteSpeichern([{ art, id: nid, daten: geprueft.data }])
      setNeu(false)
      setId(nid)
      setMeldung({ text: `Gespeichert („${nid}“). Gilt ab der nächsten Begegnung.`, gut: true })
    } catch (err) {
      setMeldung({ text: (err as Error).message, probleme: err instanceof ApiFehler ? err.probleme : undefined })
    }
  }
  const verwerfen = () => {
    if (neu) {
      setNeu(false)
      setMeldung(null)
    } else if (art === 'figuren') setFigur(JSON.parse(gespeichert))
    else setGegner(JSON.parse(gespeichert))
  }
  const loeschen = async () => {
    if (!aktuell) return
    try {
      await api.inhalteSpeichern([{ art, id: aktuell.id, daten: null }])
      setId(null)
      setMeldung({ text: `„${aktuell.name}“ gelöscht.`, gut: true })
    } catch (err) {
      setMeldung({ text: (err as Error).message, probleme: err instanceof ApiFehler ? err.probleme : undefined })
    }
  }

  const passt = (name: string) => !suche || name.toLowerCase().includes(suche.toLowerCase())
  const spielerfiguren = Object.values(stand.figuren).filter((x) => passt(x.erschaffung.name))
  const gruppen = kategorien.map((k) => ({
    k,
    eintraege: ((k.art === 'figur' ? [...content.figuren.values()] : [...content.gegner.values()]) as Array<Figur | Gegner>).filter(
      (x) => x.kategorie === k.id && passt(x.name),
    ),
    gesamt: (k.art === 'figur' ? [...content.figuren.values()] : [...content.gegner.values()]).filter((x) => x.kategorie === k.id).length,
  }))
  const umschalten = (kid: string) => setZu((s) => (s.has(kid) ? new Set([...s].filter((x) => x !== kid)) : new Set([...s, kid])))
  const kategorie = aktuell ? content.kategorien.get(aktuell.kategorie) : undefined
  const abschnitte =
    art === 'figuren'
      ? ERBE_ABSCHNITTE.filter((a) => a.id !== 'spiel' || (!neu && !!figur && content.figuren.has(figur.id) && !stand.figuren[figur.id]))
      : GEGNER_ABSCHNITTE
  const gezeigt: Abschnitt = abschnitte.some((a) => a.id === abschnitt) ? abschnitt : 'grund'
  const problemAbschnitte = new Set(probleme.map((p) => abschnittVonProblem(art, p)))

  return (
    <main className="figuren-werkstatt">
      <section className="panel figuren-werkstatt-liste">
        <div className="faeh-suche">
          <input type="search" placeholder="Alle Figuren durchsuchen …" value={suche} onChange={(e) => setSuche(e.target.value)} aria-label="Suchen" />
        </div>
        {/* Spielerfiguren: feste Gruppe oben (Erschaffung, Freigabe, Bogen) */}
        <div className="kategorie-gruppe" style={{ '--kat': 'var(--spieler)' } as CSSProperties}>
          <div className="kategorie-kopf">
            <button className="kategorie-umschalter" aria-expanded={!zu.has('__spieler')} onClick={() => umschalten('__spieler')}>
              <span className="kategorie-pfeil" aria-hidden="true">
                {zu.has('__spieler') ? '▸' : '▾'}
              </span>
              <span className="kategorie-name">Spielerfiguren</span>
              <span className="kategorie-zahl">{Object.keys(stand.figuren).length}</span>
            </button>
            <button
              className="leise symbol"
              title="Neue Spielerfigur erschaffen"
              aria-label="Neue Spielerfigur"
              disabled={geaendert}
              onClick={() => waehleSpieler(null)}
            >
              <Symbol name="plus" />
            </button>
          </div>
          {!zu.has('__spieler') && (
            <ul className="werkstatt-eintraege">
              {spielerfiguren.length === 0 && (
                <li className="hinweis klein kategorie-leer">
                  {suche ? 'Kein Treffer.' : 'Noch keine. Spieler erschaffen ihre Figuren selbst und reichen sie ein.'}
                </li>
              )}
              {spielerfiguren.map((x) => (
                <li key={x.id}>
                  <button className={`faeh-eintrag ${x.id === spieler ? 'gewaehlt' : ''}`} disabled={geaendert} onClick={() => waehleSpieler(x.id)}>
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
        {gruppen.map(({ k, eintraege, gesamt }) => (
          <div key={k.id} className="kategorie-gruppe" style={{ '--kat': k.farbe } as CSSProperties}>
            <div className="kategorie-kopf">
              <button className="kategorie-umschalter" aria-expanded={!zu.has(k.id)} onClick={() => umschalten(k.id)}>
                <span className="kategorie-pfeil" aria-hidden="true">
                  {zu.has(k.id) ? '▸' : '▾'}
                </span>
                <span className="kategorie-name">{k.name}</span>
                <span className="kategorie-zahl" title={k.art === 'figur' ? 'Figuren' : 'Gegnervorlagen'}>
                  {gesamt}
                </span>
              </button>
              <button className="leise symbol" title={`Neu in „${k.name}“`} aria-label={`Neu in ${k.name}`} disabled={geaendert} onClick={() => anlegen(k)}>
                <Symbol name="plus" />
              </button>
              <button
                className="leise symbol"
                title="Kategorie bearbeiten"
                aria-label={`${k.name} bearbeiten`}
                aria-pressed={katBearbeiten === k.id}
                onClick={() => setKatBearbeiten(katBearbeiten === k.id ? null : k.id)}
              >
                <Symbol name="zahnrad" />
              </button>
            </div>
            {katBearbeiten === k.id && <KategorieFormular k={k} anzahl={gesamt} alle={kategorien} fertig={() => setKatBearbeiten(null)} melde={setMeldung} />}
            {!zu.has(k.id) && (
              <ul className="werkstatt-eintraege">
                {eintraege.length === 0 && <li className="hinweis klein kategorie-leer">{suche ? 'Kein Treffer.' : 'Leer – mit + etwas anlegen.'}</li>}
                {eintraege.map((x) => {
                  const a: Art = k.art === 'figur' ? 'figuren' : 'gegner'
                  const gewaehlt = !spieler && !spielerNeu && !neu && a === art && x.id === id
                  return (
                    <li key={x.id}>
                      <button
                        className={`faeh-eintrag ${gewaehlt ? 'gewaehlt' : ''}`}
                        disabled={geaendert && !gewaehlt}
                        title={geaendert && !gewaehlt ? 'Erst speichern oder verwerfen' : undefined}
                        onClick={() => waehle(a, x.id)}
                      >
                        <span className="faeh-eintrag-kopf">
                          <strong>{x.name}</strong>
                          {'titel' in x && stand.zuteilung[x.id] && <span className="abzeichen">{spielerNamen[stand.zuteilung[x.id]!] ?? 'zugeteilt'}</span>}
                        </span>
                        <span className="faeh-eintrag-text">
                          {'titel' in x
                            ? [x.titel, `Stufe ${x.stufe}`, content.klassen.get(x.pfad.at(-1) ?? '')?.name].filter(Boolean).join(' · ')
                            : `${ROLLE_NAME[x.rolle]} · ${x.linie.map((l) => content.klassen.get(l.klasse)?.name ?? l.klasse).join(' → ')}`}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        ))}
        {katBearbeiten === '' ? (
          <KategorieFormular k={null} anzahl={0} alle={kategorien} fertig={() => setKatBearbeiten(null)} melde={setMeldung} />
        ) : (
          <button className="leise" onClick={() => setKatBearbeiten('')}>
            <Symbol name="plus" /> Kategorie
          </button>
        )}
      </section>

      {spieler || spielerNeu ? (
        <section className="figuren-werkstatt-spieler">
          {spielerNeu ? (
            <Erschaffung befehl={befehl} fertig={(neueId) => (neueId ? waehleSpieler(neueId) : setSpielerNeu(false))} />
          ) : stand.figuren[spieler!] ? (
            <SpielerfigurAnsicht key={spieler} f={stand.figuren[spieler!]!} stand={stand} ich={ich} befehl={befehl} bilder={bilder} />
          ) : (
            <p className="hinweis panel">Diese Spielerfigur gibt es nicht mehr.</p>
          )}
        </section>
      ) : !aktuell ? (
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
                  {kategorie && (
                    <span className="kategorie-marke" style={{ '--kat': kategorie.farbe } as CSSProperties}>
                      {kategorie.name}
                    </span>
                  )}
                  {art === 'figuren' ? 'Figur' : 'Gegnervorlage'}
                  {neu ? ' · neu' : ` · ${aktuell.id}`}
                </span>
                <h2>{aktuell.name || 'Ohne Namen'}</h2>
              </div>
              <div className="knopf-reihe">
                {geaendert && <span className="abzeichen gold">ungespeichert</span>}
                <button onClick={verwerfen} disabled={!geaendert}>
                  Verwerfen
                </button>
                {!neu && (
                  <button onClick={kopieren} disabled={geaendert} title="Als neuen Eintrag in derselben Kategorie kopieren">
                    Kopieren
                  </button>
                )}
                {!neu && (
                  <button
                    className="gefahr"
                    onClick={loeschen}
                    disabled={geaendert}
                    title="Löschen (nicht, solange eine Begegnung sie nutzt oder ein Spieler sie spielt)"
                  >
                    Löschen
                  </button>
                )}
                <button
                  className="primaer"
                  onClick={speichern}
                  disabled={!geaendert}
                  title={probleme.length ? 'Die Prüfung meldet noch Probleme; der Server lehnt sie ab.' : undefined}
                >
                  Speichern
                </button>
              </div>
              <div role="tablist" className="reiter abschnitt-reiter" aria-label="Abschnitte">
                {abschnitte.map((a) => (
                  <button key={a.id} role="tab" aria-selected={gezeigt === a.id} onClick={() => setAbschnitt(a.id)}>
                    {a.name}
                    {problemAbschnitte.has(a.id) && (
                      <span className="problem-punkt" title="Hier passt noch etwas nicht" aria-label="Problem">
                        !
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </header>
            {meldung && (
              <div className={meldung.gut ? 'hinweis' : 'warn'} role="status">
                {meldung.text}
                {meldung.probleme?.length ? (
                  <ul className="regeln">
                    {meldung.probleme.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
            {probleme.length > 0 && (
              <details className="pruefung warn" open={probleme.length <= 3}>
                <summary>
                  {probleme.length === 1 ? 'Eine Sache passt noch nicht' : `${probleme.length} Dinge passen noch nicht`} – so würde der Server nicht speichern.
                </summary>
                <ul className="regeln">
                  {probleme.map((p) => (
                    <li key={p}>
                      <button className="leise verweis" onClick={() => setAbschnitt(abschnittVonProblem(art, p))}>
                        {p.replace(/^Figur [^:]+: |^Gegner [^:]+: /, '')}
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {art === 'figuren' && figur && gezeigt !== 'spiel' && <ErbeFormular f={figur} setF={setFigur} abschnitt={gezeigt} />}
            {art === 'figuren' && figur && gezeigt === 'spiel' && (
              <div className="werkstatt-im-spiel">
                <p className="hinweis klein">
                  Der Bogen im laufenden Spiel: Hier belegst du Fähigkeiten und Techniken (im Lager), verleihst und entziehst. Änderungen gelten sofort, ohne
                  Speichern.
                  {geaendert && ' Ungespeicherte Änderungen oben gelten hier noch nicht.'}
                </p>
                <ErbeBogen
                  key={figur.id}
                  c={inhaltFuer(stand)}
                  stand={stand}
                  id={figur.id}
                  istSl
                  spielt={false}
                  spielerName={stand.zuteilung[figur.id] ? (spielerNamen[stand.zuteilung[figur.id]!] ?? 'ein Spieler') : null}
                  befehl={befehl}
                  {...(bilder[`figur_${figur.id}`] ? { bild: bilder[`figur_${figur.id}`] } : {})}
                />
              </div>
            )}
            {art === 'gegner' && gegner && <GegnerFormular g={gegner} setG={setGegner} abschnitt={gezeigt} stand={stand} />}
          </section>
          <aside className="panel figuren-werkstatt-vorschau">
            {art === 'figuren' && figur && <ErbeVorschau f={{ ...figur, id: figur.id || '__neu' }} bild={figur.id ? bilder[`figur_${figur.id}`] : undefined} />}
            {art === 'gegner' && gegner && <GegnerVorschau g={{ ...gegner, id: gegner.id || '__neu' }} />}
          </aside>
        </>
      )}
    </main>
  )
}

// ── Bausteine ────────────────────────────────────────────────────────────────

/** Kategorie einer Figur bzw. Vorlage wählen (nur Kategorien derselben Art). */
function KategorieWahl({ art, wert, setze }: { art: Kategorie['art']; wert: string; setze: (k: string) => void }) {
  const passend = kategorienSortiert().filter((k) => k.art === art)
  return (
    <select value={wert} onChange={(e) => setze(e.target.value)}>
      {!passend.some((k) => k.id === wert) && <option value={wert}>{wert || '– wählen –'}</option>}
      {passend.map((k) => (
        <option key={k.id} value={k.id}>
          {k.name}
        </option>
      ))}
    </select>
  )
}

/** Kategorie anlegen bzw. ändern: Name, Art (nur solange leer), Farbe, Reihenfolge, Löschen (nur leer). */
function KategorieFormular({
  k,
  anzahl,
  alle,
  fertig,
  melde,
}: {
  k: Kategorie | null
  anzahl: number
  alle: Kategorie[]
  fertig: () => void
  melde: (m: Meldung) => void
}) {
  const [name, setName] = useState(k?.name ?? '')
  const [art, setArt] = useState<Kategorie['art']>(k?.art ?? 'vorlage')
  const [farbe, setFarbe] = useState(k?.farbe ?? '#8a8f98')
  const fehler = (err: unknown) => melde({ text: (err as Error).message, probleme: err instanceof ApiFehler ? err.probleme : undefined })
  const daten = (x: Kategorie, reihenfolge = x.reihenfolge) => ({ name: x.name, art: x.art, farbe: x.farbe, reihenfolge })
  const speichern = async () => {
    if (!name.trim()) return melde({ text: 'Bitte einen Namen für die Kategorie eingeben.' })
    const id =
      k?.id ??
      idAusName(
        name,
        alle.map((x) => x.id),
      )
    const reihenfolge = k?.reihenfolge ?? Math.max(0, ...alle.map((x) => x.reihenfolge)) + 1
    try {
      await api.inhalteSpeichern([{ art: 'kategorien', id, daten: { name: name.trim(), art, farbe, reihenfolge } }])
      melde({ text: k ? `Kategorie „${name.trim()}“ gespeichert.` : `Kategorie „${name.trim()}“ angelegt.`, gut: true })
      fertig()
    } catch (err) {
      fehler(err)
    }
  }
  const verschieben = async (d: -1 | 1) => {
    if (!k) return
    const i = alle.findIndex((x) => x.id === k.id)
    const j = i + d
    if (j < 0 || j >= alle.length) return
    const neu = [...alle]
    ;[neu[i], neu[j]] = [neu[j]!, neu[i]!]
    try {
      await api.inhalteSpeichern(neu.map((x, n) => ({ art: 'kategorien' as const, id: x.id, daten: daten(x, n) })))
    } catch (err) {
      fehler(err)
    }
  }
  const entfernen = async () => {
    if (!k) return
    try {
      await api.inhalteSpeichern([{ art: 'kategorien', id: k.id, daten: null }])
      melde({ text: `Kategorie „${k.name}“ gelöscht.`, gut: true })
      fertig()
    } catch (err) {
      fehler(err)
    }
  }
  const i = k ? alle.findIndex((x) => x.id === k.id) : -1
  return (
    <div className="kategorie-formular">
      <label>
        Name
        <input
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void speichern()}
          placeholder="z. B. Banditen, NSCs Ostmark"
        />
      </label>
      <div className="kategorie-formular-zeile">
        <label>
          Art
          <select
            value={art}
            disabled={!!k && anzahl > 0}
            title={k && anzahl > 0 ? 'Erst leeren, dann die Art ändern' : undefined}
            onChange={(e) => setArt(e.target.value as Kategorie['art'])}
          >
            <option value="vorlage">Gegnervorlagen</option>
            <option value="figur">Figuren</option>
          </select>
        </label>
        <label>
          Farbe
          <input type="color" value={farbe} onChange={(e) => setFarbe(e.target.value)} />
        </label>
      </div>
      <div className="knopf-reihe">
        <button className="primaer" onClick={speichern}>
          {k ? 'Speichern' : 'Anlegen'}
        </button>
        <button className="leise" onClick={fertig}>
          Abbrechen
        </button>
        {k && (
          <>
            <button className="leise symbol" aria-label="Nach oben" title="Nach oben" disabled={i <= 0} onClick={() => verschieben(-1)}>
              ↑
            </button>
            <button className="leise symbol" aria-label="Nach unten" title="Nach unten" disabled={i === alle.length - 1} onClick={() => verschieben(1)}>
              ↓
            </button>
            <button className="gefahr" disabled={anzahl > 0} title={anzahl > 0 ? 'Nur leere Kategorien lassen sich löschen' : undefined} onClick={entfernen}>
              Löschen
            </button>
          </>
        )}
      </div>
    </div>
  )
}

function Feld({ titel, children, breit, hilfe }: { titel: string; children: ReactNode; breit?: boolean; hilfe?: string }) {
  return (
    <label className={breit ? 'breit' : ''}>
      {titel}
      {children}
      {hilfe && <span className="hinweis klein">{hilfe}</span>}
    </label>
  )
}

function Karte({ titel, children, hinweis }: { titel: string; children: ReactNode; hinweis?: string }) {
  return (
    <fieldset className="werkstatt-karte">
      <legend>{titel}</legend>
      {hinweis && <p className="hinweis klein">{hinweis}</p>}
      {children}
    </fieldset>
  )
}

/** Tabelle der neun Werte: Basis und Wachstum (für Erben und Gegner gleich). */
function WerteTabelle({
  basis,
  wachstum,
  setBasis,
  setWachstum,
  ergebnis,
  grenze,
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
              <th key={s} title={WERT_ERKLAERUNG[s]}>
                {WERT_NAME[s]}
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
                  value={basis[s] ?? 0}
                  onChange={(e) => setBasis(s, zahl(e.target.value))}
                  aria-label={`Basis ${WERT_NAME[s]}`}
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
                  value={wachstum[s] ?? 0}
                  onChange={(e) => setWachstum(s, zahl(e.target.value))}
                  aria-label={`Wachstum ${WERT_NAME[s]}`}
                />
              </td>
            ))}
          </tr>
          {ergebnis && (
            <tr className="werte-ergebnis">
              <th>Auf der Stufe</th>
              {STAT_KEYS.map((s) => (
                <td key={s} className={grenze && ergebnis[s]! >= grenze[s]! ? 'am-limit' : ''} title={grenze ? `Grenze ${grenze[s]}` : ''}>
                  {ergebnis[s]}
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
function ChipWahl({
  optionen,
  gewaehlt,
  setze,
  max,
  leer,
  platzhalter,
}: {
  optionen: Option[]
  gewaehlt: readonly string[]
  setze: (ids: string[]) => void
  max?: number
  leer?: string
  platzhalter?: string
}) {
  const [suche, setSuche] = useState('')
  const [offen, setOffen] = useState(false)
  const nachId = new Map(optionen.map((o) => [o.id, o]))
  const voll = max !== undefined && gewaehlt.length >= max
  const q = suche.trim().toLowerCase()
  const treffer = optionen.filter((o) => !gewaehlt.includes(o.id) && (!q || `${o.name} ${o.text ?? ''} ${o.marke ?? ''}`.toLowerCase().includes(q)))
  const dazu = (oid: string) => {
    setze([...gewaehlt, oid])
    setSuche('')
  }
  return (
    <div className="chip-wahl">
      <div className="chip-kopf">
        {max !== undefined && (
          <span className={`abzeichen ${voll ? 'gold' : ''}`}>
            {gewaehlt.length}/{max} belegt
          </span>
        )}
      </div>
      {gewaehlt.length > 0 ? (
        <ul className="chips">
          {gewaehlt.map((gid) => {
            const o = nachId.get(gid)
            return (
              <li key={gid} className={`chip ${o ? '' : 'unbekannt'}`} title={o?.text}>
                <span className="chip-name">
                  <strong>{o?.name ?? gid}</strong>
                  {o?.marke && <span className="abzeichen">{o.marke}</span>}
                </span>
                {o?.text ? <span className="chip-text">{o.text}</span> : !o && <span className="chip-text warn">nicht (mehr) verfügbar</span>}
                <button className="leise symbol" aria-label={`${o?.name ?? gid} entfernen`} onClick={() => setze(gewaehlt.filter((x) => x !== gid))}>
                  <Symbol name="schliessen" />
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="hinweis klein">Noch nichts gewählt.</p>
      )}
      {!optionen.length ? (
        <p className="hinweis klein">{leer ?? 'Nichts zur Auswahl.'}</p>
      ) : voll ? (
        <p className="hinweis klein">Alle Plätze belegt. Zum Tauschen erst eins entfernen.</p>
      ) : (
        <div className="chip-suche">
          <Symbol name="plus" />
          <input
            type="search"
            placeholder={platzhalter ?? 'Hinzufügen: Name oder Wirkung suchen …'}
            value={suche}
            onChange={(e) => {
              setSuche(e.target.value)
              setOffen(true)
            }}
            onFocus={() => setOffen(true)}
            onBlur={() => setTimeout(() => setOffen(false), 150)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && treffer[0]) {
                e.preventDefault()
                dazu(treffer[0].id)
              } else if (e.key === 'Escape') setOffen(false)
            }}
            aria-label={platzhalter ?? 'Hinzufügen'}
          />
          {offen && (
            <ul className="chip-treffer" role="listbox">
              {treffer.slice(0, 60).map((o) => (
                <li key={o.id} role="option" aria-selected={false}>
                  <button onMouseDown={(e) => e.preventDefault()} onClick={() => dazu(o.id)}>
                    <span className="chip-name">
                      <strong>{o.name}</strong>
                      {o.marke && <span className="abzeichen">{o.marke}</span>}
                    </span>
                    {o.text && <span className="chip-text">{o.text}</span>}
                  </button>
                </li>
              ))}
              {treffer.length === 0 && <li className="hinweis klein">Kein Treffer.</li>}
              {treffer.length > 60 && <li className="hinweis klein">… weiter eingrenzen ({treffer.length} Treffer)</li>}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

// ── Erben ────────────────────────────────────────────────────────────────────

function ErbeFormular({ f, setF, abschnitt }: { f: Figur; setF: (f: Figur) => void; abschnitt: Abschnitt }) {
  const c = content
  const set = <K extends keyof Figur>(k: K, v: Figur[K]) => setF({ ...f, [k]: v })
  const sb = f.steckbrief ?? { geschichte: [], mag: [], magNicht: [], interessen: [], wichtig: [] }
  const setSb = (patch: Partial<typeof sb>) => set('steckbrief', { ...sb, ...patch })
  const klassen = [...c.klassen.values()].filter((k) => k.stufe !== 'lore')
  const aktiv = c.klassen.get(f.pfad.at(-1) ?? '')
  const gelernt = gelernteFaehigkeiten(c, f)
  const kuenste = gelernteKuenste(c, f)
  const kunstMax = SLOTS.kuenste + (aktiv?.kunstSlots ?? 0)
  const fuehrbar = new Set([...(aktiv?.waffen.haupt ?? []), ...(aktiv?.waffen.neben ?? [])])
  const waffen = [...c.waffen.values()].filter((w) => !w.natuerlich && !w.zauber)
  const zauber = zauberVon(c, f)
  const gegenstaende = [...c.gegenstaende.values()]
  const [neuesTeil, setNeuesTeil] = useState('')
  const name = (id: string) => c.waffen.get(id)?.name ?? c.gegenstaende.get(id)?.name ?? id
  const persoenlich = c.faehigkeiten.get(f.persoenlich)

  if (abschnitt === 'grund')
    return (
      <div className="werkstatt-formular">
        <Karte titel="Grunddaten">
          <div className="feld-raster">
            <Feld titel="Name">
              <input value={f.name} onChange={(e) => set('name', e.target.value)} />
            </Feld>
            <Feld titel="Kategorie">
              <KategorieWahl art="figur" wert={f.kategorie} setze={(k) => set('kategorie', k)} />
            </Feld>
            <Feld titel="Titel">
              <input value={f.titel} onChange={(e) => set('titel', e.target.value)} />
            </Feld>
            <Feld titel="Stufe">
              <input type="number" min={1} max={99} value={f.stufe} onChange={(e) => set('stufe', Math.max(1, zahl(e.target.value)))} />
            </Feld>
            <Feld titel="Tiergestalt">
              <input value={f.tierform ?? ''} onChange={(e) => setF({ ...f, tierform: e.target.value || undefined } as Figur)} />
            </Feld>
            <Feld titel="Beschreibung" breit>
              <textarea rows={3} value={f.beschreibung} onChange={(e) => set('beschreibung', e.target.value)} />
            </Feld>
          </div>
        </Karte>
      </div>
    )

  if (abschnitt === 'klasse')
    return (
      <div className="werkstatt-formular">
        <Karte
          titel="Klassenweg"
          hinweis="In der Reihenfolge, in der die Figur die Klassen durchlaufen hat. Die letzte ist aktiv; alle davor gelten als gemeistert."
        >
          <ol className="pfad-liste">
            {f.pfad.map((kid, i) => {
              const vorher = f.pfad[i - 1]
              const moeglich = i === 0 ? klassen.filter((k) => k.stufe === 'grund') : klassen.filter((k) => vorher && k.von.includes(vorher))
              const liste = moeglich.some((k) => k.id === kid) ? moeglich : [...moeglich, ...klassen.filter((k) => k.id === kid)]
              return (
                <li key={`${kid}${i}`}>
                  <select value={kid} onChange={(e) => set('pfad', [...f.pfad.slice(0, i), e.target.value])} aria-label={`Klasse ${i + 1}`}>
                    {liste.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name} ({STUFE_NAME[k.stufe]})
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
            const naechste = klassen.filter((k) => k.von.includes(f.pfad.at(-1) ?? ''))
            return naechste.length ? (
              <button onClick={() => set('pfad', [...f.pfad, naechste[0]!.id])}>
                <Symbol name="plus" /> Nächste Klasse
              </button>
            ) : (
              <p className="hinweis klein">Von hier geht es nicht weiter.</p>
            )
          })()}
          <p className="hinweis klein">Ändert man eine Klasse, fallen die danach weg: Jede Stufe zeigt nur, was auf die vorige folgen kann.</p>
        </Karte>

        <Karte
          titel="Werte"
          hinweis="Basis auf Stufe 1 und Wachstum; der Wert auf der Stufe ergibt sich entlang des Klassenwegs (Erwartungswert, wie bei den Erben üblich)."
        >
          <WerteTabelle
            basis={f.basis}
            wachstum={f.wachstum}
            setBasis={(k, v) => set('basis', { ...f.basis, [k]: v })}
            setWachstum={(k, v) => set('wachstum', { ...f.wachstum, [k]: v })}
            {...vorschauWerte(f)}
          />
          <div className="feld-raster schmal">
            {MENTAL.map((m) => (
              <Feld key={m} titel={`Anlage ${m[0]!.toUpperCase() + m.slice(1)}`}>
                <input type="number" min={0} max={10} value={f.anlagen[m]} onChange={(e) => set('anlagen', { ...f.anlagen, [m]: zahl(e.target.value) })} />
              </Feld>
            ))}
          </div>
        </Karte>

        <Karte
          titel="Waffenränge"
          hinweis="Bestimmen Waffen, Kampftechniken, Waffenrang-Fähigkeiten und Zauber (Magie und Stab). Golden: Waffenarten, die die aktive Klasse führen kann."
        >
          <div className="rang-editor">
            {WEAPON_TYPES.map((a) => (
              <Feld key={a} titel={WAFFENART_NAME[a]}>
                <select
                  className={fuehrbar.has(a) ? 'fuehrbar' : ''}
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
              </Feld>
            ))}
          </div>
        </Karte>
      </div>
    )

  if (abschnitt === 'waffen')
    return (
      <div className="werkstatt-formular">
        <Karte
          titel="Inventar"
          hinweis={`Höchstens 5 Dinge. Die erste Waffe ist zu Kampfbeginn ausgerüstet, wenn unten nichts anderes steht. ${aktiv ? `${aktiv.name} führt: ${[...fuehrbar].map((a) => WAFFENART_NAME[a]).join(', ')}.` : ''}`}
        >
          <ol className="inventar-editor">
            {f.inventar.map((x, i) => {
              const w = c.waffen.get(x)
              const passt = !w || fuehrbar.has(w.art)
              return (
                <li key={`${x}${i}`}>
                  <span>
                    <strong>{name(x)}</strong>
                    {w && (
                      <span className="hinweis klein">
                        {' '}
                        {WAFFENART_NAME[w.art]} {w.rang} · Mt {w.mt} · Rw {w.rw[0] === w.rw[1] ? w.rw[0] : `${w.rw[0]}–${w.rw[1]}`}
                      </span>
                    )}
                    {!passt && <span className="abzeichen warn">Klasse kann sie nicht führen</span>}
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
              <select value={neuesTeil} onChange={(e) => setNeuesTeil(e.target.value)} aria-label="Hinzufügen">
                <option value="">Hinzufügen …</option>
                <optgroup label="Waffen, die die Klasse führt">
                  {waffen
                    .filter((w) => fuehrbar.has(w.art))
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({WAFFENART_NAME[w.art]} {w.rang})
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Gegenstände">
                  {gegenstaende.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Andere Waffen">
                  {waffen
                    .filter((w) => !fuehrbar.has(w.art))
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({WAFFENART_NAME[w.art]} {w.rang})
                      </option>
                    ))}
                </optgroup>
              </select>
              <button disabled={!neuesTeil} onClick={() => (set('inventar', [...f.inventar, neuesTeil]), setNeuesTeil(''))}>
                Hinzufügen
              </button>
            </div>
          )}
        </Karte>
        <Karte titel="Zu Kampfbeginn">
          <Feld titel="Ausgerüstete Waffe">
            <select value={f.waffe ?? ''} onChange={(e) => setF({ ...f, waffe: e.target.value || undefined } as Figur)}>
              <option value="">erste Waffe im Inventar</option>
              {[...f.inventar.filter((x) => c.waffen.has(x)), ...zauber].map((x) => (
                <option key={x} value={x}>
                  {name(x)}
                  {c.waffen.get(x)?.zauber ? ' (Zauber)' : ''}
                </option>
              ))}
            </select>
          </Feld>
          <p className="hinweis klein">
            {zauber.length > 0
              ? `Gelernte Zauber (über die Ränge, nicht im Inventar): ${zauber.map(name).join(', ')}.`
              : 'Keine Zauber: Die kommen über Ränge in Magie oder Stab.'}
          </p>
        </Karte>
      </div>
    )

  if (abschnitt === 'faehigkeiten')
    return (
      <div className="werkstatt-formular">
        <Karte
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
          {persoenlich && <p className="hinweis">{persoenlich.beschreibung}</p>}
        </Karte>
        <Karte
          titel={`Ausgerüstet (${SLOTS.faehigkeiten} Plätze)`}
          hinweis="Aus allem, was der Erbe gelernt hat: Meisterungen des Klassenwegs, Waffenrang-Fähigkeiten, die persönliche Linie."
        >
          <ChipWahl
            optionen={gelernt.map((id) => {
              const x = c.faehigkeiten.get(id)
              return { id, name: x?.name ?? id, text: x?.beschreibung ?? '', marke: x ? QUELLE_NAME[x.quelle] : '' }
            })}
            gewaehlt={(f.ausgeruestet ?? gelernt.slice(0, SLOTS.faehigkeiten)).filter((x) => gelernt.includes(x))}
            setze={(ids) => set('ausgeruestet', ids)}
            max={SLOTS.faehigkeiten}
            leer="Noch nichts gelernt: Meisterungen kommen aus dem Klassenweg, Waffenrang-Fähigkeiten aus den Rängen."
          />
        </Karte>
        <Karte titel={`Kampftechniken (${kunstMax} Plätze)`} hinweis="Gelernt über die Waffenränge (ab D) und die Klasse.">
          <ChipWahl
            optionen={kuenste.map((id) => {
              const k = c.kampfkuenste.get(id)
              return { id, name: k?.name ?? id, text: k?.beschreibung ?? '', marke: k ? `${WAFFENART_NAME[k.art]} ${k.rang}` : '' }
            })}
            gewaehlt={f.kampfkuenste.filter((x) => kuenste.includes(x))}
            setze={(ids) => set('kampfkuenste', ids)}
            max={kunstMax}
            leer="Keine Kampftechniken gelernt (ab Waffenrang D)."
          />
        </Karte>
        <Karte titel="Lore und Zusatz" hinweis="Lore-Fähigkeiten gelten immer (z. B. Unberechenbar); Meisterungen hier kommen zu den gelernten dazu.">
          <ChipWahl
            optionen={[...c.faehigkeiten.values()]
              .filter((x) => x.quelle === 'lore' || x.quelle === 'meisterung')
              .map((x) => ({ id: x.id, name: x.name, text: x.beschreibung, marke: QUELLE_NAME[x.quelle] }))}
            gewaehlt={f.zusatzFaehigkeiten}
            setze={(ids) => set('zusatzFaehigkeiten', ids)}
          />
        </Karte>
      </div>
    )

  return (
    <div className="werkstatt-formular">
      <Karte titel="Steckbrief" hinweis="Erscheint im Statusbild (Seiten 4 und 5). Alles freiwillig.">
        <div className="feld-raster">
          <Feld titel="Alter">
            <input value={sb.alter ?? ''} onChange={(e) => setSb({ alter: e.target.value || undefined })} />
          </Feld>
          <Feld titel="Geburtstag">
            <input value={sb.geburtstag ?? ''} onChange={(e) => setSb({ geburtstag: e.target.value || undefined })} />
          </Feld>
          <Feld titel="Größe">
            <input value={sb.groesse ?? ''} onChange={(e) => setSb({ groesse: e.target.value || undefined })} />
          </Feld>
          <Feld titel="Herkunft">
            <input value={sb.herkunft ?? ''} onChange={(e) => setSb({ herkunft: e.target.value || undefined })} />
          </Feld>
          <Feld titel="Familie" breit>
            <input value={sb.familie ?? ''} onChange={(e) => setSb({ familie: e.target.value || undefined })} />
          </Feld>
          <Feld titel="Zitat" breit>
            <input value={sb.zitat ?? ''} onChange={(e) => setSb({ zitat: e.target.value || undefined })} />
          </Feld>
        </div>
      </Karte>
      <Karte titel="Vorlieben">
        <div className="feld-raster">
          <Feld titel="Mag" breit hilfe="Mit Komma getrennt">
            <input defaultValue={sb.mag.join(', ')} onBlur={(e) => setSb({ mag: liste(e.target.value) })} />
          </Feld>
          <Feld titel="Mag nicht" breit hilfe="Mit Komma getrennt">
            <input defaultValue={sb.magNicht.join(', ')} onBlur={(e) => setSb({ magNicht: liste(e.target.value) })} />
          </Feld>
          <Feld titel="Interessen" breit hilfe="Mit Komma getrennt">
            <input defaultValue={sb.interessen.join(', ')} onBlur={(e) => setSb({ interessen: liste(e.target.value) })} />
          </Feld>
        </div>
      </Karte>
      <Karte titel="Geschichte">
        <ZeilenListe
          zeilen={sb.geschichte.map((g) => [g.wann, g.text])}
          titel={['Wann', 'Was']}
          setze={(z) => setSb({ geschichte: z.map(([wann, text]) => ({ wann, text })) })}
        />
      </Karte>
      <Karte titel="Wichtige Gegenstände">
        <ZeilenListe
          zeilen={sb.wichtig.map((g) => [g.name, g.text])}
          titel={['Name', 'Beschreibung']}
          setze={(z) => setSb({ wichtig: z.map(([name, text]) => ({ name, text })) })}
        />
      </Karte>
    </div>
  )
}

const QUELLE_NAME: Record<string, string> = {
  klasse: 'Klasse',
  meisterung: 'Meisterung',
  waffenrang: 'Waffenrang',
  persoenlich: 'Persönlich',
  lore: 'Lore',
  gegner: 'Gegner',
}

/** Liste aus Zeilen mit zwei Textfeldern (Geschichte, wichtige Gegenstände). */
function ZeilenListe({ zeilen, titel, setze }: { zeilen: Array<[string, string]>; titel: [string, string]; setze: (z: Array<[string, string]>) => void }) {
  return (
    <div className="zeilen-liste">
      {zeilen.map(([a, b], i) => (
        <div key={i} className="zeilen-zeile">
          <input value={a} placeholder={titel[0]} aria-label={titel[0]} onChange={(e) => setze(zeilen.map((z, j) => (j === i ? [e.target.value, z[1]] : z)))} />
          <input value={b} placeholder={titel[1]} aria-label={titel[1]} onChange={(e) => setze(zeilen.map((z, j) => (j === i ? [z[0], e.target.value] : z)))} />
          <button className="leise symbol" aria-label="Entfernen" onClick={() => setze(zeilen.filter((_, j) => j !== i))}>
            <Symbol name="schliessen" />
          </button>
        </div>
      ))}
      <button className="leise" onClick={() => setze([...zeilen, ['', '']])}>
        <Symbol name="plus" /> Zeile
      </button>
    </div>
  )
}

/** Inhalt mit dem Entwurf statt des gespeicherten Eintrags (für die Vorschau). */
function mitFigur(f: Figur): Content {
  return { ...content, figuren: new Map(content.figuren).set(f.id, f) }
}
function mitGegner(g: Gegner): Content {
  return { ...content, gegner: new Map(content.gegner).set(g.id, g) }
}

function vorschauWerte(f: Figur): { ergebnis?: Record<string, number>; grenze?: Record<string, number> } {
  try {
    const c = mitFigur({ ...f, id: f.id || '__neu' })
    const u = figurEinheit(c, f.id || '__neu', { ohneFaehigkeiten: [...c.faehigkeiten.keys()] })
    const k = c.klassen.get(f.pfad.at(-1) ?? '')
    return { ergebnis: u.stats, ...(k ? { grenze: Object.fromEntries(STAT_KEYS.map((s) => [s, classCap(k, s)])) } : {}) }
  } catch {
    return {}
  }
}

function KampfVorschau({ u, mov }: { u: CombatUnit; mov?: number }) {
  const werte: Array<[string, number]> = [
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
            <dt>{WERT_NAME[s]}</dt>
            <dd>{u.stats[s]}</dd>
          </div>
        ))}
      </dl>
      <h3>Kampf{u.weapon ? ` · ${u.weapon.name}` : ''}</h3>
      <dl className="details-werte">
        {werte.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}

function ErbeVorschau({ f, bild }: { f: Figur; bild?: number }) {
  let inhalt: ReactNode
  try {
    const c = mitFigur(f)
    const u = figurEinheit(c, f.id)
    const m = figurMental(c, f.id)
    const k = c.klassen.get(f.pfad.at(-1) ?? '')
    const waffen = figurWaffen(c, f)
    const faeh = figurFaehigkeiten(c, f.id)
    inhalt = (
      <>
        <div className="vorschau-kopf">
          <div className="vorschau-bild">{bild ? <img src={`/api/bilder/figur_${f.id}?v=${bild}`} alt="" /> : <span>{f.name[0] ?? '?'}</span>}</div>
          <div>
            <strong>{f.name || 'Ohne Namen'}</strong>
            <span className="hinweis klein">{[f.titel, k?.name, `Stufe ${f.stufe}`].filter(Boolean).join(' · ')}</span>
            <span className="hinweis klein">
              {Object.entries(f.raenge)
                .map(([a, r]) => `${WAFFENART_NAME[a as keyof typeof WAFFENART_NAME] ?? a} ${r}`)
                .join(' · ') || 'keine Ränge'}
            </span>
          </div>
        </div>
        <KampfVorschau u={u} mov={k?.mov} />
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
          {waffen.map((w) => (
            <li key={w} className={w === (f.waffe ?? waffen[0]) ? 'an' : ''}>
              {c.waffen.get(w)?.name ?? w}
            </li>
          ))}
        </ul>
        <h3>Fähigkeiten im Kampf</h3>
        <ul className="vorschau-marken">
          {faeh.map((x) => (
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
    inhalt = <p className="warn">Vorschau nicht möglich: {(err as Error).message}</p>
  }
  return (
    <>
      <h2>Vorschau</h2>
      <p className="hinweis klein">Mit Fähigkeiten und ausgerüsteter Waffe, so wie im Kampf.</p>
      {inhalt}
    </>
  )
}

// ── Gegner ───────────────────────────────────────────────────────────────────

function GegnerFormular({ g, setG, abschnitt, stand }: { g: Gegner; setG: (g: Gegner) => void; abschnitt: Abschnitt; stand: Spielstand }) {
  const c = content
  const set = <K extends keyof Gegner>(k: K, v: Gegner[K]) => setG({ ...g, [k]: v })
  const klassen = [...c.klassen.values()]
  const waffen = [...c.waffen.values()]
  const [alleFaehigkeiten, setAlle] = useState(false)

  if (abschnitt === 'werte')
    return (
      <div className="werkstatt-formular">
        <Karte
          titel="Werte"
          hinweis="Wert auf Stufe n = Basis + ⌊(n − 1) × Wachstum ÷ 100⌋, gedeckelt durch die Klasse. Die Vorschau rechts zeigt eine Stufe deiner Wahl."
        >
          <WerteTabelle
            basis={g.basis}
            wachstum={g.wachstum}
            setBasis={(k, v) => set('basis', { ...g.basis, [k]: v })}
            setWachstum={(k, v) => set('wachstum', { ...g.wachstum, [k]: v })}
          />
        </Karte>
      </div>
    )

  if (abschnitt === 'linie')
    return (
      <div className="werkstatt-formular">
        <Karte titel="Klassen und Waffen je Stufe" hinweis="Ab welcher Stufe der Vorlage welche Klasse und Waffe gilt (aufsteigend).">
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
                const arten = new Set([...(k?.waffen.haupt ?? []), ...(k?.waffen.neben ?? [])])
                const passend = waffen.filter((w) => arten.has(w.art) || w.natuerlich || w.id === l.waffe)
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
                            g.linie.map((x, j) => (j === i ? { ...x, abStufe: Math.max(1, zahl(e.target.value)) } : x)),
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
                        {klassen.map((kl) => (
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
                        {passend.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({WAFFENART_NAME[w.art]} {w.rang}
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
        </Karte>
      </div>
    )

  if (abschnitt === 'gespraeche')
    return (
      <div className="werkstatt-formular">
        <Karte
          titel="Kampfgespräche"
          hinweis="Wie in Fire Emblem: Vor dem ersten Kampf mit einem Helden erscheint das Gesicht mit Sprechblase. Gilt überall, wo diese Vorlage kämpft; in einer Begegnung lässt es sich je Gegner ersetzen."
        >
          <GespraecheEditor wert={g.gespraeche} setze={(gs) => set('gespraeche', gs)} figuren={heldenAuswahl(stand)} gegnerName={g.name} />
        </Karte>
      </div>
    )

  if (abschnitt === 'faehigkeiten')
    return (
      <div className="werkstatt-formular">
        <Karte titel="Fähigkeiten" hinweis="Gelten auf jeder Stufe der Vorlage.">
          <label className="zeile">
            <input type="checkbox" checked={alleFaehigkeiten} onChange={(e) => setAlle(e.target.checked)} /> auch Fähigkeiten von Figuren anbieten
          </label>
          <ChipWahl
            optionen={[...c.faehigkeiten.values()]
              .filter((x) => alleFaehigkeiten || x.quelle === 'gegner' || x.quelle === 'lore' || g.faehigkeiten.includes(x.id))
              .map((x) => ({ id: x.id, name: x.name, text: x.beschreibung, marke: QUELLE_NAME[x.quelle] ?? x.quelle }))}
            gewaehlt={g.faehigkeiten}
            setze={(ids) => set('faehigkeiten', ids)}
          />
        </Karte>
      </div>
    )

  return (
    <div className="werkstatt-formular">
      <Karte titel="Grunddaten">
        <div className="feld-raster">
          <Feld titel="Name">
            <input value={g.name} onChange={(e) => set('name', e.target.value)} />
          </Feld>
          <Feld titel="Kategorie">
            <KategorieWahl art="vorlage" wert={g.kategorie} setze={(k) => set('kategorie', k)} />
          </Feld>
          <Feld titel="Familie (Regeln)" hilfe="Für Regeln wie „Tröstende Hand“ (heilt Geschriebene). Die Gruppierung in der Liste macht die Kategorie.">
            <select value={g.familie} onChange={(e) => set('familie', e.target.value as Gegner['familie'])}>
              {Object.entries(FAMILIE_NAME).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          </Feld>
          <Feld titel="Rolle">
            <select value={g.rolle} onChange={(e) => set('rolle', e.target.value as Gegner['rolle'])}>
              {Object.entries(ROLLE_NAME).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          </Feld>
          <Feld titel="Aktionen pro Gegnerphase">
            <input
              type="number"
              min={1}
              max={3}
              value={g.aktionenProPhase}
              onChange={(e) => set('aktionenProPhase', Math.min(3, Math.max(1, zahl(e.target.value))))}
            />
          </Feld>
          <Feld titel="Tags" breit hilfe="Mit Komma getrennt, z. B. flieger, gepanzert">
            <input defaultValue={g.tags.join(', ')} onBlur={(e) => set('tags', liste(e.target.value))} />
          </Feld>
          <Feld titel="Beschreibung" breit>
            <textarea rows={3} value={g.beschreibung} onChange={(e) => set('beschreibung', e.target.value)} />
          </Feld>
        </div>
      </Karte>
    </div>
  )
}

function GegnerVorschau({ g }: { g: Gegner }) {
  const [stufe, setStufe] = useState(g.linie.at(-1)?.abStufe ?? 1)
  let inhalt: ReactNode
  try {
    const c = mitGegner(g)
    const u = enemyUnit(c, g.id, stufe)
    const step = [...g.linie].reverse().find((l) => l.abStufe <= stufe) ?? g.linie[0]!
    const k = c.klassen.get(step.klasse)
    inhalt = (
      <>
        <div className="vorschau-kopf">
          <div className="vorschau-bild">
            <span>{g.name[0] ?? '?'}</span>
          </div>
          <div>
            <strong>{g.name || 'Ohne Namen'}</strong>
            <span className="hinweis klein">
              {[FAMILIE_NAME[g.familie], ROLLE_NAME[g.rolle], k?.name, c.waffen.get(step.waffe)?.name].filter(Boolean).join(' · ')}
            </span>
          </div>
        </div>
        <KampfVorschau u={u} mov={k?.mov} />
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
    inhalt = <p className="warn">Vorschau nicht möglich: {(err as Error).message}</p>
  }
  return (
    <>
      <h2>Vorschau</h2>
      <label className="zeile">
        Auf Stufe
        <input type="number" min={1} max={99} value={stufe} onChange={(e) => setStufe(Math.max(1, zahl(e.target.value)))} className="schmal" />
      </label>
      {inhalt}
    </>
  )
}
