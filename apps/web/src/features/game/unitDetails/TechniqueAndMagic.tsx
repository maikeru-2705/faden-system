/** Techniques and magic page of the unit details: combat arts, offensive and support magic. */
import { type Content, spellsOf, toWeapon, WEAPON_TYPE_LABEL } from '@faden/content'
import { type UnitState, artsOf, weaponsOf, spellUses } from '@faden/game'
import { type CombatUnit, healAmount, healingBonus } from '@faden/rules'
import { Icon } from '../../../components/Icon.tsx'
import { artInfo } from '../../characters/sheetData.ts'
import { weaponRow } from './rows.tsx'

// ── Page 2: Combat arts, offensive magic, support magic ─────────────────────
export function TechniqueAndMagic({ c, e, now }: { c: Content; e: UnitState; now: CombatUnit }) {
  const weapon = c.weapons.get(e.weapon)
  const arts = artsOf(c, e).flatMap((id) => {
    const k = c.combatArts.get(id)
    return k ? [{ id, name: k.name, kind: k.kind, rank: k.rank, text: artInfo(c, id), fits: k.kind === weapon?.kind }] : []
  })
  // Spells: characters learn them via rank (also show used-up ones), enemies carry them via their line
  const f = e.source.kind === 'character' ? c.characters.get(e.source.id) : undefined
  const spell = f
    ? spellsOf(c, f)
    : weaponsOf(c, e).filter((id) => ['white_magic', 'black_magic'].includes(c.weapons.get(id)?.kind ?? '') || c.weapons.get(id)?.spell)
  const attack = spell.filter((id) => c.weapons.get(id)?.kind !== 'staff')
  const support = spell.filter((id) => c.weapons.get(id)?.kind === 'staff')
  const spellCard = (id: string) => {
    const w = c.weapons.get(id)!
    const n = spellUses(c, e, id)
    const empty = n ? n.rest <= 0 : false
    const heal = w.kind === 'staff' ? healAmount(now, toWeapon(w)) + healingBonus(now.effects ?? []) : null
    return (
      <li key={id} className={`${id === e.weapon ? 'active' : ''} ${empty ? 'off' : ''}`}>
        <Icon name={w.kind === 'staff' ? 'heal' : 'spell'} size={16} />
        <strong>{w.name}</strong>
        <span className="badge">{`${WEAPON_TYPE_LABEL[w.kind]} ${w.rank}`}</span>
        {n && <span className={`badge ${empty ? 'enemy' : ''}`} title="Nutzungen in dieser Begegnung">{`${n.rest}/${n.max}`}</span>}
        {id === e.weapon && <span className="badge">ausgerüstet</span>}
        <span className="muted">
          {heal !== null ? `Heilt ${heal} HP · Rw ${w.range[0] === w.range[1] ? w.range[0] : w.range.join('–')}` : weaponRow(c, e, id)}
          {w.effectiveAgainst.length ? ` · effektiv gegen ${w.effectiveAgainst.join(', ')}` : ''}
          {w.description ? ` · ${w.description}` : ''}
        </span>
      </li>
    )
  }
  return (
    <div className="details-raster">
      <section>
        <h3>
          <Icon name="attack" size={14} /> Kampftechniken
        </h3>
        {arts.length === 0 ? (
          <p className="muted">Keine.</p>
        ) : (
          <ul className="details-list">
            {arts.map((k) => (
              <li key={k.id} className={k.fits ? '' : 'off'}>
                <strong>{k.name}</strong> <span className="badge">{`${WEAPON_TYPE_LABEL[k.kind]} ${k.rank}`}</span>
                {!k.fits && <span className="badge">braucht {WEAPON_TYPE_LABEL[k.kind]}</span>}
                <span className="muted">{k.text}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="hint small">Der Bonus einer Technik gilt für den ersten Schlag und kostet Haltbarkeit der Waffe.</p>
      </section>
      <section>
        <h3>
          <Icon name="spell" size={14} /> Angriffsmagie
        </h3>
        {attack.length ? <ul className="details-list">{attack.map(spellCard)}</ul> : <p className="muted">Keine.</p>}
      </section>
      <section>
        <h3>
          <Icon name="heal" size={14} /> Beistehmagie
        </h3>
        {support.length ? <ul className="details-list">{support.map(spellCard)}</ul> : <p className="muted">Keine.</p>}
        <p className="hint small">Zauber lernt man über den Rang. Jeder Einsatz kostet eine Nutzung; nach dem Kampf sind alle wieder voll.</p>
      </section>
    </div>
  )
}
