/**
 * Werkstatt: eigene Fähigkeiten und Kampftechniken (E-114). Gespeichert in der Datenbank (E-141),
 * IDs mit „eigen_“. Eingebaute sind nur zum Ansehen und Kopieren. Die SL verleiht sie auf dem Figurenbogen.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { EIGEN_PRAEFIX, enemyUnit, REGELN, PROC_WIRKUNGEN, toArt, ZUSTAENDE, type Effekt, type Faehigkeit, type Kampfkunst } from '@faden/content'
import { forecast, MENTAL_KEYS, RANKS, STAT_KEYS, WEAPON_TYPES, type WeaponType } from '@faden/rules'
import { api, ApiFehler } from '../api.ts'
import { content } from '../inhalt.ts'
import { WAFFENART_NAME, WERT_NAME } from '../figuren/bogen.ts'
import { idAusName } from './werkzeuge.ts'
import { Symbol } from '../Symbol.tsx'

/** Gruppen der Liste: Fähigkeiten nach Herkunft (Waffenrang je Waffenart), Kampftechniken nach Waffenart; Eigene zuerst. */
const QUELLE_TITEL: Record<string, [titel: string, hinweis: string]> = {
  persoenlich: [
    'Persönlich',
    'Die Grundfähigkeit wählt man bei der Erschaffung (gilt immer); ihre Stufenfähigkeiten kommen ab Stufe 20 und 35 dazu und belegen einen Slot.',
  ],
  lore: ['Lore und Story', 'Verleiht die SL; gilt immer, ohne Slot.'],
  meisterung: ['Meisterung', 'Lernt man, wenn man eine Klasse meistert.'],
  gegner: ['Gegner', 'Nur für Gegnervorlagen.'],
}
type Eintrag = Faehigkeit | Kampfkunst
function gruppieren(xs: Eintrag[]): Array<{ key: string; titel: string; hinweis?: string; eintraege: Eintrag[] }> {
  const m = new Map<string, { key: string; titel: string; hinweis?: string; eintraege: Eintrag[] }>()
  const rein = (key: string, titel: string, x: Eintrag, hinweis?: string) => {
    if (!m.has(key)) m.set(key, { key, titel, ...(hinweis ? { hinweis } : {}), eintraege: [] })
    m.get(key)!.eintraege.push(x)
  }
  for (const x of xs) {
    if (x.id.startsWith(EIGEN_PRAEFIX)) rein('eigen', 'Eigene', x, 'In der Werkstatt angelegt; änderbar.')
    else if ('quelle' in x) {
      if (x.quelle === 'persoenlich' && x.nichtWaehlbar)
        rein('persoenlich_alt', 'Persönlich · alte Fassung', x, 'Nicht mehr wählbar; bestehende Figuren behalten sie.')
      else if (x.quelle === 'waffenrang' && x.waffenrang) rein(`rang:${x.waffenrang.art}`, `Waffenrang · ${WAFFENART_NAME[x.waffenrang.art]}`, x)
      else {
        const [titel, hinweis] = QUELLE_TITEL[x.quelle] ?? [x.quelle, '']
        rein(x.quelle, titel, x, hinweis)
      }
    } else rein(`art:${x.art}`, WAFFENART_NAME[x.art], x)
  }
  const rangIndex = (x: Eintrag) => ('quelle' in x ? (x.waffenrang ? RANKS.indexOf(x.waffenrang.rang) : 0) : RANKS.indexOf(x.rang))
  // Persönliche Linien zusammen: Grundfähigkeit, dann ihre Stufenfähigkeiten (E-123)
  const linie = (x: Eintrag) =>
    'quelle' in x && x.stufe ? `${content.faehigkeiten.get(x.stufe.von)?.name ?? x.stufe.von} ${String(x.stufe.ab).padStart(3, '0')}` : `${x.name} 000`
  const reihenfolge = [
    'eigen',
    'persoenlich',
    'lore',
    'meisterung',
    ...WEAPON_TYPES.map((a) => `rang:${a}`),
    ...WEAPON_TYPES.map((a) => `art:${a}`),
    'gegner',
    'persoenlich_alt',
  ]
  return [...m.values()]
    .map((g) => ({
      ...g,
      eintraege:
        g.key === 'persoenlich'
          ? g.eintraege.sort((a, b) => linie(a).localeCompare(linie(b), 'de'))
          : g.eintraege.sort((a, b) => rangIndex(a) - rangIndex(b) || a.name.localeCompare(b.name, 'de')),
    }))
    .sort((a, b) => reihenfolge.indexOf(a.key) - reihenfolge.indexOf(b.key))
}
/** Kleine Marken an einem Listeneintrag: Rang, Klasse, Nutzung, Vorbild. */
function marken(x: Eintrag): string[] {
  if ('quelle' in x) {
    return [
      x.waffenrang ? `Rang ${x.waffenrang.rang}` : '',
      x.stufe ? `ab Stufe ${x.stufe.ab}` : '',
      x.nutzung?.proBegegnung ? `${x.nutzung.proBegegnung}× je Kampf` : x.nutzung?.abklingen ? `alle ${x.nutzung.abklingen} Runden` : '',
      x.effekte.some((e) => e.typ === 'aktion') ? 'Aktion' : x.effekte.some((e) => e.typ === 'aura') ? 'Aura' : '',
    ].filter(Boolean)
  }
  return [`Rang ${x.rang}`, `−${x.hb} Hb`, x.klasse ? (content.klassen.get(x.klasse)?.name ?? x.klasse) : ''].filter(Boolean)
}

type Art = 'faehigkeiten' | 'kampfkuenste'
type Meldung = { text: string; probleme?: string[]; gut?: boolean } | null

