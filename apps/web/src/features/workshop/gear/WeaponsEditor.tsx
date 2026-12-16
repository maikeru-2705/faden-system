/** Workshop › Waffen: the GM's own weapons. Spells and natural weapons stay with the built-in rules. */
import { WEAPON_TYPE_LABEL, type WeaponDef } from '@faden/content'
import { Select } from '../../../components/Select.tsx'
import { LETTER_RANKS, MOVEMENT_TYPES, WEAPON_TYPES, type WeaponType } from '@faden/rules'
import { content } from '../../../lib/content.ts'
import { OwnEntryEditor } from './OwnEntryEditor.tsx'

const empty = (): WeaponDef => ({
  id: '',
  name: '',
  kind: 'sword',
  mt: 5,
  hit: 80,
  crit: 0,
  wt: 5,
  range: [1, 1],
  uses: 30,
  rank: 'E',
  damageType: 'physical',
  effectiveAgainst: [],
  superEffectiveAgainst: [],
  natural: false,
  spell: false,
})

const whole = (v: string, min = 0) => Math.max(min, Math.round(Number(v)) || 0)

export function WeaponsEditor() {
  return (
    <OwnEntryEditor<WeaponDef>
      kind="weapons"
      label="Waffen"
      noun="Waffe"
      entries={content.weapons}
      empty={empty}
      problem={(w) => (!w.name.trim() ? 'Bitte einen Namen eingeben.' : null)}
      form={(w, set, readOnly) => (
        <fieldset className="gear-form" disabled={readOnly}>
          <label>
            Name
            <input value={w.name} onChange={(e) => set({ ...w, name: e.target.value })} />
          </label>
          <div className="class-row">
            <label>
              Waffenart
              <Select value={w.kind} onChange={(e) => set({ ...w, kind: e.target.value as WeaponType })}>
                {WEAPON_TYPES.map((k) => (
                  <option key={k} value={k}>
                    {WEAPON_TYPE_LABEL[k]}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Rang
              <Select value={w.rank} onChange={(e) => set({ ...w, rank: e.target.value as WeaponDef['rank'] })}>
                {LETTER_RANKS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Schaden
              <Select value={w.damageType} onChange={(e) => set({ ...w, damageType: e.target.value as WeaponDef['damageType'] })}>
                <option value="physical">körperlich</option>
                <option value="magical">magisch</option>
              </Select>
            </label>
          </div>
          <div className="class-row">
            <label>
              Kraft
              <input type="number" min={0} value={w.mt} onChange={(e) => set({ ...w, mt: whole(e.target.value) })} />
            </label>
            <label>
              Treffer
              <input type="number" min={0} value={w.hit} onChange={(e) => set({ ...w, hit: whole(e.target.value) })} />
            </label>
            <label>
              Krit
              <input type="number" min={0} value={w.crit} onChange={(e) => set({ ...w, crit: whole(e.target.value) })} />
            </label>
            <label>
              Gewicht
              <input type="number" min={0} value={w.wt} onChange={(e) => set({ ...w, wt: whole(e.target.value) })} />
            </label>
          </div>
          <div className="class-row">
            <label>
              Reichweite von
              <input
                type="number"
                min={1}
                value={w.range[0]}
                onChange={(e) => set({ ...w, range: [whole(e.target.value, 1), Math.max(w.range[1], whole(e.target.value, 1))] })}
              />
            </label>
            <label>
              bis
              <input
                type="number"
                min={1}
                value={w.range[1]}
                onChange={(e) => set({ ...w, range: [Math.min(w.range[0], whole(e.target.value, 1)), whole(e.target.value, 1)] })}
              />
            </label>
            <label>
              Haltbarkeit
              <input type="number" min={0} value={w.uses} onChange={(e) => set({ ...w, uses: whole(e.target.value) })} />
            </label>
          </div>
          <label>
            Wirksam gegen (Bewegungsarten oder Merkmale, durch Komma getrennt)
            <input
              value={w.effectiveAgainst.join(', ')}
              onChange={(e) =>
                set({
                  ...w,
                  effectiveAgainst: e.target.value
                    .split(',')
                    .map((x) => x.trim())
                    .filter(Boolean),
                })
              }
              placeholder={MOVEMENT_TYPES.join(', ')}
            />
          </label>
          <label>
            Preis im Laden (Gold, leer = unverkäuflich)
            <input
              type="number"
              min={0}
              max={99999}
              value={w.price ?? ''}
              onChange={(e) => set({ ...w, price: e.target.value === '' ? undefined : Math.max(0, Math.round(Number(e.target.value))) })}
            />
          </label>
          <label>
            Beschreibung
            <textarea rows={3} value={w.description ?? ''} onChange={(e) => set({ ...w, description: e.target.value || undefined })} />
          </label>
        </fieldset>
      )}
    />
  )
}
