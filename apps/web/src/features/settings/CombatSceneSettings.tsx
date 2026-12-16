/** Settings › Kampfszenen: when fight scenes show, attack effects per weapon type, crit parts and speed. Stored in this browser. */
import { WEAPON_TYPE_LABEL } from '@faden/content'
import { Select } from '../../components/Select.tsx'
import { WEAPON_TYPES, type WeaponType } from '@faden/rules'
import { setCombatSceneSettings, resetCombatSceneSettings, useCombatSceneSettings, type AttackEffect } from '../combat/combatSceneSettings.ts'
import { useSceneSetting, writeSceneSetting, type SceneSetting } from '../combat/CombatScene.tsx'

const EFFECTS: Array<[AttackEffect, string]> = [
  ['weapon', 'Waffenstandard'],
  ['slash', 'Schnitt'],
  ['thrust', 'Stich'],
  ['arrow', 'Pfeil'],
  ['magic', 'Magie'],
  ['pulse', 'Impuls'],
  ['off', 'Aus'],
]

export function CombatSceneSettings() {
  const scene = useSceneSetting()
  const c = useCombatSceneSettings()
  const changed =
    c.attackSpeed !== 1 || c.critSpeed !== 1 || WEAPON_TYPES.some((kind) => c.attackEffects[kind] !== 'weapon') || Object.values(c.critParts).some((an) => !an)

  return (
    <>
      <label className="setting-row">
        <span className="setting-label">Kampfszenen zeigen</span>
        <Select value={scene} onChange={(e) => writeSceneSetting(e.target.value as SceneSetting)}>
          <option value="on">immer</option>
          <option value="bosses">nur bei Bossen</option>
          <option value="off">nie</option>
        </Select>
      </label>

      <h4 className="setting-subhead">Tempo</h4>
      <label className="setting-row">
        <span className="setting-label">Angriffe</span>
        <input
          type="range"
          min={0.6}
          max={1.6}
          step={0.1}
          value={c.attackSpeed}
          aria-label="Tempo der Angriffsanimationen"
          onChange={(ev) => setCombatSceneSettings({ attackSpeed: Number(ev.target.value) })}
        />
        <span className="muted setting-value">{c.attackSpeed.toFixed(1)}×</span>
      </label>
      <label className="setting-row">
        <span className="setting-label">Kritische Treffer</span>
        <input
          type="range"
          min={0.6}
          max={1.6}
          step={0.1}
          value={c.critSpeed}
          aria-label="Tempo der Krit-Animationen"
          onChange={(ev) => setCombatSceneSettings({ critSpeed: Number(ev.target.value) })}
        />
        <span className="muted setting-value">{c.critSpeed.toFixed(1)}×</span>
      </label>

      <h4 className="setting-subhead">Kritische Treffer</h4>
      <div className="crit-options">
        <label>
          <input type="checkbox" checked={c.critParts.cutin} onChange={(ev) => setCombatSceneSettings({ critParts: { cutin: ev.target.checked } })} />
          Krit-Balken
        </label>
        <label>
          <input type="checkbox" checked={c.critParts.charge} onChange={(ev) => setCombatSceneSettings({ critParts: { charge: ev.target.checked } })} />
          Aufladen und Aura
        </label>
        <label>
          <input type="checkbox" checked={c.critParts.impact} onChange={(ev) => setCombatSceneSettings({ critParts: { impact: ev.target.checked } })} />
          Einschlag
        </label>
      </div>

      <h4 className="setting-subhead">Angriffseffekt je Waffenart</h4>
      <div className="weapons-effects">
        {WEAPON_TYPES.map((kind: WeaponType) => (
          <label className="weapons-effect" key={kind}>
            <span>{WEAPON_TYPE_LABEL[kind]}</span>
            <Select
              value={c.attackEffects[kind]}
              aria-label={`${WEAPON_TYPE_LABEL[kind]} Angriffseffekt`}
              onChange={(ev) => setCombatSceneSettings({ attackEffects: { [kind]: ev.target.value as AttackEffect } })}
            >
              {EFFECTS.map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </Select>
          </label>
        ))}
      </div>

      {changed && (
        <div>
          <button className="quiet" onClick={resetCombatSceneSettings}>
            Auf Standard zurücksetzen
          </button>
        </div>
      )}
    </>
  )
}
