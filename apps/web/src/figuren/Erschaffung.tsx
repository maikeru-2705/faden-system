/** Geführte Figurenerschaffung (02 §2, E-69 bis E-72). */
import { useState } from 'react'
import { ERSCHAFFUNG, FERTIGKEITEN, GRUNDKLASSEN, HERKUENFTE, HINTERGRUENDE, persoenlicheLinie } from '@faden/content'
import { MENTAL_KEYS, STAT_KEYS, WEAPON_TYPES, type Stats, type WeaponType } from '@faden/rules'
import {
  anlagenMitHerkunft,
  fertigkeitenVon,
  leereErschaffung,
  pruefeErschaffung,
  startwaffeVon,
  startwerte,
  type Befehl,
  type Erschaffung as ErschaffungT,
  type FigurState,
} from '@faden/game'
import { content } from '../inhalt.ts'
import { Symbol } from '../Symbol.tsx'
import { erwartet, WAFFENART_NAME, WERT_NAME } from './bogen.ts'

const SCHRITTE = ['Herkunft', 'Klasse', 'Werte', 'Wachstum', 'Anlagen', 'Fähigkeit', 'Übersicht'] as const
const ANLAGE_NAME: Record<(typeof MENTAL_KEYS)[number], string> = { wissen: 'Wissen', weisheit: 'Weisheit', wille: 'Wille', wunsch: 'Wunsch' }
const summe = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)

/** Persönliche Fähigkeiten, die nicht schon einer vorgefertigten Figur gehören. */
const persoenlicheAuswahl = () => {
  const vergeben = new Set([...content.figuren.values()].map((f) => f.persoenlich))
  return [...content.faehigkeiten.values()].filter(
    (f) => f.quelle === 'persoenlich' && !f.stufe && !f.nichtWaehlbar && f.id !== 'eigene' && !vergeben.has(f.id),
  )
}

