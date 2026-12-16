/** Workshop › Gegenstände: the GM's own consumables, keys, lockpicks and talismans. */
import type { Item } from '@faden/content'
import { Select } from '../../../components/Select.tsx'
import { content } from '../../../lib/content.ts'
import { OwnEntryEditor } from './OwnEntryEditor.tsx'

const KIND_LABEL: Record<Item['kind'], string> = {
  consumable: 'Verbrauchsgut',
  key_item: 'Schlüssel',
  lockpick: 'Dietrich',
  talisman: 'Talisman',
}
const KEY_LABEL = { door: 'Türen', chest: 'Truhen', all: 'Türen und Truhen' } as const

const empty = (): Item => ({ id: '', name: '', kind: 'consumable', charges: 1, effect: {}, description: '' })

export function ItemsEditor() {
  return (
    <OwnEntryEditor<Item>
      kind="items"
      label="Gegenstände"
      noun="Gegenstand"
      entries={content.items}
      empty={empty}
      problem={(i) => (!i.name.trim() ? 'Bitte einen Namen eingeben.' : null)}
      form={(i, set, readOnly) => (
        <fieldset className="gear-form" disabled={readOnly}>
          <label>
            Name
            <input value={i.name} onChange={(e) => set({ ...i, name: e.target.value })} />
          </label>
          <label>
            Art
            <Select
              value={i.kind}
              onChange={(e) => {
                const kind = e.target.value as Item['kind']
                set({ ...i, kind, key: kind === 'key_item' ? (i.key ?? 'all') : undefined })
              }}
            >
              {Object.entries(KIND_LABEL).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </Select>
          </label>
          <label>
            Anwendungen, bis er aufgebraucht ist
            <input type="number" min={1} value={i.charges} onChange={(e) => set({ ...i, charges: Math.max(1, Math.round(Number(e.target.value))) })} />
          </label>
          {i.kind === 'consumable' && (
            <label>
              Heilt (LP, leer = keine Heilung, „voll“ = ganz)
              <input
                value={i.effect.heal ?? ''}
                onChange={(e) => {
                  const v = e.target.value.trim()
                  const heal = v === '' ? undefined : v === 'voll' ? ('voll' as const) : Math.max(1, Math.round(Number(v))) || undefined
                  set({ ...i, effect: { ...i.effect, heal } })
                }}
              />
            </label>
          )}
          {i.kind === 'key_item' && (
            <label>
              Öffnet
              <Select value={i.key ?? 'all'} onChange={(e) => set({ ...i, key: e.target.value as NonNullable<Item['key']> })}>
                {Object.entries(KEY_LABEL).map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <label>
            Preis im Laden (Gold, leer = unverkäuflich)
            <input
              type="number"
              min={0}
              max={99999}
              value={i.price ?? ''}
              onChange={(e) => set({ ...i, price: e.target.value === '' ? undefined : Math.max(0, Math.round(Number(e.target.value))) })}
            />
          </label>
          <label>
            Beschreibung
            <textarea rows={3} value={i.description} onChange={(e) => set({ ...i, description: e.target.value })} />
          </label>
        </fieldset>
      )}
    />
  )
}
