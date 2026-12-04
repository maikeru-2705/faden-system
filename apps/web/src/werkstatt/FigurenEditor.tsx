/**
 * Werkstatt: Erben und Gegner bearbeiten (E-122). Änderungen liegen in inhalte/figuren/ bzw. inhalte/gegner/ und
 * überschreiben die eingebauten mit derselben ID; „Zurücksetzen“ stellt den eingebauten Stand wieder her.
 * Neue Erben und Gegner kommen dazu. Rechts eine Vorschau der Werte auf ihrer Stufe.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  classCap,
  enemyUnit,
  figurEinheit,
  figurMental,
  FigurSchema,
  gelernteFaehigkeiten,
  gelernteKuenste,
  GegnerSchema,
  kernDaten,
  loadContent,
  mitEigenenInhalten,
  SLOTS,
  zauberVon,
  type Content,
  type Figur,
  type Gegner,
} from '@faden/content'
import { attackPower, attackSpeed, avoid, critAvoid, critRate, hitRate, protection, RANKS, STAT_KEYS, WEAPON_TYPES, type CombatUnit, type Rank } from '@faden/rules'
import { api, ApiFehler } from '../api.ts'
import { content } from '../inhalt.ts'
import { WAFFENART_NAME, WERT_NAME } from '../figuren/bogen.ts'
import { FAMILIE_NAME, ROLLE_NAME } from '../EinheitDetails.tsx'
import { WERT_ERKLAERUNG } from '../erklaerungen.ts'
import { Symbol } from '../Symbol.tsx'
import { idAusName } from './werkzeuge.ts'

type Art = 'figuren' | 'gegner'
type Meldung = { text: string; probleme?: string[]; gut?: boolean } | null
const MENTAL = ['wissen', 'weisheit', 'wille', 'wunsch'] as const
const STUFE_NAME: Record<string, string> = { grund: 'Grund', anfaenger: 'Anfänger', spezialist: 'Spezialist', fortgeschritten: 'Fortgeschritten', meister: 'Meister', lore: 'Lore' }

/** Eingebauter Stand ohne Werkstatt (zum Vergleichen und Zurücksetzen). */
let kernCache: Content | null = null
const kern = () => (kernCache ??= loadContent(mitEigenenInhalten(kernDaten(), {})))

const zahl = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? 0 : Math.trunc(Number(v)))
const liste = (v: string) =>
  v
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)

