/** Live previews next to the forms: combat values and the sheet as players will see it. */
import { inCampaign } from '../../../lib/api.ts'
import {
  type Character,
  type Content,
  type Enemy,
  characterUnit,
  classCap,
  characterMental,
  characterWeapons,
  characterAbilities,
  MENTAL_LABEL,
  enemyUnit,
  WEAPON_TYPE_LABEL,
  ENEMY_FAMILY_LABEL,
  ENEMY_ROLE_LABEL,
} from '@faden/content'
import { STAT_KEYS, type CombatUnit, attackPower, attackSpeed, hitRate, avoid, critRate, critAvoid, protection } from '@faden/rules'
import { characterImageKey } from '@faden/shared'
import { useState, type ReactNode } from 'react'
import { content } from '../../../lib/content.ts'
import { STAT_LABEL } from '../../characters/sheetData.ts'
import { MENTAL } from './model.ts'
import { num } from './fields.tsx'

/** Content with the draft instead of the saved entry (for the preview). */
function withCharacter(f: Character): Content {
  return { ...content, characters: new Map(content.characters).set(f.id, f) }
}
export function withEnemy(g: Enemy): Content {
  return { ...content, enemies: new Map(content.enemies).set(g.id, g) }
}
export function previewStats(f: Character): { result?: Record<string, number>; limit?: Record<string, number> } {
  try {
    const c = withCharacter({ ...f, id: f.id || '__neu' })
    const u = characterUnit(c, f.id || '__neu', { withoutAbilities: [...c.abilities.keys()] })
    const k = c.classes.get(f.path.at(-1) ?? '')
    return { result: u.stats, ...(k ? { limit: Object.fromEntries(STAT_KEYS.map((s) => [s, classCap(k, s)])) } : {}) }
  } catch {
    return {}
  }
}
export function CombatPreview({ u, mov }: { u: CombatUnit; mov?: number }) {
  const stats: Array<[string, number]> = [
    ['Angriff', attackPower(u)],
    ['AT', attackSpeed(u)],
    ['Treffer', hitRate(u)],
    ['Ausweichen', avoid(u)],
    ['Krit', critRate(u)],
    ['Krit-Ausw.', critAvoid(u)],
    ['Schutz', protection(u, 'physical')],
    ['Abwehr', protection(u, 'magical')],
    ...(mov !== undefined ? ([['Mov', mov]] as Array<[string, number]>) : []),
  ]
  return (
    <>
      <h3>Werte</h3>
      <dl className="details-stats">
        {STAT_KEYS.map((s) => (
          <div key={s}>
            <dt>{STAT_LABEL[s]}</dt>
            <dd>{u.stats[s]}</dd>
          </div>
        ))}
      </dl>
      <h3>Kampf{u.weapon ? ` · ${u.weapon.name}` : ''}</h3>
      <dl className="details-stats">
        {stats.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}
export function HeirPreview({ f, image }: { f: Character; image?: number }) {
  let contentData: ReactNode
  try {
    const c = withCharacter(f)
    const u = characterUnit(c, f.id)
    const m = characterMental(c, f.id)
    const k = c.classes.get(f.path.at(-1) ?? '')
    const weapons = characterWeapons(c, f)
    const abl = characterAbilities(c, f.id)
    contentData = (
      <>
        <div className="preview-header">
          <div className="preview-image">
            {image ? <img src={inCampaign(`/images/${characterImageKey(f.id)}?v=${image}`)} alt="" /> : <span>{f.name[0] ?? '?'}</span>}
          </div>
          <div>
            <strong>{f.name || 'Ohne Namen'}</strong>
            <span className="muted small">{[f.title, k?.name, `Stufe ${f.level}`].filter(Boolean).join(' · ')}</span>
            <span className="muted small">
              {Object.entries(f.ranks)
                .map(([a, r]) => `${WEAPON_TYPE_LABEL[a as keyof typeof WEAPON_TYPE_LABEL] ?? a} ${r}`)
                .join(' · ') || 'keine Ränge'}
            </span>
          </div>
        </div>
        <CombatPreview u={u} mov={k?.mov} />
        <h3>Mental</h3>
        <dl className="details-stats">
          {MENTAL.map((x) => (
            <div key={x}>
              <dt>{MENTAL_LABEL[x]}</dt>
              <dd>{m[x]}</dd>
            </div>
          ))}
        </dl>
        <h3>Waffen und Zauber</h3>
        <ul className="preview-markers">
          {weapons.map((w) => (
            <li key={w} className={w === (f.weapon ?? weapons[0]) ? 'on' : ''}>
              {c.weapons.get(w)?.name ?? w}
            </li>
          ))}
        </ul>
        <h3>Fähigkeiten im Kampf</h3>
        <ul className="preview-markers">
          {abl.map((x) => (
            <li key={x} title={c.abilities.get(x)?.description}>
              {c.abilities.get(x)?.name ?? x}
            </li>
          ))}
        </ul>
        {f.combatArts.length > 0 && (
          <>
            <h3>Kampftechniken</h3>
            <ul className="preview-markers">
              {f.combatArts.map((x) => (
                <li key={x} title={c.combatArts.get(x)?.description}>
                  {c.combatArts.get(x)?.name ?? x}
                </li>
              ))}
            </ul>
          </>
        )}
      </>
    )
  } catch (err) {
    contentData = <p className="warn">Vorschau nicht möglich: {(err as Error).message}</p>
  }
  return (
    <>
      <h2>Vorschau</h2>
      <p className="hint small">Mit Fähigkeiten und ausgerüsteter Waffe, so wie im Kampf.</p>
      {contentData}
    </>
  )
}
export function EnemyPreview({ g }: { g: Enemy }) {
  const [level, setLevel] = useState(g.line.at(-1)?.fromLevel ?? 1)
  let contentData: ReactNode
  try {
    const c = withEnemy(g)
    const u = enemyUnit(c, g.id, level)
    const step = [...g.line].reverse().find((l) => l.fromLevel <= level) ?? g.line[0]!
    const k = c.classes.get(step.classId)
    contentData = (
      <>
        <div className="preview-header">
          <div className="preview-image">
            <span>{g.name[0] ?? '?'}</span>
          </div>
          <div>
            <strong>{g.name || 'Ohne Namen'}</strong>
            <span className="muted small">
              {[ENEMY_FAMILY_LABEL[g.family] ?? g.family, ENEMY_ROLE_LABEL[g.role], k?.name, c.weapons.get(step.weapon)?.name].filter(Boolean).join(' · ')}
            </span>
          </div>
        </div>
        <CombatPreview u={u} mov={k?.mov} />
        {g.abilities.length > 0 && (
          <>
            <h3>Fähigkeiten</h3>
            <ul className="preview-markers">
              {g.abilities.map((x) => (
                <li key={x} title={c.abilities.get(x)?.description}>
                  {c.abilities.get(x)?.name ?? x}
                </li>
              ))}
            </ul>
          </>
        )}
      </>
    )
  } catch (err) {
    contentData = <p className="warn">Vorschau nicht möglich: {(err as Error).message}</p>
  }
  return (
    <>
      <h2>Vorschau</h2>
      <label className="line-row">
        Auf Stufe
        <input type="number" min={1} max={99} value={level} onChange={(e) => setLevel(Math.max(1, num(e.target.value)))} className="narrow" />
      </label>
      {contentData}
    </>
  )
}
