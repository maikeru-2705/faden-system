/** Side panel: selected unit, its actions and the forecast. */
import { useCommand, useNotify } from '../../lib/gameContext.tsx'
import { Select } from '../../components/Select.tsx'
import { useState } from 'react'
import { manhattan, type Forecast } from '@faden/rules'
import {
  canBeRoused,
  counterOf,
  attackForecast,
  exploredFree,
  isPredictable,
  canAct,
  artsOf,
  healTargetsOf,
  weaponsOf,
  type Command,
  type UnitState,
  type GameState,
} from '@faden/game'
import { content, contentFor, artName, shortStatus, weaponName, weaponExtra, hitStatus } from '../../lib/content.ts'
import { ActionsPanel } from './ActionsPanel.tsx'
import { counterTooltip, STAT_EXPLANATION } from '../../lib/explanations.ts'
import { Icon } from '../../components/Icon.tsx'

interface Props {
  state: GameState
  unit: UnitState
  target: string | null
  setTarget: (id: string | null) => void
  controllable: boolean
  /** Open status screen (E-116). */
  details?: () => void
}

export function UnitPanel({ state: gameState, unit: e, target, setTarget, controllable, details }: Props) {
  const command = useCommand()
  const message = useNotify()
  const [art, setArt] = useState('')
  const c = contentFor(gameState)
  const weapon = content.weapons.get(e.weapon)
  const arts = artsOf(c, e)
    .map((k) => content.combatArts.get(k)!)
    .filter((k) => k.kind === weapon?.kind)
  const targetUnitOf = target ? gameState.units[target] : undefined
  const fc: Forecast | string | null =
    targetUnitOf && targetUnitOf.side !== e.side ? attackForecast(c, gameState, e.id, targetUnitOf.id, e.weapon, art || undefined) : null
  const may = controllable && canAct(c, e) && !e.hasActed
  // Exploration (E-132): no combat commands
  const free = exploredFree(gameState)

  const execute = async (b: Command) => {
    const f = await command(b)
    message(f)
    if (!f) setArt('')
  }

  // Heal and wake up: possible targets
  const allies = Object.values(gameState.units).filter((u) => u.active && u.side === e.side && u.id !== e.id)
  const heal = healTargetsOf(c, gameState, e.id)
  const healTargets = heal.targets
  const rouseTargets = allies.filter((u) => canBeRoused(c, u) && manhattan(e, u) === 1)

  return (
    <section className="panel" aria-label={`Einheit ${e.name}`}>
      <header className="panel-header">
        <h2 className={`unit-name ${e.side}`}>{e.name}</h2>
        <span className="status">{shortStatus(e)}</span>
        {details && (
          <button className="quiet small" title="Werte, Zustände, Fähigkeiten, Techniken, Inventar (Taste R)" onClick={details}>
            <Icon name="person" /> Status
          </button>
        )}
      </header>
      <dl className="stats-line-row">
        <div>
          <dt className="explained" title={STAT_EXPLANATION.hp}>
            HP
          </dt>
          <dd>
            {e.hp}/{e.maxHp}
          </dd>
        </div>
        {[...c.counters.values()].map((def) => (
          <div key={def.id}>
            <dt className="explained" title={counterTooltip(def, counterOf(e, def.id))}>
              {def.name}
            </dt>
            <dd title={counterTooltip(def, counterOf(e, def.id))}>{counterOf(e, def.id)}</dd>
          </div>
        ))}
        <div>
          <dt>Waffe</dt>
          <dd>{weaponName(e.weapon)}</dd>
        </div>
        {isPredictable(e) && (
          <div>
            <dt>Achtung</dt>
            <dd className="warn">vorhersehbar</dd>
          </div>
        )}
      </dl>

      {controllable && (
        <div className="actions">
          <label>
            Waffe
            <Select value={e.weapon} onChange={(ev) => execute({ type: 'switch_weapon', id: e.id, weapon: ev.target.value })}>
              {weaponsOf(c, e).map((w) => (
                <option key={w} value={w}>
                  {weaponName(w)}
                  {weaponExtra(e, w)}
                </option>
              ))}
            </Select>
          </label>
          {arts.length > 0 && !free && (
            <label>
              Kampfkunst
              <Select value={art} onChange={(ev) => setArt(ev.target.value)}>
                <option value="">Normaler Angriff</option>
                {arts.map((k) => (
                  <option key={k.id} value={k.id} disabled={(e.durability[e.weapon] ?? 0) <= 0}>
                    {k.name} (−{k.uses} Hb)
                  </option>
                ))}
              </Select>
            </label>
          )}

          {free && (
            <p className="hint">
              Erkundung: ein Feld anklicken zum Ziehen (unter der Maus blau = geht, rot gestrichelt = gesperrt). Gegenstände benutzen und tauschen geht auch
              hier.
            </p>
          )}
          {!free && !e.hasActed && canAct(c, e) && (
            <p className="hint">
              {e.hasMoved
                ? 'Bewegt. Jetzt eine Aktion wählen oder warten.'
                : 'Blaues Feld anklicken zum Bewegen, rot markierten Gegner anklicken zum Angreifen.'}
            </p>
          )}

          {fc && typeof fc === 'string' && <p className="warn">{fc}</p>}
          {fc && typeof fc !== 'string' && targetUnitOf && <ForecastBox fc={fc} a={e} d={targetUnitOf} art={art || null} />}
          {fc && typeof fc !== 'string' && targetUnitOf && (
            <div className="button-row">
              <button
                className="primary"
                disabled={!may}
                onClick={() => execute({ type: 'attack', id: e.id, target: targetUnitOf.id, ...(art ? { art } : {}) }).then(() => setTarget(null))}
              >
                {art ? `${artName(art)} einsetzen` : 'Angreifen'}
              </button>
              <button className="quiet" onClick={() => setTarget(null)}>
                Abbrechen
              </button>
            </div>
          )}

          {!free && (
            <div className="button-row">
              {healTargets.map((h) => (
                <button
                  key={`${h.staff}${h.target.id}`}
                  disabled={!may}
                  onClick={() => execute({ type: 'heal', id: e.id, target: h.target.id, staff: h.staff })}
                >
                  {weaponName(h.staff)}: {h.target.name} heilen
                </button>
              ))}
              {rouseTargets.map((u) => (
                <button key={`w${u.id}`} disabled={!may} onClick={() => execute({ type: 'rouse', id: e.id, target: u.id })}>
                  {u.name} wachrütteln
                </button>
              ))}
              <button disabled={!may} onClick={() => execute({ type: 'wait', id: e.id })}>
                Warten
              </button>
            </div>
          )}
          <ActionsPanel state={gameState} e={e} may={may} execute={execute} />
        </div>
      )}
    </section>
  )
}