/** Quellen, die man in der Werkstatt vergeben kann (Klassenfähigkeiten hängen an den Klassen-Daten). */
const QUELLEN: Array<[Faehigkeit['quelle'], string]> = [
  ['lore', 'Lore / Story (verleiht die SL)'],
  ['persoenlich', 'Persönlich (Auswahl bei der Erschaffung; mit „ab Stufe“: Stufenfähigkeit einer Linie)'],
  ['waffenrang', 'Waffenrang (lernt jeder beim Rang)'],
  ['meisterung', 'Meisterung (verleiht die SL)'],
  ['gegner', 'Gegner'],
]
const BONUS: Array<[keyof Extract<Effekt, { typ: 'kampf' }>['bonus'], string]> = [
  ['atk', 'Angriff'],
  ['hit', 'Treffer'],
  ['avoid', 'Ausweichen'],
  ['crit', 'Krit'],
  ['critAvoid', 'Krit-Ausweichen'],
  ['prot', 'Schutz/Abwehr'],
  ['as', 'AT'],
]
const EFFEKT_TYPEN: Array<[Effekt['typ'], string]> = [
  ['kampf', 'Kampfbonus'],
  ['werte', 'Werte'],
  ['mental', 'Mentale Werte'],
  ['regel', 'Sonderregel'],
  ['ausloeser', 'Auslöser (Chance)'],
  ['reichweite', 'Reichweite'],
  ['bewegung', 'Bewegung'],
  ['heilung', 'Heilung'],
  ['zustandsschutz', 'Zustandsschutz'],
  ['aktion', 'Aktion (SL handhabt)'],
]
const REGEL_NAME: Record<(typeof REGELN)[number], string> = {
  nachsetzen_garantiert: 'Nachsetzen garantiert',
  nachsetz_schwelle: 'Nachsetzen ab n AT Vorsprung',
  kein_gegenangriff_gegner: 'Gegner kann nicht kontern',
  gegen_abwehr: 'trifft gegen den niedrigeren von Schutz und Abwehr',
  unverwuestlich: 'überlebt bei vollen HP mit 1 HP',
  effektivitaetsschutz: 'Schutz vor Effektivität',
  koerperlos: 'physischer Schaden halbiert',
  unverrueckbar: 'nicht zurückzustoßen oder festzusetzen',
  krit_schaden_plus: 'Krit: Schaden + n',
  gelaende_ignorieren: 'ignoriert Geländeboni des Gegners',
  erlittener_schaden_prozent: 'erlittener Schaden in %',
}
const WIRKUNG_NAME: Record<(typeof PROC_WIRKUNGEN)[number], string> = {
  zweiter_schlag: 'zusätzlicher Schlag mit halbem Schaden',
  schaden_halbieren: 'erlittenen Schaden halbieren',
  verteidigung_halbieren: 'halbiert Schutz/Abwehr des Ziels',
  schaden_plus_50: 'Schaden ×1,5',
  krit_garantiert: 'Krit garantiert',
  heilen_schaden: 'heilt sich um den Schaden',
  schaden_plus_30: 'Schaden ×1,3',
  ueberleben: 'überlebt einen tödlichen Treffer mit 1 HP',
}

