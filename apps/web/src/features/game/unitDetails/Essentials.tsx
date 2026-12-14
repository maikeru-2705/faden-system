/** Key items page of the unit details. */
import type { Content } from '@faden/content'
import { type UnitState, inventoryOf } from '@faden/game'
import { Icon } from '../../../components/Icon.tsx'

// ── Page 5: Key items ────────────────────────────────────────────
export function Essentials({ c, e }: { c: Content; e: UnitState }) {
  const f = e.source.kind === 'character' ? c.characters.get(e.source.id) : undefined
  const inGame = inventoryOf(c, e).flatMap((id) => {
    const g = c.items.get(id)
    return g && (g.kind === 'talisman' || g.kind === 'key_item') ? [{ name: g.name, text: g.description, game: true }] : []
  })
  const story = (f?.profile?.important ?? []).filter((w) => !inGame.some((t) => t.name === w.name)).map((w) => ({ ...w, game: false }))
  const all = [...inGame, ...story]
  return (
    <section className="highlight">
      <h3>Wichtige Gegenstände</h3>
      {all.length ? (
        <ul className="important-grid">
          {all.map((w) => (
            <li key={w.name}>
              <Icon name={w.game ? 'star' : 'book'} />
              <div>
                <strong>{w.name}</strong>
                {w.game && <span className="badge">wirkt im Spiel</span>}
                {w.text && <p className="hint">{w.text}</p>}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Keine.</p>
      )}
    </section>
  )
}
