/** Class overview page of the unit details. */
import { type Content, type CharClass, CLASS_TIER_LABEL, WEAPON_TYPE_LABEL } from '@faden/content'
import { type GameState, type UnitState, masteredClasses } from '@faden/game'
import { Icon } from '../../../components/Icon.tsx'
import { MOVEMENT } from './model.ts'

// ── Page 3: Class overview ────────────────────────────────────────────────
export function Classes({ c, state: gameState, e, classId }: { c: Content; state: GameState; e: UnitState; classId: CharClass | undefined }) {
  let lines: Array<{ k: CharClass; status: string }> = []
  if (e.source.kind === 'character') {
    const id = e.source.id
    const pc = gameState.characters[id]
    if (pc) {
      const mastered = new Set(masteredClasses(c, pc))
      const ids = [...new Set([...Object.keys(pc.classExp).filter((k) => (pc.classExp[k] ?? 0) > 0), pc.classId])]
      lines = ids.flatMap((kid) => {
        const k = c.classes.get(kid)
        const ep = `${pc.classExp[kid] ?? 0} Klassen-EP`
        return k
          ? [{ k, status: kid === pc.classId ? (mastered.has(kid) ? 'aktiv · gemeistert' : `aktiv · ${ep}`) : mastered.has(kid) ? 'gemeistert' : ep }]
          : []
      })
    } else {
      const f = c.characters.get(id)
      lines = (f?.path ?? []).flatMap((kid, i, all) => {
        const k = c.classes.get(kid)
        return k ? [{ k, status: i === all.length - 1 ? 'aktiv' : 'gemeistert' }] : []
      })
    }
  } else {
    const q = e.source
    const g = c.enemies.get(q.template)
    lines = (g?.line ?? []).flatMap((l) => {
      const k = c.classes.get(l.classId)
      return k ? [{ k, status: k.id === classId?.id ? 'aktiv' : l.fromLevel > q.level ? `ab Stufe ${l.fromLevel}` : 'früher' }] : []
    })
  }
  return (
    <section className="details-classes">
      <h3>Klassenübersicht</h3>
      <div className="table-frame">
        <table className="classes-table">
          <thead>
            <tr>
              <th>Klasse</th>
              <th>Stufe</th>
              <th>Waffen</th>
              <th>Bewegung</th>
              <th>Klassenfähigkeit</th>
              <th>Meisterung</th>
              <th>Stand</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(({ k, status }) => (
              <tr key={k.id} className={status.startsWith('aktiv') ? 'active' : status === 'gemeistert' ? 'mastered' : ''}>
                <th>{k.name}</th>
                <td>{CLASS_TIER_LABEL[k.level] ?? k.level}</td>
                <td>{[...k.weapons.main, ...k.weapons.beside].map((a) => WEAPON_TYPE_LABEL[a]).join(', ')}</td>
                <td>
                  <span className="with-symbol">
                    <Icon name={MOVEMENT[k.movementType].symbol} size={14} /> {MOVEMENT[k.movementType].name} · Mov {k.mov}
                  </span>
                </td>
                <td title={k.abilities.map((a) => c.abilities.get(a)?.description).join('\n')}>
                  {k.abilities.map((a) => c.abilities.get(a)?.name ?? a).join(', ') || '–'}
                </td>
                <td title={c.abilities.get(k.mastery ?? '')?.description}>{c.abilities.get(k.mastery ?? '')?.name ?? '–'}</td>
                <td>
                  <span className="with-symbol">
                    {status.includes('gemeistert') && <Icon name="check" size={14} />} {status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {classId && <p className="hint">{classId.description}</p>}
    </section>
  )
}