export function ForecastBox({ fc, a, d, art }: { fc: Forecast; a: UnitState; d: UnitState; art: string | null }) {
  const line = (label: string, l: string, r: string) => (
    <div className="fc-line-row">
      <span className="fc-l">{l}</span>
      <span className="fc-label">{label}</span>
      <span className="fc-r">{r}</span>
    </div>
  )
  const df = fc.defender
  // The technique bonus only applies to the first strike – the follow-up shows its own value
  const damage = (s: typeof fc.attacker) =>
    `${s.damage}${s.strikes > 1 ? ` ×${s.strikes}` : ''}${s.attacks === 2 ? (s.sequence && s.sequence.damage !== s.damage ? ` (+${s.sequence.damage})` : ' (+)') : ''}`
  const hits = (s: typeof fc.attacker) => `${s.hit} %${s.attacks === 2 && s.sequence && s.sequence.hit !== s.hit ? ` / ${s.sequence.hit} %` : ''}`
  return (
    <div className="forecast" aria-label="Vorhersage">
      <div className="fc-header">
        <span className="player-color">{a.name}</span>
        <span className="enemy-color">{d.name}</span>
      </div>
      {line('HP', String(a.hp), String(d.hp))}
      {line('Schaden', damage(fc.attacker), df ? damage(df) : '–')}
      {line('Treffer', hits(fc.attacker), df ? hits(df) : '–')}
      {line('Krit', `${fc.attacker.crit} %`, df ? `${df.crit} %` : '–')}
      {[...new Set([...(fc.attacker.status ?? []), ...(df?.status ?? [])].map((z) => hitStatus(z)))].map((name) => {
        const l = fc.attacker.status?.find((z) => hitStatus(z) === name)
        const r = df?.status?.find((z) => hitStatus(z) === name)
        return (
          <div key={name} className="fc-state">
            {line(name, l ? `${l.chance} %` : '–', r ? `${r.chance} %` : '–')}
          </div>
        )
      })}
      <p className="fc-footer">
        {art ? `${artName(art)} · ` : ''}
        {fc.attacker.artProc ? `Auslöser ${fc.attacker.artProc.chance} %: Angriff +${fc.attacker.artProc.atk} · ` : ''}
        {fc.attacker.effectiveness > 1 ? 'effektiv · ' : ''}
        {!df ? 'kein Gegenangriff · ' : ''}(+) = setzt nach
      </p>
    </div>
  )
}
