/** Rows shared by the overview and the techniques page: abilities, weapons, ranks, effects. */
import { type Content, WEAPON_TYPE_LABEL, type CharClass } from '@faden/content'
import { type UnitState, spellUses, type GameState, rankOf } from '@faden/game'
import { MOVEMENT_RANK_TYPES } from '@faden/rules'
import { EffectDef, SOURCE_NAME } from './model.ts'

export function abilityRow(x: { id: string; name: string; source: string; text: string; use: string | null }) {
  return (
    <li key={x.id}>
      <strong>{x.name}</strong> <span className="badge">{SOURCE_NAME[x.source] ?? x.source}</span>
      {x.use && <span className="badge">{x.use}</span>}
      <span className="muted">{x.text}</span>
    </li>
  )
}
/** Values of a weapon in one line; spells with uses, weapons with durability. */
export function weaponRow(c: Content, e: UnitState, id: string): string {
  const w = c.weapons.get(id)
  if (!w) return ''
  const n = spellUses(c, e, id)
  const hb = n ? `Nutzungen ${n.rest}/${n.max}` : w.uses > 0 && !w.spell ? `Hb ${e.durability[id] ?? w.uses}/${w.uses}` : ''
  const stats = w.kind === 'staff' ? [`Heilt ${w.mt} + Mag ÷ 3`] : [`Mt ${w.mt}`, `Tr ${w.hit}`, `Kr ${w.crit}`, `Gw ${w.wt}`]
  return [`${WEAPON_TYPE_LABEL[w.kind]} ${w.rank}`, ...stats, `Rw ${w.range[0] === w.range[1] ? w.range[0] : w.range.join('–')}`, hb]
    .filter(Boolean)
    .join(' · ')
}
/** Weapon ranks: characters from the data (E only in weapon types of the class), enemies none. */
export function ranksOfUnit(c: Content, e: UnitState, classId: CharClass | undefined) {
  if (e.source.kind !== 'character') return []
  const f = c.characters.get(e.source.id)
  if (!f) return []
  const classKinds = new Set<string>([...(classId?.weapons.main ?? []), ...(classId?.weapons.beside ?? [])])
  return (Object.entries(f.ranks) as Array<[keyof typeof WEAPON_TYPE_LABEL, string]>)
    .filter(([kind, rankValue]) => rankValue !== 'E' || classKinds.has(kind))
    .map(([kind, rankValue]) => ({ kind, rank: rankValue }))
}
export function movementRanksOfUnit(gameState: GameState, e: UnitState) {
  if (e.source.kind !== 'character') return []
  const f = gameState.characters[e.source.id]
  if (!f) return []
  const name: Record<(typeof MOVEMENT_RANK_TYPES)[number], string> = {
    infantry: 'Infanterie',
    armored: 'Schwere Rüstung',
    cavalry: 'Reiten',
    flier: 'Fliegen',
  }
  return MOVEMENT_RANK_TYPES.map((kind) => ({ kind, name: name[kind], rank: rankOf(f.rankExp[kind] ?? 0) }))
}
export function effectRow(w: EffectDef) {
  return (
    <li key={w.name + w.text} title={w.tooltip}>
      <strong className={w.good ? 'good' : 'bad'}>{w.name}</strong>
      {w.duration && <span className="badge">{w.duration}</span>}
      <span className="muted">{w.text}</span>
      {w.levels && (
        <ol className="levels-list">
          {w.levels.map((s) => (
            <li key={s.text} className={s.active ? 'active' : ''}>
              {s.text}
            </li>
          ))}
        </ol>
      )}
    </li>
  )
}
