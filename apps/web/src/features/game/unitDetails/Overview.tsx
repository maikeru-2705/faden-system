/** Overview page of the unit details: stats, combat values, equipment, abilities and statuses. */
import { type Content, type CharClass, classCap, personalLine, WEAPON_TYPE_LABEL } from '@faden/content'
import { type GameState, type UnitState, movOfUnit, inventoryOf } from '@faden/game'
import { type CombatUnit, attackPower, attackSpeed, hitRate, avoid, critRate, critAvoid, protection, build, STAT_KEYS } from '@faden/rules'
import { Icon } from '../../../components/Icon.tsx'
import { STAT_EXPLANATION, explanation } from '../../../lib/explanations.ts'
import { STAT_LABEL } from '../../characters/sheetData.ts'
import { effectList, abilitiesOf, classAndLevel, vz } from './model.ts'
import { weaponRow, ranksOfUnit, movementRanksOfUnit, abilityRow, effectRow } from './rows.tsx'
import { Help } from '../../../components/Help.tsx'

// ── Page 1: Overview ───────────────────────────────────────────────────────
export function Overview({
  c,
  state: gameState,
  e,
  now,
  base,
  classId,
}: {
  c: Content
  state: GameState
  e: UnitState
  now: CombatUnit
  base: CombatUnit
  classId: CharClass | undefined
}) {
  const mov = movOfUnit(c, e, gameState)
  const movBase = movOfUnit(c, e)
  const weapon = c.weapons.get(e.weapon)
  const combat: Array<[string, number, number]> = [
    ['Angriff', attackPower(now), attackPower(base)],
    ['AT', attackSpeed(now), attackSpeed(base)],
    ['Treffer', hitRate(now), hitRate(base)],
    ['Ausweichen', avoid(now), avoid(base)],
    ['Krit', critRate(now), critRate(base)],
    ['Krit-Ausw.', critAvoid(now), critAvoid(base)],
    ['Schutz', protection(now, 'physical'), protection(base, 'physical')],
    ['Abwehr', protection(now, 'magical'), protection(base, 'magical')],
    ['Bld', build(now), build(base)],
    ['Mov', mov, movBase],
  ]
  const stats = STAT_KEYS.map((s) => ({
    s,
    value: s === 'hp' ? e.maxHp : now.stats[s],
    reason: s === 'hp' ? e.maxHp : base.stats[s],
    limit: classId ? classCap(classId, s) : 0,
  }))
  const total = stats.reduce((n, w) => n + w.reason, 0)
  const list = effectList(c, gameState, e)
  const good = list.filter((w) => w.good)
  const bad = list.filter((w) => !w.good)
  const fx = abilitiesOf(c, e).flatMap((id) => {
    const x = c.abilities.get(id)
    if (!x) return []
    const n = e.uses?.[id]
    const use = x.use?.perEncounter
      ? `${Math.max(0, x.use.perEncounter - (n?.count ?? 0))}/${x.use.perEncounter} übrig`
      : x.use?.cooldown && n
        ? `zuletzt Runde ${n.round}`
        : null
    return [{ id, name: x.name, source: x.level ? 'personal_line' : x.source, text: x.description, use }]
  })
  const personal = fx.filter((x) => x.source === 'personal')
  const rest = fx.filter((x) => x.source !== 'personal')
  // Personal line (E-123): the level abilities with their level, learned and equipped
  const { level: ownLevel } = classAndLevel(c, e)
  const line = personal[0] ? personalLine(c, personal[0].id).slice(1) : []
  const inventory = inventoryOf(c, e).map((id, i) => {
    const w = c.weapons.get(id)
    const g = c.items.get(id)
    const info = w ? weaponRow(c, e, id) : g ? `${e.charges?.[id] ?? g.charges}/${g.charges} Ladungen · ${g.description}` : ''
    return { key: `${id}${i}`, name: w?.name ?? g?.name ?? id, info, active: id === e.weapon, talisman: g?.kind === 'talisman' }
  })
  const ranks = ranksOfUnit(c, e, classId)
  const movementRanks = movementRanksOfUnit(gameState, e)

  return (
    <div className="details-raster">
      <section>
        <h3>
          Statuswerte <Help align="start">Farbige Zahlen: was gerade dazukommt oder fehlt (Gelände, Auren, Zustände).</Help>
        </h3>
        <ul className="status-bar">
          {stats.map((w) => {
            const d = w.value - w.reason
            return (
              <li key={w.s} className={w.limit && w.reason >= w.limit ? 'at-limit' : ''}>
                <span className="explained" title={STAT_EXPLANATION[w.s]}>
                  {STAT_LABEL[w.s]}
                </span>
                <strong>
                  {w.value}
                  {d !== 0 && <span className={`delta ${d > 0 ? 'plus' : 'minus'}`}>{vz(d)}</span>}
                </strong>
                <span className="bar" title={w.limit ? `Grenze der Klasse: ${w.limit}` : ''}>
                  <span style={{ width: `${w.limit ? Math.min(100, (w.reason / w.limit) * 100) : 0}%` }} />
                </span>
              </li>
            )
          })}
        </ul>
        <p className="total explained" title="Summe aller Grundwerte (HP bis Cha) ohne Boni.">
          Macht (Gesamt) <strong>{total}</strong>
        </p>
      </section>

      <section>
        <h3>Kampfwerte</h3>
        <dl className="details-stats">
          {combat.map(([k, v, b]) => (
            <div key={k}>
              <dt className="explained" title={explanation(k)}>
                {k}
              </dt>
              <dd>
                {v}
                {v !== b && <span className={`delta ${v > b ? 'plus' : 'minus'}`}>{vz(v - b)}</span>}
              </dd>
            </div>
          ))}
        </dl>
        <h3>Ausgerüstet</h3>
        {weapon ? (
          <div className="equipped-card">
            <Icon name={weapon.spell ? 'spell' : 'attack'} />
            <div>
              <strong>{weapon.name}</strong>
              <span className="muted">{weaponRow(c, e, weapon.id)}</span>
            </div>
          </div>
        ) : (
          <p className="muted">Nichts.</p>
        )}
        <h3>Inventar</h3>
        <ul className="details-list">
          {inventory.map((x) => (
            <li key={x.key} className={x.active ? 'active' : ''}>
              <strong>{x.name}</strong>
              {x.active && <span className="badge">ausgerüstet</span>}
              {x.talisman && <span className="badge">getragen</span>}
              <span className="muted">{x.info}</span>
            </li>
          ))}
          {inventory.length === 0 && <li className="muted">Leer.</li>}
        </ul>
      </section>

      <section>
        <h3>Fähigkeitslevel</h3>
        {ranks.length ? (
          <ul className="rank-raster">
            {ranks.map((r) => (
              <li key={r.kind}>
                <span>{WEAPON_TYPE_LABEL[r.kind]}</span>
                <strong className={`rank rank-${r.rank[0]}`}>{r.rank}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hint">Keine Ränge (Gegner führen ihre Waffen ohne Rang).</p>
        )}
        {movementRanks.length > 0 && (
          <>
            <h3>Bewegungsränge</h3>
            <ul className="rank-raster">
              {movementRanks.map((r) => (
                <li key={r.kind}>
                  <span>{r.name}</span>
                  <strong className={`rank rank-${r.rank[0]}`}>{r.rank}</strong>
                </li>
              ))}
            </ul>
          </>
        )}
        {e.barrier && (
          <>
            <h3>Kreise aus Gold</h3>
            <p className="hint">
              {e.barrier.circles} Kreise übrig
              {e.barrier.sealed ? ' · versiegelt: Treffer bewirken nichts' : ` · äußerer Kreis ${e.barrier.points}/${e.barrier.max} Punkte`}. Verliert nie HP.
            </p>
          </>
        )}
        <h3>Individuelle Fähigkeit</h3>
        {personal.length ? <ul className="details-list">{personal.map((x) => abilityRow(x))}</ul> : <p className="muted">Keine.</p>}
        {line.length > 0 && (
          <ul className="line-list">
            {line.map((l) => {
              const x = c.abilities.get(l.id)!
              const learned = ownLevel >= (l.startAt ?? 0)
              const an = fx.some((y) => y.id === l.id)
              return (
                <li key={l.id} className={learned ? 'learned' : 'locked'} title={x.description}>
                  <span className="badge">Stufe {l.startAt}</span> <strong>{x.name}</strong>
                  {an ? <span className="badge good">ausgerüstet</span> : learned ? null : <span className="muted small"> noch nicht gelernt</span>}
                  <span className="muted">{x.description}</span>
                </li>
              )
            })}
          </ul>
        )}
        <h3>Ausgerüstete Fähigkeiten</h3>
        {rest.length ? <ul className="details-list">{rest.map((x) => abilityRow(x))}</ul> : <p className="muted">Keine.</p>}
      </section>

      <section className="details-state">
        <div>
          <h3>Stärkungen</h3>
          {good.length === 0 ? <p className="muted">Keine.</p> : <ul className="details-list">{good.map((w) => effectRow(w))}</ul>}
        </div>
        <div>
          <h3>Schwächungen</h3>
          {bad.length === 0 ? <p className="muted">Keine.</p> : <ul className="details-list">{bad.map((w) => effectRow(w))}</ul>}
        </div>
      </section>
    </div>
  )
}
