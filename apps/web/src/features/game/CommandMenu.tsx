/**
 * Command menu next to the unit (E-90): after dragging (or on clicking the
 * unit again) the possible commands appear. "Angreifen" highlights the targets; with a target the forecast slides in.
 */
import { useCommand, useNotify } from '../../lib/gameContext.tsx'
import { Select } from '../../components/Select.tsx'
import { useEffect, useState } from 'react'
import { manhattan } from '@faden/rules'
import {
  canBeRoused,
  countersText,
  activeAbilities,
  attackForecast,
  freeTilesNear,
  healTargetsOf,
  inventoryOf,
  artsOf,
  pluginActionTargets,
  possibleSupports,
  range,
  SUPPORT_NAMES,
  SUPPORT_TEXTS,
  weaponsOf,
  type Command,
  type UnitState,
  type GameState,
} from '@faden/game'
import { content, contentFor, artName, pluginActions, weaponName, weaponExtra } from '../../lib/content.ts'
import { ForecastBox } from './UnitPanel.tsx'
import { Icon, type IconName } from '../../components/Icon.tsx'
import { sfx } from '../audio/sfx.ts'

export type MenuMode = 'menu' | 'support' | 'attack' | 'heal' | 'item' | 'open' | 'carry' | 'drop' | 'rouse' | `ability:${string}` | `plugin:${string}`

interface Props {
  state: GameState
  e: UnitState
  mode: MenuMode
  setMode: (m: MenuMode) => void
  target: string | null
  setTarget: (id: string | null) => void
  close: () => void
  /** Open the side panel with all actions (trade, abilities …). */
  more: () => void
  /** Open the unit status screen (E-116). */
  details?: () => void
  /** Show gambit tiles on the map (null = none). */
  setPreview?: (tiles: string[] | null) => void
}

/** Enemies the unit reaches from the current tile with any weapon. */
export function attackable(gameState: GameState, e: UnitState): UnitState[] {
  const c = contentFor(gameState)
  const weapons = weaponsOf(c, e).filter((w) => content.weapons.get(w)?.kind !== 'staff')
  return Object.values(gameState.units).filter((u) => {
    if (!u.active || u.side === e.side || (u.downed && e.side === 'enemy')) return false
    if (u.everywhere) return weapons.length > 0 // Omnis (E-124): from any tile
    const d = manhattan(e, u)
    return weapons.some((w) => {
      const [min, max] = range(c, gameState, e.id, w)
      return d >= min && d <= max
    })
  })
}

