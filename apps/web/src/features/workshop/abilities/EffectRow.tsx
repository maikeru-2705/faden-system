/** One effect of an ability in the editor, with its condition fields. */
import { type Effect, RULES, PROC_EFFECTS, WEAPON_TYPE_LABEL, MENTAL_LABEL, TARGET_TAG_LABEL, statusIds, statusLabel } from '@faden/content'
import { Select } from '../../../components/Select.tsx'
import { content } from '../../../lib/content.ts'
import { STAT_KEYS, MENTAL_KEYS, type WeaponType, WEAPON_TYPES } from '@faden/rules'
import { useState, type ReactNode } from 'react'
import { STAT_LABEL } from '../../characters/sheetData.ts'
import { WeaponSelect } from './ArtForm.tsx'
import { BONUS, RULE_NAME, EFFECT_NAME, effectText, conditionText } from './effectText.ts'
import { EFFECT_TYPES } from './model.ts'

/** Edit one effect: common kinds with fields, rare ones as JSON. */
export function EffectRow({ e, onChange, onDelete }: { e: Effect; onChange: (e: Effect) => void; onDelete: () => void }) {
  const [json, setJson] = useState<string | null>(null)
  const num = (value: number | undefined, set: (n: number) => void, label: string) => (
    <label>
      {label}
      <input type="number" className="narrow" value={value ?? 0} onChange={(x) => set(Number(x.target.value) || 0)} />
    </label>
  )
  const withoutZero = <T extends Record<string, number | undefined>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v)) as T
  let tiles: ReactNode = null
  switch (e.type) {
    case 'combat':
      tiles = (
        <>
          <div className="line-row wrap">
            {BONUS.map(([key, n]) => (
              <span key={key}>{num(e.bonus[key], (v) => onChange({ ...e, bonus: withoutZero({ ...e.bonus, [key]: v }) }), n)}</span>
            ))}
          </div>
          <ConditionFields b={e.condition} onChange={(b) => onChange({ ...e, condition: b })} />
        </>
      )
      break
    case 'stats':
      tiles = (
        <div className="line-row wrap">
          {STAT_KEYS.map((s) => (
            <span key={s}>{num(e.stats[s], (v) => onChange({ ...e, stats: withoutZero({ ...e.stats, [s]: v }) }), STAT_LABEL[s])}</span>
          ))}
        </div>
      )
      break
    case 'mental':
      tiles = (
        <div className="line-row wrap">
          {MENTAL_KEYS.map((s) => (
            <span key={s}>{num(e.stats[s], (v) => onChange({ ...e, stats: withoutZero({ ...e.stats, [s]: v }) }), MENTAL_LABEL[s])}</span>
          ))}
        </div>
      )
      break
    case 'rule':
      tiles = (
        <>
          <Select value={e.rule} onChange={(x) => onChange({ ...e, rule: x.target.value as (typeof RULES)[number] })}>
            {RULES.map((r) => (
              <option key={r} value={r}>
                {RULE_NAME[r]}
              </option>
            ))}
          </Select>
          {e.rule === 'follow_up_threshold' && num(e.value ?? 4, (v) => onChange({ ...e, value: v }), 'AT-Vorsprung')}
          {e.rule === 'damage_taken_percent' && num(e.value ?? 90, (v) => onChange({ ...e, value: v }), 'Prozent')}
          {e.rule === 'effectiveness_protection' && (
            <label>
              gegen (Tags, mit Komma)
              <input
                value={(e.tags ?? []).join(', ')}
                onChange={(x) =>
                  onChange({
                    ...e,
                    tags: x.target.value
                      .split(',')
                      .map((t) => t.trim())
                      .filter(Boolean),
                  })
                }
              />
            </label>
          )}
          <ConditionFields b={e.condition} onChange={(b) => onChange({ ...e, condition: b })} />
        </>
      )
      break
    case 'trigger':
      tiles = (
        <>
          <div className="line-row">
            <Select
              value={'fixed' in e.chance ? 'fixed' : e.chance.value}
              onChange={(x) =>
                onChange({ ...e, chance: x.target.value === 'fixed' ? { fixed: 30 } : { value: x.target.value as (typeof STAT_KEYS)[number], factor: 0.5 } })
              }
            >
              <option value="fixed">feste Chance</option>
              {STAT_KEYS.map((s) => (
                <option key={s} value={s}>
                  Chance aus {STAT_LABEL[s]}
                </option>
              ))}
            </Select>
            {'fixed' in e.chance ? (
              num(e.chance.fixed, (v) => onChange({ ...e, chance: { fixed: Math.max(0, Math.min(100, v)) } }), '%')
            ) : (
              <label>
                Faktor
                <input
                  type="number"
                  step={0.01}
                  min={0.01}
                  className="narrow"
                  value={e.chance.factor}
                  onChange={(x) =>
                    onChange({
                      ...e,
                      chance: { ...(e.chance as { value: (typeof STAT_KEYS)[number]; factor: number }), factor: Number(x.target.value) || 0.5 },
                    })
                  }
                />
              </label>
            )}
          </div>
          <Select value={e.effect} onChange={(x) => onChange({ ...e, effect: x.target.value as (typeof PROC_EFFECTS)[number] })}>
            {PROC_EFFECTS.map((w) => (
              <option key={w} value={w}>
                {EFFECT_NAME[w]}
              </option>
            ))}
          </Select>
          <ConditionFields b={e.condition} onChange={(b) => onChange({ ...e, condition: b })} />
        </>
      )
      break
    case 'aura':
    case 'per_nearby': {
      const target = e.type === 'aura' ? e.target : e.who
      const setTarget = (t: 'allies' | 'enemy') => onChange(e.type === 'aura' ? { ...e, target: t } : { ...e, who: t })
      tiles = (
        <>
          <div className="line-row wrap">
            <label>
              {e.type === 'aura' ? 'Wirkt auf' : 'Zählt'}
              <Select value={target} onChange={(x) => setTarget(x.target.value as 'allies' | 'enemy')}>
                <option value="allies">Verbündete</option>
                <option value="enemy">Gegner</option>
              </Select>
            </label>
            {num(e.radius, (v) => onChange({ ...e, radius: Math.max(1, v) }), 'bis Felder')}
            {e.type === 'per_nearby' && num(e.max, (v) => onChange({ ...e, max: v > 0 ? v : undefined }), 'höchstens (0 = ohne)')}
            {e.type === 'aura' && (
              <label className="check">
                <input type="checkbox" checked={!!e.self} onChange={(x) => onChange({ ...e, self: x.target.checked || undefined })} />
                auch die Figur selbst
              </label>
            )}
          </div>
          <p className="muted small">
            {e.type === 'aura'
              ? 'Wirkt dauerhaft auf alle in Reichweite, auch wenn die Figur selbst nicht kämpft. Negative Werte schwächen.'
              : 'Wirkt auf die Figur selbst: einmal je Einheit in Reichweite (nicht sie selbst, nicht am Boden).'}
          </p>
          <div className="line-row wrap">
            {BONUS.map(([key, n]) => (
              <span key={key}>{num(e.bonus?.[key], (v) => onChange({ ...e, bonus: withoutZero({ ...e.bonus, [key]: v }) }), n)}</span>
            ))}
          </div>
          <div className="line-row wrap">
            {STAT_KEYS.map((s) => (
              <span key={s}>{num(e.stats?.[s], (v) => onChange({ ...e, stats: withoutZero({ ...e.stats, [s]: v }) }), STAT_LABEL[s])}</span>
            ))}
          </div>
        </>
      )
      break
    }
    case 'range':
      tiles = (
        <div className="line-row">
          <WeaponSelect value={e.weaponType[0]!} withoutStaff={false} onChange={(a) => onChange({ ...e, weaponType: [a] })} />
          {num(e.plus, (v) => onChange({ ...e, plus: v }), 'Felder')}
        </div>
      )
      break
    case 'movement':
      tiles = (
        <div className="line-row">
          {num(e.mov, (v) => onChange({ ...e, mov: v || undefined }), 'Mov')}
          {num(e.remainingMove, (v) => onChange({ ...e, remainingMove: v || undefined }), 'Restbewegung nach Angriff')}
        </div>
      )
      break
    case 'healing':
      tiles = (
        <div className="line-row">
          {num(e.plus, (v) => onChange({ ...e, plus: v }), 'Heilung +')}
          {num(e.selfPercent, (v) => onChange({ ...e, selfPercent: v ? Math.max(1, Math.min(100, v)) : undefined }), 'selbst mit %')}
        </div>
      )
      break
    case 'status_protection':
      tiles = (
        <div className="line-row wrap">
          {num(e.minus, (v) => onChange({ ...e, minus: v || undefined }), 'Chancen −')}
          {statusIds(content).map((z) => (
            <label key={z} className="line-row">
              <input
                type="checkbox"
                checked={!!e.immune?.includes(z)}
                onChange={(x) => onChange({ ...e, immune: x.target.checked ? [...(e.immune ?? []), z] : (e.immune ?? []).filter((y) => y !== z) })}
              />{' '}
              immun: {statusLabel(content, z)}
            </label>
          ))}
        </div>
      )
      break
    case 'action':
      tiles = <p className="hint">Erscheint als Befehl im Spiel; die Spielleitung handhabt die Wirkung.</p>
      break
  }
  return (
    <div className="effect-line-row">
      <div className="line-row">
        <strong>{EFFECT_TYPES.find(([t]) => t === e.type)?.[1] ?? e.type}</strong>
        <span className="hint grow">{effectText(e)}</span>
        <button className="quiet small" onClick={() => setJson(json === null ? JSON.stringify(e, null, 1) : null)}>
          JSON
        </button>
        <button className="quiet small" onClick={onDelete} aria-label="Wirkung entfernen">
          ✕
        </button>
      </div>
      {json !== null ? (
        <label>
          JSON (für seltene Wirkungsarten)
          <textarea
            rows={4}
            value={json}
            onChange={(x) => {
              setJson(x.target.value)
              try {
                onChange(JSON.parse(x.target.value) as Effect)
              } catch {
                // only apply once the JSON is valid
              }
            }}
          />
        </label>
      ) : (
        tiles
      )}
    </div>
  )
}
function ConditionFields({
  b,
  onChange,
}: {
  b: Extract<Effect, { type: 'combat' }>['condition']
  onChange: (b: Extract<Effect, { type: 'combat' }>['condition']) => void
}) {
  const x = b ?? {}
  const set = (isNew: typeof x) => {
    const clean = Object.fromEntries(Object.entries(isNew).filter(([, v]) => v !== undefined && !(Array.isArray(v) && v.length === 0)))
    onChange(Object.keys(clean).length ? clean : undefined)
  }
  return (
    <details className="condition" open={!!b}>
      <summary>Bedingung {b ? `(${conditionText(b).replace(/: $/, '')})` : '(immer)'}</summary>
      <div className="line-row wrap">
        <label>
          Wann
          <Select
            value={x.initiated === undefined ? '' : x.initiated ? 'attack' : 'defense'}
            onChange={(e) => set({ ...x, initiated: e.target.value === '' ? undefined : e.target.value === 'attack' })}
          >
            <option value="">immer</option>
            <option value="attack">beim Angreifen</option>
            <option value="defense">beim Verteidigen</option>
          </Select>
        </label>
        <label>
          Mit Waffe
          <Select value={x.weaponType?.[0] ?? ''} onChange={(e) => set({ ...x, weaponType: e.target.value ? [e.target.value as WeaponType] : undefined })}>
            <option value="">jede</option>
            {WEAPON_TYPES.map((a) => (
              <option key={a} value={a}>
                {WEAPON_TYPE_LABEL[a]}
              </option>
            ))}
          </Select>
        </label>
        <label>
          Gegen Waffe
          <Select
            value={x.enemyWeaponType?.[0] ?? ''}
            onChange={(e) => set({ ...x, enemyWeaponType: e.target.value ? [e.target.value as WeaponType] : undefined })}
          >
            <option value="">jede</option>
            {WEAPON_TYPES.map((a) => (
              <option key={a} value={a}>
                {WEAPON_TYPE_LABEL[a]}
              </option>
            ))}
          </Select>
        </label>
        <label>
          Gegen
          <Select value={x.targetTags?.[0] ?? ''} onChange={(e) => set({ ...x, targetTags: e.target.value ? [e.target.value] : undefined })}>
            <option value="">jedes Ziel</option>
            {Object.entries(TARGET_TAG_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </label>
        <label>
          Kampftechnik
          <Select
            value={x.withArt === undefined ? '' : x.withArt ? 'with' : 'without'}
            onChange={(e) => set({ ...x, withArt: e.target.value === '' ? undefined : e.target.value === 'with' })}
          >
            <option value="">egal</option>
            <option value="with">nur mit</option>
            <option value="without">nur ohne</option>
          </Select>
        </label>
        <label>
          Wiederholung
          <Select
            value={x.targetPredictable ? 'target' : x.selfPredictable ? 'self' : ''}
            onChange={(e) =>
              set({ ...x, targetPredictable: e.target.value === 'target' || undefined, selfPredictable: e.target.value === 'self' || undefined })
            }
            title="Zweimal nacheinander dieselbe Waffe oder Technik"
          >
            <option value="">egal</option>
            <option value="target">Ziel wiederholt sich</option>
            <option value="self">Figur wiederholt sich</option>
          </Select>
        </label>
        <label className="check">
          <input type="checkbox" checked={!!x.hpFull} onChange={(e) => set({ ...x, hpFull: e.target.checked || undefined })} />
          Bei vollen HP
        </label>
        <label>
          Ab % HP
          <input
            type="number"
            min={0}
            max={100}
            className="narrow"
            value={x.hpFromPercent ?? 0}
            onChange={(e) => set({ ...x, hpFromPercent: Number(e.target.value) || undefined })}
          />
        </label>
        <label>
          Unter % HP
          <input
            type="number"
            min={0}
            max={100}
            className="narrow"
            value={x.hpBelowPercent ?? 0}
            onChange={(e) => set({ ...x, hpBelowPercent: Number(e.target.value) || undefined })}
          />
        </label>
        <label>
          Ab Entfernung
          <input
            type="number"
            min={0}
            max={9}
            className="narrow"
            value={x.distanceMin ?? 0}
            onChange={(e) => set({ ...x, distanceMin: Number(e.target.value) || undefined })}
          />
        </label>
        <label>
          Nach Feldern Bewegung
          <input
            type="number"
            min={0}
            max={20}
            className="narrow"
            value={x.movedMin ?? 0}
            onChange={(e) => set({ ...x, movedMin: Number(e.target.value) || undefined })}
          />
        </label>
      </div>
    </details>
  )
}
