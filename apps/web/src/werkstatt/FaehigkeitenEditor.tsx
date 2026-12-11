/**
 * Werkstatt: eigene Fähigkeiten und Kampftechniken (E-114). Gespeichert in der Datenbank (E-141),
 * IDs mit „eigen_“. Eingebaute sind nur zum Ansehen und Kopieren. Die SL verleiht sie auf dem Figurenbogen.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { OWN_PREFIX, enemyUnit, RULES, PROC_EFFECTS, toArt, STATUSES, type Effect, type Ability, type CombatArtDef } from '@faden/content'
import { forecast, MENTAL_KEYS, RANKS, STAT_KEYS, WEAPON_TYPES, type WeaponType } from '@faden/rules'
import { api, ApiError } from '../api.ts'
import { content } from '../inhalt.ts'
import { WEAPON_TYPE_NAME, STAT_LABEL } from '../figuren/bogen.ts'
import { idFromName } from './werkzeuge.ts'
import { Symbol } from '../Symbol.tsx'

/** Gruppen der Liste: Fähigkeiten nach Herkunft (Waffenrang je Waffenart), Kampftechniken nach Waffenart; Eigene zuerst. */
const SOURCE_TITLE: Record<string, [trackTitle: string, hint: string]> = {
  persoenlich: [
    'Persönlich',
    'Die Grundfähigkeit wählt man bei der Erschaffung (gilt immer); ihre Stufenfähigkeiten kommen ab Stufe 20 und 35 dazu und belegen einen Slot.',
  ],
  lore: ['Lore und Story', 'Verleiht die SL; gilt immer, ohne Slot.'],
  meisterung: ['Meisterung', 'Lernt man, wenn man eine Klasse meistert.'],
  gegner: ['Gegner', 'Nur für Gegnervorlagen.'],
}
type Entry = Ability | CombatArtDef
function groupBy(xs: Entry[]): Array<{ key: string; titel: string; hinweis?: string; eintraege: Entry[] }> {
  const m = new Map<string, { key: string; titel: string; hinweis?: string; eintraege: Entry[] }>()
  const inward = (key: string, trackTitle: string, x: Entry, hint?: string) => {
    if (!m.has(key)) m.set(key, { key, titel: trackTitle, ...(hint ? { hinweis: hint } : {}), eintraege: [] })
    m.get(key)!.eintraege.push(x)
  }
  for (const x of xs) {
    if (x.id.startsWith(OWN_PREFIX)) inward('eigen', 'Eigene', x, 'In der Werkstatt angelegt; änderbar.')
    else if ('quelle' in x) {
      if (x.quelle === 'persoenlich' && x.nichtWaehlbar)
        inward('persoenlich_alt', 'Persönlich · alte Fassung', x, 'Nicht mehr wählbar; bestehende Figuren behalten sie.')
      else if (x.quelle === 'waffenrang' && x.waffenrang) inward(`rang:${x.waffenrang.art}`, `Waffenrang · ${WEAPON_TYPE_NAME[x.waffenrang.art]}`, x)
      else {
        const [trackTitle, hint] = SOURCE_TITLE[x.quelle] ?? [x.quelle, '']
        inward(x.quelle, trackTitle, x, hint)
      }
    } else inward(`art:${x.art}`, WEAPON_TYPE_NAME[x.art], x)
  }
  const rankIndex = (x: Entry) => ('quelle' in x ? (x.waffenrang ? RANKS.indexOf(x.waffenrang.rang) : 0) : RANKS.indexOf(x.rang))
  // Persönliche Linien zusammen: Grundfähigkeit, dann ihre Stufenfähigkeiten (E-123)
  const line = (x: Entry) =>
    'quelle' in x && x.stufe ? `${content.faehigkeiten.get(x.stufe.von)?.name ?? x.stufe.von} ${String(x.stufe.ab).padStart(3, '0')}` : `${x.name} 000`
  const order = [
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
          ? g.eintraege.sort((a, b) => line(a).localeCompare(line(b), 'de'))
          : g.eintraege.sort((a, b) => rankIndex(a) - rankIndex(b) || a.name.localeCompare(b.name, 'de')),
    }))
    .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
}
/** Kleine Marken an einem Listeneintrag: Rang, Klasse, Nutzung, Vorbild. */
function markers(x: Entry): string[] {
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

type Kind = 'faehigkeiten' | 'kampfkuenste'
type Notice = { text: string; probleme?: string[]; gut?: boolean } | null

/** Quellen, die man in der Werkstatt vergeben kann (Klassenfähigkeiten hängen an den Klassen-Daten). */
const SOURCES: Array<[Ability['quelle'], string]> = [
  ['lore', 'Lore / Story (verleiht die SL)'],
  ['persoenlich', 'Persönlich (Auswahl bei der Erschaffung; mit „ab Stufe“: Stufenfähigkeit einer Linie)'],
  ['waffenrang', 'Waffenrang (lernt jeder beim Rang)'],
  ['meisterung', 'Meisterung (verleiht die SL)'],
  ['gegner', 'Gegner'],
]
const BONUS: Array<[keyof Extract<Effect, { typ: 'kampf' }>['bonus'], string]> = [
  ['atk', 'Angriff'],
  ['hit', 'Treffer'],
  ['avoid', 'Ausweichen'],
  ['crit', 'Krit'],
  ['critAvoid', 'Krit-Ausweichen'],
  ['prot', 'Schutz/Abwehr'],
  ['as', 'AT'],
]
const EFFECT_TYPES: Array<[Effect['typ'], string]> = [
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
const RULE_NAME: Record<(typeof RULES)[number], string> = {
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
const EFFECT_NAME: Record<(typeof PROC_EFFECTS)[number], string> = {
  zweiter_schlag: 'zusätzlicher Schlag mit halbem Schaden',
  schaden_halbieren: 'erlittenen Schaden halbieren',
  verteidigung_halbieren: 'halbiert Schutz/Abwehr des Ziels',
  schaden_plus_50: 'Schaden ×1,5',
  krit_garantiert: 'Krit garantiert',
  heilen_schaden: 'heilt sich um den Schaden',
  schaden_plus_30: 'Schaden ×1,3',
  ueberleben: 'überlebt einen tödlichen Treffer mit 1 HP',
}

const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n)}`

/** Bedingung als Text, z. B. „Beim Angreifen mit Schwert“. */
function conditionText(b: Extract<Effect, { typ: 'kampf' }>['bedingung']): string {
  if (!b) return ''
  const t: string[] = []
  if (b.initiiert === true) t.push('beim Angreifen')
  if (b.initiiert === false) t.push('beim Verteidigen')
  if (b.waffenart?.length) t.push(`mit ${b.waffenart.map((a) => WEAPON_TYPE_NAME[a]).join('/')}`)
  if (b.gegnerWaffenart?.length) t.push(`gegen ${b.gegnerWaffenart.map((a) => WEAPON_TYPE_NAME[a]).join('/')}`)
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
export function effectText(e: Effect): string {
  switch (e.typ) {
    case 'kampf':
      return (
        conditionText(e.bedingung) +
        BONUS.filter(([k]) => e.bonus[k])
          .map(([k, n]) => `${n} ${signed(e.bonus[k]!)}`)
          .join(', ')
      )
    case 'werte':
      return Object.entries(e.werte)
        .map(([k, v]) => `${STAT_LABEL[k as keyof typeof STAT_LABEL] ?? k} ${signed(v)}`)
        .join(', ')
    case 'mental':
      return Object.entries(e.werte)
        .map(([k, v]) => `${k[0]!.toUpperCase() + k.slice(1)} ${signed(v)}`)
        .join(', ')
    case 'regel':
      return (
        conditionText(e.bedingung) +
        (e.regel === 'nachsetz_schwelle'
          ? `Nachsetzen schon ab ${e.wert ?? 4} AT Vorsprung`
          : e.regel === 'erlittener_schaden_prozent'
            ? `Erlittener Schaden ${e.wert ?? 100} %`
            : e.regel === 'effektivitaetsschutz'
              ? `Hebt Effektivität gegen ${(e.tags ?? []).join(', ')} auf`
              : RULE_NAME[e.regel])
      )
    case 'ausloeser':
      return (
        conditionText(e.bedingung) +
        `Chance ${'fest' in e.chance ? `${e.chance.fest}` : `${e.chance.wert[0]!.toUpperCase() + e.chance.wert.slice(1)}×${e.chance.faktor}`} %: ${EFFECT_NAME[e.wirkung]}`
      )
    case 'reichweite':
      return `${e.waffenart.map((a) => WEAPON_TYPE_NAME[a]).join('/')}-Reichweite ${signed(e.plus)}`
    case 'bewegung':
      return [e.mov && `Mov ${signed(e.mov)}`, e.restbewegung && `Nach dem Angriff: ${e.restbewegung} Felder Restbewegung`].filter(Boolean).join(', ')
    case 'heilung':
      return `Heilung ${signed(e.plus)}${e.selbstProzent ? `, heilt sich um ${e.selbstProzent} % mit` : ''}`
    case 'zustandsschutz':
      return [e.minus && `Zustandschancen gegen sie −${e.minus}`, e.immun?.length && `immun gegen ${e.immun.join(', ')}`].filter(Boolean).join(', ')
    case 'aktion':
      return 'Aktion (die SL handhabt die Wirkung)'
    default:
      return JSON.stringify(e)
  }
}

const newEffect = (type: Effect['typ']): Effect =>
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
    }) as Partial<Record<Effect['typ'], Effect>>
  )[type] ?? { typ: 'aktion', aktion: 'eigene' }

const emptyAbility = (): Ability => ({ id: '', name: '', quelle: 'lore', beschreibung: '', effekte: [] })
const emptyArt = (): CombatArtDef => ({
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
function artData(k: CombatArtDef) {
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

export function AbilitiesEditor({ inhaltVersion: contentVersion }: { inhaltVersion: number }) {
  const [kind, setKind] = useState<Kind>('faehigkeiten')
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const [id, setId] = useState<string | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [f, setF] = useState<Ability>(emptyAbility())
  const [k, setK] = useState<CombatArtDef>(emptyArt())
  const [saved, setSaved] = useState('')
  const [message, setMessage] = useState<Notice>(null)

  // The content object is replaced as a whole when new content arrives (the inhaltVersion prop re-renders us)
  const baseContent = content
  const all = useMemo(
    () =>
      (kind === 'faehigkeiten' ? [...baseContent.faehigkeiten.values()].filter((x) => x.quelle !== 'klasse') : [...baseContent.kampfkuenste.values()]) as Array<
        Ability | CombatArtDef
      >,
    [kind, baseContent],
  )
  const hits = all.filter((x) => !search || `${x.name} ${x.beschreibung}`.toLowerCase().includes(search.toLowerCase()))
  const allGroups = groupBy(hits)
  const groups = allGroups.filter((g) => group === null || g.key === group)
  const current = kind === 'faehigkeiten' ? f : k
  const own = isNew || current.id.startsWith(OWN_PREFIX)
  const changed = isNew || JSON.stringify(current) !== saved

  useEffect(() => {
    if (isNew) return
    if (kind === 'faehigkeiten') {
      const x = id ? content.faehigkeiten.get(id) : undefined
      const copy = x ? structuredClone(x) : emptyAbility()
      setF(copy)
      setSaved(JSON.stringify(copy))
    } else {
      const x = id ? content.kampfkuenste.get(id) : undefined
      const copy = x ? structuredClone(x) : emptyArt()
      setK(copy)
      setSaved(JSON.stringify(copy))
    }
  }, [id, isNew, kind, contentVersion])

  const switchKind = (a: Kind) => {
    setKind(a)
    setGroup(null)
    setId(null)
    setIsNew(false)
    setMessage(null)
  }
  const create = (template?: Ability | CombatArtDef) => {
    setIsNew(true)
    setMessage(null)
    if (kind === 'faehigkeiten')
      setF(
        template
          ? {
              ...structuredClone(template as Ability),
              id: '',
              name: `${template.name} (eigen)`,
              quelle: (template as Ability).quelle === 'klasse' ? 'lore' : (template as Ability).quelle,
            }
          : emptyAbility(),
      )
    else setK(template ? { ...structuredClone(template as CombatArtDef), id: '', name: `${template.name} (eigen)` } : emptyArt())
  }

  const save = async () => {
    if (!current.name.trim()) return setMessage({ text: 'Bitte einen Namen eingeben.' })
    if (!current.beschreibung.trim()) return setMessage({ text: 'Bitte einen Regeltext (Beschreibung) eingeben.' })
    const assigned = [...content.faehigkeiten.keys(), ...content.kampfkuenste.keys()].map((x) => x.slice(OWN_PREFIX.length))
    const nid = isNew ? OWN_PREFIX + idFromName(current.name, assigned) : current.id
    const data = kind === 'faehigkeiten' ? { ...f, id: nid, ...(f.quelle === 'waffenrang' ? {} : { waffenrang: undefined }) } : artData({ ...k, id: nid })
    try {
      await api.inhalteSpeichern([{ art: kind, id: nid, daten: data }])
      setIsNew(false)
      setId(nid)
      setMessage({ text: `Gespeichert: „${nid}“`, gut: true })
    } catch (err) {
      setMessage({ text: (err as Error).message, probleme: err instanceof ApiError ? err.problemList : undefined })
    }
  }
  const remove = async () => {
    try {
      await api.inhalteSpeichern([{ art: kind, id: current.id, daten: null }])
      setId(null)
      setMessage({ text: 'Gelöscht. Wer sie hatte, verliert sie still.', gut: true })
    } catch (err) {
      setMessage({ text: (err as Error).message, probleme: err instanceof ApiError ? err.problemList : undefined })
    }
  }

  return (
    <main className="buehne faehigkeiten-werkstatt">
      <section className="panel faehigkeiten-liste">
        <div role="tablist" className="reiter">
          <button role="tab" aria-selected={kind === 'faehigkeiten'} onClick={() => switchKind('faehigkeiten')}>
            Fähigkeiten
          </button>
          <button role="tab" aria-selected={kind === 'kampfkuenste'} onClick={() => switchKind('kampfkuenste')}>
            Kampftechniken
          </button>
        </div>
        <div className="faeh-suche">
          <input type="search" placeholder="Name oder Regeltext suchen …" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Suchen" />
          <button className="primaer" disabled={changed && !isNew && !!id} onClick={() => create()}>
            <Symbol name="plus" /> {kind === 'faehigkeiten' ? 'Neue Fähigkeit' : 'Neue Technik'}
          </button>
        </div>
        <div className="filter-chips" role="group" aria-label="Gruppe">
          <button className={group === null ? 'gewaehlt' : ''} onClick={() => setGroup(null)}>
            Alle <span>{hits.length}</span>
          </button>
          {allGroups.map((g) => (
            <button key={g.key} className={group === g.key ? 'gewaehlt' : ''} onClick={() => setGroup(group === g.key ? null : g.key)}>
              {g.titel} <span>{g.eintraege.length}</span>
            </button>
          ))}
        </div>
        <div className="faeh-gruppen">
          {groups.length === 0 && <p className="hinweis">Nichts gefunden.</p>}
          {groups.map((g) => (
            <section key={g.key} className="faeh-gruppe">
              <h3>
                {g.titel} <span className="faeh-zaehler">{g.eintraege.length}</span>
              </h3>
              {g.hinweis && <p className="hinweis klein">{g.hinweis}</p>}
              <ul className="faeh-eintraege">
                {g.eintraege.map((x) => (
                  <li key={x.id}>
                    <button
                      className={`faeh-eintrag ${x.id === id && !isNew ? 'gewaehlt' : ''}`}
                      disabled={changed && !isNew && !!id && x.id !== id}
                      onClick={() => (setIsNew(false), setId(x.id), setMessage(null))}
                    >
                      <span className="faeh-eintrag-kopf">
                        <strong>{x.name}</strong>
                        {markers(x).map((m) => (
                          <span key={m} className="abzeichen">
                            {m}
                          </span>
                        ))}
                        {x.id.startsWith(OWN_PREFIX) && <span className="abzeichen gold">eigen</span>}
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
        {!isNew && !id ? (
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
                {kind === 'faehigkeiten' ? 'Fähigkeit' : 'Kampftechnik'} · {isNew ? 'neu' : own ? 'eigen' : 'eingebaut'}
              </span>
              <h2>{current.name || 'Ohne Namen'}</h2>
              {current.beschreibung && <p>{current.beschreibung}</p>}
            </header>
            <div className="knopf-reihe">
              {own ? (
                <>
                  <button className="primaer" onClick={save} disabled={!changed}>
                    Speichern
                  </button>
                  <button
                    onClick={() => (isNew ? setIsNew(false) : kind === 'faehigkeiten' ? setF(JSON.parse(saved)) : setK(JSON.parse(saved)), setMessage(null))}
                    disabled={!changed}
                  >
                    Verwerfen
                  </button>
                  {changed && <span className="abzeichen gold">ungespeichert</span>}
                </>
              ) : (
                <>
                  <span className="abzeichen">eingebaut, nur lesen</span>
                  <button onClick={() => create(current)}>Als eigene kopieren</button>
                </>
              )}
            </div>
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
            <fieldset disabled={!own} className="faehigkeit-formular">
              {kind === 'faehigkeiten' ? <AbilityForm f={f} setF={setF} /> : <ArtForm k={k} setK={setK} />}
            </fieldset>
            {own && !isNew && (
              <button className="leise gefahr" onClick={remove}>
                Löschen
              </button>
            )}
          </section>
        )}
      </aside>
    </main>
  )
}

function AbilityForm({ f, setF }: { f: Ability; setF: (f: Ability) => void }) {
  const suggestion = f.effekte.map(effectText).filter(Boolean).join('. ') + (f.effekte.length ? '.' : '')
  const setEffect = (i: number, e: Effect) => setF({ ...f, effekte: f.effekte.map((x, j) => (j === i ? e : x)) })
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
              quelle: e.target.value as Ability['quelle'],
              ...(e.target.value === 'waffenrang' && !f.waffenrang ? { waffenrang: { art: 'schwert', rang: 'C' } } : {}),
            })
          }
        >
          {SOURCES.map(([q, n]) => (
            <option key={q} value={q}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {f.quelle === 'waffenrang' && f.waffenrang && (
        <div className="zeile">
          <WeaponSelect wert={f.waffenrang.art} ohneStab={false} onChange={(a) => setF({ ...f, waffenrang: { ...f.waffenrang!, art: a } })} />
          <RankSelect wert={f.waffenrang.rang} onChange={(r) => setF({ ...f, waffenrang: { ...f.waffenrang!, rang: r } })} />
        </div>
      )}
      <h3>Wirkung</h3>
      {f.effekte.map((e, i) => (
        <EffectRow key={i} e={e} onChange={(x) => setEffect(i, x)} onLoeschen={() => setF({ ...f, effekte: f.effekte.filter((_, j) => j !== i) })} />
      ))}
      <select
        value=""
        aria-label="Wirkung hinzufügen"
        onChange={(e) => e.target.value && setF({ ...f, effekte: [...f.effekte, newEffect(e.target.value as Effect['typ'])] })}
      >
        <option value="">+ Wirkung hinzufügen …</option>
        {EFFECT_TYPES.map(([t, n]) => (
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
      {suggestion && suggestion !== f.beschreibung && (
        <p className="hinweis">
          Vorschlag: „{suggestion}“{' '}
          <button className="leise klein" onClick={() => setF({ ...f, beschreibung: suggestion })}>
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
function EffectRow({ e, onChange, onLoeschen: onDelete }: { e: Effect; onChange: (e: Effect) => void; onLoeschen: () => void }) {
  const [json, setJson] = useState<string | null>(null)
  const num = (value: number | undefined, set: (n: number) => void, label: string) => (
    <label>
      {label}
      <input type="number" className="schmal" value={value ?? 0} onChange={(x) => set(Number(x.target.value) || 0)} />
    </label>
  )
  const withoutZero = <T extends Record<string, number | undefined>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v)) as T
  let tiles: ReactNode = null
  switch (e.typ) {
    case 'kampf':
      tiles = (
        <>
          <div className="zeile umbruch">
            {BONUS.map(([key, n]) => (
              <span key={key}>{num(e.bonus[key], (v) => onChange({ ...e, bonus: withoutZero({ ...e.bonus, [key]: v }) }), n)}</span>
            ))}
          </div>
          <ConditionFields b={e.bedingung} onChange={(b) => onChange({ ...e, bedingung: b })} />
        </>
      )
      break
    case 'werte':
      tiles = (
        <div className="zeile umbruch">
          {STAT_KEYS.map((s) => (
            <span key={s}>{num(e.werte[s], (v) => onChange({ ...e, werte: withoutZero({ ...e.werte, [s]: v }) }), STAT_LABEL[s])}</span>
          ))}
        </div>
      )
      break
    case 'mental':
      tiles = (
        <div className="zeile umbruch">
          {MENTAL_KEYS.map((s) => (
            <span key={s}>{num(e.werte[s], (v) => onChange({ ...e, werte: withoutZero({ ...e.werte, [s]: v }) }), s)}</span>
          ))}
        </div>
      )
      break
    case 'regel':
      tiles = (
        <>
          <select value={e.regel} onChange={(x) => onChange({ ...e, regel: x.target.value as (typeof RULES)[number] })}>
            {RULES.map((r) => (
              <option key={r} value={r}>
                {RULE_NAME[r]}
              </option>
            ))}
          </select>
          {e.regel === 'nachsetz_schwelle' && num(e.wert ?? 4, (v) => onChange({ ...e, wert: v }), 'AT-Vorsprung')}
          {e.regel === 'erlittener_schaden_prozent' && num(e.wert ?? 90, (v) => onChange({ ...e, wert: v }), 'Prozent')}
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
          <ConditionFields b={e.bedingung} onChange={(b) => onChange({ ...e, bedingung: b })} />
        </>
      )
      break
    case 'ausloeser':
      tiles = (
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
                  Chance aus {STAT_LABEL[s]}
                </option>
              ))}
            </select>
            {'fest' in e.chance ? (
              num(e.chance.fest, (v) => onChange({ ...e, chance: { fest: Math.max(0, Math.min(100, v)) } }), '%')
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
          <select value={e.wirkung} onChange={(x) => onChange({ ...e, wirkung: x.target.value as (typeof PROC_EFFECTS)[number] })}>
            {PROC_EFFECTS.map((w) => (
              <option key={w} value={w}>
                {EFFECT_NAME[w]}
              </option>
            ))}
          </select>
          <ConditionFields b={e.bedingung} onChange={(b) => onChange({ ...e, bedingung: b })} />
        </>
      )
      break
    case 'reichweite':
      tiles = (
        <div className="zeile">
          <WeaponSelect wert={e.waffenart[0]!} ohneStab={false} onChange={(a) => onChange({ ...e, waffenart: [a] })} />
          {num(e.plus, (v) => onChange({ ...e, plus: v }), 'Felder')}
        </div>
      )
      break
    case 'bewegung':
      tiles = (
        <div className="zeile">
          {num(e.mov, (v) => onChange({ ...e, mov: v || undefined }), 'Mov')}
          {num(e.restbewegung, (v) => onChange({ ...e, restbewegung: v || undefined }), 'Restbewegung nach Angriff')}
        </div>
      )
      break
    case 'heilung':
      tiles = (
        <div className="zeile">
          {num(e.plus, (v) => onChange({ ...e, plus: v }), 'Heilung +')}
          {num(e.selbstProzent, (v) => onChange({ ...e, selbstProzent: v ? Math.max(1, Math.min(100, v)) : undefined }), 'selbst mit %')}
        </div>
      )
      break
    case 'zustandsschutz':
      tiles = (
        <div className="zeile umbruch">
          {num(e.minus, (v) => onChange({ ...e, minus: v || undefined }), 'Chancen −')}
          {STATUSES.map((z) => (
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
      tiles = <p className="hinweis">Erscheint als Befehl im Spiel; die SL handhabt die Wirkung (E-87).</p>
      break
  }
  return (
    <div className="effekt-zeile">
      <div className="zeile">
        <strong>{EFFECT_TYPES.find(([t]) => t === e.typ)?.[1] ?? e.typ}</strong>
        <span className="hinweis wachsen">{effectText(e)}</span>
        <button className="leise klein" onClick={() => setJson(json === null ? JSON.stringify(e, null, 1) : null)}>
          JSON
        </button>
        <button className="leise klein" onClick={onDelete} aria-label="Wirkung entfernen">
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
                onChange(JSON.parse(x.target.value) as Effect)
              } catch {
                // erst bei gültigem JSON übernehmen
              }
            }}
          />
        </label>
      ) : (
        tiles
      )}
    </div>
  )
}

function ConditionFields({
  b,
  onChange,
}: {
  b: Extract<Effect, { typ: 'kampf' }>['bedingung']
  onChange: (b: Extract<Effect, { typ: 'kampf' }>['bedingung']) => void
}) {
  const x = b ?? {}
  const set = (isNew: typeof x) => {
    const clean = Object.fromEntries(Object.entries(isNew).filter(([, v]) => v !== undefined && !(Array.isArray(v) && v.length === 0)))
    onChange(Object.keys(clean).length ? clean : undefined)
  }
  return (
    <details className="bedingung" open={!!b}>
      <summary>Bedingung {b ? `(${conditionText(b).replace(/: $/, '')})` : '(immer)'}</summary>
      <div className="zeile umbruch">
        <label>
          Wann
          <select
            value={x.initiiert === undefined ? '' : x.initiiert ? 'a' : 'v'}
            onChange={(e) => set({ ...x, initiiert: e.target.value === '' ? undefined : e.target.value === 'a' })}
          >
            <option value="">immer</option>
            <option value="a">beim Angreifen</option>
            <option value="v">beim Verteidigen</option>
          </select>
        </label>
        <label>
          Mit Waffe
          <select value={x.waffenart?.[0] ?? ''} onChange={(e) => set({ ...x, waffenart: e.target.value ? [e.target.value as WeaponType] : undefined })}>
            <option value="">jede</option>
            {WEAPON_TYPES.map((a) => (
              <option key={a} value={a}>
                {WEAPON_TYPE_NAME[a]}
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
            onChange={(e) => set({ ...x, hpUnterProzent: Number(e.target.value) || undefined })}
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
            onChange={(e) => set({ ...x, entfernungMin: Number(e.target.value) || undefined })}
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
            onChange={(e) => set({ ...x, bewegtMin: Number(e.target.value) || undefined })}
          />
        </label>
      </div>
    </details>
  )
}

function WeaponSelect({ wert: value, ohneStab: withoutStaff, onChange }: { wert: WeaponType; ohneStab: boolean; onChange: (a: WeaponType) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as WeaponType)} aria-label="Waffenart">
      {WEAPON_TYPES.filter((a) => !withoutStaff || !['stab', 'wunschmagie', 'willensmagie'].includes(a)).map((a) => (
        <option key={a} value={a}>
          {WEAPON_TYPE_NAME[a]}
        </option>
      ))}
    </select>
  )
}

function RankSelect({ wert: value, onChange }: { wert: (typeof RANKS)[number]; onChange: (r: (typeof RANKS)[number]) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as (typeof RANKS)[number])} aria-label="Rang">
      {RANKS.filter((r) => r !== 'E').map((r) => (
        <option key={r} value={r}>
          Rang {r}
        </option>
      ))}
    </select>
  )
}

function ArtForm({ k, setK }: { k: CombatArtDef; setK: (k: CombatArtDef) => void }) {
  const classes = [...content.klassen.values()].filter((x) => x.spielbar && [...x.waffen.haupt, ...x.waffen.neben].includes(k.art))
  const num = (tile: 'hb' | 'mt' | 'hit' | 'krit' | 'rwPlus' | 'zurueckstossen', label: string, min = -99) => (
    <label>
      {label}
      <input type="number" min={min} className="schmal" value={k[tile]} onChange={(e) => setK({ ...k, [tile]: Math.max(min, Number(e.target.value) || 0) })} />
    </label>
  )
  const combat = (tile: 'avoid' | 'prot' | 'as' | 'critAvoid', label: string) => (
    <label>
      {label}
      <input
        type="number"
        className="schmal"
        value={k.bonus?.[tile] ?? 0}
        onChange={(e) => setK({ ...k, bonus: { ...k.bonus, [tile]: Number(e.target.value) || 0 } })}
      />
    </label>
  )
  const toggle = (tile: 'mutig' | 'keinGegenangriff' | 'verteidigungHalbieren' | 'heilenSchaden' | 'keinNachsetzen' | 'magisch', label: string) => (
    <label className="zeile">
      <input type="checkbox" checked={k[tile]} onChange={(e) => setK({ ...k, [tile]: e.target.checked })} /> {label}
    </label>
  )
  return (
    <>
      <label>
        Name
        <input value={k.name} onChange={(e) => setK({ ...k, name: e.target.value })} />
      </label>
      <div className="zeile">
        <WeaponSelect wert={k.art} ohneStab onChange={(a) => setK({ ...k, art: a as CombatArtDef['art'], klasse: undefined })} />
        <RankSelect wert={k.rang} onChange={(r) => setK({ ...k, rang: r })} />
        <select value={k.klasse ?? ''} onChange={(e) => setK({ ...k, klasse: e.target.value || undefined })} aria-label="Klassenkunst">
          <option value="">für alle (Waffenrang)</option>
          {classes.map((x) => (
            <option key={x.id} value={x.id}>
              nur {x.name}
            </option>
          ))}
        </select>
      </div>
      <div className="zeile umbruch">
        {num('hb', 'Hb', 1)}
        {num('mt', 'Mt')}
        {num('hit', 'Treffer')}
        {num('krit', 'Krit')}
        {num('rwPlus', 'Reichweite +', 0)}
        {num('zurueckstossen', 'Zurückstoßen', 0)}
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
        {combat('avoid', 'Ausweichen')}
        {combat('prot', 'Schutz/Abwehr')}
        {combat('as', 'AT')}
        {combat('critAvoid', 'Krit-Ausweichen')}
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
            <select
              value={k.proc.wert}
              onChange={(e) => setK({ ...k, proc: { ...k.proc!, wert: e.target.value as NonNullable<CombatArtDef['proc']>['wert'] } })}
            >
              {STAT_KEYS.filter((s) => s !== 'hp').map((s) => (
                <option key={s} value={s}>
                  {STAT_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="zeile umbruch">
        {toggle('mutig', 'zwei Schläge')}
        {toggle('keinGegenangriff', 'kein Gegenangriff')}
        {toggle('verteidigungHalbieren', 'halbiert Schutz/Abwehr')}
        {toggle('heilenSchaden', 'heilt um den Schaden')}
        {toggle('keinNachsetzen', 'kein Nachsetzen')}
        {toggle('magisch', 'magischer Angriff')}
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
      <ArtPreview k={k} />
    </>
  )
}

/** Beispielrechnung: Söldner Stufe 20 mit einer Waffe der Art gegen einen Soldaten Stufe 20, ohne und mit Kunst. */
function ArtPreview({ k }: { k: CombatArtDef }) {
  const weapon = [...content.waffen.values()].find((w) => w.art === k.art && !w.natuerlich && (w.rang === 'E' || w.rang === 'D'))
  if (!weapon) return null
  try {
    const a = enemyUnit(content, 'soeldner', 20, { waffe: weapon.id })
    const d = enemyUnit(content, 'soldat', 20)
    const dist = Math.max(1, weapon.rw[0]!)
    const without = forecast(a, d, dist)
    const withValue = forecast(a, d, dist, { art: toArt({ ...k, id: k.id || 'vorschau' }) })
    const line = (n: string, f: typeof without) => (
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
          Beispiel: Söldner Stufe 20 mit {weapon.name} gegen Soldat Stufe 20 (Entfernung {dist})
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
            {line('normal', without)}
            {line(k.name || 'mit Technik', withValue)}
          </tbody>
        </table>
      </div>
    )
  } catch (err) {
    return <p className="hinweis">Vorschau nicht möglich: {(err as Error).message}</p>
  }
}
