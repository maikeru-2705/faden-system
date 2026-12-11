/**
 * Weitere Aktionen der gewählten Einheit (2c-3a): Gegenstände, Tauschen, Retten/Absetzen, Interagieren,
 * Fähigkeiten mit Typ „Aktion“. Erscheint im Einheiten-Reiter unter Angriff/Heilen/Warten.
 */
import { useState } from 'react'
import { manhattan } from '@faden/rules'
import { actionAbilities, activeAbilities, freeTilesNear, inventoryOf, type Command, type UnitState, type GameState } from '@faden/game'
import { content, contentFor } from './inhalt.ts'

interface Props {
  state: GameState
  e: UnitState
  may: boolean
  execute: (b: Command) => Promise<void>
}

const name = (id: string) => content.items.get(id)?.name ?? content.weapons.get(id)?.name ?? id

export function ActionsPanel({ state: gameState, e, may: may, execute: execute }: Props) {
  const c = contentFor(gameState)
  const inv = inventoryOf(c, e)
  const neighbours = Object.values(gameState.units).filter((u) => u.active && u.side === e.side && u.id !== e.id && manhattan(u, e) === 1)
  const items = inv.map((id, i) => ({ id, i, g: c.items.get(id) })).filter((x) => x.g)
  const map = gameState.map ? c.maps.get(gameState.map) : undefined
  const objects = (map?.objects ?? []).filter(
    (o) =>
      ['door', 'chest', 'lever'].includes(o.kind) &&
      manhattan(e, { x: o.tile[0], y: o.tile[1] }) <= 1 &&
      !gameState.opened.includes(`${o.tile[0]},${o.tile[1]}`) &&
      (o.kind !== 'door' || o.closed),
  )
  const activeOnes = activeAbilities(c, gameState, e.id)
  const abilities = actionAbilities(c, gameState, e.id).filter((f) => !activeOnes.some((a) => a.id === f && a.automatic))
  const carried = e.carries ? gameState.units[e.carries] : undefined
  const dropTiles = carried ? freeTilesNear(c, gameState, carried, e.x, e.y, 1) : []

  return (
    <div className="aktionen-weitere">
      {carried && (
        <div className="aktion-gruppe">
          <h3>Trägt {carried.name}</h3>
          <p className="hinweis">Halbe Spd und Dex, solange getragen wird. Absetzen ist eine Aktion.</p>
          <div className="knopf-reihe">
            {dropTiles.map(([x, y]) => (
              <button key={`${x},${y}`} disabled={!may} onClick={() => execute({ type: 'drop', id: e.id, x, y })}>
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
              const rest = e.charges?.[id] ?? g!.charges
              const consumption = g!.kind === 'consumable'
              return (
                <li key={`${id}${i}`} className="item">
                  <span title={g!.description}>
                    {g!.name}{' '}
                    <span className="hinweis">
                      ({rest}/{g!.charges})
                    </span>
                  </span>
                  {consumption && (
                    <span className="knopf-reihe">
                      <button disabled={!may} onClick={() => execute({ type: 'use_item', id: e.id, item: id })}>
                        Benutzen
                      </button>
                      {neighbours
                        .concat(
                          Object.values(gameState.units).filter(
                            (u) => u.active && u.downed && u.side === e.side && manhattan(u, e) === 1 && !neighbours.includes(u),
                          ),
                        )
                        .map((u) => (
                          <button key={u.id} disabled={!may} onClick={() => execute({ type: 'use_item', id: e.id, item: id, target: u.id })}>
                            → {u.name}
                            {u.downed ? ' (am Boden)' : ''}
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
                key={`${o.tile}`}
                disabled={!may}
                onClick={() => execute({ type: 'interact', id: e.id, x: o.tile[0], y: o.tile[1] })}
                title={o.locked ? 'Verschlossen: Schlüssel, Dietrich oder „Schlösser öffnen“' : undefined}
              >
                {o.kind === 'lever' ? `${o.name} umlegen` : `${o.name} öffnen`}
                {o.locked ? ' 🔒' : ''}
              </button>
            ))}
          </div>
        </div>
      )}

      {neighbours.length > 0 && (
        <div className="aktion-gruppe">
          <h3>Mit Nachbarn</h3>
          <div className="knopf-reihe">
            {!e.carries &&
              neighbours
                .filter((u) => !u.carries)
                .map((u) => (
                  <button key={`r${u.id}`} disabled={!may} onClick={() => execute({ type: 'rescue', id: e.id, target: u.id })}>
                    {u.name} {u.downed ? 'aufnehmen (retten)' : 'tragen'}
                  </button>
                ))}
          </div>
          {neighbours
            .filter((u) => !u.downed)
            .map((u) => (
              <Swap key={`t${u.id}`} state={gameState} e={e} withValue={u} may={may} execute={execute} />
            ))}
        </div>
      )}

      {activeOnes.some((a) => a.automatic) && (
        <div className="aktion-gruppe">
          <h3>Fähigkeiten</h3>
          {activeOnes
            .filter((a) => a.automatic)
            .map((a) => (
              <div key={a.id} className="faehigkeit-knopf">
                <div>
                  <strong>{a.name}</strong>
                  {a.locked && <span className="abzeichen">{a.locked}</span>}
                  <br />
                  <span className="hinweis">{content.abilities.get(a.id)?.description}</span>
                </div>
                {a.targets === 'self' ? (
                  <button disabled={!may || !!a.locked} onClick={() => execute({ type: 'use_ability', id: e.id, ability: a.id })}>
                    Einsetzen
                  </button>
                ) : a.targets.length === 0 ? (
                  <span className="hinweis">kein Ziel in Reichweite</span>
                ) : (
                  <div className="knopf-reihe">
                    {a.targets.map((z) => (
                      <button key={z.id} disabled={!may || !!a.locked} onClick={() => execute({ type: 'use_ability', id: e.id, ability: a.id, target: z.id })}>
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
          <h3>{activeOnes.some((a) => a.automatic) ? 'Weitere Fähigkeiten' : 'Fähigkeiten'}</h3>
          <p className="hinweis">Wird angesagt und protokolliert; die Wirkung handhabt die SL.</p>
          {abilities.map((f) => (
            <AbilityButton key={f} state={gameState} e={e} ability={f} may={may} execute={execute} />
          ))}
        </div>
      )}
    </div>
  )
}

/** Tauschen ist frei: vor der Aktion, beliebig oft. */
function Swap({
  state: gameState,
  e,
  withValue: withValue,
  may: may,
  execute: execute,
}: {
  state: GameState
  e: UnitState
  withValue: UnitState
  may: boolean
  execute: (b: Command) => Promise<void>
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
            <li key={`${id}${i}`} className="item">
              <span>{name(id)}</span>
              <button
                disabled={!may || b.length >= 5}
                onClick={() => execute({ type: 'swap', id: e.id, withValue: withValue.id, give: i })}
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
            <li key={`${id}${i}`} className="item">
              <button
                disabled={!may || a.length >= 5}
                onClick={() => execute({ type: 'swap', id: e.id, withValue: withValue.id, take: i })}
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
  state: gameState,
  e,
  ability: ability,
  may: may,
  execute: execute,
}: {
  state: GameState
  e: UnitState
  ability: string
  may: boolean
  execute: (b: Command) => Promise<void>
}) {
  const f = content.abilities.get(ability)
  const [target, setTarget] = useState('')
  const [used, setUsed] = useState(true)
  const targets = Object.values(gameState.units).filter((u) => u.active && u.id !== e.id)
  return (
    <div className="faehigkeit-knopf">
      <div>
        <strong>{f?.name ?? ability}</strong>
        <br />
        <span className="hinweis">{f?.description}</span>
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
          onClick={() => execute({ type: 'use_ability', id: e.id, ability: ability, ...(target ? { target: target } : {}), used: used })}
        >
          Einsetzen
        </button>
      </div>
    </div>
  )
}