const vorzeichen = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n)}`

/** Bedingung als Text, z. B. „Beim Angreifen mit Schwert“. */
function bedingungText(b: Extract<Effekt, { typ: 'kampf' }>['bedingung']): string {
  if (!b) return ''
  const t: string[] = []
  if (b.initiiert === true) t.push('beim Angreifen')
  if (b.initiiert === false) t.push('beim Verteidigen')
  if (b.waffenart?.length) t.push(`mit ${b.waffenart.map((a) => WAFFENART_NAME[a]).join('/')}`)
  if (b.gegnerWaffenart?.length) t.push(`gegen ${b.gegnerWaffenart.map((a) => WAFFENART_NAME[a]).join('/')}`)
  if (b.hpUnterProzent) t.push(`unter ${b.hpUnterProzent} % HP`)
  if (b.hpVoll) t.push('bei vollen HP')
  if (b.hpAbProzent) t.push(`ab ${b.hpAbProzent} % HP`)
  if (b.entfernungMin) t.push(`auf ${b.entfernungMin} oder mehr Felder`)
  if (b.bewegtMin) t.push(`nach mindestens ${b.bewegtMin} Feldern Bewegung`)
  if (!t.length) return ''
  const s = t.join(', ')
  return s[0]!.toUpperCase() + s.slice(1) + ': '
}

/** Regeltext zu einem Effekt (Vorschlag für die Beschreibung). */
export function effektText(e: Effekt): string {
  switch (e.typ) {
    case 'kampf':
      return (
        bedingungText(e.bedingung) +
        BONUS.filter(([k]) => e.bonus[k])
          .map(([k, n]) => `${n} ${vorzeichen(e.bonus[k]!)}`)
          .join(', ')
      )
    case 'werte':
      return Object.entries(e.werte)
        .map(([k, v]) => `${WERT_NAME[k as keyof typeof WERT_NAME] ?? k} ${vorzeichen(v)}`)
        .join(', ')
    case 'mental':
      return Object.entries(e.werte)
        .map(([k, v]) => `${k[0]!.toUpperCase() + k.slice(1)} ${vorzeichen(v)}`)
        .join(', ')
    case 'regel':
      return (
        bedingungText(e.bedingung) +
        (e.regel === 'nachsetz_schwelle'
          ? `Nachsetzen schon ab ${e.wert ?? 4} AT Vorsprung`
          : e.regel === 'erlittener_schaden_prozent'
            ? `Erlittener Schaden ${e.wert ?? 100} %`
            : e.regel === 'effektivitaetsschutz'
              ? `Hebt Effektivität gegen ${(e.tags ?? []).join(', ')} auf`
              : REGEL_NAME[e.regel])
      )
    case 'ausloeser':
      return (
        bedingungText(e.bedingung) +
        `Chance ${'fest' in e.chance ? `${e.chance.fest}` : `${e.chance.wert[0]!.toUpperCase() + e.chance.wert.slice(1)}×${e.chance.faktor}`} %: ${WIRKUNG_NAME[e.wirkung]}`
      )
    case 'reichweite':
      return `${e.waffenart.map((a) => WAFFENART_NAME[a]).join('/')}-Reichweite ${vorzeichen(e.plus)}`
    case 'bewegung':
      return [e.mov && `Mov ${vorzeichen(e.mov)}`, e.restbewegung && `Nach dem Angriff: ${e.restbewegung} Felder Restbewegung`].filter(Boolean).join(', ')
    case 'heilung':
      return `Heilung ${vorzeichen(e.plus)}${e.selbstProzent ? `, heilt sich um ${e.selbstProzent} % mit` : ''}`
    case 'zustandsschutz':
      return [e.minus && `Zustandschancen gegen sie −${e.minus}`, e.immun?.length && `immun gegen ${e.immun.join(', ')}`].filter(Boolean).join(', ')
    case 'aktion':
      return 'Aktion (die SL handhabt die Wirkung)'
    default:
      return JSON.stringify(e)
  }
}

const neuerEffekt = (typ: Effekt['typ']): Effekt =>
  (
    ({
      kampf: { typ: 'kampf', bonus: { hit: 10 } },
      werte: { typ: 'werte', werte: { def: 2 } },
      mental: { typ: 'mental', werte: { wille: 2 } },
      regel: { typ: 'regel', regel: 'nachsetzen_garantiert' },
      ausloeser: { typ: 'ausloeser', chance: { wert: 'dex', faktor: 0.5 }, wirkung: 'krit_garantiert' },
      reichweite: { typ: 'reichweite', waffenart: ['bogen'], plus: 1 },
      bewegung: { typ: 'bewegung', mov: 1 },
      heilung: { typ: 'heilung', plus: 5 },
      zustandsschutz: { typ: 'zustandsschutz', minus: 20 },
      aktion: { typ: 'aktion', aktion: 'eigene' },
    }) as Partial<Record<Effekt['typ'], Effekt>>
  )[typ] ?? { typ: 'aktion', aktion: 'eigene' }

const leereFaehigkeit = (): Faehigkeit => ({ id: '', name: '', quelle: 'lore', beschreibung: '', effekte: [] })
const leereKunst = (): Kampfkunst => ({
  id: '',
  name: '',
  art: 'schwert',
  rang: 'C',
  hb: 3,
  mt: 0,
  hit: 0,
  krit: 0,
  rwPlus: 0,
  effektivGegen: [],
  mutig: false,
  keinGegenangriff: false,
  verteidigungHalbieren: false,
  heilenSchaden: false,
  zurueckstossen: 0,
  keinNachsetzen: false,
  nurMeisterung: false,
  magisch: false,
  beschreibung: '',
})

/** Kampfkunst ohne Standardwerte (kürzere Dateien). */
function kunstDaten(k: Kampfkunst) {
  const out: Record<string, unknown> = { id: k.id, name: k.name, art: k.art, rang: k.rang, hb: k.hb }
  if (k.klasse) out.klasse = k.klasse
  for (const f of ['mt', 'hit', 'krit', 'rwPlus', 'zurueckstossen'] as const) if (k[f]) out[f] = k[f]
  for (const f of ['mutig', 'keinGegenangriff', 'verteidigungHalbieren', 'heilenSchaden', 'keinNachsetzen', 'magisch'] as const) if (k[f]) out[f] = true
  if (k.minSchaden) out.minSchaden = k.minSchaden
  if (k.bonus && Object.values(k.bonus).some(Boolean)) out.bonus = Object.fromEntries(Object.entries(k.bonus).filter(([, v]) => v))
  if (k.schlaege) out.schlaege = k.schlaege
  if (k.proc) out.proc = k.proc
  if (k.effektivGegen.length) out.effektivGegen = k.effektivGegen
  out.beschreibung = k.beschreibung
  return out
}

export function FaehigkeitenEditor({ inhaltVersion }: { inhaltVersion: number }) {
  const [art, setArt] = useState<Art>('faehigkeiten')
  const [suche, setSuche] = useState('')
  const [gruppe, setGruppe] = useState<string | null>(null)
  const [id, setId] = useState<string | null>(null)
  const [neu, setNeu] = useState(false)
  const [f, setF] = useState<Faehigkeit>(leereFaehigkeit())
  const [k, setK] = useState<Kampfkunst>(leereKunst())
  const [gespeichert, setGespeichert] = useState('')
  const [meldung, setMeldung] = useState<Meldung>(null)

  // The content object is replaced as a whole when new content arrives (the inhaltVersion prop re-renders us)
  const basisInhalt = content
  const alle = useMemo(
    () =>
      (art === 'faehigkeiten' ? [...basisInhalt.faehigkeiten.values()].filter((x) => x.quelle !== 'klasse') : [...basisInhalt.kampfkuenste.values()]) as Array<
        Faehigkeit | Kampfkunst
      >,
    [art, basisInhalt],
  )
  const treffer = alle.filter((x) => !suche || `${x.name} ${x.beschreibung}`.toLowerCase().includes(suche.toLowerCase()))
  const gruppenAlle = gruppieren(treffer)
  const gruppen = gruppenAlle.filter((g) => gruppe === null || g.key === gruppe)
  const aktuell = art === 'faehigkeiten' ? f : k
  const eigen = neu || aktuell.id.startsWith(EIGEN_PRAEFIX)
  const geaendert = neu || JSON.stringify(aktuell) !== gespeichert

  useEffect(() => {
    if (neu) return
    if (art === 'faehigkeiten') {
      const x = id ? content.faehigkeiten.get(id) : undefined
      const kopie = x ? structuredClone(x) : leereFaehigkeit()
      setF(kopie)
      setGespeichert(JSON.stringify(kopie))
    } else {
      const x = id ? content.kampfkuenste.get(id) : undefined
      const kopie = x ? structuredClone(x) : leereKunst()
      setK(kopie)
      setGespeichert(JSON.stringify(kopie))
    }
  }, [id, neu, art, inhaltVersion])

  const wechsleArt = (a: Art) => {
    setArt(a)
    setGruppe(null)
    setId(null)
    setNeu(false)
    setMeldung(null)
  }
  const anlegen = (vorlage?: Faehigkeit | Kampfkunst) => {
    setNeu(true)
    setMeldung(null)
    if (art === 'faehigkeiten')
      setF(
        vorlage
          ? {
              ...structuredClone(vorlage as Faehigkeit),
              id: '',
              name: `${vorlage.name} (eigen)`,
              quelle: (vorlage as Faehigkeit).quelle === 'klasse' ? 'lore' : (vorlage as Faehigkeit).quelle,
            }
          : leereFaehigkeit(),
      )
    else setK(vorlage ? { ...structuredClone(vorlage as Kampfkunst), id: '', name: `${vorlage.name} (eigen)` } : leereKunst())
  }

  const speichern = async () => {
    if (!aktuell.name.trim()) return setMeldung({ text: 'Bitte einen Namen eingeben.' })
    if (!aktuell.beschreibung.trim()) return setMeldung({ text: 'Bitte einen Regeltext (Beschreibung) eingeben.' })
    const vergeben = [...content.faehigkeiten.keys(), ...content.kampfkuenste.keys()].map((x) => x.slice(EIGEN_PRAEFIX.length))
    const nid = neu ? EIGEN_PRAEFIX + idAusName(aktuell.name, vergeben) : aktuell.id
    const daten = art === 'faehigkeiten' ? { ...f, id: nid, ...(f.quelle === 'waffenrang' ? {} : { waffenrang: undefined }) } : kunstDaten({ ...k, id: nid })
    try {
      await api.inhalteSpeichern([{ art, id: nid, daten }])
      setNeu(false)
      setId(nid)
      setMeldung({ text: `Gespeichert: „${nid}“`, gut: true })
    } catch (err) {
      setMeldung({ text: (err as Error).message, probleme: err instanceof ApiFehler ? err.probleme : undefined })
    }
  }
  const loeschen = async () => {
    try {
      await api.inhalteSpeichern([{ art, id: aktuell.id, daten: null }])
      setId(null)
      setMeldung({ text: 'Gelöscht. Wer sie hatte, verliert sie still.', gut: true })
    } catch (err) {
      setMeldung({ text: (err as Error).message, probleme: err instanceof ApiFehler ? err.probleme : undefined })
    }
  }

  return (
    <main className="buehne faehigkeiten-werkstatt">
      <section className="panel faehigkeiten-liste">
        <div role="tablist" className="reiter">
          <button role="tab" aria-selected={art === 'faehigkeiten'} onClick={() => wechsleArt('faehigkeiten')}>
            Fähigkeiten
          </button>
          <button role="tab" aria-selected={art === 'kampfkuenste'} onClick={() => wechsleArt('kampfkuenste')}>
            Kampftechniken
          </button>
        </div>
        <div className="faeh-suche">
          <input type="search" placeholder="Name oder Regeltext suchen …" value={suche} onChange={(e) => setSuche(e.target.value)} aria-label="Suchen" />
          <button className="primaer" disabled={geaendert && !neu && !!id} onClick={() => anlegen()}>
            <Symbol name="plus" /> {art === 'faehigkeiten' ? 'Neue Fähigkeit' : 'Neue Technik'}
          </button>
        </div>
        <div className="filter-chips" role="group" aria-label="Gruppe">
          <button className={gruppe === null ? 'gewaehlt' : ''} onClick={() => setGruppe(null)}>
            Alle <span>{treffer.length}</span>
          </button>
          {gruppenAlle.map((g) => (
            <button key={g.key} className={gruppe === g.key ? 'gewaehlt' : ''} onClick={() => setGruppe(gruppe === g.key ? null : g.key)}>
              {g.titel} <span>{g.eintraege.length}</span>
            </button>
          ))}
        </div>
        <div className="faeh-gruppen">
          {gruppen.length === 0 && <p className="hinweis">Nichts gefunden.</p>}
          {gruppen.map((g) => (
            <section key={g.key} className="faeh-gruppe">
              <h3>
                {g.titel} <span className="faeh-zaehler">{g.eintraege.length}</span>
              </h3>
              {g.hinweis && <p className="hinweis klein">{g.hinweis}</p>}
              <ul className="faeh-eintraege">
                {g.eintraege.map((x) => (
                  <li key={x.id}>
                    <button
                      className={`faeh-eintrag ${x.id === id && !neu ? 'gewaehlt' : ''}`}
                      disabled={geaendert && !neu && !!id && x.id !== id}
                      onClick={() => (setNeu(false), setId(x.id), setMeldung(null))}
                    >
                      <span className="faeh-eintrag-kopf">
                        <strong>{x.name}</strong>
                        {marken(x).map((m) => (
                          <span key={m} className="abzeichen">
                            {m}
                          </span>
                        ))}
                        {x.id.startsWith(EIGEN_PRAEFIX) && <span className="abzeichen gold">eigen</span>}
                      </span>
                      <span className="faeh-eintrag-text">{x.beschreibung}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </section>
      <aside className="seite werkstatt-seite">
        {!neu && !id ? (
          <section className="panel">
            <p className="hinweis">
              Links etwas wählen oder neu anlegen. Eingebautes lässt sich ansehen und als eigene Vorlage kopieren. Verliehen wird auf dem Figurenbogen
              (Spielleitung → Verleihen).
            </p>
          </section>
        ) : (
          <section className="panel">
            <header className="faeh-editor-kopf">
              <span className="hinweis klein">
                {art === 'faehigkeiten' ? 'Fähigkeit' : 'Kampftechnik'} · {neu ? 'neu' : eigen ? 'eigen' : 'eingebaut'}
              </span>
              <h2>{aktuell.name || 'Ohne Namen'}</h2>
              {aktuell.beschreibung && <p>{aktuell.beschreibung}</p>}
            </header>
            <div className="knopf-reihe">
              {eigen ? (
                <>
                  <button className="primaer" onClick={speichern} disabled={!geaendert}>
                    Speichern
                  </button>
                  <button
                    onClick={() => (
                      neu ? setNeu(false) : art === 'faehigkeiten' ? setF(JSON.parse(gespeichert)) : setK(JSON.parse(gespeichert)),
                      setMeldung(null)
                    )}
                    disabled={!geaendert}
                  >
                    Verwerfen
                  </button>
                  {geaendert && <span className="abzeichen gold">ungespeichert</span>}
                </>
              ) : (
                <>
                  <span className="abzeichen">eingebaut, nur lesen</span>
                  <button onClick={() => anlegen(aktuell)}>Als eigene kopieren</button>
                </>
              )}
            </div>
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
            <fieldset disabled={!eigen} className="faehigkeit-formular">
              {art === 'faehigkeiten' ? <FaehigkeitFormular f={f} setF={setF} /> : <KunstFormular k={k} setK={setK} />}
            </fieldset>
            {eigen && !neu && (
              <button className="leise gefahr" onClick={loeschen}>
                Löschen
              </button>
            )}
          </section>
        )}
      </aside>
    </main>
  )
}

function FaehigkeitFormular({ f, setF }: { f: Faehigkeit; setF: (f: Faehigkeit) => void }) {
  const vorschlag = f.effekte.map(effektText).filter(Boolean).join('. ') + (f.effekte.length ? '.' : '')
  const setEffekt = (i: number, e: Effekt) => setF({ ...f, effekte: f.effekte.map((x, j) => (j === i ? e : x)) })
  return (
    <>
      <label>
        Name
        <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </label>
      <label>
        Quelle
        <select
          value={f.quelle}
          onChange={(e) =>
            setF({
              ...f,
              quelle: e.target.value as Faehigkeit['quelle'],
              ...(e.target.value === 'waffenrang' && !f.waffenrang ? { waffenrang: { art: 'schwert', rang: 'C' } } : {}),
            })
          }
        >
          {QUELLEN.map(([q, n]) => (
            <option key={q} value={q}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {f.quelle === 'waffenrang' && f.waffenrang && (
        <div className="zeile">
          <WaffenWahl wert={f.waffenrang.art} ohneStab={false} onChange={(a) => setF({ ...f, waffenrang: { ...f.waffenrang!, art: a } })} />
          <RangWahl wert={f.waffenrang.rang} onChange={(r) => setF({ ...f, waffenrang: { ...f.waffenrang!, rang: r } })} />
        </div>
      )}
      <h3>Wirkung</h3>
      {f.effekte.map((e, i) => (
        <EffektZeile key={i} e={e} onChange={(x) => setEffekt(i, x)} onLoeschen={() => setF({ ...f, effekte: f.effekte.filter((_, j) => j !== i) })} />
      ))}
      <select
        value=""
        aria-label="Wirkung hinzufügen"
        onChange={(e) => e.target.value && setF({ ...f, effekte: [...f.effekte, neuerEffekt(e.target.value as Effekt['typ'])] })}
      >
        <option value="">+ Wirkung hinzufügen …</option>
        {EFFEKT_TYPEN.map(([t, n]) => (
          <option key={t} value={t}>
            {n}
          </option>
        ))}
      </select>
      {!f.effekte.length && <p className="hinweis">Ohne Wirkung handhabt die SL die Fähigkeit nach dem Text.</p>}
      <label>
        Regeltext (Beschreibung)
        <textarea rows={3} value={f.beschreibung} onChange={(e) => setF({ ...f, beschreibung: e.target.value })} />
      </label>
      {vorschlag && vorschlag !== f.beschreibung && (
        <p className="hinweis">
          Vorschlag: „{vorschlag}“{' '}
          <button className="leise klein" onClick={() => setF({ ...f, beschreibung: vorschlag })}>
            übernehmen
          </button>
        </p>
      )}
      {f.effekte.some((e) => e.typ === 'aktion') && (
        <div className="zeile">
          <label>
            × pro Begegnung
            <input
              type="number"
              min={0}
              max={9}
              className="schmal"
              value={f.nutzung?.proBegegnung ?? 0}
              onChange={(e) => setF({ ...f, nutzung: { ...f.nutzung, proBegegnung: Number(e.target.value) || undefined } })}
            />
          </label>
          <label>
            Abklingen (Runden)
            <input
              type="number"
              min={0}
              max={9}
              className="schmal"
              value={f.nutzung?.abklingen ?? 0}
              onChange={(e) => setF({ ...f, nutzung: { ...f.nutzung, abklingen: Number(e.target.value) || undefined } })}
            />
          </label>
        </div>
      )}
    </>
  )
}

/** Eine Wirkung bearbeiten: häufige Arten mit Feldern, seltene als JSON. */
function EffektZeile({ e, onChange, onLoeschen }: { e: Effekt; onChange: (e: Effekt) => void; onLoeschen: () => void }) {
  const [json, setJson] = useState<string | null>(null)
  const zahl = (wert: number | undefined, setzen: (n: number) => void, label: string) => (
    <label>
      {label}
      <input type="number" className="schmal" value={wert ?? 0} onChange={(x) => setzen(Number(x.target.value) || 0)} />
    </label>
  )
  const ohneNull = <T extends Record<string, number | undefined>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v)) as T
  let felder: ReactNode = null
  switch (e.typ) {
    case 'kampf':
      felder = (
        <>
          <div className="zeile umbruch">
            {BONUS.map(([key, n]) => (
              <span key={key}>{zahl(e.bonus[key], (v) => onChange({ ...e, bonus: ohneNull({ ...e.bonus, [key]: v }) }), n)}</span>
            ))}
          </div>
          <BedingungFelder b={e.bedingung} onChange={(b) => onChange({ ...e, bedingung: b })} />
        </>
      )
      break
    case 'werte':
      felder = (
        <div className="zeile umbruch">
          {STAT_KEYS.map((s) => (
            <span key={s}>{zahl(e.werte[s], (v) => onChange({ ...e, werte: ohneNull({ ...e.werte, [s]: v }) }), WERT_NAME[s])}</span>
          ))}
        </div>
      )
      break
    case 'mental':
      felder = (
        <div className="zeile umbruch">
          {MENTAL_KEYS.map((s) => (
            <span key={s}>{zahl(e.werte[s], (v) => onChange({ ...e, werte: ohneNull({ ...e.werte, [s]: v }) }), s)}</span>
          ))}
        </div>
      )
      break
    case 'regel':
      felder = (
        <>
          <select value={e.regel} onChange={(x) => onChange({ ...e, regel: x.target.value as (typeof REGELN)[number] })}>
            {REGELN.map((r) => (
              <option key={r} value={r}>
                {REGEL_NAME[r]}
              </option>
            ))}
          </select>
          {e.regel === 'nachsetz_schwelle' && zahl(e.wert ?? 4, (v) => onChange({ ...e, wert: v }), 'AT-Vorsprung')}
          {e.regel === 'erlittener_schaden_prozent' && zahl(e.wert ?? 90, (v) => onChange({ ...e, wert: v }), 'Prozent')}
          {e.regel === 'effektivitaetsschutz' && (
            <label>
              gegen (Tags, mit Komma)
              <input
                value={(e.tags ?? []).join(', ')}
                onChange={(x) =>
                  onChange({
                    ...e,
                    tags: x.target.value
                      .split(',')
                      .map((t) => t.trim())
                      .filter(Boolean),
                  })
                }
              />
            </label>
          )}
          <BedingungFelder b={e.bedingung} onChange={(b) => onChange({ ...e, bedingung: b })} />
        </>
      )
      break
    case 'ausloeser':
      felder = (
        <>
          <div className="zeile">
            <select
              value={'fest' in e.chance ? 'fest' : e.chance.wert}
              onChange={(x) =>
                onChange({ ...e, chance: x.target.value === 'fest' ? { fest: 30 } : { wert: x.target.value as (typeof STAT_KEYS)[number], faktor: 0.5 } })
              }
            >
              <option value="fest">feste Chance</option>
              {STAT_KEYS.map((s) => (
                <option key={s} value={s}>
                  Chance aus {WERT_NAME[s]}
                </option>
              ))}
            </select>
            {'fest' in e.chance ? (
              zahl(e.chance.fest, (v) => onChange({ ...e, chance: { fest: Math.max(0, Math.min(100, v)) } }), '%')
            ) : (
              <label>
                Faktor
                <input
                  type="number"
                  step={0.01}
                  min={0.01}
                  className="schmal"
                  value={e.chance.faktor}
                  onChange={(x) =>
                    onChange({ ...e, chance: { ...(e.chance as { wert: (typeof STAT_KEYS)[number]; faktor: number }), faktor: Number(x.target.value) || 0.5 } })
                  }
                />
              </label>
            )}
          </div>
          <select value={e.wirkung} onChange={(x) => onChange({ ...e, wirkung: x.target.value as (typeof PROC_WIRKUNGEN)[number] })}>
            {PROC_WIRKUNGEN.map((w) => (
              <option key={w} value={w}>
                {WIRKUNG_NAME[w]}
              </option>
            ))}
          </select>
          <BedingungFelder b={e.bedingung} onChange={(b) => onChange({ ...e, bedingung: b })} />
        </>
      )
      break
    case 'reichweite':
      felder = (
        <div className="zeile">
          <WaffenWahl wert={e.waffenart[0]!} ohneStab={false} onChange={(a) => onChange({ ...e, waffenart: [a] })} />
          {zahl(e.plus, (v) => onChange({ ...e, plus: v }), 'Felder')}
        </div>
      )
      break
    case 'bewegung':
      felder = (
        <div className="zeile">
          {zahl(e.mov, (v) => onChange({ ...e, mov: v || undefined }), 'Mov')}
          {zahl(e.restbewegung, (v) => onChange({ ...e, restbewegung: v || undefined }), 'Restbewegung nach Angriff')}
        </div>
      )
      break
    case 'heilung':
      felder = (
        <div className="zeile">
          {zahl(e.plus, (v) => onChange({ ...e, plus: v }), 'Heilung +')}
          {zahl(e.selbstProzent, (v) => onChange({ ...e, selbstProzent: v ? Math.max(1, Math.min(100, v)) : undefined }), 'selbst mit %')}
        </div>
      )
      break
    case 'zustandsschutz':
      felder = (
        <div className="zeile umbruch">
          {zahl(e.minus, (v) => onChange({ ...e, minus: v || undefined }), 'Chancen −')}
          {ZUSTAENDE.map((z) => (
            <label key={z} className="zeile">
              <input
                type="checkbox"
                checked={!!e.immun?.includes(z)}
                onChange={(x) => onChange({ ...e, immun: x.target.checked ? [...(e.immun ?? []), z] : (e.immun ?? []).filter((y) => y !== z) })}
              />{' '}
              immun: {z}
            </label>
          ))}
        </div>
      )
      break
    case 'aktion':
      felder = <p className="hinweis">Erscheint als Befehl im Spiel; die SL handhabt die Wirkung (E-87).</p>
      break
  }
  return (
    <div className="effekt-zeile">
      <div className="zeile">
        <strong>{EFFEKT_TYPEN.find(([t]) => t === e.typ)?.[1] ?? e.typ}</strong>
        <span className="hinweis wachsen">{effektText(e)}</span>
        <button className="leise klein" onClick={() => setJson(json === null ? JSON.stringify(e, null, 1) : null)}>
          JSON
        </button>
        <button className="leise klein" onClick={onLoeschen} aria-label="Wirkung entfernen">
          ✕
        </button>
      </div>
      {json !== null ? (
        <label>
          JSON (für seltene Wirkungsarten)
          <textarea
            rows={4}
            value={json}
            onChange={(x) => {
              setJson(x.target.value)
              try {
                onChange(JSON.parse(x.target.value) as Effekt)
              } catch {
                // erst bei gültigem JSON übernehmen
              }
            }}
          />
        </label>
      ) : (
        felder
      )}
    </div>
  )
}

function BedingungFelder({
  b,
  onChange,
}: {
  b: Extract<Effekt, { typ: 'kampf' }>['bedingung']
  onChange: (b: Extract<Effekt, { typ: 'kampf' }>['bedingung']) => void
}) {
  const x = b ?? {}
  const setzen = (neu: typeof x) => {
    const sauber = Object.fromEntries(Object.entries(neu).filter(([, v]) => v !== undefined && !(Array.isArray(v) && v.length === 0)))
    onChange(Object.keys(sauber).length ? sauber : undefined)
  }
  return (
    <details className="bedingung" open={!!b}>
      <summary>Bedingung {b ? `(${bedingungText(b).replace(/: $/, '')})` : '(immer)'}</summary>
      <div className="zeile umbruch">
        <label>
          Wann
          <select
            value={x.initiiert === undefined ? '' : x.initiiert ? 'a' : 'v'}
            onChange={(e) => setzen({ ...x, initiiert: e.target.value === '' ? undefined : e.target.value === 'a' })}
          >
            <option value="">immer</option>
            <option value="a">beim Angreifen</option>
            <option value="v">beim Verteidigen</option>
          </select>
        </label>
        <label>
          Mit Waffe
          <select value={x.waffenart?.[0] ?? ''} onChange={(e) => setzen({ ...x, waffenart: e.target.value ? [e.target.value as WeaponType] : undefined })}>
            <option value="">jede</option>
            {WEAPON_TYPES.map((a) => (
              <option key={a} value={a}>
                {WAFFENART_NAME[a]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Unter % HP
          <input
            type="number"
            min={0}
            max={100}
            className="schmal"
            value={x.hpUnterProzent ?? 0}
            onChange={(e) => setzen({ ...x, hpUnterProzent: Number(e.target.value) || undefined })}
          />
        </label>
        <label>
          Ab Entfernung
          <input
            type="number"
            min={0}
            max={9}
            className="schmal"
            value={x.entfernungMin ?? 0}
            onChange={(e) => setzen({ ...x, entfernungMin: Number(e.target.value) || undefined })}
          />
        </label>
        <label>
          Nach Feldern Bewegung
          <input
            type="number"
            min={0}
            max={20}
            className="schmal"
            value={x.bewegtMin ?? 0}
            onChange={(e) => setzen({ ...x, bewegtMin: Number(e.target.value) || undefined })}
          />
        </label>
      </div>
    </details>
  )
}

function WaffenWahl({ wert, ohneStab, onChange }: { wert: WeaponType; ohneStab: boolean; onChange: (a: WeaponType) => void }) {
  return (
    <select value={wert} onChange={(e) => onChange(e.target.value as WeaponType)} aria-label="Waffenart">
      {WEAPON_TYPES.filter((a) => !ohneStab || !['stab', 'wunschmagie', 'willensmagie'].includes(a)).map((a) => (
        <option key={a} value={a}>
          {WAFFENART_NAME[a]}
        </option>
      ))}
    </select>
  )
}

function RangWahl({ wert, onChange }: { wert: (typeof RANKS)[number]; onChange: (r: (typeof RANKS)[number]) => void }) {
  return (
    <select value={wert} onChange={(e) => onChange(e.target.value as (typeof RANKS)[number])} aria-label="Rang">
      {RANKS.filter((r) => r !== 'E').map((r) => (
        <option key={r} value={r}>
          Rang {r}
        </option>
      ))}
    </select>
  )
}

function KunstFormular({ k, setK }: { k: Kampfkunst; setK: (k: Kampfkunst) => void }) {
  const klassen = [...content.klassen.values()].filter((x) => x.spielbar && [...x.waffen.haupt, ...x.waffen.neben].includes(k.art))
  const zahl = (feld: 'hb' | 'mt' | 'hit' | 'krit' | 'rwPlus' | 'zurueckstossen', label: string, min = -99) => (
    <label>
      {label}
      <input type="number" min={min} className="schmal" value={k[feld]} onChange={(e) => setK({ ...k, [feld]: Math.max(min, Number(e.target.value) || 0) })} />
    </label>
  )
  const kampf = (feld: 'avoid' | 'prot' | 'as' | 'critAvoid', label: string) => (
    <label>
      {label}
      <input
        type="number"
        className="schmal"
        value={k.bonus?.[feld] ?? 0}
        onChange={(e) => setK({ ...k, bonus: { ...k.bonus, [feld]: Number(e.target.value) || 0 } })}
      />
    </label>
  )
  const schalter = (feld: 'mutig' | 'keinGegenangriff' | 'verteidigungHalbieren' | 'heilenSchaden' | 'keinNachsetzen' | 'magisch', label: string) => (
    <label className="zeile">
      <input type="checkbox" checked={k[feld]} onChange={(e) => setK({ ...k, [feld]: e.target.checked })} /> {label}
    </label>
  )
  return (
    <>
      <label>
        Name
        <input value={k.name} onChange={(e) => setK({ ...k, name: e.target.value })} />
      </label>
      <div className="zeile">
        <WaffenWahl wert={k.art} ohneStab onChange={(a) => setK({ ...k, art: a as Kampfkunst['art'], klasse: undefined })} />
        <RangWahl wert={k.rang} onChange={(r) => setK({ ...k, rang: r })} />
        <select value={k.klasse ?? ''} onChange={(e) => setK({ ...k, klasse: e.target.value || undefined })} aria-label="Klassenkunst">
          <option value="">für alle (Waffenrang)</option>
          {klassen.map((x) => (
            <option key={x.id} value={x.id}>
              nur {x.name}
            </option>
          ))}
        </select>
      </div>
      <div className="zeile umbruch">
        {zahl('hb', 'Hb', 1)}
        {zahl('mt', 'Mt')}
        {zahl('hit', 'Treffer')}
        {zahl('krit', 'Krit')}
        {zahl('rwPlus', 'Reichweite +', 0)}
        {zahl('zurueckstossen', 'Zurückstoßen', 0)}
        <label>
          Mindestschaden
          <input
            type="number"
            min={0}
            className="schmal"
            value={k.minSchaden ?? 0}
            onChange={(e) => {
              const n = Math.max(0, Number(e.target.value) || 0)
              const { minSchaden: _m, ...rest } = k
              setK(n ? { ...rest, minSchaden: n } : rest)
            }}
          />
        </label>
      </div>
      <p className="hinweis">Im ganzen Kampf (auch beim Gegenangriff des Ziels):</p>
      <div className="zeile umbruch">
        {kampf('avoid', 'Ausweichen')}
        {kampf('prot', 'Schutz/Abwehr')}
        {kampf('as', 'AT')}
        {kampf('critAvoid', 'Krit-Ausweichen')}
      </div>
      <div className="zeile umbruch">
        <label>
          Schläge
          <input
            type="number"
            min={1}
            max={5}
            className="schmal"
            value={k.schlaege?.anzahl ?? 1}
            onChange={(e) => {
              const n = Math.min(5, Math.max(1, Number(e.target.value) || 1))
              const { schlaege: _s, ...rest } = k
              setK(n > 1 ? { ...rest, schlaege: { anzahl: n, prozent: k.schlaege?.prozent ?? 100 } } : rest)
            }}
          />
        </label>
        {k.schlaege && (
          <label>
            Schaden je Schlag %
            <input
              type="number"
              min={1}
              max={100}
              className="schmal"
              value={k.schlaege.prozent}
              onChange={(e) => setK({ ...k, schlaege: { anzahl: k.schlaege!.anzahl, prozent: Math.min(100, Math.max(1, Number(e.target.value) || 100)) } })}
            />
          </label>
        )}
        <label>
          Auslöser: Angriff +
          <input
            type="number"
            min={0}
            className="schmal"
            value={k.proc?.atk ?? 0}
            onChange={(e) => {
              const n = Math.max(0, Number(e.target.value) || 0)
              const { proc: _p, ...rest } = k
              setK(n ? { ...rest, proc: { wert: k.proc?.wert ?? 'str', teiler: k.proc?.teiler ?? 2, atk: n } } : rest)
            }}
          />
        </label>
        {k.proc && (
          <label>
            Chance = Wert / 2
            <select value={k.proc.wert} onChange={(e) => setK({ ...k, proc: { ...k.proc!, wert: e.target.value as NonNullable<Kampfkunst['proc']>['wert'] } })}>
              {STAT_KEYS.filter((s) => s !== 'hp').map((s) => (
                <option key={s} value={s}>
                  {WERT_NAME[s]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="zeile umbruch">
        {schalter('mutig', 'zwei Schläge')}
        {schalter('keinGegenangriff', 'kein Gegenangriff')}
        {schalter('verteidigungHalbieren', 'halbiert Schutz/Abwehr')}
        {schalter('heilenSchaden', 'heilt um den Schaden')}
        {schalter('keinNachsetzen', 'kein Nachsetzen')}
        {schalter('magisch', 'magischer Angriff')}
      </div>
      <label>
        Effektiv gegen (Tags, mit Komma: beritten, flieger, gepanzert …)
        <input
          value={k.effektivGegen.join(', ')}
          onChange={(e) =>
            setK({
              ...k,
              effektivGegen: e.target.value
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean),
            })
          }
        />
      </label>
      <label>
        Beschreibung
        <textarea rows={2} value={k.beschreibung} onChange={(e) => setK({ ...k, beschreibung: e.target.value })} />
      </label>
      <KunstVorschau k={k} />
    </>
  )
}

/** Beispielrechnung: Söldner Stufe 20 mit einer Waffe der Art gegen einen Soldaten Stufe 20, ohne und mit Kunst. */
function KunstVorschau({ k }: { k: Kampfkunst }) {
  const waffe = [...content.waffen.values()].find((w) => w.art === k.art && !w.natuerlich && (w.rang === 'E' || w.rang === 'D'))
  if (!waffe) return null
  try {
    const a = enemyUnit(content, 'soeldner', 20, { waffe: waffe.id })
    const d = enemyUnit(content, 'soldat', 20)
    const dist = Math.max(1, waffe.rw[0]!)
    const ohne = forecast(a, d, dist)
    const mit = forecast(a, d, dist, { art: toArt({ ...k, id: k.id || 'vorschau' }) })
    const zeile = (n: string, f: typeof ohne) => (
      <tr>
        <th>{n}</th>
        <td className="zahl">
          {f.attacker.damage}
          {f.attacker.strikes === 2 ? ' ×2' : ''}
          {f.attacker.attacks === 2 ? ' (Nachsetzen)' : ''}
        </td>
        <td className="zahl">{f.attacker.hit} %</td>
        <td className="zahl">{f.attacker.crit} %</td>
        <td>{f.defender ? `${f.defender.damage} / ${f.defender.hit} %` : 'kein Gegenangriff'}</td>
      </tr>
    )
    return (
      <div className="kunst-vorschau">
        <p className="hinweis">
          Beispiel: Söldner Stufe 20 mit {waffe.name} gegen Soldat Stufe 20 (Entfernung {dist})
        </p>
        <table className="werte-tabelle klein">
          <thead>
            <tr>
              <th />
              <th>Schaden</th>
              <th>Treffer</th>
              <th>Krit</th>
              <th>Gegenangriff</th>
            </tr>
          </thead>
          <tbody>
            {zeile('normal', ohne)}
            {zeile(k.name || 'mit Technik', mit)}
          </tbody>
        </table>
      </div>
    )
  } catch (err) {
    return <p className="hinweis">Vorschau nicht möglich: {(err as Error).message}</p>
  }
}
