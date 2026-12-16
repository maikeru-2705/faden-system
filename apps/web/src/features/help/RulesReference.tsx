/** "Regeln" in the help: tables built from the campaign's own content, so changed and custom entries show up too. */
import { WEAPON_TYPE_LABEL } from '@faden/content'
import { WEAPON_TYPES, MOVEMENT_TYPES } from '@faden/rules'
import { STATUS_NAME, STATUS_TEXT, type StatusKind } from '@faden/game'
import { content } from '../../lib/content.ts'
import { MOVEMENT } from '../game/unitDetails/model.ts'
import { GameIcon } from '../../components/GameIcon.tsx'
import { MOVEMENT_ICON, STATUS_ICON, terrainIcon, WEAPON_TYPE_ICON } from '../../lib/gameIcons.ts'

const cost = (v: number | null | undefined) => (v === null || v === undefined ? '–' : String(v))

export function RulesReference() {
  const statuses = Object.keys(STATUS_NAME) as StatusKind[]
  return (
    <div className="rules-reference">
      <section>
        <h3>Gelände</h3>
        <p className="hint">Bewegungskosten je Bewegungsart („–“ heißt: nicht passierbar), dazu Boni für den, der darauf steht.</p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Gelände</th>
                {MOVEMENT_TYPES.map((m) => (
                  <th key={m}>
                    <GameIcon name={MOVEMENT_ICON[m]} size={16} title={MOVEMENT[m].name} />
                  </th>
                ))}
                <th>Ausweichen</th>
                <th>Abwehr</th>
                <th>Resistenz</th>
              </tr>
            </thead>
            <tbody>
              {[...content.terrain.values()].map((t) => (
                <tr key={t.id}>
                  <td>
                    <GameIcon name={terrainIcon(t.id)} size={16} /> {t.name}
                  </td>
                  {MOVEMENT_TYPES.map((m) => (
                    <td key={m}>{cost(t.cost[m])}</td>
                  ))}
                  <td>{t.bonus.avoid}</td>
                  <td>{t.bonus.def}</td>
                  <td>{t.bonus.res}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h3>Zustände</h3>
        <ul className="list">
          {statuses.map((s) => (
            <li key={s}>
              <GameIcon name={STATUS_ICON[s]} size={18} /> <strong>{STATUS_NAME[s]}</strong>: {STATUS_TEXT[s]}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3>Waffenarten</h3>
        <ul className="list">
          {WEAPON_TYPES.map((k) => {
            const own = [...content.weapons.values()].filter((w) => w.kind === k && !w.spell && !w.natural)
            return (
              <li key={k}>
                <GameIcon name={WEAPON_TYPE_ICON[k]} size={18} /> <strong>{WEAPON_TYPE_LABEL[k]}</strong> <span className="muted">({own.length} Waffen)</span>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
