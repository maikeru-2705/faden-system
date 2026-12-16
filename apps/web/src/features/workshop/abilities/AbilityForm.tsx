/** Form for a custom ability: name, source, description and effects. */
import type { Ability, Effect } from '@faden/content'
import { Select } from '../../../components/Select.tsx'
import { WeaponSelect, RankSelect } from './ArtForm.tsx'
import { EffectRow } from './EffectRow.tsx'
import { effectText } from './effectText.ts'
import { SOURCES, newEffect, EFFECT_TYPES } from './model.ts'

export function AbilityForm({ f, setF }: { f: Ability; setF: (f: Ability) => void }) {
  const suggestion = f.effects.map(effectText).filter(Boolean).join('. ') + (f.effects.length ? '.' : '')
  const setEffect = (i: number, e: Effect) => setF({ ...f, effects: f.effects.map((x, j) => (j === i ? e : x)) })
  return (
    <>
      <label>
        Name
        <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </label>
      <label>
        Quelle
        <Select
          value={f.source}
          onChange={(e) =>
            setF({
              ...f,
              source: e.target.value as Ability['source'],
              ...(e.target.value === 'weapon_rank' && !f.weaponRank ? { weaponRank: { kind: 'sword', rank: 'C' } } : {}),
            })
          }
        >
          {SOURCES.map(([q, n]) => (
            <option key={q} value={q}>
              {n}
            </option>
          ))}
        </Select>
      </label>
      {f.source === 'weapon_rank' && f.weaponRank && (
        <div className="line-row">
          <WeaponSelect value={f.weaponRank.kind} withoutStaff={false} onChange={(a) => setF({ ...f, weaponRank: { ...f.weaponRank!, kind: a } })} />
          <RankSelect value={f.weaponRank.rank} onChange={(r) => setF({ ...f, weaponRank: { ...f.weaponRank!, rank: r } })} />
        </div>
      )}
      <h3>Wirkung</h3>
      {f.effects.map((e, i) => (
        <EffectRow key={i} e={e} onChange={(x) => setEffect(i, x)} onDelete={() => setF({ ...f, effects: f.effects.filter((_, j) => j !== i) })} />
      ))}
      <Select
        value=""
        aria-label="Wirkung hinzufügen"
        onChange={(e) => e.target.value && setF({ ...f, effects: [...f.effects, newEffect(e.target.value as Effect['type'])] })}
      >
        <option value="">+ Wirkung hinzufügen …</option>
        {EFFECT_TYPES.map(([t, n]) => (
          <option key={t} value={t}>
            {n}
          </option>
        ))}
      </Select>
      {!f.effects.length && <p className="hint">Ohne Wirkung handhabt die Spielleitung die Fähigkeit nach dem Text.</p>}
      <label>
        Regeltext (Beschreibung)
        <textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </label>
      {suggestion && suggestion !== f.description && (
        <p className="hint">
          Vorschlag: „{suggestion}“{' '}
          <button className="quiet small" onClick={() => setF({ ...f, description: suggestion })}>
            übernehmen
          </button>
        </p>
      )}
      {f.effects.some((e) => e.type === 'action') && (
        <div className="line-row">
          <label>
            × pro Begegnung
            <input
              type="number"
              min={0}
              max={9}
              className="narrow"
              value={f.use?.perEncounter ?? 0}
              onChange={(e) => setF({ ...f, use: { ...f.use, perEncounter: Number(e.target.value) || undefined } })}
            />
          </label>
          <label>
            Abklingen (Runden)
            <input
              type="number"
              min={0}
              max={9}
              className="narrow"
              value={f.use?.cooldown ?? 0}
              onChange={(e) => setF({ ...f, use: { ...f.use, cooldown: Number(e.target.value) || undefined } })}
            />
          </label>
        </div>
      )}
    </>
  )
}
