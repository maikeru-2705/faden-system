/** Side panel: selected unit, its actions and the forecast. */
import { useState } from 'react'
import { manhattan, type Forecast } from '@faden/rules'
import {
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
import { torporTooltip, STAT_EXPLANATION } from '../../lib/explanations.ts'
import { Symbol } from '../../components/Symbol.tsx'

interface Props {
  state: GameState
  unit: UnitState
  target: string | null
  setTarget: (id: string | null) => void
  controllable: boolean
  command: (b: Command) => Promise<string | null>
  message: (t: string | null) => void
  /** Open status screen (E-116). */
  details?: () => void
}

export function UnitPanel({
  state: gameState,
  unit: e,
  target: target,
  setTarget: setTarget,
  controllable: controllable,
  command: command,
  message: message,
  details,
}: Props) {
  const [art, setArt] = useState('')
  const c = contentFor(gameState)
  const weapon = content.weapons.get(e.weapon)
  const arts = artsOf(c, e)
    .map((k) => content.combatArts.get(k)!)
    .filter((k) => k.kind === weapon?.kind)
  const targetUnitOf = target ? gameState.units[target] : undefined
  const fc: Forecast | string | null =
    targetUnitOf && targetUnitOf.side !== e.side ? attackForecast(c, gameState, e.id, targetUnitOf.id, e.weapon, art || undefined) : null
  const may = controllable && canAct(e) && !e.hasActed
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
  const rouseTargets = allies.filter((u) => u.torpor > 0 && manhattan(e, u) === 1)

  return (
    <section className="panel" aria-label={`Einheit ${e.name}`}>
      <header className="panel-kopf">
        <h2 className={`einheit-name ${e.side}`}>{e.name}</h2>
        <span className="status">{shortStatus(e)}</span>
        {details && (
          <button className="leise klein" title="Werte, Zustände, Fähigkeiten, Techniken, Inventar (Taste R)" onClick={details}>
            <Symbol name="person" /> Status
          </button>
        )}
      </header>
      <dl className="werte-zeile">
        <div>
          <dt className="erklaert" title={STAT_EXPLANATION.hp}>
            HP
          </dt>
          <dd>
            {e.hp}/{e.maxHp}
          </dd>
        </div>
        <div>
          <dt className="erklaert" title={torporTooltip(e.torpor)}>
            Erstarrung
          </dt>
          <dd title={torporTooltip(e.torpor)}>{e.torpor}</dd>
        </div>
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
        <div className="aktionen">
          <label>
            Waffe
            <select value={e.weapon} onChange={(ev) => execute({ type: 'switch_weapon', id: e.id, weapon: ev.target.value })}>
              {weaponsOf(c, e).map((w) => (
                <option key={w} value={w}>
                  {weaponName(w)}
                  {weaponExtra(e, w)}
                </option>
              ))}
            </select>
          </label>
          {arts.length > 0 && !free && (
            <label>
              Kampfkunst
              <select value={art} onChange={(ev) => setArt(ev.target.value)}>
                <option value="">Normaler Angriff</option>
                {arts.map((k) => (
                  <option key={k.id} value={k.id} disabled={(e.durability[e.weapon] ?? 0) <= 0}>
                    {k.name} (−{k.uses} Hb)
                  </option>
                ))}
              </select>
            </label>
          )}

          {free && (
            <p className="hinweis">
              Erkundung: ein Feld anklicken zum Ziehen (unter der Maus blau = geht, rot gestrichelt = gesperrt). Gegenstände benutzen und tauschen geht auch
              hier.
            </p>
          )}
          {!free && !e.hasActed && canAct(e) && (
            <p className="hinweis">
              {e.hasMoved
                ? 'Bewegt. Jetzt eine Aktion wählen oder warten.'
                : 'Blaues Feld anklicken zum Bewegen, rot markierten Gegner anklicken zum Angreifen.'}
            </p>
          )}

          {fc && typeof fc === 'string' && <p className="warn">{fc}</p>}
          {fc && typeof fc !== 'string' && targetUnitOf && <ForecastBox fc={fc} a={e} d={targetUnitOf} art={art || null} />}
          {fc && typeof fc !== 'string' && targetUnitOf && (
            <div className="knopf-reihe">
              <button
                className="primaer"
                disabled={!may}
                onClick={() => execute({ type: 'attack', id: e.id, target: targetUnitOf.id, ...(art ? { art: art } : {}) }).then(() => setTarget(null))}
              >
                {art ? `${artName(art)} einsetzen` : 'Angreifen'}
              </button>
              <button className="leise" onClick={() => setTarget(null)}>
                Abbrechen
              </button>
            </div>
          )}

          {!free && (
            <div className="knopf-reihe">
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

export function ForecastBox({ fc, a, d, art: art }: { fc: Forecast; a: UnitState; d: UnitState; art: string | null }) {
  const line = (label: string, l: string, r: string) => (
    <div className="fc-zeile">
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
    <div className="vorhersage" aria-label="Vorhersage">
      <div className="fc-kopf">
        <span className="spieler-farbe">{a.name}</span>
        <span className="gegner-farbe">{d.name}</span>
      </div>
      {line('HP', String(a.hp), String(d.hp))}
      {line('Schaden', damage(fc.attacker), df ? damage(df) : '–')}
      {line('Treffer', hits(fc.attacker), df ? hits(df) : '–')}
      {line('Krit', `${fc.attacker.crit} %`, df ? `${df.crit} %` : '–')}
      {[...new Set([...(fc.attacker.status ?? []), ...(df?.status ?? [])].map((z) => hitStatus(z)))].map((name) => {
        const l = fc.attacker.status?.find((z) => hitStatus(z) === name)
        const r = df?.status?.find((z) => hitStatus(z) === name)
        return (
          <div key={name} className="fc-zustand">
            {line(name, l ? `${l.chance} %` : '–', r ? `${r.chance} %` : '–')}
          </div>
        )
      })}
      <p className="fc-fuss">
        {art ? `${artName(art)} · ` : ''}
        {fc.attacker.artProc ? `Auslöser ${fc.attacker.artProc.chance} %: Angriff +${fc.attacker.artProc.atk} · ` : ''}
        {fc.attacker.effectiveness > 1 ? 'effektiv · ' : ''}
        {!df ? 'kein Gegenangriff · ' : ''}(+) = setzt nach
      </p>
    </div>
  )
}