export function FigurenEditor({ inhaltVersion }: { inhaltVersion: number }) {
  const [art, setArt] = useState<Art>('figuren')
  const [id, setId] = useState<string | null>(null)
  const [neu, setNeu] = useState(false)
  const [figur, setFigur] = useState<Figur | null>(null)
  const [gegner, setGegner] = useState<Gegner | null>(null)
  const [gespeichert, setGespeichert] = useState('')
  const [meldung, setMeldung] = useState<Meldung>(null)
  const [suche, setSuche] = useState('')

  const eintraege = useMemo(
    () => (art === 'figuren' ? [...content.figuren.values()] : [...content.gegner.values()]) as Array<Figur | Gegner>,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [art, inhaltVersion],
  )
  const basis = art === 'figuren' ? kern().figuren : kern().gegner
  const zustand = (x: { id: string }) => {
    const b = (basis as ReadonlyMap<string, unknown>).get(x.id)
    return !b ? 'neu' : JSON.stringify(b) !== JSON.stringify(x) ? 'geändert' : null
  }
  const aktuell = art === 'figuren' ? figur : gegner
  const geaendert = neu || (!!aktuell && JSON.stringify(aktuell) !== gespeichert)

  useEffect(() => {
    if (neu) return
    const x = id ? (art === 'figuren' ? content.figuren.get(id) : content.gegner.get(id)) : undefined
    const kopie = x ? structuredClone(x) : null
    if (art === 'figuren') setFigur(kopie as Figur | null)
    else setGegner(kopie as Gegner | null)
    setGespeichert(JSON.stringify(kopie))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, neu, art, inhaltVersion])

  const waehle = (x: string) => {
    setNeu(false)
    setId(x)
    setMeldung(null)
  }
  const wechsleArt = (a: Art) => {
    setArt(a)
    setId(null)
    setNeu(false)
    setMeldung(null)
  }
  const anlegen = () => {
    const vorlage = aktuell ?? (art === 'figuren' ? [...content.figuren.values()][0] : [...content.gegner.values()][0])
    if (!vorlage) return
    const kopie = structuredClone(vorlage) as Figur & Gegner
    kopie.id = ''
    kopie.name = `${vorlage.name} (Kopie)`
    if (art === 'figuren') setFigur(kopie)
    else setGegner(kopie)
    setNeu(true)
    setMeldung({ text: 'Neue Kopie – Namen ändern und speichern.', gut: true })
  }
  const speichern = async () => {
    if (!aktuell) return
    if (!aktuell.name.trim()) return setMeldung({ text: 'Bitte einen Namen eingeben.' })
    const vergeben = [...content.figuren.keys(), ...content.gegner.keys()]
    const nid = neu ? idAusName(aktuell.name, vergeben) : aktuell.id
    const schema = art === 'figuren' ? FigurSchema : GegnerSchema
    const geprueft = schema.safeParse({ ...aktuell, id: nid })
    if (!geprueft.success) return setMeldung({ text: 'Die Eingaben passen noch nicht.', probleme: geprueft.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) })
    try {
      await api.inhalteSpeichern([{ art, id: nid, daten: geprueft.data }])
      setNeu(false)
      setId(nid)
      setMeldung({ text: `Gespeichert (inhalte/${art}/${nid}.json). Gilt ab der nächsten Begegnung.`, gut: true })
    } catch (err) {
      setMeldung({ text: (err as Error).message, probleme: err instanceof ApiFehler ? err.probleme : undefined })
    }
  }
  const zuruecksetzen = async () => {
    if (!aktuell) return
    try {
      await api.inhalteSpeichern([{ art, id: aktuell.id, daten: null }])
      const bleibt = (basis as ReadonlyMap<string, unknown>).has(aktuell.id)
      if (!bleibt) setId(null)
      setMeldung({ text: bleibt ? 'Auf den eingebauten Stand zurückgesetzt.' : 'Gelöscht.', gut: true })
    } catch (err) {
      setMeldung({ text: (err as Error).message, probleme: err instanceof ApiFehler ? err.probleme : undefined })
    }
  }

  const gefiltert = eintraege.filter((x) => !suche || x.name.toLowerCase().includes(suche.toLowerCase()))
  const z = aktuell && !neu ? zustand(aktuell) : null

  return (
    <main className="figuren-werkstatt">
      <section className="panel figuren-werkstatt-liste">
        <div role="tablist" className="reiter">
          <button role="tab" aria-selected={art === 'figuren'} onClick={() => wechsleArt('figuren')}>
            Erben
          </button>
          <button role="tab" aria-selected={art === 'gegner'} onClick={() => wechsleArt('gegner')}>
            Gegner
          </button>
        </div>
        <div className="faeh-suche">
          <input type="search" placeholder="Suchen …" value={suche} onChange={(e) => setSuche(e.target.value)} aria-label="Suchen" />
        </div>
        <ul className="werkstatt-eintraege">
          {gefiltert.map((x) => {
            const s = zustand(x)
            return (
              <li key={x.id}>
                <button className={`faeh-eintrag ${x.id === id && !neu ? 'gewaehlt' : ''}`} disabled={geaendert && x.id !== id} title={geaendert && x.id !== id ? 'Erst speichern oder verwerfen' : undefined} onClick={() => waehle(x.id)}>
                  <span className="faeh-eintrag-kopf">
                    <strong>{x.name}</strong>
                    {s && <span className="abzeichen gold">{s}</span>}
                  </span>
                  <span className="faeh-eintrag-text">
                    {'titel' in x ? `${x.titel} · Stufe ${x.stufe} · ${content.klassen.get(x.pfad.at(-1) ?? '')?.name ?? ''}` : `${FAMILIE_NAME[x.familie]} · ${ROLLE_NAME[x.rolle]} · ${x.linie.map((l) => content.klassen.get(l.klasse)?.name ?? l.klasse).join(' → ')}`}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        <button onClick={anlegen} disabled={geaendert}>
          <Symbol name="plus" /> {art === 'figuren' ? 'Neuer Erbe (Kopie)' : 'Neuer Gegner (Kopie)'}
        </button>
        <p className="hinweis klein">Geänderte Erben und Gegner überschreiben die eingebauten. Spielerfiguren pflegt man im Reiter „Figuren“.</p>
      </section>

      {!aktuell ? (
        <section className="panel figuren-werkstatt-leer">
          <p className="hinweis">Links einen {art === 'figuren' ? 'Erben' : 'Gegner'} wählen. Werte, Klassen, Waffen, Fähigkeiten und Steckbrief lassen sich hier anpassen.</p>
        </section>
      ) : (
        <>
          <section className="panel figuren-werkstatt-form">
            <header className="werkstatt-kopf">
              <div>
                <span className="hinweis klein">
                  {art === 'figuren' ? 'Erbe' : 'Gegner'} · {neu ? 'neu' : z === 'geändert' ? 'geändert (überschreibt den eingebauten)' : z === 'neu' ? 'eigener' : 'eingebaut'}
                </span>
                <h2>{aktuell.name || 'Ohne Namen'}</h2>
              </div>
              <div className="knopf-reihe">
                <button className="primaer" onClick={speichern} disabled={!geaendert}>
                  Speichern
                </button>
                <button onClick={() => (neu ? (setNeu(false), setMeldung(null)) : art === 'figuren' ? setFigur(JSON.parse(gespeichert)) : setGegner(JSON.parse(gespeichert)))} disabled={!geaendert}>
                  Verwerfen
                </button>
                {!neu && z && (
                  <button className="gefahr" onClick={zuruecksetzen} title={z === 'neu' ? 'Diesen eigenen Eintrag löschen' : 'Änderungen verwerfen und den eingebauten Stand wiederherstellen'}>
                    {z === 'neu' ? 'Löschen' : 'Zurücksetzen'}
                  </button>
                )}
                {geaendert && <span className="abzeichen gold">ungespeichert</span>}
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
            {art === 'figuren' && figur && <ErbeFormular f={figur} setF={setFigur} />}
            {art === 'gegner' && gegner && <GegnerFormular g={gegner} setG={setGegner} />}
          </section>
          <aside className="panel figuren-werkstatt-vorschau">
            {art === 'figuren' && figur && <ErbeVorschau f={{ ...figur, id: figur.id || '__neu' }} />}
            {art === 'gegner' && gegner && <GegnerVorschau g={{ ...gegner, id: gegner.id || '__neu' }} />}
          </aside>
        </>
      )}
    </main>
  )
}

// ── Bausteine ────────────────────────────────────────────────────────────────

function Feld({ titel, children, breit }: { titel: string; children: ReactNode; breit?: boolean }) {
  return (
    <label className={breit ? 'breit' : ''}>
      {titel}
      {children}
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
function WerteTabelle({ basis, wachstum, setBasis, setWachstum, ergebnis, grenze }: { basis: Record<string, number>; wachstum: Record<string, number>; setBasis: (k: string, v: number) => void; setWachstum: (k: string, v: number) => void; ergebnis?: Record<string, number>; grenze?: Record<string, number> }) {
  return (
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
              <input type="number" min={0} max={99} value={basis[s] ?? 0} onChange={(e) => setBasis(s, zahl(e.target.value))} aria-label={`Basis ${WERT_NAME[s]}`} />
            </td>
          ))}
        </tr>
        <tr>
          <th>Wachstum %</th>
          {STAT_KEYS.map((s) => (
            <td key={s}>
              <input type="number" min={0} max={300} step={5} value={wachstum[s] ?? 0} onChange={(e) => setWachstum(s, zahl(e.target.value))} aria-label={`Wachstum ${WERT_NAME[s]}`} />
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
  )
}

/** Auswahl mehrerer IDs als Häkchen-Liste mit Suche. */
function MehrfachWahl({ optionen, gewaehlt, setze, max, leer }: { optionen: Array<{ id: string; name: string; text?: string; marke?: string }>; gewaehlt: readonly string[]; setze: (ids: string[]) => void; max?: number; leer?: string }) {
  const [suche, setSuche] = useState('')
  const sichtbar = optionen.filter((o) => !suche || `${o.name} ${o.text ?? ''}`.toLowerCase().includes(suche.toLowerCase()))
  if (!optionen.length) return <p className="hinweis">{leer ?? 'Nichts zur Auswahl.'}</p>
  return (
    <div className="mehrfach-wahl">
      {optionen.length > 8 && <input type="search" placeholder="Filtern …" value={suche} onChange={(e) => setSuche(e.target.value)} aria-label="Filtern" />}
      <ul>
        {sichtbar.map((o) => {
          const an = gewaehlt.includes(o.id)
          const voll = !an && max !== undefined && gewaehlt.length >= max
          return (
            <li key={o.id} className={an ? 'an' : ''}>
              <label title={o.text}>
                <input type="checkbox" checked={an} disabled={voll} onChange={() => setze(an ? gewaehlt.filter((x) => x !== o.id) : [...gewaehlt, o.id])} />
                <strong>{o.name}</strong>
                {o.marke && <span className="abzeichen">{o.marke}</span>}
                {o.text && <span className="hinweis">{o.text}</span>}
              </label>
            </li>
          )
        })}
      </ul>
      {max !== undefined && (
        <p className="hinweis klein">
          {gewaehlt.length}/{max} gewählt
        </p>
      )}
    </div>
  )
}

// ── Erben ────────────────────────────────────────────────────────────────────

function ErbeFormular({ f, setF }: { f: Figur; setF: (f: Figur) => void }) {
  const c = content
  const set = <K extends keyof Figur>(k: K, v: Figur[K]) => setF({ ...f, [k]: v })
  const sb = f.steckbrief ?? { geschichte: [], mag: [], magNicht: [], interessen: [], wichtig: [] }
  const setSb = (patch: Partial<typeof sb>) => set('steckbrief', { ...sb, ...patch })
  const klassen = [...c.klassen.values()].filter((k) => k.stufe !== 'lore')
  const aktiv = c.klassen.get(f.pfad.at(-1) ?? '')
  const gelernt = gelernteFaehigkeiten(c, f)
  const kuenste = gelernteKuenste(c, f)
  const kunstMax = SLOTS.kuenste + (aktiv?.kunstSlots ?? 0)
  const waffen = [...c.waffen.values()].filter((w) => !w.natuerlich && !w.zauber)
  const zauber = zauberVon(c, f)
  const gegenstaende = [...c.gegenstaende.values()]
  const [neuesTeil, setNeuesTeil] = useState('')
  const name = (id: string) => c.waffen.get(id)?.name ?? c.gegenstaende.get(id)?.name ?? id

  return (
    <div className="werkstatt-formular">
      <Karte titel="Grunddaten">
        <div className="feld-raster">
          <Feld titel="Name">
            <input value={f.name} onChange={(e) => set('name', e.target.value)} />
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
            <textarea rows={2} value={f.beschreibung} onChange={(e) => set('beschreibung', e.target.value)} />
          </Feld>
        </div>
      </Karte>

      <Karte titel="Klassenweg" hinweis="In der Reihenfolge, in der die Figur die Klassen durchlaufen hat. Die letzte ist aktiv; alle davor gelten als gemeistert.">
        <ol className="pfad-liste">
          {f.pfad.map((kid, i) => (
            <li key={`${kid}${i}`}>
              <select value={kid} onChange={(e) => set('pfad', f.pfad.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Klasse ${i + 1}`}>
                {klassen.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name} ({STUFE_NAME[k.stufe]})
                  </option>
                ))}
              </select>
              {i === f.pfad.length - 1 && <span className="abzeichen gold">aktiv</span>}
              {f.pfad.length > 1 && (
                <button className="leise symbol" aria-label="Entfernen" onClick={() => set('pfad', f.pfad.filter((_, j) => j !== i))}>
                  <Symbol name="schliessen" />
                </button>
              )}
            </li>
          ))}
        </ol>
        <button onClick={() => set('pfad', [...f.pfad, f.pfad.at(-1) ?? klassen[0]!.id])}>
          <Symbol name="plus" /> Klasse anhängen
        </button>
      </Karte>

      <Karte titel="Werte" hinweis="Basis auf Stufe 1 und Wachstum; der Wert auf der Stufe ergibt sich entlang des Klassenwegs (Erwartungswert, wie bei den Erben üblich).">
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

      <Karte titel="Waffenränge" hinweis="Bestimmen Waffen, Kampftechniken, Waffenrang-Fähigkeiten und Zauber (Magie und Stab).">
        <div className="rang-editor">
          {WEAPON_TYPES.map((a) => (
            <Feld key={a} titel={WAFFENART_NAME[a]}>
              <select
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

      <Karte titel="Inventar und Ausrüstung" hinweis="Höchstens 5 Dinge. Zauber stehen nicht im Inventar; man lernt sie über den Rang.">
        <ol className="inventar-editor">
          {f.inventar.map((x, i) => (
            <li key={`${x}${i}`}>
              <span>{name(x)}</span>
              <span className="knopf-reihe">
                {i > 0 && (
                  <button className="leise symbol" aria-label="Nach oben" onClick={() => set('inventar', [x, ...f.inventar.filter((_, j) => j !== i)])} title="An die erste Stelle">
                    <Symbol name="pfeil" />
                  </button>
                )}
                {f.inventar.length > 1 && (
                  <button className="leise symbol" aria-label="Entfernen" onClick={() => set('inventar', f.inventar.filter((_, j) => j !== i))}>
                    <Symbol name="schliessen" />
                  </button>
                )}
              </span>
            </li>
          ))}
        </ol>
        {f.inventar.length < 5 && (
          <div className="zeile">
            <select value={neuesTeil} onChange={(e) => setNeuesTeil(e.target.value)} aria-label="Hinzufügen">
              <option value="">Hinzufügen …</option>
              <optgroup label="Waffen">
                {waffen.map((w) => (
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
            </select>
            <button disabled={!neuesTeil} onClick={() => (set('inventar', [...f.inventar, neuesTeil]), setNeuesTeil(''))}>
              Hinzufügen
            </button>
          </div>
        )}
        <Feld titel="Ausgerüstet zu Kampfbeginn">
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
        {zauber.length > 0 && <p className="hinweis klein">Gelernte Zauber: {zauber.map(name).join(', ')}</p>}
      </Karte>

      <Karte titel="Fähigkeiten">
        <Feld titel="Persönliche Fähigkeit (gilt immer)">
          <select value={f.persoenlich} onChange={(e) => set('persoenlich', e.target.value)}>
            {[...c.faehigkeiten.values()]
              .filter((x) => x.quelle === 'persoenlich' && !x.stufe)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} – {x.beschreibung}
                </option>
              ))}
          </select>
        </Feld>
        <h4>Lore und Zusatz (gelten immer bzw. kommen zu den gelernten)</h4>
        <MehrfachWahl
          optionen={[...c.faehigkeiten.values()].filter((x) => x.quelle === 'lore' || x.quelle === 'meisterung').map((x) => ({ id: x.id, name: x.name, text: x.beschreibung, marke: x.quelle === 'lore' ? 'Lore' : 'Meisterung' }))}
          gewaehlt={f.zusatzFaehigkeiten}
          setze={(ids) => set('zusatzFaehigkeiten', ids)}
        />
        <h4>Ausgerüstete Fähigkeiten (höchstens {SLOTS.faehigkeiten})</h4>
        <MehrfachWahl
          optionen={gelernt.map((id) => ({ id, name: c.faehigkeiten.get(id)?.name ?? id, text: c.faehigkeiten.get(id)?.beschreibung ?? '' }))}
          gewaehlt={(f.ausgeruestet ?? gelernt.slice(0, SLOTS.faehigkeiten)).filter((x) => gelernt.includes(x))}
          setze={(ids) => set('ausgeruestet', ids)}
          max={SLOTS.faehigkeiten}
          leer="Noch nichts gelernt: Meisterungen kommen aus dem Klassenweg, Waffenrang-Fähigkeiten aus den Rängen."
        />
        <h4>Kampftechniken (höchstens {kunstMax})</h4>
        <MehrfachWahl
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
          <Feld titel="Mag (mit Komma getrennt)" breit>
            <input defaultValue={sb.mag.join(', ')} onBlur={(e) => setSb({ mag: liste(e.target.value) })} />
          </Feld>
          <Feld titel="Mag nicht" breit>
            <input defaultValue={sb.magNicht.join(', ')} onBlur={(e) => setSb({ magNicht: liste(e.target.value) })} />
          </Feld>
          <Feld titel="Interessen" breit>
            <input defaultValue={sb.interessen.join(', ')} onBlur={(e) => setSb({ interessen: liste(e.target.value) })} />
          </Feld>
        </div>
        <h4>Geschichte</h4>
        <ZeilenListe zeilen={sb.geschichte.map((g) => [g.wann, g.text])} titel={['Wann', 'Was']} setze={(z) => setSb({ geschichte: z.map(([wann, text]) => ({ wann, text })) })} />
        <h4>Wichtige Gegenstände</h4>
        <ZeilenListe zeilen={sb.wichtig.map((g) => [g.name, g.text])} titel={['Name', 'Beschreibung']} setze={(z) => setSb({ wichtig: z.map(([name, text]) => ({ name, text })) })} />
      </Karte>
    </div>
  )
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

function ErbeVorschau({ f }: { f: Figur }) {
  let inhalt: ReactNode
  try {
    const c = mitFigur(f)
    const u = figurEinheit(c, f.id)
    const m = figurMental(c, f.id)
    const k = c.klassen.get(f.pfad.at(-1) ?? '')
    inhalt = (
      <>
        <p className="hinweis">
          {k?.name} · Stufe {f.stufe} · mit Fähigkeiten und ausgerüsteter Waffe
        </p>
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
      </>
    )
  } catch (err) {
    inhalt = <p className="warn">Vorschau nicht möglich: {(err as Error).message}</p>
  }
  return (
    <>
      <h2>Vorschau</h2>
      {inhalt}
    </>
  )
}

// ── Gegner ───────────────────────────────────────────────────────────────────

function GegnerFormular({ g, setG }: { g: Gegner; setG: (g: Gegner) => void }) {
  const c = content
  const set = <K extends keyof Gegner>(k: K, v: Gegner[K]) => setG({ ...g, [k]: v })
  const klassen = [...c.klassen.values()]
  const waffen = [...c.waffen.values()]
  const [alleFaehigkeiten, setAlle] = useState(false)
  return (
    <div className="werkstatt-formular">
      <Karte titel="Grunddaten">
        <div className="feld-raster">
          <Feld titel="Name">
            <input value={g.name} onChange={(e) => set('name', e.target.value)} />
          </Feld>
          <Feld titel="Familie">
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
            <input type="number" min={1} max={3} value={g.aktionenProPhase} onChange={(e) => set('aktionenProPhase', Math.min(3, Math.max(1, zahl(e.target.value))))} />
          </Feld>
          <Feld titel="Tags (mit Komma getrennt)" breit>
            <input defaultValue={g.tags.join(', ')} onBlur={(e) => set('tags', liste(e.target.value))} />
          </Feld>
          <Feld titel="Beschreibung" breit>
            <textarea rows={2} value={g.beschreibung} onChange={(e) => set('beschreibung', e.target.value)} />
          </Feld>
        </div>
      </Karte>
      <Karte titel="Werte" hinweis="Wert auf Stufe n = Basis + ⌊(n − 1) × Wachstum ÷ 100⌋, gedeckelt durch die Klasse. Die Vorschau rechts zeigt eine Stufe deiner Wahl.">
        <WerteTabelle basis={g.basis} wachstum={g.wachstum} setBasis={(k, v) => set('basis', { ...g.basis, [k]: v })} setWachstum={(k, v) => set('wachstum', { ...g.wachstum, [k]: v })} />
      </Karte>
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
            {g.linie.map((l, i) => (
              <tr key={i}>
                <td>
                  <input type="number" min={1} max={99} value={l.abStufe} onChange={(e) => set('linie', g.linie.map((x, j) => (j === i ? { ...x, abStufe: Math.max(1, zahl(e.target.value)) } : x)))} aria-label="ab Stufe" />
                </td>
                <td>
                  <select value={l.klasse} onChange={(e) => set('linie', g.linie.map((x, j) => (j === i ? { ...x, klasse: e.target.value } : x)))} aria-label="Klasse">
                    {klassen.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <select value={l.waffe} onChange={(e) => set('linie', g.linie.map((x, j) => (j === i ? { ...x, waffe: e.target.value } : x)))} aria-label="Waffe">
                    {waffen.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({WAFFENART_NAME[w.art]} {w.rang}
                        {w.natuerlich ? ', natürlich' : w.zauber ? ', Zauber' : ''})
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  {g.linie.length > 1 && (
                    <button className="leise symbol" aria-label="Entfernen" onClick={() => set('linie', g.linie.filter((_, j) => j !== i))}>
                      <Symbol name="schliessen" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button onClick={() => set('linie', [...g.linie, { ...g.linie.at(-1)!, abStufe: (g.linie.at(-1)?.abStufe ?? 1) + 10 }])}>
          <Symbol name="plus" /> Stufe anhängen
        </button>
      </Karte>
      <Karte titel="Fähigkeiten">
        <label className="zeile">
          <input type="checkbox" checked={alleFaehigkeiten} onChange={(e) => setAlle(e.target.checked)} /> auch Fähigkeiten von Figuren zeigen
        </label>
        <MehrfachWahl
          optionen={[...c.faehigkeiten.values()]
            .filter((x) => alleFaehigkeiten || x.quelle === 'gegner' || x.quelle === 'lore' || g.faehigkeiten.includes(x.id))
            .map((x) => ({ id: x.id, name: x.name, text: x.beschreibung, marke: x.quelle === 'gegner' ? 'Gegner' : x.quelle === 'lore' ? 'Lore' : x.quelle }))}
          gewaehlt={g.faehigkeiten}
          setze={(ids) => set('faehigkeiten', ids)}
        />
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
        <p className="hinweis">
          {k?.name} · {c.waffen.get(step.waffe)?.name}
        </p>
        <KampfVorschau u={u} mov={k?.mov} />
      </>
    )
  } catch (err) {
    inhalt = <p className="warn">Vorschau nicht möglich: {(err as Error).message}</p>
  }
  return (
    <>
      <h2>Vorschau</h2>
      <label>
        Stufe
        <input type="number" min={1} max={99} value={stufe} onChange={(e) => setStufe(Math.max(1, zahl(e.target.value)))} />
      </label>
      {inhalt}
    </>
  )
}
