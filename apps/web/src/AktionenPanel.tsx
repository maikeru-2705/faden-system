/**
 * Weitere Aktionen der gewählten Einheit (2c-3a): Gegenstände, Tauschen, Retten/Absetzen, Interagieren,
 * Fähigkeiten mit Typ „Aktion“. Erscheint im Einheiten-Reiter unter Angriff/Heilen/Warten.
 */
import { useState } from 'react'
import { manhattan } from '@faden/rules'
import { actionAbilities, activeAbilities, freeTilesNear, inventoryOf, type Command, type UnitState, type GameState } from '@faden/game'
import { content, contentFor } from './inhalt.ts'

interface Props {
  stand: GameState
  e: UnitState
  darf: boolean
  ausfuehren: (b: Command) => Promise<void>
}

const name = (id: string) => content.gegenstaende.get(id)?.name ?? content.waffen.get(id)?.name ?? id

export function ActionsPanel({ stand: gameState, e, darf: may, ausfuehren: execute }: Props) {
  const c = contentFor(gameState)
  const inv = inventoryOf(c, e)
  const neighbours = Object.values(gameState.einheiten).filter((u) => u.aktiv && u.seite === e.seite && u.id !== e.id && manhattan(u, e) === 1)
  const items = inv.map((id, i) => ({ id, i, g: c.gegenstaende.get(id) })).filter((x) => x.g)
  const map = gameState.karte ? c.karten.get(gameState.karte) : undefined
  const objects = (map?.objekte ?? []).filter(
    (o) =>
      ['tuer', 'truhe', 'hebel'].includes(o.art) &&
      manhattan(e, { x: o.feld[0], y: o.feld[1] }) <= 1 &&
      !gameState.geoeffnet.includes(`${o.feld[0]},${o.feld[1]}`) &&
      (o.art !== 'tuer' || o.geschlossen),
  )
  const activeOnes = activeAbilities(c, gameState, e.id)
  const abilities = actionAbilities(c, gameState, e.id).filter((f) => !activeOnes.some((a) => a.id === f && a.automatisch))
  const carried = e.traegt ? gameState.einheiten[e.traegt] : undefined
  const dropTiles = carried ? freeTilesNear(c, gameState, carried, e.x, e.y, 1) : []

  return (
    <div className="aktionen-weitere">
      {carried && (
        <div className="aktion-gruppe">
          <h3>Trägt {carried.name}</h3>
          <p className="hinweis">Halbe Spd und Dex, solange getragen wird. Absetzen ist eine Aktion.</p>
          <div className="knopf-reihe">
            {dropTiles.map(([x, y]) => (
              <button key={`${x},${y}`} disabled={!may} onClick={() => execute({ typ: 'absetzen', id: e.id, x, y })}>
                Absetzen auf [{x}, {y}]
              </button>
            ))}
            {dropTiles.length === 0 && <span className="hinweis">Kein freies Nachbarfeld.</span>}
          </div>
        </div>
      )}

      {items.length > 0 && (
        <div className="aktion-gruppe">
          <h3>Gegenstände</h3>
          <ul className="liste klein">
            {items.map(({ id, i, g }) => {
              const rest = e.ladungen?.[id] ?? g!.ladungen
              const consumption = g!.art === 'verbrauch'
              return (
                <li key={`${id}${i}`} className="gegenstand">
                  <span title={g!.beschreibung}>
                    {g!.name}{' '}
                    <span className="hinweis">
                      ({rest}/{g!.ladungen})
                    </span>
                  </span>
                  {consumption && (
                    <span className="knopf-reihe">
                      <button disabled={!may} onClick={() => execute({ typ: 'gegenstand_benutzen', id: e.id, gegenstand: id })}>
                        Benutzen
                      </button>
                      {neighbours
                        .concat(
                          Object.values(gameState.einheiten).filter(
                            (u) => u.aktiv && u.amBoden && u.seite === e.seite && manhattan(u, e) === 1 && !neighbours.includes(u),
                          ),
                        )
                        .map((u) => (
                          <button key={u.id} disabled={!may} onClick={() => execute({ typ: 'gegenstand_benutzen', id: e.id, gegenstand: id, ziel: u.id })}>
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

      {objects.length > 0 && (
        <div className="aktion-gruppe">
          <h3>Interagieren</h3>
          <div className="knopf-reihe">
            {objects.map((o) => (
              <button
                key={`${o.feld}`}
                disabled={!may}
                onClick={() => execute({ typ: 'interagieren', id: e.id, x: o.feld[0], y: o.feld[1] })}
                title={o.verschlossen ? 'Verschlossen: Schlüssel, Dietrich oder „Schlösser öffnen“' : undefined}
              >
                {o.art === 'hebel' ? `${o.name} umlegen` : `${o.name} öffnen`}
                {o.verschlossen ? ' 🔒' : ''}
              </button>
            ))}
          </div>
        </div>
      )}

      {neighbours.length > 0 && (
        <div className="aktion-gruppe">
          <h3>Mit Nachbarn</h3>
          <div className="knopf-reihe">
            {!e.traegt &&
              neighbours
                .filter((u) => !u.traegt)
                .map((u) => (
                  <button key={`r${u.id}`} disabled={!may} onClick={() => execute({ typ: 'retten', id: e.id, ziel: u.id })}>
                    {u.name} {u.amBoden ? 'aufnehmen (retten)' : 'tragen'}
                  </button>
                ))}
          </div>
          {neighbours
            .filter((u) => !u.amBoden)
            .map((u) => (
              <Swap key={`t${u.id}`} stand={gameState} e={e} mit={u} darf={may} ausfuehren={execute} />
            ))}
        </div>
      )}

      {activeOnes.some((a) => a.automatisch) && (
        <div className="aktion-gruppe">
          <h3>Fähigkeiten</h3>
          {activeOnes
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
                  <button disabled={!may || !!a.gesperrt} onClick={() => execute({ typ: 'faehigkeit_einsetzen', id: e.id, faehigkeit: a.id })}>
                    Einsetzen
                  </button>
                ) : a.ziele.length === 0 ? (
                  <span className="hinweis">kein Ziel in Reichweite</span>
                ) : (
                  <div className="knopf-reihe">
                    {a.ziele.map((z) => (
                      <button
                        key={z.id}
                        disabled={!may || !!a.gesperrt}
                        onClick={() => execute({ typ: 'faehigkeit_einsetzen', id: e.id, faehigkeit: a.id, ziel: z.id })}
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
      {abilities.length > 0 && (
        <div className="aktion-gruppe">
          <h3>{activeOnes.some((a) => a.automatisch) ? 'Weitere Fähigkeiten' : 'Fähigkeiten'}</h3>
          <p className="hinweis">Wird angesagt und protokolliert; die Wirkung handhabt die SL.</p>
          {abilities.map((f) => (
            <AbilityButton key={f} stand={gameState} e={e} faehigkeit={f} darf={may} ausfuehren={execute} />
          ))}
        </div>
      )}
    </div>
  )
}

/** Tauschen ist frei: vor der Aktion, beliebig oft. */
function Swap({
  stand: gameState,
  e,
  mit: withValue,
  darf: may,
  ausfuehren: execute,
}: {
  stand: GameState
  e: UnitState
  mit: UnitState
  darf: boolean
  ausfuehren: (b: Command) => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const c = contentFor(gameState)
  if (!open)
    return (
      <button className="leise" disabled={!may} onClick={() => setOpen(true)}>
        Mit {withValue.name} tauschen …
      </button>
    )
  const a = inventoryOf(c, e)
  const b = inventoryOf(c, withValue)
  return (
    <div className="tausch">
      <div>
        <strong>{e.name}</strong>
        <ul className="liste klein">
          {a.map((id, i) => (
            <li key={`${id}${i}`} className="gegenstand">
              <span>{name(id)}</span>
              <button
                disabled={!may || b.length >= 5}
                onClick={() => execute({ typ: 'tauschen', id: e.id, mit: withValue.id, gib: i })}
                aria-label={`${name(id)} an ${withValue.name} geben`}
              >
                →
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <strong>{withValue.name}</strong>
        <ul className="liste klein">
          {b.map((id, i) => (
            <li key={`${id}${i}`} className="gegenstand">
              <button
                disabled={!may || a.length >= 5}
                onClick={() => execute({ typ: 'tauschen', id: e.id, mit: withValue.id, nimm: i })}
                aria-label={`${name(id)} von ${withValue.name} nehmen`}
              >
                ←
              </button>
              <span>{name(id)}</span>
            </li>
          ))}
        </ul>
      </div>
      <button className="leise" onClick={() => setOpen(false)}>
        Fertig
      </button>
    </div>
  )
}

function AbilityButton({
  stand: gameState,
  e,
  faehigkeit: ability,
  darf: may,
  ausfuehren: execute,
}: {
  stand: GameState
  e: UnitState
  faehigkeit: string
  darf: boolean
  ausfuehren: (b: Command) => Promise<void>
}) {
  const f = content.faehigkeiten.get(ability)
  const [target, setTarget] = useState('')
  const [used, setUsed] = useState(true)
  const targets = Object.values(gameState.einheiten).filter((u) => u.aktiv && u.id !== e.id)
  return (
    <div className="faehigkeit-knopf">
      <div>
        <strong>{f?.name ?? ability}</strong>
        <br />
        <span className="hinweis">{f?.beschreibung}</span>
      </div>
      <div className="zeile">
        <select value={target} onChange={(ev) => setTarget(ev.target.value)} aria-label={`Ziel für ${f?.name}`}>
          <option value="">ohne Ziel</option>
          {targets.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ({manhattan(u, e)} Felder)
            </option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={used} onChange={(ev) => setUsed(ev.target.checked)} /> Aktion
        </label>
        <button
          disabled={!may && used}
          onClick={() => execute({ typ: 'faehigkeit_einsetzen', id: e.id, faehigkeit: ability, ...(target ? { ziel: target } : {}), verbraucht: used })}
        >
          Einsetzen
        </button>
      </div>
    </div>
  )
}
