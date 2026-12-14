import { useEffect, useState } from 'react'
import { WEAPON_TYPES, type WeaponType } from '@faden/rules'

export type AttackEffect = 'weapon' | 'slash' | 'thrust' | 'arrow' | 'magic' | 'pulse' | 'off'
export type CritPart = 'cutin' | 'charge' | 'impact'

/** Values saved before the English rename. */
const LEGACY_EFFECTS: Record<string, AttackEffect> = {
  waffenart: 'weapon',
  schnitt: 'slash',
  stich: 'thrust',
  pfeil: 'arrow',
  magie: 'magic',
  impuls: 'pulse',
  aus: 'off',
}
const LEGACY_CRIT_PARTS: Record<string, CritPart> = { aufladen: 'charge', einschlag: 'impact' }

export interface CombatSceneSettings {
  attackSpeed: number
  critSpeed: number
  attackEffects: Record<WeaponType, AttackEffect>
  critParts: Record<CritPart, boolean>
}

type Patch = Partial<Omit<CombatSceneSettings, 'attackEffects' | 'critParts'>> & {
  attackEffects?: Partial<Record<WeaponType, AttackEffect>>
  critParts?: Partial<Record<CritPart, boolean>>
}

const KEY = 'faden_combat_scene_settings'
const OLD_KEY = 'faden_combat_scene_speed'
const OPTIONS: readonly AttackEffect[] = ['weapon', 'slash', 'thrust', 'arrow', 'magic', 'pulse', 'off']
/** Crit overlay (portrait, lettering); must match the duration in combatScene.css. */
export const CRIT_CUTIN_MS = 900
/** Charge-up (aura, glow) before the crit move. */
export const CRIT_CHARGE_MS = 360
/** Crit move up to the impact: motion or projectile flight ends exactly here (hit, number, flash). */
export const CRIT_HIT_MS = 300
/** Crit move from the start to the next strike (impact plus aftermath). */
export const CRIT_STRIKE_MS = 1150
const DEFAULTS: CombatSceneSettings = {
  attackSpeed: 1,
  critSpeed: 1,
  attackEffects: {
    sword: 'weapon',
    lance: 'weapon',
    axe: 'weapon',
    bow: 'weapon',
    fist: 'weapon',
    white_magic: 'weapon',
    black_magic: 'weapon',
    staff: 'weapon',
  },
  critParts: { cutin: true, charge: true, impact: true },
}
let settings = read()
const listener = new Set<(v: CombatSceneSettings) => void>()

function limitSpeed(v: unknown) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0.6, Math.min(1.6, v)) : 1
}

function isAttackEffect(v: unknown): v is AttackEffect {
  return typeof v === 'string' && OPTIONS.includes(v as AttackEffect)
}

function read(): CombatSceneSettings {
  try {
    const storedValue = localStorage.getItem(KEY)
    const v = upcastStored(JSON.parse(storedValue ?? 'null') as Partial<CombatSceneSettings> | null)
    const old = storedValue === null ? (JSON.parse(localStorage.getItem(OLD_KEY) ?? 'null') as { attack?: unknown; crit?: unknown } | null) : null
    const attackEffects = { ...DEFAULTS.attackEffects }
    for (const kind of WEAPON_TYPES) {
      const effect = v?.attackEffects?.[kind]
      if (isAttackEffect(effect)) attackEffects[kind] = effect
    }
    return {
      attackSpeed: limitSpeed(v?.attackSpeed ?? old?.attack),
      critSpeed: limitSpeed(v?.critSpeed ?? old?.crit),
      attackEffects,
      critParts: {
        cutin: v?.critParts?.cutin === false ? false : true,
        charge: v?.critParts?.charge === false ? false : true,
        impact: v?.critParts?.impact === false ? false : true,
      },
    }
  } catch {
    return DEFAULTS
  }
}

/** Magic kinds before they were renamed for what they do (data version 3). */
const LEGACY_KINDS: Record<string, string> = { wish_magic: 'white_magic', will_magic: 'black_magic' }

/** Settings saved before the English rename use German effect names and crit part keys; older ones the old magic kinds. */
function upcastStored(v: Partial<CombatSceneSettings> | null): Partial<CombatSceneSettings> | null {
  if (!v) return v
  const effects = Object.fromEntries(
    Object.entries((v.attackEffects ?? {}) as Record<string, string>).map(([k, e]) => [LEGACY_KINDS[k] ?? k, LEGACY_EFFECTS[e] ?? e]),
  ) as CombatSceneSettings['attackEffects']
  const parts = Object.fromEntries(
    Object.entries((v.critParts ?? {}) as Record<string, boolean>).map(([k, on]) => [LEGACY_CRIT_PARTS[k] ?? k, on]),
  ) as CombatSceneSettings['critParts']
  return { ...v, attackEffects: effects, critParts: parts }
}

export function readCombatSceneSettings() {
  return settings
}

export function critTimings(startMs: number, speed: number) {
  const t = limitSpeed(speed)
  return {
    animationStart: startMs,
    hits: startMs + CRIT_HIT_MS / t,
    nextStrike: startMs + CRIT_STRIKE_MS / t,
  }
}

export function setCombatSceneSettings(patch: Patch) {
  settings = {
    ...settings,
    ...patch,
    attackSpeed: patch.attackSpeed === undefined ? settings.attackSpeed : limitSpeed(patch.attackSpeed),
    critSpeed: patch.critSpeed === undefined ? settings.critSpeed : limitSpeed(patch.critSpeed),
    attackEffects: { ...settings.attackEffects, ...patch.attackEffects },
    critParts: { ...settings.critParts, ...patch.critParts },
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    /* Browser-local only; the current session keeps the value. */
  }
  listener.forEach((h) => h(settings))
}

export function resetCombatSceneSettings() {
  settings = {
    ...DEFAULTS,
    attackEffects: { ...DEFAULTS.attackEffects },
    critParts: { ...DEFAULTS.critParts },
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    /* Browser-local only; the current session keeps the value. */
  }
  listener.forEach((h) => h(settings))
}

export function useCombatSceneSettings() {
  const [v, setV] = useState(settings)
  useEffect(() => {
    listener.add(setV)
    return () => void listener.delete(setV)
  }, [])
  return v
}