export function CommandMenu({ state: gameState, e, mode, setMode, target, setTarget, close, more, details, setPreview }: Props) {
  const command = useCommand()
  const message = useNotify()
  const c = contentFor(gameState)
  const [weapon, setWeapon] = useState(e.weapon)
  const [art, setArt] = useState('')
  const [option, setOption] = useState<string | null>(null)
  useEffect(() => {
    setOption(null)
    setPreview?.(null)
  }, [mode, setPreview])
  useEffect(() => () => setPreview?.(null), [setPreview])
  useEffect(() => setWeapon(e.weapon), [e.weapon, e.id])
  useEffect(() => sfx('menu'), [e.id])
  useEffect(() => {
    if (mode !== 'menu') sfx('select')
  }, [mode])
  useEffect(() => {
    if (target) sfx('select')
  }, [target])

  const execute = async (b: Command) => {
    const f = await command(b)
    message(f)
    if (!f) close()
  }

  // What is possible from here?
  const targets = attackable(gameState, e)
  const usable = pluginActions.filter((p) => !p.side || p.side === e.side)
  const allies = Object.values(gameState.units).filter((u) => u.active && u.side === e.side && u.id !== e.id)
  // Heal (staff): always appears when the unit carries a staff; without a target greyed out with a reason
  const heal = healTargetsOf(c, gameState, e.id)
  const healTargets = heal.targets.map(({ staff, target: u }) => ({ staff, u }))
  const neighbours = allies.filter((u) => manhattan(e, u) === 1)
  const items = inventoryOf(c, e).filter((id) => c.items.get(id)?.kind === 'consumable')
  const map = gameState.map ? c.maps.get(gameState.map) : undefined
  const objects = (map?.objects ?? []).filter(
    (o) =>
      ['door', 'chest', 'lever'].includes(o.kind) &&
      manhattan(e, { x: o.tile[0], y: o.tile[1] }) <= 1 &&
      !gameState.opened.includes(`${o.tile[0]},${o.tile[1]}`) &&
      (o.kind !== 'door' || o.closed),
  )
  const carried = e.carries ? gameState.units[e.carries] : undefined
  const awake = neighbours.filter((u) => canBeRoused(c, u))
  // Shove, rearrange, swap places, pull back (E-110)
  const helpers = possibleSupports(c, gameState, e)
  // Take back the turn (E-109) with "B"
  const undoTurn = e.hasMoved && !!e.before
  // Active abilities with an effect (E-98); without a target in range they do not appear
  const able = activeAbilities(c, gameState, e.id).filter((a) => a.automatic && (a.targets === 'self' || a.targets.length > 0 || a.locked))

  const entry = (name: IconName, text: string, onClick: () => void, off = false, trackTitle?: string) => (
    <button key={text} className="command" onClick={onClick} disabled={off} title={trackTitle}>
      <Icon name={name} />
      <span>{text}</span>
    </button>
  )
  const back = (
    <button className="quiet command-back" onClick={() => (sfx('back'), setTarget(null), setMode('menu'))}>
      <Icon name="left" /> Zurück
    </button>
  )

  if (mode === 'attack') {
    const targetUnit = target ? gameState.units[target] : undefined
    if (!targetUnit)
      return (
        <div className="command-menu" role="menu" aria-label="Ziel wählen">
          <p className="command-title">Ziel wählen</p>
          <p className="hint">Rot umrandete Gegner anklicken.</p>
          {targets.map((u) => entry('attack', u.name, () => setTarget(u.id)))}
          {back}
        </div>
      )
    const arts = artsOf(c, e)
      .map((k) => content.combatArts.get(k)!)
      .filter((k) => k.kind === content.weapons.get(weapon)?.kind)
    const fc = attackForecast(c, gameState, e.id, targetUnit.id, weapon, art || undefined)
    const weapons = weaponsOf(c, e).filter((w) => content.weapons.get(w)?.kind !== 'staff')
    return (
      <div className="command-menu forecast-window" role="dialog" aria-label={`Vorhersage gegen ${targetUnit.name}`}>
        <div className="line-row">
          <Select value={weapon} onChange={(ev) => (setWeapon(ev.target.value), setArt(''))} aria-label="Waffe">
            {weapons.map((w) => (
              <option key={w} value={w}>
                {weaponName(w)}
                {weaponExtra(e, w)}
              </option>
            ))}
          </Select>
          {arts.length > 0 && (
            <Select value={art} onChange={(ev) => setArt(ev.target.value)} aria-label="Kampftechnik">
              <option value="">Normaler Angriff</option>
              {arts.map((k) => (
                <option key={k.id} value={k.id} disabled={(e.durability[weapon] ?? 0) <= 0}>
                  {k.name} (−{k.uses} Hb)
                </option>
              ))}
            </Select>
          )}
        </div>
        {typeof fc === 'string' ? <p className="warn">{fc}</p> : <ForecastBox fc={fc} a={e} d={targetUnit} art={art || null} />}
        {targetUnit.barrier && (
          <p className="hint">
            {targetUnit.barrier.sealed
              ? 'Die Kreise sind versiegelt: Dieser Angriff bewirkt nichts.'
              : `Kreise statt HP: Der Schaden trifft den äußeren Kreis (${targetUnit.barrier.points}/${targetUnit.barrier.max}); ${targetUnit.barrier.circles} Kreise übrig.`}
          </p>
        )}
        <div className="button-row">
          <button
            className="primary"
            disabled={typeof fc === 'string'}
            onClick={async () => {
              if (weapon !== e.weapon) {
                const f = await command({ type: 'switch_weapon', id: e.id, weapon })
                if (f) return message(f)
              }
              await execute({ type: 'attack', id: e.id, target: targetUnit.id, weapon, ...(art ? { art } : {}) })
              setTarget(null)
            }}
          >
            <Icon name="attack" /> {art ? `${artName(art)} einsetzen` : 'Angreifen'}
          </button>
          {back}
        </div>
      </div>
    )
  }

  if (mode.startsWith('plugin:')) {
    const p = usable.find((x) => `plugin:${x.plugin}:${x.id}` === mode)
    return (
      <div className="command-menu" role="menu" aria-label={p?.name}>
        <p className="command-title">{p?.name}</p>
        {p?.description && <p className="hint">{p.description}</p>}
        {p &&
          pluginActionTargets(gameState, e, p).map((u) => (
            <button key={u.id} className="command" onClick={() => execute({ type: 'plugin_action', id: e.id, plugin: p.plugin, action: p.id, target: u.id })}>
              <Icon name="arrow" />
              <span>{u.name}</span>
            </button>
          ))}
        {back}
      </div>
    )
  }

  if (mode.startsWith('ability:')) {
    const a = able.find((x) => x.id === mode.slice('ability:'.length))
    const targets = a && a.targets !== 'self' ? a.targets : []
    const selected = targets.find((z) => z.id === option)
    // Gambit: first choose direction/target (tiles light up), then confirm the forecast per target (E-96)
    if (selected?.tiles)
      return (
        <div className="command-menu forecast-window" role="dialog" aria-label={`${a!.name}: Vorhersage`}>
          <p className="command-title">
            {a!.name} · {selected.text}
          </p>
          {selected.preview?.length ? (
            <table className="gambit-table">
              <thead>
                <tr>
                  <th>Ziel</th>
                  <th>Treffer</th>
                  <th>Schaden</th>
                  <th>Zustand</th>
                </tr>
              </thead>
              <tbody>
                {selected.preview.map((v) => (
                  <tr key={v.id}>
                    <td>{v.name}</td>
                    <td>{v.hit} %</td>
                    <td>{v.damage ?? '–'}</td>
                    <td>{v.status ?? '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="hint">Trifft niemanden sofort.</p>
          )}
          <p className="hint">Kein Gegenangriff.</p>
          <div className="button-row">
            <button className="primary" onClick={() => execute({ type: 'use_ability', id: e.id, ability: a!.id, target: selected.id })}>
              <Icon name="attack" /> Ausführen
            </button>
            <button className="quiet command-back" onClick={() => (setOption(null), setPreview?.(null))}>
              <Icon name="left" /> Zurück
            </button>
          </div>
        </div>
      )
    return (
      <div className="command-menu" role="menu" aria-label={a?.name}>
        <p className="command-title">{a?.name}</p>
        {targets.map((z) => (
          <button
            key={z.id}
            className="command"
            onMouseEnter={() => z.tiles && setPreview?.(z.tiles)}
            onFocus={() => z.tiles && setPreview?.(z.tiles)}
            onMouseLeave={() => z.tiles && !option && setPreview?.(null)}
            onClick={() => (z.tiles ? (setOption(z.id), setPreview?.(z.tiles)) : execute({ type: 'use_ability', id: e.id, ability: a!.id, target: z.id }))}
          >
            <Icon name="arrow" />
            <span>{z.text}</span>
          </button>
        ))}
        {back}
      </div>
    )
  }

  if (mode === 'support')
    return (
      <div className="command-menu" role="menu" aria-label="Unterstützen">
        <p className="command-title">Unterstützen</p>
        {helpers.map((h) => (
          <button
            key={h.kind + h.target.id}
            className="command"
            title={SUPPORT_TEXTS[h.kind]}
            onMouseEnter={() => setPreview?.(h.tiles.map((f) => `${f.x},${f.y}`))}
            onFocus={() => setPreview?.(h.tiles.map((f) => `${f.x},${f.y}`))}
            onMouseLeave={() => setPreview?.(null)}
            onClick={() => execute({ type: 'support', id: e.id, target: h.target.id, kind: h.kind })}
          >
            <Icon name="arrow" />
            <span>
              {SUPPORT_NAMES[h.kind]} · {h.target.name}
            </span>
          </button>
        ))}
        {back}
      </div>
    )

  if (mode !== 'menu') {
    const list: Array<{ key: string; text: string; b: Command }> =
      mode === 'heal'
        ? healTargets.map(({ staff, u }) => ({
            key: staff + u.id,
            text: `${u.name} (${u.hp}/${u.maxHp}${u.downed ? ', am Boden' : ''}) · ${weaponName(staff)}${weaponExtra(e, staff)}`,
            b: { type: 'heal', id: e.id, target: u.id, staff },
          }))
        : mode === 'item'
          ? items.flatMap((id) => {
              const g = c.items.get(id)!
              const rest = e.charges?.[id] ?? g.charges
              return [
                { key: id, text: `${g.name} (${rest}) für ${e.name}`, b: { type: 'use_item', id: e.id, item: id } as Command },
                ...neighbours.map((u) => ({
                  key: id + u.id,
                  text: `${g.name} → ${u.name}${u.downed ? ' (am Boden)' : ''}`,
                  b: { type: 'use_item', id: e.id, item: id, target: u.id } as Command,
                })),
              ]
            })
          : mode === 'open'
            ? objects.map((o) => ({
                key: `${o.tile}`,
                text: `${o.name}${o.locked ? ' (verschlossen)' : ''}`,
                b: { type: 'interact', id: e.id, x: o.tile[0], y: o.tile[1] },
              }))
            : mode === 'carry'
              ? neighbours
                  .filter((u) => !u.carries)
                  .map((u) => ({ key: u.id, text: `${u.name}${u.downed ? ' (am Boden)' : ''}`, b: { type: 'rescue', id: e.id, target: u.id } }))
              : mode === 'drop' && carried
                ? freeTilesNear(c, gameState, carried, e.x, e.y, 1).map(([x, y]) => ({
                    key: `${x},${y}`,
                    text: `Feld [${x}, ${y}]`,
                    b: { type: 'drop', id: e.id, x, y },
                  }))
                : awake.map((u) => ({ key: u.id, text: `${u.name} (${countersText(c, u)})`, b: { type: 'rouse', id: e.id, target: u.id } }))
    return (
      <div className="command-menu" role="menu">
        {list.map((x) => (
          <button key={x.key} className="command" onClick={() => execute(x.b)}>
            <Icon name="arrow" />
            <span>{x.text}</span>
          </button>
        ))}
        {back}
      </div>
    )
  }

  return (
    <div className="command-menu" role="menu" aria-label={`Befehle für ${e.name}`}>
      <p className="command-title">{e.name}</p>
      {targets.length > 0 && entry('attack', 'Angreifen', () => setMode('attack'))}
      {heal.hasStaff &&
        entry('heal', healTargets.length ? 'Heilen' : 'Heilen (niemand in Reichweite)', () => setMode('heal'), !healTargets.length, heal.reason ?? undefined)}
      {heal.hasStaff && !healTargets.length && heal.reason && <p className="command-reason">{heal.reason}</p>}
      {items.length > 0 && entry('bag', 'Gegenstand', () => setMode('item'))}
      {objects.length > 0 && entry('door', 'Öffnen', () => setMode('open'))}
      {awake.length > 0 && entry('check', 'Wachrütteln', () => setMode('rouse'))}
      {carried ? entry('carry', 'Absetzen', () => setMode('drop')) : neighbours.some((u) => !u.carries) && entry('carry', 'Tragen', () => setMode('carry'))}
      {helpers.length > 0 && entry('swap', 'Unterstützen', () => setMode('support'))}
      {able.map((a) =>
        entry(
          'star',
          a.locked ? `${a.name} (${a.locked})` : a.name,
          () => (a.targets === 'self' ? execute({ type: 'use_ability', id: e.id, ability: a.id }) : setMode(`ability:${a.id}`)),
          !!a.locked,
        ),
      )}
      {usable.map((p) => {
        const aimed = p.targets !== 'self'
        const none = aimed && !pluginActionTargets(gameState, e, p).length
        return entry(
          'star',
          none ? `${p.name} (niemand in Reichweite)` : p.name,
          () => (aimed ? setMode(`plugin:${p.plugin}:${p.id}`) : execute({ type: 'plugin_action', id: e.id, plugin: p.plugin, action: p.id })),
          none,
          p.description || undefined,
        )
      })}
      {details && entry('person', 'Status', details)}
      {entry('log', 'Mehr …', more)}
      {entry('wait', 'Warten', () => execute({ type: 'wait', id: e.id }))}
      {undoTurn ? (
        <button
          className="quiet command-back"
          title="Zug zurücknehmen (Esc)"
          onClick={async () => {
            sfx('back')
            const f = await command({ type: 'undo_turn', id: e.id })
            message(f)
            if (!f) close()
          }}
        >
          <Icon name="left" /> Zug zurück
        </button>
      ) : (
        <button className="quiet command-back" onClick={close}>
          <Icon name="close" /> Schließen
        </button>
      )}
    </div>
  )
}
