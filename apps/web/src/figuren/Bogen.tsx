/** Figurenbogen (06 M2): Werte, Kampfwerte, Ränge, Fähigkeiten, Inventar, Klassenwechsel, SL-Werkzeuge. */
import { useState } from 'react'
import { api } from '../api.ts'
import { KritBildVerwaltung } from '../Ausschnitt.tsx'
import { classCap, KLASSENSTUFEN, SLOTS, STUFE_AB, type Content, type Klasse } from '@faden/content'
import { MOVEMENT_RANK_TYPES, STAT_KEYS, WEAPON_TYPES, type MovementRankType, type WeaponType } from '@faden/rules'
import { klasseFrei, mitKlassenboden, type Befehl, type FigurState, type Spielstand } from '@faden/game'
import { BEWEGUNGSART_NAME, bogenDaten, bogenMarkdown, faehigkeitQuelle, WAFFENART_NAME, WERT_NAME, type Eintrag, type FaehigkeitenDaten } from './bogen.ts'
import { erklaerung, erstarrungTooltip, WERT_ERKLAERUNG } from '../erklaerungen.ts'

interface Props {
  c: Content
  stand: Spielstand
  f: FigurState
  istSl: boolean
  istBesitzer: boolean
  befehl: (b: Befehl) => Promise<string | null>
}

const STUFE_NAME: Record<string, string> = {
  grund: 'Grund',
  anfaenger: 'Anfänger',
  spezialist: 'Spezialist',
  fortgeschritten: 'Fortgeschritten',
  meister: 'Meister',
}

