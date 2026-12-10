/**
 * Weitere Aktionen der gewählten Einheit (2c-3a): Gegenstände, Tauschen, Retten/Absetzen, Interagieren,
 * Fähigkeiten mit Typ „Aktion“. Erscheint im Einheiten-Reiter unter Angriff/Heilen/Warten.
 */
import { useState } from 'react'
import { manhattan } from '@faden/rules'
import { aktionsFaehigkeiten, aktiveFaehigkeiten, freieFelderNahe, inventarVon, type Befehl, type EinheitState, type Spielstand } from '@faden/game'
import { content, inhaltFuer } from './inhalt.ts'

interface Props {
  stand: Spielstand
  e: EinheitState
  darf: boolean
  ausfuehren: (b: Befehl) => Promise<void>
}

const name = (id: string) => content.gegenstaende.get(id)?.name ?? content.waffen.get(id)?.name ?? id

export function AktionenPanel({ stand, e, darf, ausfuehren }: Props) {
  const c = inhaltFuer(stand)
  const inv = inventarVon(c, e)
  const nachbarn = Object.values(stand.einheiten).filter((u) => u.aktiv && u.seite === e.seite && u.id !== e.id && manhattan(u, e) === 1)
  const gegenstaende = inv.map((id, i) => ({ id, i, g: c.gegenstaende.get(id) })).filter((x) => x.g)
  const karte = stand.karte ? c.karten.get(stand.karte) : undefined
  const objekte = (karte?.objekte ?? []).filter(
    (o) =>
      ['tuer', 'truhe', 'hebel'].includes(o.art) &&
      manhattan(e, { x: o.feld[0], y: o.feld[1] }) <= 1 &&
      !stand.geoeffnet.includes(`${o.feld[0]},${o.feld[1]}`) &&
      (o.art !== 'tuer' || o.geschlossen),
  )
  const aktive = aktiveFaehigkeiten(c, stand, e.id)
  const faehigkeiten = aktionsFaehigkeiten(c, stand, e.id).filter((f) => !aktive.some((a) => a.id === f && a.automatisch))
  const getragen = e.traegt ? stand.einheiten[e.traegt] : undefined
  const absetzFelder = getragen ? freieFelderNahe(c, stand, getragen, e.x, e.y, 1) : []

  return (
    <div className="aktionen-weitere">
      {getragen && (
        <div className="aktion-gruppe">
          <h3>Trägt {getragen.name}</h3>
          <p className="hinweis">Halbe Spd und Dex, solange getragen wird. Absetzen ist eine Aktion.</p>
          <div className="knopf-reihe">
            {absetzFelder.map(([x, y]) => (
              <button key={`${x},${y}`} disabled={!darf} onClick={() => ausfuehren({ typ: 'absetzen', id: e.id, x, y })}>
                Absetzen auf [{x}, {y}]
              </button>
            ))}
            {absetzFelder.length === 0 && <span className="hinweis">Kein freies Nachbarfeld.</span>}
          </div>
        </div>
      )}

      {gegenstaende.length > 0 && (
        <div className="aktion-gruppe">
          <h3>Gegenstände</h3>
          <ul className="liste klein">
            {gegenstaende.map(({ id, i, g }) => {
              const rest = e.ladungen?.[id] ?? g!.ladungen
              const verbrauch = g!.art === 'verbrauch'
              return (
                <li key={`${id}${i}`} className="gegenstand">
                  <span title={g!.beschreibung}>
                    {g!.name}{' '}
                    <span className="hinweis">
                      ({rest}/{g!.ladungen})
                    </span>
                  </span>
                  {verbrauch && (
                    <span className="knopf-reihe">
                      <button disabled={!darf} onClick={() => ausfuehren({ typ: 'gegenstand_benutzen', id: e.id, gegenstand: id })}>
                        Benutzen
                      </button>
                      {nachbarn
                        .concat(
                          Object.values(stand.einheiten).filter(
                            (u) => u.aktiv && u.amBoden && u.seite === e.seite && manhattan(u, e) === 1 && !nachbarn.includes(u),
                          ),
                        )
                        .map((u) => (
                          <button key={u.id} disabled={!darf} onClick={() => ausfuehren({ typ: 'gegenstand_benutzen', id: e.id, gegenstand: id, ziel: u.id })}>
                            → {u.name}
                            {u.amBoden ? ' (am Boden)' : ''}
                          </button>
                        ))}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {objekte.length > 0 && (
        <div className="aktion-gruppe">
          <h3>Interagieren</h3>
          <div className="knopf-reihe">
            {objekte.map((o) => (
              <button
                key={`${o.feld}`}
                disabled={!darf}
                onClick={() => ausfuehren({ typ: 'interagieren', id: e.id, x: o.feld[0], y: o.feld[1] })}
                title={o.verschlossen ? 'Verschlossen: Schlüssel, Dietrich oder „Schlösser öffnen“' : undefined}
              >
                {o.art === 'hebel' ? `${o.name} umlegen` : `${o.name} öffnen`}
                {o.verschlossen ? ' 🔒' : ''}
              </button>
            ))}
          </div>
        </div>
      )}

      {nachbarn.length > 0 && (
        <div className="aktion-gruppe">
          <h3>Mit Nachbarn</h3>
          <div className="knopf-reihe">
            {!e.traegt &&
              nachbarn
                .filter((u) => !u.traegt)
                .map((u) => (
                  <button key={`r${u.id}`} disabled={!darf} onClick={() => ausfuehren({ typ: 'retten', id: e.id, ziel: u.id })}>
                    {u.name} {u.amBoden ? 'aufnehmen (retten)' : 'tragen'}
                  </button>
                ))}
          </div>
          {nachbarn
            .filter((u) => !u.amBoden)
            .map((u) => (
              <Tausch key={`t${u.id}`} stand={stand} e={e} mit={u} darf={darf} ausfuehren={ausfuehren} />
            ))}
        </div>
      )}

      {aktive.some((a) => a.automatisch) && (
        <div className="aktion-gruppe">
          <h3>Fähigkeiten</h3>
          {aktive
            .filter((a) => a.automatisch)
            .map((a) => (
              <div key={a.id} className="faehigkeit-knopf">
                <div>
                  <strong>{a.name}</strong>
                  {a.gesperrt && <span className="abzeichen">{a.gesperrt}</span>}
                  <br />
                  <span className="hinweis">{content.faehigkeiten.get(a.id)?.beschreibung}</span>
                </div>
                {a.ziele === 'selbst' ? (
                  <button disabled={!darf || !!a.gesperrt} onClick={() => ausfuehren({ typ: 'faehigkeit_einsetzen', id: e.id, faehigkeit: a.id })}>
                    Einsetzen
                  </button>
                ) : a.ziele.length === 0 ? (
                  <span className="hinweis">kein Ziel in Reichweite</span>
                ) : (
                  <div className="knopf-reihe">
                    {a.ziele.map((z) => (
                      <button
                        key={z.id}
                        disabled={!darf || !!a.gesperrt}
                        onClick={() => ausfuehren({ typ: 'faehigkeit_einsetzen', id: e.id, faehigkeit: a.id, ziel: z.id })}
                      >
                        {z.text}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
        </div>
      )}
      {faehigkeiten.length > 0 && (
        <div className="aktion-gruppe">
          <h3>{aktive.some((a) => a.automatisch) ? 'Weitere Fähigkeiten' : 'Fähigkeiten'}</h3>
          <p className="hinweis">Wird angesagt und protokolliert; die Wirkung handhabt die SL.</p>
          {faehigkeiten.map((f) => (
            <FaehigkeitKnopf key={f} stand={stand} e={e} faehigkeit={f} darf={darf} ausfuehren={ausfuehren} />
          ))}
        </div>
      )}
    </div>
  )
}

/** Tauschen ist frei: vor der Aktion, beliebig oft. */
function Tausch({
  stand,
  e,
  mit,
  darf,
  ausfuehren,
}: {
  stand: Spielstand
  e: EinheitState
  mit: EinheitState
  darf: boolean
  ausfuehren: (b: Befehl) => Promise<void>
}) {
  const [offen, setOffen] = useState(false)
  const c = inhaltFuer(stand)
  if (!offen)
    return (
      <button className="leise" disabled={!darf} onClick={() => setOffen(true)}>
        Mit {mit.name} tauschen …
      </button>
    )
  const a = inventarVon(c, e)
  const b = inventarVon(c, mit)
  return (
    <div className="tausch">
      <div>
        <strong>{e.name}</strong>
        <ul className="liste klein">
          {a.map((id, i) => (
            <li key={`${id}${i}`} className="gegenstand">
              <span>{name(id)}</span>
              <button
                disabled={!darf || b.length >= 5}
                onClick={() => ausfuehren({ typ: 'tauschen', id: e.id, mit: mit.id, gib: i })}
                aria-label={`${name(id)} an ${mit.name} geben`}
              >
                →
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <strong>{mit.name}</strong>
        <ul className="liste klein">
          {b.map((id, i) => (
            <li key={`${id}${i}`} className="gegenstand">
              <button
                disabled={!darf || a.length >= 5}
                onClick={() => ausfuehren({ typ: 'tauschen', id: e.id, mit: mit.id, nimm: i })}
                aria-label={`${name(id)} von ${mit.name} nehmen`}
              >
                ←
              </button>
              <span>{name(id)}</span>
            </li>
          ))}
        </ul>
      </div>
      <button className="leise" onClick={() => setOffen(false)}>
        Fertig
      </button>
    </div>
  )
}

function FaehigkeitKnopf({
  stand,
  e,
  faehigkeit,
  darf,
  ausfuehren,
}: {
  stand: Spielstand
  e: EinheitState
  faehigkeit: string
  darf: boolean
  ausfuehren: (b: Befehl) => Promise<void>
}) {
  const f = content.faehigkeiten.get(faehigkeit)
  const [ziel, setZiel] = useState('')
  const [verbraucht, setVerbraucht] = useState(true)
  const ziele = Object.values(stand.einheiten).filter((u) => u.aktiv && u.id !== e.id)
  return (
    <div className="faehigkeit-knopf">
      <div>
        <strong>{f?.name ?? faehigkeit}</strong>
        <br />
        <span className="hinweis">{f?.beschreibung}</span>
      </div>
      <div className="zeile">
        <select value={ziel} onChange={(ev) => setZiel(ev.target.value)} aria-label={`Ziel für ${f?.name}`}>
          <option value="">ohne Ziel</option>
          {ziele.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ({manhattan(u, e)} Felder)
            </option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={verbraucht} onChange={(ev) => setVerbraucht(ev.target.checked)} /> Aktion
        </label>
        <button
          disabled={!darf && verbraucht}
          onClick={() => ausfuehren({ typ: 'faehigkeit_einsetzen', id: e.id, faehigkeit, ...(ziel ? { ziel } : {}), verbraucht })}
        >
          Einsetzen
        </button>
      </div>
    </div>
  )
}