export function Erschaffung({
  entwurf,
  befehl,
  fertig,
}: {
  entwurf?: FigurState
  befehl: (b: Befehl) => Promise<string | null>
  fertig: (id?: string, eingereicht?: boolean) => void
}) {
  const [e, setE] = useState<ErschaffungT>(() => (entwurf ? structuredClone(entwurf.erschaffung) : leereErschaffung()))
  const [schritt, setSchritt] = useState(0)
  const [meldung, setMeldung] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const probleme = pruefeErschaffung(content, e)
  const setze = (patch: Partial<ErschaffungT>) => setE((x) => ({ ...x, ...patch }))
  const klasse = content.klassen.get(e.grundklasse)!
  const start = startwerte(e)

  const einreichen = async () => {
    setLaeuft(true)
    const f = await befehl({ typ: 'figur_einreichen', ...(entwurf ? { figur: entwurf.id } : {}), erschaffung: e })
    setLaeuft(false)
    if (f) setMeldung(f)
    else fertig(entwurf?.id, true)
  }

  return (
    <div className="erschaffung">
      <header className="erschaffung-kopf">
        <h1>{entwurf ? `${entwurf.erschaffung.name} überarbeiten` : 'Neue Figur'}</h1>
        {entwurf?.status === 'zurueck' && entwurf.kommentar && (
          <p className="kommentar">
            <strong>Anmerkung der SL:</strong> {entwurf.kommentar}
          </p>
        )}
        <ol className="schritte" aria-label="Schritte">
          {SCHRITTE.map((s, i) => (
            <li key={s}>
              <button
                className={`schritt-knopf ${i < schritt ? 'erledigt' : ''} ${i === schritt ? 'aktiv' : ''}`}
                aria-current={i === schritt ? 'step' : undefined}
                onClick={() => setSchritt(i)}
              >
                <span className="schritt-nr">{i < schritt ? <Symbol name="haken" groesse={14} /> : i + 1}</span>
                <span className="schritt-name">{s}</span>
              </button>
            </li>
          ))}
        </ol>
      </header>

      <div className="erschaffung-inhalt">
        <section className="panel erschaffung-schritt">
          {schritt === 0 && (
            <>
              <label>
                Name
                <input value={e.name} maxLength={60} onChange={(x) => setze({ name: x.target.value })} autoFocus />
              </label>
              <fieldset>
                <legend>Herkunft</legend>
                {HERKUENFTE.map((h) => (
                  <label key={h.id} className="check">
                    <input type="radio" name="herkunft" checked={e.herkunft === h.id} onChange={() => setze({ herkunft: h.id })} />
                    {h.name}{' '}
                    <span className="hinweis">
                      (+1 {ANLAGE_NAME[h.anlage]}, Fertigkeit {FERTIGKEITEN.find((f) => f.id === h.fertigkeit)?.name})
                    </span>
                  </label>
                ))}
                <p className="hinweis">Kampagnenregel: In der Gruppe soll mindestens eine Figur von jeder Seite sein.</p>
              </fieldset>
              <fieldset>
                <legend>Hintergrund</legend>
                {HINTERGRUENDE.map((h) => (
                  <label key={h.id} className="check">
                    <input type="radio" name="hintergrund" checked={e.hintergrund === h.id} onChange={() => setze({ hintergrund: h.id })} />
                    <span>
                      <strong>{h.name}</strong> – {h.beschreibung}{' '}
                      <span className="hinweis">({h.fertigkeiten.map((f) => FERTIGKEITEN.find((x) => x.id === f)?.name).join(', ')})</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <label>
                Wer ist die Figur? (Aussehen, Geschichte, Ziele)
                <textarea rows={4} value={e.beschreibung} maxLength={2000} onChange={(x) => setze({ beschreibung: x.target.value })} />
              </label>
            </>
          )}

          {schritt === 1 && (
            <>
              <fieldset>
                <legend>Grundklasse</legend>
                {GRUNDKLASSEN.map((id) => {
                  const k = content.klassen.get(id)!
                  return (
                    <label key={id} className="check">
                      <input type="radio" name="grundklasse" checked={e.grundklasse === id} onChange={() => setze({ grundklasse: id })} />
                      <span>
                        <strong>{k.name}</strong> – {k.beschreibung}{' '}
                        <span className="hinweis">({[...k.waffen.haupt, ...k.waffen.neben].map((a) => WAFFENART_NAME[a]).join(', ')})</span>
                      </span>
                    </label>
                  )
                })}
              </fieldset>
              <fieldset>
                <legend>Talente: zwei Waffenarten ({e.talente.length}/2)</legend>
                <p className="hinweis">
                  Mit Talent sammelt eine Waffenart schneller Rang-EP (+2 je Schlagabtausch). Mindestens ein Talent muss zur Grundklasse passen; daraus ergibt
                  sich die Startwaffe.
                </p>
                <div className="raster-2">
                  {WEAPON_TYPES.map((art) => (
                    <label key={art} className="check">
                      <input
                        type="checkbox"
                        checked={e.talente.includes(art)}
                        disabled={!e.talente.includes(art) && e.talente.length >= 2}
                        onChange={(x) => setze({ talente: x.target.checked ? [...e.talente, art] : e.talente.filter((t) => t !== art) })}
                      />
                      {WAFFENART_NAME[art]}
                    </label>
                  ))}
                </div>
                <p>
                  Startwaffe: <strong>{content.waffen.get(startwaffeVon(klasse, e) ?? '')?.name ?? '– (kein passendes Talent)'}</strong>
                </p>
              </fieldset>
            </>
          )}

          {schritt === 2 && (
            <>
              <p>
                Grundlinie HP {ERSCHAFFUNG.grundlinie.hp}, alle anderen Werte {ERSCHAFFUNG.grundlinie.sonst}. Verteile{' '}
                <strong>{ERSCHAFFUNG.punkte} Punkte</strong>, höchstens {ERSCHAFFUNG.maxProWert} pro Wert. Ein Punkt in HP gibt +{ERSCHAFFUNG.hpPunktWert} HP.
              </p>
              <Rest wert={ERSCHAFFUNG.punkte - summe(e.punkte)} einheit="Punkte" />
              <table className="werte-tabelle">
                <thead>
                  <tr>
                    <th>Wert</th>
                    <th>Punkte</th>
                    <th>Stufe 1</th>
                  </tr>
                </thead>
                <tbody>
                  {STAT_KEYS.map((k) => (
                    <tr key={k}>
                      <th>{WERT_NAME[k]}</th>
                      <td>
                        <Zahl
                          wert={e.punkte[k]}
                          min={0}
                          max={ERSCHAFFUNG.maxProWert}
                          onChange={(fn) => setE((x) => ({ ...x, punkte: { ...x.punkte, [k]: fn(x.punkte[k]) } }))}
                          label={`Punkte ${WERT_NAME[k]}`}
                        />
                      </td>
                      <td className="zahl">{start[k]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {schritt === 3 && (
            <>
              <p>
                Verteile <strong>{ERSCHAFFUNG.wachstumSumme} %</strong> Wachstum, je {ERSCHAFFUNG.wachstumMin}–{ERSCHAFFUNG.wachstumMax} %. Bei jedem
                Stufenaufstieg steigt ein Wert mit dieser Wahrscheinlichkeit um 1 (plus der Wachstumsbonus der jeweiligen Klasse).
              </p>
              <Rest wert={ERSCHAFFUNG.wachstumSumme - summe(e.wachstum)} einheit="%" />
              <Wachstumstabelle e={e} setE={setE} />
            </>
          )}

          {schritt === 4 && (
            <>
              <p>
                Anlagen bestimmen die mentalen Werte (Proben außerhalb des Kampfs). Verteile <strong>{ERSCHAFFUNG.anlagenSumme} Punkte</strong>, je{' '}
                {ERSCHAFFUNG.anlageMin}–{ERSCHAFFUNG.anlageMax}. Die Herkunft gibt danach +1.
              </p>
              <Rest wert={ERSCHAFFUNG.anlagenSumme - summe(e.anlagen)} einheit="Punkte" />
              <table className="werte-tabelle">
                <tbody>
                  {MENTAL_KEYS.map((k) => (
                    <tr key={k}>
                      <th>{ANLAGE_NAME[k]}</th>
                      <td>
                        <Zahl
                          wert={e.anlagen[k]}
                          min={ERSCHAFFUNG.anlageMin}
                          max={ERSCHAFFUNG.anlageMax}
                          onChange={(fn) => setE((x) => ({ ...x, anlagen: { ...x.anlagen, [k]: fn(x.anlagen[k]) } }))}
                          label={ANLAGE_NAME[k]}
                        />
                      </td>
                      <td className="zahl">mit Herkunft {anlagenMitHerkunft(e)[k]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {schritt === 5 && (
            <fieldset>
              <legend>Persönliche Fähigkeit</legend>
              <p className="hinweis">
                Eine, fest – sie prägt die Figur und gilt immer. Ab Stufe 20 und 35 lernt die Figur dazu je eine Stufenfähigkeit, die man ausrüstet. Oder selbst
                beschreiben; die SL macht bei der Freigabe eine Regel daraus.
              </p>
              {persoenlicheAuswahl().map((f) => (
                <label key={f.id} className="check">
                  <input type="radio" name="persoenlich" checked={e.persoenlich === f.id} onChange={() => setze({ persoenlich: f.id })} />
                  <span>
                    <strong>{f.name}</strong> – {f.beschreibung}
                    {persoenlicheLinie(content, f.id)
                      .slice(1)
                      .map((l) => (
                        <span key={l.id} className="hinweis klein linie-vorschau">
                          Stufe {l.ab}: <strong>{content.faehigkeiten.get(l.id)!.name}</strong> – {content.faehigkeiten.get(l.id)!.beschreibung}
                        </span>
                      ))}
                  </span>
                </label>
              ))}
              <label className="check">
                <input type="radio" name="persoenlich" checked={e.persoenlich === null} onChange={() => setze({ persoenlich: null })} />
                <strong>Eigene Fähigkeit</strong>
              </label>
              {e.persoenlich === null && (
                <textarea
                  rows={3}
                  placeholder="Was kann die Figur, was sonst niemand kann?"
                  value={e.persoenlichText ?? ''}
                  maxLength={500}
                  onChange={(x) => setze({ persoenlichText: x.target.value })}
                />
              )}
            </fieldset>
          )}

          {schritt === 6 && (
            <>
              <Uebersicht e={e} />
              {probleme.length > 0 ? (
                <div className="warn" role="status">
                  Noch offen:
                  <ul className="regeln">
                    {probleme.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="hinweis">Alles passt. Nach dem Einreichen prüft die SL die Figur und gibt sie frei.</p>
              )}
              {meldung && <p className="warn">{meldung}</p>}
              <div className="knopf-reihe">
                <button className="primaer" disabled={probleme.length > 0 || laeuft} onClick={einreichen}>
                  {entwurf ? 'Erneut einreichen' : 'Einreichen'}
                </button>
                <button className="leise" onClick={() => fertig(entwurf?.id)}>
                  Abbrechen
                </button>
              </div>
            </>
          )}

          {schritt < 6 && (
            <div className="knopf-reihe">
              {schritt > 0 && <button onClick={() => setSchritt(schritt - 1)}>Zurück</button>}
              <button className="primaer" onClick={() => setSchritt(schritt + 1)}>
                Weiter
              </button>
              <button className="leise" onClick={() => fertig(entwurf?.id)}>
                Abbrechen
              </button>
            </div>
          )}
        </section>

        <aside className="panel erschaffung-vorschau" aria-label="Vorschau">
          <h2>Vorschau</h2>
          <p>
            <strong>{e.name || 'Ohne Namen'}</strong>
            <br />
            {klasse.name} · {HINTERGRUENDE.find((h) => h.id === e.hintergrund)?.name} · {HERKUENFTE.find((h) => h.id === e.herkunft)?.name}
          </p>
          <ErwartetTabelle e={e} />
          <p className="hinweis">
            Fertigkeiten:{' '}
            {fertigkeitenVon(e)
              .map((id) => FERTIGKEITEN.find((f) => f.id === id)?.name)
              .join(', ')}
          </p>
          <p className="hinweis">{probleme.length === 0 ? '✓ bereit zum Einreichen' : `${probleme.length} Punkt(e) offen`}</p>
        </aside>
      </div>
    </div>
  )
}

function Rest({ wert, einheit }: { wert: number; einheit: string }) {
  return (
    <p className={wert === 0 ? 'rest ok' : 'rest'} role="status">
      {wert === 0 ? 'Alles verteilt.' : wert > 0 ? `Noch ${wert} ${einheit} zu verteilen.` : `${-wert} ${einheit} zu viel.`}
    </p>
  )
}

/** Zahlenfeld mit −/+. `onChange` bekommt eine Funktion „alter Wert → neuer Wert“, damit schnelle Klicks nicht verloren gehen. */
export function Zahl({
  wert,
  min,
  max,
  schritt = 1,
  onChange,
  label,
}: {
  wert: number
  min: number
  max: number
  schritt?: number
  onChange: (f: (alt: number) => number) => void
  label: string
}) {
  const grenze = (v: number) => Math.max(min, Math.min(max, v))
  return (
    <span className="zahl-eingabe">
      <button type="button" aria-label={`${label} verringern`} disabled={wert - schritt < min} onClick={() => onChange((alt) => grenze(alt - schritt))}>
        −
      </button>
      <input
        type="number"
        aria-label={label}
        value={wert}
        min={min}
        max={max}
        step={schritt}
        onChange={(e) => {
          const v = grenze(Number(e.target.value) || 0)
          onChange(() => v)
        }}
      />
      <button type="button" aria-label={`${label} erhöhen`} disabled={wert + schritt > max} onClick={() => onChange((alt) => grenze(alt + schritt))}>
        +
      </button>
    </span>
  )
}

function Wachstumstabelle({ e, setE }: { e: ErschaffungT; setE: (f: (x: ErschaffungT) => ErschaffungT) => void }) {
  const k = content.klassen.get(e.grundklasse)!
  return (
    <table className="werte-tabelle">
      <thead>
        <tr>
          <th>Wert</th>
          <th>Persönlich</th>
          <th>{k.name}</th>
        </tr>
      </thead>
      <tbody>
        {STAT_KEYS.map((s) => (
          <tr key={s}>
            <th>{WERT_NAME[s]}</th>
            <td>
              <Zahl
                wert={e.wachstum[s]}
                min={ERSCHAFFUNG.wachstumMin}
                max={ERSCHAFFUNG.wachstumMax}
                schritt={5}
                onChange={(fn) => setE((x) => ({ ...x, wachstum: { ...x.wachstum, [s]: fn(x.wachstum[s]) } }))}
                label={`Wachstum ${WERT_NAME[s]}`}
              />
            </td>
            <td className="zahl">
              {(k.wachstum[s] ?? 0) >= 0 ? '+' : ''}
              {k.wachstum[s] ?? 0} %
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function ErwartetTabelle({ e }: { e: ErschaffungT }) {
  const start = startwerte(e)
  const k = content.klassen.get(e.grundklasse)!
  const w = {} as Stats
  for (const s of STAT_KEYS) w[s] = e.wachstum[s] + (k.wachstum[s] ?? 0)
  const stufen = [1, 20, 35, 45]
  return (
    <table className="werte-tabelle klein">
      <caption>Erwartete persönliche Werte (grob, ohne Klassenwechsel)</caption>
      <thead>
        <tr>
          <th>Stufe</th>
          {stufen.map((s) => (
            <th key={s}>{s}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {STAT_KEYS.map((s) => (
          <tr key={s}>
            <th>{WERT_NAME[s]}</th>
            {stufen.map((st) => (
              <td key={st} className="zahl">
                {erwartet(start, w, st - 1)[s]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function Uebersicht({ e }: { e: ErschaffungT }) {
  const start = startwerte(e)
  const anlagen = anlagenMitHerkunft(e)
  const persoenlich = e.persoenlich ? content.faehigkeiten.get(e.persoenlich) : null
  return (
    <dl className="uebersicht">
      <dt>Name</dt>
      <dd>{e.name || '–'}</dd>
      <dt>Herkunft · Hintergrund</dt>
      <dd>
        {HERKUENFTE.find((h) => h.id === e.herkunft)?.name} · {HINTERGRUENDE.find((h) => h.id === e.hintergrund)?.name}
      </dd>
      <dt>Grundklasse · Talente</dt>
      <dd>
        {content.klassen.get(e.grundklasse)?.name} · {e.talente.map((t: WeaponType) => WAFFENART_NAME[t]).join(', ') || '–'} · Startwaffe{' '}
        {content.waffen.get(startwaffeVon(content.klassen.get(e.grundklasse)!, e) ?? '')?.name ?? '–'}
      </dd>
      <dt>Werte auf Stufe 1</dt>
      <dd>{STAT_KEYS.map((s) => `${WERT_NAME[s]} ${start[s]}`).join(' · ')}</dd>
      <dt>Wachstum</dt>
      <dd>{STAT_KEYS.map((s) => `${WERT_NAME[s]} ${e.wachstum[s]} %`).join(' · ')}</dd>
      <dt>Anlagen (mit Herkunft)</dt>
      <dd>{MENTAL_KEYS.map((k) => `${ANLAGE_NAME[k]} ${anlagen[k]}`).join(' · ')}</dd>
      <dt>Persönliche Fähigkeit</dt>
      <dd>{persoenlich ? `${persoenlich.name} – ${persoenlich.beschreibung}` : `Eigene: ${e.persoenlichText || '–'}`}</dd>
      {e.beschreibung && (
        <>
          <dt>Beschreibung</dt>
          <dd>{e.beschreibung}</dd>
        </>
      )}
    </dl>
  )
}