export function Bogen({ c, stand, f, istSl, istBesitzer, befehl, bild, bilder }: Props & { bild?: number; bilder: Record<string, number> }) {
  const d = bogenDaten(c, f)
  const [meldung, setMeldung] = useState<string | null>(null)
  const darf = istSl || istBesitzer
  const lager = !stand.begegnung
  const aus = async (b: Befehl) => setMeldung(await befehl(b))

  const herunterladen = () => {
    const blob = new Blob([bogenMarkdown(c, f)], { type: 'text/markdown;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${f.erschaffung.name}.md`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <div className="bogen">
      <header className="bogen-kopf">
        <Portraet f={f} bild={bild} darf={darf && f.status === 'freigegeben'} meldung={setMeldung} />
        {darf && f.status === 'freigegeben' && (
          <KritBildVerwaltung basis={`figur_${f.id}`} bilder={bilder} stand={stand} befehl={befehl} meldung={setMeldung} />
        )}
        <div className="wachsen">
          <h1>{d.name}</h1>
          <p className="hinweis">
            {d.klasse} · Stufe {d.stufe} · {d.hintergrund} · {d.herkunft} · gespielt von {f.besitzerName}
          </p>
          {f.kapitel && (
            <p className="kapitel-zeile">
              Seit dem letzten Lager: HP {f.kapitel.hp}
              {f.kapitel.wunden > 0 && (
                <span className="abzeichen gegner">
                  {f.kapitel.wunden} {f.kapitel.wunden === 1 ? 'Wunde' : 'Wunden'} (−{f.kapitel.wunden * 20} % max HP)
                </span>
              )}
              {f.kapitel.erstarrung > 0 && (
                <span className="abzeichen erklaert" title={erstarrungTooltip(f.kapitel.erstarrung)}>
                  Erstarrung {f.kapitel.erstarrung}
                </span>
              )}
            </p>
          )}
        </div>
        <div className="ep-leiste" role="meter" aria-label="Erfahrung" aria-valuemin={0} aria-valuemax={100} aria-valuenow={d.ep}>
          <span>EP {d.ep}/100</span>
          <div className="ep-balken">
            <div style={{ width: `${Math.min(100, d.ep)}%` }} />
          </div>
        </div>
        <button onClick={herunterladen}>Als Markdown herunterladen</button>
      </header>
      {meldung && (
        <p className="warn" role="alert">
          {meldung}
        </p>
      )}
      {f.erschaffung.beschreibung && <p className="bogen-beschreibung">{f.erschaffung.beschreibung}</p>}

      <div className="bogen-raster">
        <section className="panel">
          <h2>Werte</h2>
          <table className="werte-tabelle">
            <thead>
              <tr>
                <th />
                <th>Wert</th>
                <th title="persönlicher Wert + Klassenmodifikator">Zusammensetzung</th>
                <th>Grenze</th>
                {darf && <th>Wachstum</th>}
              </tr>
            </thead>
            <tbody>
              {d.werte.map((w) => (
                <tr key={w.k}>
                  <th className="erklaert" title={WERT_ERKLAERUNG[w.k]}>
                    {WERT_NAME[w.k]}
                  </th>
                  <td className={`zahl gross ${w.gezeigt >= w.grenze ? 'am-limit' : ''}`}>{w.gezeigt}</td>
                  <td className="zahl hinweis">
                    {w.persoenlich}
                    {w.mod ? ` ${w.mod > 0 ? '+' : '−'} ${Math.abs(w.mod)}` : ''}
                  </td>
                  <td className="zahl hinweis">{w.grenze}</td>
                  {darf && <td className="zahl hinweis">{w.wachstum} %</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="panel">
          <h2>Kampf</h2>
          <dl className="werte-liste">
            {d.kampf.map(([k, v]) => (
              <div key={k}>
                <dt className="erklaert" title={erklaerung(k)}>
                  {k}
                </dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <h2>Mentale Werte</h2>
          <dl className="werte-liste">
            {d.mental.map(([k, v]) => (
              <div key={k}>
                <dt className="erklaert" title={erklaerung(k)}>
                  {k}
                </dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <p className="hinweis">Fertigkeiten: {d.fertigkeiten.join(', ') || '–'}</p>
        </section>

        <section className="panel">
          <h2>Ränge</h2>
          <ul className="liste klein">
            {d.raenge.map((r) => (
              <li key={r.art} className="rang-zeile">
                <span>
                  {WAFFENART_NAME[r.art]}
                  {r.talent ? ' ★' : ''}
                </span>
                <strong>{r.rang}</strong>
                <span className="rang-balken" title={r.naechste ? `${r.ep}/${r.naechste} Rang-EP` : `${r.ep} Rang-EP (höchster Rang)`}>
                  <span style={{ width: `${r.naechste ? Math.min(100, (r.ep / r.naechste) * 100) : 100}%` }} />
                </span>
                {r.freischaltung && (r.ep > 0 || r.talent) && <span className="hinweis rang-frei">{r.freischaltung}</span>}
              </li>
            ))}
          </ul>
          <p className="hinweis">★ = Talent</p>
          <h3>Bewegungsränge</h3>
          <ul className="liste klein">
            {d.bewegungsraenge.map((r) => (
              <li key={r.art} className="rang-zeile">
                <span>{BEWEGUNGSART_NAME[r.art]}</span>
                <strong>{r.rang}</strong>
                <span className="rang-balken" title={r.naechste ? `${r.ep}/${r.naechste} Rang-EP` : `${r.ep} Rang-EP (höchster Rang)`}>
                  <span style={{ width: `${r.naechste ? Math.min(100, (r.ep / r.naechste) * 100) : 100}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </section>

        <Faehigkeiten c={c} d={d} figur={f.id} darf={darf && f.status === 'freigegeben'} lager={lager} istSl={istSl} aus={aus} />

        <Inventar c={c} stand={stand} f={f} darf={darf} lager={lager} aus={aus} />
        <Klassenwechsel c={c} f={f} darf={darf} lager={lager} istSl={istSl} aus={aus} />
        {istSl && <SlWerkzeuge c={c} f={f} lager={lager} aus={aus} />}
      </div>
    </div>
  )
}

/**
 * Fähigkeiten und Kampftechniken (E-111): persönlich und Klasse gelten immer; aus dem Gelernten
 * belegt man im Lager 5 Fähigkeiten- und 3 Kunst-Slots. Die SL kann verleihen und entziehen.
 */
export function Faehigkeiten({
  c,
  d,
  figur,
  darf,
  lager,
  istSl,
  aus,
}: {
  c: Content
  d: FaehigkeitenDaten
  figur: string
  darf: boolean
  lager: boolean
  istSl: boolean
  aus: (b: Befehl) => Promise<void>
}) {
  const [wahl, setWahl] = useState<{ faehigkeiten: string[]; kuenste: string[] } | null>(null)
  const kannWaehlen = darf && (lager || istSl)
  const aktiv = (art: 'faehigkeiten' | 'kuenste', id: string) =>
    wahl ? wahl[art].includes(id) : (art === 'faehigkeiten' ? d.gelernt : d.kuenste).find((x) => x.id === id)?.aus
  const umschalten = (art: 'faehigkeiten' | 'kuenste', id: string) =>
    setWahl((w) => {
      const basis = w ?? { faehigkeiten: d.gelernt.filter((x) => x.aus).map((x) => x.id), kuenste: d.kuenste.filter((x) => x.aus).map((x) => x.id) }
      const liste = basis[art]
      return { ...basis, [art]: liste.includes(id) ? liste.filter((x) => x !== id) : [...liste, id] }
    })
  const zahl = (art: 'faehigkeiten' | 'kuenste') => (wahl ? wahl[art].length : (art === 'faehigkeiten' ? d.gelernt : d.kuenste).filter((x) => x.aus).length)
  const max = { faehigkeiten: SLOTS.faehigkeiten, kuenste: d.kunstSlots }
  const zuViel = zahl('faehigkeiten') > max.faehigkeiten || zahl('kuenste') > max.kuenste

  const karte = (x: Eintrag, art: 'faehigkeiten' | 'kuenste' | null) => {
    const an = art ? !!aktiv(art, x.id) : true
    const inhalt = (
      <>
        <span className="faeh-name">
          <strong>{x.name}</strong>
          <span className="abzeichen">{x.quelle}</span>
        </span>
        <span className="faeh-text">{x.beschreibung}</span>
      </>
    )
    return (
      <li key={x.id} className={`faeh-karte ${an ? 'an' : 'aus'} ${art && kannWaehlen ? 'waehlbar' : ''}`}>
        {art && kannWaehlen ? (
          <label className="faeh-inhalt" title={an ? 'Klicken zum Ablegen' : 'Klicken zum Ausrüsten'}>
            <input type="checkbox" checked={an} onChange={() => umschalten(art, x.id)} aria-label={`${x.name} ausrüsten`} />
            {inhalt}
          </label>
        ) : (
          <div className="faeh-inhalt">{inhalt}</div>
        )}
        {istSl && art && (
          <button
            className="leise klein faeh-entziehen"
            aria-label={`${x.name} entziehen`}
            title="Der Figur wegnehmen (rückgängig über „verleihen“)"
            onClick={() => void aus({ typ: 'faehigkeit_verleihen', figur, art: art === 'kuenste' ? 'kunst' : 'faehigkeit', id: x.id, entziehen: true })}
          >
            Entziehen
          </button>
        )}
      </li>
    )
  }

  const spalte = (art: 'faehigkeiten' | 'kuenste', titel: string, leer: string) => {
    const alle = art === 'faehigkeiten' ? d.gelernt : d.kuenste
    const drin = alle.filter((x) => aktiv(art, x.id))
    const rest = alle.filter((x) => !aktiv(art, x.id))
    const frei = Math.max(0, max[art] - drin.length)
    return (
      <div className="faeh-spalte">
        <h3>
          {titel}{' '}
          <span className={`faeh-zaehler ${drin.length > max[art] ? 'warn' : ''}`}>
            {drin.length}/{max[art]}
          </span>
        </h3>
        {alle.length === 0 ? (
          <p className="hinweis">{leer}</p>
        ) : (
          <>
            <ul className="faeh-gitter faeh-slots">
              {drin.map((x) => karte(x, art))}
              {Array.from({ length: frei }, (_, i) => (
                <li key={`frei${i}`} className="faeh-karte leer" aria-label="freier Slot">
                  frei
                </li>
              ))}
            </ul>
            {rest.length > 0 && (
              <>
                <h4>Gelernt, nicht ausgerüstet ({rest.length})</h4>
                <ul className="faeh-gitter">{rest.map((x) => karte(x, art))}</ul>
              </>
            )}
          </>
        )}
      </div>
    )
  }

  return (
    <section className="panel faehigkeiten-panel">
      <div className="faeh-kopf">
        <h2>Fähigkeiten und Kampftechniken</h2>
        {kannWaehlen && !wahl && <span className="hinweis">Karte anklicken zum Aus- oder Ablegen.</span>}
        {darf && !kannWaehlen && <span className="hinweis">Ausrüsten geht im Lager.</span>}
      </div>
      <h3>Immer aktiv</h3>
      <ul className="faeh-gitter faeh-immer">
        {karte(d.persoenlich, null)}
        {d.klassenFaehigkeit && karte(d.klassenFaehigkeit, null)}
        {d.weitere.map((x) => karte(x, null))}
      </ul>
      <div className="faeh-spalten">
        {spalte('faehigkeiten', 'Fähigkeiten', 'Noch nichts gelernt. Meisterungen (Klassen-EP) und Waffenränge bringen neue Fähigkeiten.')}
        {spalte('kuenste', 'Kampftechniken', 'Noch keine. Ab Waffenrang D lernt man die erste Technik.')}
      </div>
      {wahl && (
        <div className="knopf-reihe faeh-leiste">
          <button
            className="primaer"
            disabled={zuViel}
            onClick={async () => {
              await aus({ typ: 'faehigkeiten_ausruesten', figur, faehigkeiten: wahl.faehigkeiten, kuenste: wahl.kuenste })
              setWahl(null)
            }}
          >
            Ausrüstung übernehmen
          </button>
          <button className="leise" onClick={() => setWahl(null)}>
            Verwerfen
          </button>
          {zuViel && <span className="warn">Zu viele gewählt.</span>}
        </div>
      )}
      {istSl && <Verleihen c={c} figur={figur} aus={aus} />}
    </section>
  )
}

/** SL: eine Fähigkeit oder Kampfkunst verleihen (Story, Lore, eigene aus der Werkstatt). */
function Verleihen({ c, figur, aus }: { c: Content; figur: string; aus: (b: Befehl) => Promise<void> }) {
  const [wert, setWert] = useState('')
  const faehigkeiten = [...c.faehigkeiten.values()].filter((x) => x.quelle !== 'klasse' && x.id !== 'eigene').sort((a, b) => a.name.localeCompare(b.name, 'de'))
  const kuenste = [...c.kampfkuenste.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'))
  return (
    <form
      className="zeile"
      onSubmit={(e) => {
        e.preventDefault()
        const [art, id] = wert.split(':') as ['faehigkeit' | 'kunst', string]
        if (id) void aus({ typ: 'faehigkeit_verleihen', figur, art, id }).then(() => setWert(''))
      }}
    >
      <select value={wert} onChange={(e) => setWert(e.target.value)} aria-label="Verleihen">
        <option value="">Verleihen …</option>
        <optgroup label="Fähigkeiten">
          {faehigkeiten.map((x) => (
            <option key={x.id} value={`faehigkeit:${x.id}`}>
              {x.name} ({faehigkeitQuelle(c, x.id)})
            </option>
          ))}
        </optgroup>
        <optgroup label="Kampftechniken">
          {kuenste.map((k) => (
            <option key={k.id} value={`kunst:${k.id}`}>
              {k.name} ({WAFFENART_NAME[k.art]} {k.rang})
            </option>
          ))}
        </optgroup>
      </select>
      <button type="submit" disabled={!wert}>
        Verleihen
      </button>
    </form>
  )
}

function Inventar({
  c,
  stand,
  f,
  darf,
  lager,
  aus,
}: {
  c: Content
  stand: Spielstand
  f: FigurState
  darf: boolean
  lager: boolean
  aus: (b: Befehl) => void
}) {
  const d = bogenDaten(c, f)
  return (
    <section className="panel">
      <h2>Inventar ({f.inventar.length}/5)</h2>
      <ul className="liste">
        {d.inventar.map((x, i) => (
          <li key={`${x.id}${i}`} className="gegenstand">
            <span>
              <strong>{x.name}</strong>
              {i === 0 && ' (ausgerüstet)'}
              <br />
              <span className="hinweis">{x.info}</span>
            </span>
            {darf && lager && (
              <span className="knopf-reihe">
                {i > 0 && <button onClick={() => aus({ typ: 'inventar', figur: f.id, aktion: 'ausruesten', index: i })}>Ausrüsten</button>}
                {f.inventar.length > 1 && <button onClick={() => aus({ typ: 'inventar', figur: f.id, aktion: 'ablegen', index: i })}>In den Konvoi</button>}
              </span>
            )}
          </li>
        ))}
      </ul>
      <h2>Konvoi der Gruppe ({stand.konvoi.length})</h2>
      {stand.konvoi.length === 0 ? (
        <p className="hinweis">Leer.</p>
      ) : (
        <ul className="liste klein">
          {stand.konvoi.map((id, i) => (
            <li key={`${id}${i}`} className="gegenstand">
              <span>{c.waffen.get(id)?.name ?? c.gegenstaende.get(id)?.name ?? id}</span>
              {darf && lager && f.inventar.length < 5 && (
                <button onClick={() => aus({ typ: 'inventar', figur: f.id, aktion: 'nehmen', index: i })}>Nehmen</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!lager && <p className="hinweis">Tauschen geht im Lager (wenn keine Begegnung läuft).</p>}
    </section>
  )
}

function Klassenwechsel({
  c,
  f,
  darf,
  lager,
  istSl,
  aus,
}: {
  c: Content
  f: FigurState
  darf: boolean
  lager: boolean
  istSl: boolean
  aus: (b: Befehl) => void
}) {
  const [vorschau, setVorschau] = useState<string | null>(null)
  const klassen = [...c.klassen.values()].filter((k) => k.stufe !== 'lore')
  const aktuell = c.klassen.get(f.klasse)!
  const ziel = vorschau ? c.klassen.get(vorschau) : undefined
  return (
    <section className="panel klassen-panel">
      <h2>Klasse</h2>
      <p>
        Aktuell: <strong>{aktuell.name}</strong> ({STUFE_NAME[aktuell.stufe]}) · Klassen-EP {f.klassenEp[f.klasse] ?? 0}
      </p>
      {ziel && (
        <div className="vorschau-klasse">
          <h3>
            {aktuell.name} → {ziel.name}
          </h3>
          <KlassenVergleich f={f} aktuell={aktuell} ziel={ziel} />
          <div className="knopf-reihe">
            <button
              className="primaer"
              disabled={!lager || !darf}
              onClick={() => {
                aus({ typ: 'klasse_wechseln', figur: f.id, klasse: ziel.id })
                setVorschau(null)
              }}
            >
              {ziel.name} werden
            </button>
            <button className="leise" onClick={() => setVorschau(null)}>
              Abbrechen
            </button>
          </div>
        </div>
      )}
      {KLASSENSTUFEN.filter((s) => s !== 'lore').map((stufe) => {
        const liste = klassen.filter((k) => k.stufe === stufe)
        return (
          <details key={stufe} open={STUFE_AB[stufe] <= f.stufe}>
            <summary>
              {STUFE_NAME[stufe]} (ab Stufe {STUFE_AB[stufe]})
            </summary>
            <ul className="liste klein">
              {liste.map((k) => {
                const frei = klasseFrei(c, f, k.id)
                return (
                  <li key={k.id} className="klassen-zeile">
                    <button
                      className={`zonen-knopf ${k.id === f.klasse ? 'gewaehlt' : ''}`}
                      disabled={k.id === f.klasse || (!frei.frei && !istSl)}
                      onClick={() => setVorschau(k.id)}
                    >
                      {k.name}
                    </button>
                    <span className="hinweis">{k.id === f.klasse ? 'aktuell' : frei.frei ? 'frei' : frei.grund}</span>
                  </li>
                )
              })}
            </ul>
          </details>
        )
      })}
      {!lager && <p className="hinweis">Klassen wechseln geht im Lager.</p>}
    </section>
  )
}

function SlWerkzeuge({ c, f, lager, aus }: { c: Content; f: FigurState; lager: boolean; aus: (b: Befehl) => void }) {
  const [ep, setEp] = useState(20)
  const [grund, setGrund] = useState('Meilenstein')
  const [art, setArt] = useState<WeaponType | MovementRankType>(f.erschaffung.talente[0] ?? 'schwert')
  const [menge, setMenge] = useState(5)
  const [meister, setMeister] = useState('')
  const [loeschen, setLoeschen] = useState(false)
  const waffen = [...c.waffen.values()].filter((w) => !w.natuerlich)
  const [gegenstand, setGegenstand] = useState(waffen[0]?.id ?? '')
  const meisterKlassen = [...c.klassen.values()].filter((k) => k.stufe === 'meister' && !f.storyFrei.includes(k.id))
  return (
    <section className="panel">
      <h2>Spielleitung</h2>
      <form
        className="zeile"
        onSubmit={(e) => {
          e.preventDefault()
          aus({ typ: 'ep_vergeben', figuren: [f.id], menge: ep, grund })
        }}
      >
        <input type="number" min={1} max={1000} value={ep} onChange={(e) => setEp(Number(e.target.value) || 0)} aria-label="EP" className="schmal" />
        <input value={grund} onChange={(e) => setGrund(e.target.value)} aria-label="Grund" />
        <button type="submit">EP geben</button>
      </form>
      <form
        className="zeile"
        onSubmit={(e) => {
          e.preventDefault()
          aus({ typ: 'training', figur: f.id, art, menge })
        }}
      >
        <select value={art} onChange={(e) => setArt(e.target.value as WeaponType | MovementRankType)} aria-label="Waffen- oder Bewegungsart">
          {WEAPON_TYPES.map((a) => (
            <option key={a} value={a}>
              {WAFFENART_NAME[a]}
            </option>
          ))}
          {MOVEMENT_RANK_TYPES.map((a) => (
            <option key={a} value={a}>
              {BEWEGUNGSART_NAME[a]}
            </option>
          ))}
        </select>
        <input type="number" min={1} max={20} value={menge} onChange={(e) => setMenge(Number(e.target.value) || 0)} aria-label="Rang-EP" className="schmal" />
        <button type="submit" disabled={!lager} title={lager ? 'Rang-EP für diese Waffenart' : 'Nur im Lager: erst die laufende Begegnung beenden'}>
          Training
        </button>
      </form>
      {!lager && (
        <p className="hinweis">Training (Rang-EP) geht nur im Lager. Erst die laufende Begegnung abschließen (Spiel → SL → Runde). „EP geben“ geht immer.</p>
      )}
      <form
        className="zeile"
        onSubmit={(e) => {
          e.preventDefault()
          aus({ typ: 'gegenstand_geben', figur: f.id, gegenstand })
        }}
      >
        <select value={gegenstand} onChange={(e) => setGegenstand(e.target.value)} aria-label="Gegenstand">
          <optgroup label="Gegenstände">
            {[...c.gegenstaende.values()].map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Waffen">
            {waffen.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({WAFFENART_NAME[w.art]} {w.rang})
              </option>
            ))}
          </optgroup>
        </select>
        <button type="submit">Geben</button>
      </form>
      {meisterKlassen.length > 0 && (
        <form
          className="zeile"
          onSubmit={(e) => {
            e.preventDefault()
            if (meister) aus({ typ: 'story_freigeben', figur: f.id, klasse: meister })
          }}
        >
          <select value={meister} onChange={(e) => setMeister(e.target.value)} aria-label="Meisterklasse">
            <option value="">Story-Bedingung für Meisterklasse …</option>
            {meisterKlassen.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
          <button type="submit" disabled={!meister}>
            Erfüllt
          </button>
        </form>
      )}
      {!loeschen ? (
        <button className="leise" onClick={() => setLoeschen(true)}>
          Figur löschen …
        </button>
      ) : (
        <div className="knopf-reihe">
          <span className="warn">„{f.erschaffung.name}“ löschen? Rückgängig nur über „Letzten Schritt zurücknehmen“.</span>
          <button onClick={() => aus({ typ: 'figur_loeschen', figur: f.id })}>Ja, löschen</button>
          <button className="leise" onClick={() => setLoeschen(false)}>
            Abbrechen
          </button>
        </div>
      )}
    </section>
  )
}

/** Unterschied als farbige Marke: grün = steigt, rot = sinkt. */
function Delta({ d, einheit = '' }: { d: number; einheit?: string }) {
  if (d === 0) return <span className="delta gleich">–</span>
  return (
    <span className={`delta ${d > 0 ? 'plus' : 'minus'}`}>
      {d > 0 ? '▲ +' : '▼ −'}
      {Math.abs(d)}
      {einheit}
    </span>
  )
}

/** Vorher/Nachher beim Klassenwechsel: Werte (mit Klassenboden), Grenzen und Wachstum (persönlich + Klasse). */
function KlassenVergleich({ f, aktuell, ziel }: { f: FigurState; aktuell: Klasse; ziel: Klasse }) {
  const nachher = mitKlassenboden(f.werte, ziel)
  const gezeigt = (werte: typeof f.werte, k: Klasse, st: (typeof STAT_KEYS)[number]) => Math.min(werte[st] + (k.modifikatoren[st] ?? 0), classCap(k, st))
  const wachstum = (k: Klasse, st: (typeof STAT_KEYS)[number]) => Math.max(0, f.erschaffung.wachstum[st] + (k.wachstum[st] ?? 0))
  return (
    <>
      <table className="werte-tabelle klein vergleich">
        <thead>
          <tr>
            <th />
            <th>Wert</th>
            <th />
            <th>Grenze</th>
            <th />
            <th>Wachstum</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {STAT_KEYS.map((st) => {
            const w0 = gezeigt(f.werte, aktuell, st)
            const w1 = gezeigt(nachher, ziel, st)
            const g0 = classCap(aktuell, st)
            const g1 = classCap(ziel, st)
            const p0 = wachstum(aktuell, st)
            const p1 = wachstum(ziel, st)
            return (
              <tr key={st}>
                <th>{WERT_NAME[st]}</th>
                <td className="zahl">
                  {w0} → <strong>{w1}</strong>
                </td>
                <td>
                  <Delta d={w1 - w0} />
                </td>
                <td className="zahl hinweis">
                  {g0} → {g1}
                </td>
                <td>
                  <Delta d={g1 - g0} />
                </td>
                <td className="zahl">
                  {p0} → <strong>{p1}</strong> %
                </td>
                <td>
                  <Delta d={p1 - p0} einheit=" %" />
                </td>
              </tr>
            )
          })}
          <tr>
            <th>Mov</th>
            <td className="zahl">
              {aktuell.mov} → <strong>{ziel.mov}</strong>
            </td>
            <td>
              <Delta d={ziel.mov - aktuell.mov} />
            </td>
            <td colSpan={4} />
          </tr>
        </tbody>
      </table>
      <p className="hinweis">
        Wachstum = persönlich + Klasse. Waffen: {[...ziel.waffen.haupt, ...ziel.waffen.neben].map((a: WeaponType) => WAFFENART_NAME[a]).join(', ')} ·{' '}
        {ziel.bewegungsart}
        {STAT_KEYS.some((st) => nachher[st] > f.werte[st]) ? ' · Klassenboden hebt Werte an' : ''}
      </p>
    </>
  )
}

/** Porträt der Figur: für Kampfszene und Marke (E-81); Besitzer und SL können es selbst setzen (E-94). */
function Portraet({ f, bild, darf, meldung }: { f: Props['f']; bild?: number; darf: boolean; meldung: (t: string | null) => void }) {
  const schluessel = `figur_${f.id}`
  return (
    <div className="portraet">
      <div className="portraet-bild">
        {bild ? <img src={`/api/bilder/${schluessel}?v=${bild}`} alt={`Bild von ${f.erschaffung.name}`} /> : <span>{f.erschaffung.name[0] ?? '?'}</span>}
      </div>
      {darf && (
        <div className="portraet-knoepfe">
          <label className="knopf-datei">
            {bild ? 'Bild ändern' : 'Bild wählen'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={async (ev) => {
                const datei = ev.target.files?.[0]
                ev.target.value = ''
                if (!datei) return
                try {
                  await api.bildHochladen(schluessel, datei)
                  meldung(null)
                } catch (err) {
                  meldung((err as Error).message)
                }
              }}
            />
          </label>
          {bild ? (
            <button className="leise" onClick={() => api.bildLoeschen(schluessel).catch((err: Error) => meldung(err.message))}>
              Entfernen
            </button>
          ) : null}
        </div>
      )}
    </div>
  )
}
