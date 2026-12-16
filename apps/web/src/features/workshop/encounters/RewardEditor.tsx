/** What winning the encounter pays: gold for every character and loot (items and weapons that have a price or not). */
import type { Encounter } from '@faden/content'
import { Select } from '../../../components/Select.tsx'
import { content } from '../../../lib/content.ts'
import { Help } from '../../../components/Help.tsx'

export function RewardEditor({ b, change }: { b: Encounter; change: (f: (b: Encounter) => Encounter, step?: boolean) => void }) {
  const reward = b.reward ?? { gold: 0, loot: [] }
  const set = (r: typeof reward) => change((x) => ({ ...x, ...(r.gold || r.loot.length ? { reward: r } : { reward: undefined }) }))
  const things = [...content.items.values(), ...[...content.weapons.values()].filter((w) => !w.natural && !w.spell)].map((t) => ({ id: t.id, name: t.name }))
  return (
    <section className="panel">
      <h2>
        Belohnung{' '}
        <Help>Wird beim Beenden einer gewonnenen Begegnung ausgezahlt: Gold bekommt jede Figur, die Beute landet im Beutehaufen und wird verteilt.</Help>
      </h2>
      <label>
        Gold für jede Figur
        <input
          type="number"
          min={0}
          max={99999}
          value={reward.gold}
          onChange={(e) => set({ ...reward, gold: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
        />
      </label>
      <ul className="list small">
        {reward.loot.map((id, i) => (
          <li key={i} className="line-row">
            <span className="grow">{things.find((t) => t.id === id)?.name ?? id}</span>
            <button className="quiet" onClick={() => set({ ...reward, loot: reward.loot.filter((_, j) => j !== i) })}>
              entfernen
            </button>
          </li>
        ))}
      </ul>
      {reward.loot.length < 10 && (
        <label>
          Beute hinzufügen
          <Select value="" onChange={(e) => e.target.value && set({ ...reward, loot: [...reward.loot, e.target.value] })}>
            <option value="">wählen …</option>
            {things.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </label>
      )}
    </section>
  )
}
