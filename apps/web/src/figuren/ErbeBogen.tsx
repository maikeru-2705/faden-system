/**
 * Bogen eines Erben (E-115): Werte, Ränge und Inventar kommen fest aus den Daten (One-Shot),
 * Fähigkeiten und Kampftechniken belegt man wie bei Spielerfiguren; die SL verleiht und entzieht.
 */
import { useState } from 'react'
import type { Content } from '@faden/content'
import type { Befehl, Spielstand } from '@faden/game'
import { erbeBogenDaten, WAFFENART_NAME, WERT_NAME } from './bogen.ts'
import { Faehigkeiten } from './Bogen.tsx'
import { erklaerung, WERT_ERKLAERUNG } from '../erklaerungen.ts'

interface Props {
  c: Content
  stand: Spielstand
  id: string
  istSl: boolean
  /** Spielt der angemeldete Spieler diesen Erben? */
  spielt: boolean
  spielerName: string | null
  befehl: (b: Befehl) => Promise<string | null>
  bild?: number
}

export function ErbeBogen({ c, stand, id, istSl, spielt, spielerName, befehl, bild }: Props) {
  const d = erbeBogenDaten(c, id, stand.erbenSlots?.[id])
  const [meldung, setMeldung] = useState<string | null>(null)
  const aus = async (b: Befehl) => setMeldung(await befehl(b))
  return (
    <div className="bogen">
      <header className="bogen-kopf">
        <div className="portraet">
          <div className="portraet-bild">
            {bild ? <img src={`/api/bilder/figur_${id}?v=${bild}`} alt={`Bild von ${d.name}`} /> : <span>{d.name[0] ?? '?'}</span>}
          </div>
        </div>
        <div className="wachsen">
          <h1>{d.name}</h1>
          <p className="hinweis">
            {[
              d.titel,
              d.klasse,
              `Stufe ${d.stufe}`,
              d.tierform && `Tierform: ${d.tierform}`,
              spielerName ? `gespielt von ${spielerName}` : 'bei der Spielleitung',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <span className="abzeichen">Erbe</span>
      </header>
      {meldung && (
        <p className="warn" role="alert">
          {meldung}
        </p>
      )}
      {d.beschreibung && <p className="bogen-beschreibung">{d.beschreibung}</p>}

      <div className="bogen-raster">
        <section className="panel">
          <h2>Werte</h2>
          <table className="werte-tabelle">
            <thead>
              <tr>
                <th />
                <th>Wert</th>
                <th>Grenze</th>
              </tr>
            </thead>
            <tbody>
              {d.werte.map((w) => (
                <tr key={w.k}>
                  <th className="erklaert" title={WERT_ERKLAERUNG[w.k]}>
                    {WERT_NAME[w.k]}
                  </th>
                  <td className={`zahl gross ${w.gezeigt >= w.grenze ? 'am-limit' : ''}`}>{w.gezeigt}</td>
                  <td className="zahl hinweis">{w.grenze}</td>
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
        </section>

        <section className="panel">
          <h2>Ränge</h2>
          <ul className="liste klein">
            {d.raenge.map((r) => (
              <li key={r.art} className="rang-zeile">
                <span>{WAFFENART_NAME[r.art]}</span>
                <strong>{r.rang}</strong>
                {r.freischaltung && <span className="hinweis rang-frei">{r.freischaltung}</span>}
              </li>
            ))}
          </ul>
          <p className="hinweis">Die Erben sind fertig: Ränge, Werte und Inventar stehen fest.</p>
        </section>

        <Faehigkeiten c={c} d={d} figur={id} darf={istSl || spielt} lager={!stand.begegnung} istSl={istSl} aus={aus} />

        <section className="panel">
          <h2>Inventar</h2>
          <ul className="liste">
            {d.inventar.map((x, i) => (
              <li key={`${x.id}${i}`} className="gegenstand">
                <span>
                  <strong>{x.name}</strong>
                  <br />
                  <span className="hinweis">{x.info}</span>
                </span>
              </li>
            ))}
          </ul>
          {istSl && <p className="hinweis">Gegenstände im Kampf: Spiel → SL → Eingreifen.</p>}
        </section>
      </div>
    </div>
  )
}
