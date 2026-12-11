import { useEffect, useState } from 'react'
import { WEAPON_TYPES, type WeaponType } from '@faden/rules'

export type AttackEffect = 'waffenart' | 'schnitt' | 'stich' | 'pfeil' | 'magie' | 'impuls' | 'aus'
export type CritPart = 'cutin' | 'aufladen' | 'einschlag'

export interface CombatSceneSettings {
  angriffTempo: number
  kritTempo: number
  angriffseffekte: Record<WeaponType, AttackEffect>
  kritTeile: Record<CritPart, boolean>
}

type Patch = Partial<Omit<CombatSceneSettings, 'angriffseffekte' | 'kritTeile'>> & {
  angriffseffekte?: Partial<Record<WeaponType, AttackEffect>>
  kritTeile?: Partial<Record<CritPart, boolean>>
}

const KEY = 'faden_kampfszene_einstellungen'
const OLD_KEY = 'faden_kampfszene_tempo'
const OPTIONS: readonly AttackEffect[] = ['waffenart', 'schnitt', 'stich', 'pfeil', 'magie', 'impuls', 'aus']
/** Krit-Einblendung (Porträt, Schriftzug); muss zur Dauer in kampfszene.css passen. */
export const CRIT_CUTIN_MS = 900
/** Aufladen (Aura, Glanz) vor dem Krit-Move. */
export const CRIT_CHARGE_MS = 360
/** Krit-Move bis zum Einschlag: Bewegung bzw. Geschossflug enden genau hier (Treffer, Zahl, Blitz). */
export const CRIT_HIT_MS = 300
/** Krit-Move vom Start bis zum nächsten Schlag (Einschlag plus Nachwirkung). */
export const CRIT_STRIKE_MS = 1150
const DEFAULTS: CombatSceneSettings = {
  angriffTempo: 1,
  kritTempo: 1,
  angriffseffekte: {
    schwert: 'waffenart',
    lanze: 'waffenart',
    axt: 'waffenart',
    bogen: 'waffenart',
    faust: 'waffenart',
    wunschmagie: 'waffenart',
    willensmagie: 'waffenart',
    stab: 'waffenart',
  },
  kritTeile: { cutin: true, aufladen: true, einschlag: true },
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
    const v = JSON.parse(storedValue ?? 'null') as Partial<CombatSceneSettings> | null
    const old = storedValue === null ? (JSON.parse(localStorage.getItem(OLD_KEY) ?? 'null') as { angriff?: unknown; krit?: unknown } | null) : null
    const attackEffects = { ...DEFAULTS.angriffseffekte }
    for (const kind of WEAPON_TYPES) {
      const effect = v?.angriffseffekte?.[kind]
      if (isAttackEffect(effect)) attackEffects[kind] = effect
    }
    return {
      angriffTempo: limitSpeed(v?.angriffTempo ?? old?.angriff),
      kritTempo: limitSpeed(v?.kritTempo ?? old?.krit),
      angriffseffekte: attackEffects,
      kritTeile: {
        cutin: v?.kritTeile?.cutin === false ? false : true,
        aufladen: v?.kritTeile?.aufladen === false ? false : true,
        einschlag: v?.kritTeile?.einschlag === false ? false : true,
      },
    }
  } catch {
    return DEFAULTS
  }
}

export function readCombatSceneSettings() {
  return settings
}

export function critTimings(startMs: number, speed: number) {
  const t = limitSpeed(speed)
  return {
    animationStart: startMs,
    treffer: startMs + CRIT_HIT_MS / t,
    naechsterSchlag: startMs + CRIT_STRIKE_MS / t,
  }
}

export function setCombatSceneSettings(patch: Patch) {
  settings = {
    ...settings,
    ...patch,
    angriffTempo: patch.angriffTempo === undefined ? settings.angriffTempo : limitSpeed(patch.angriffTempo),
    kritTempo: patch.kritTempo === undefined ? settings.kritTempo : limitSpeed(patch.kritTempo),
    angriffseffekte: { ...settings.angriffseffekte, ...patch.angriffseffekte },
    kritTeile: { ...settings.kritTeile, ...patch.kritTeile },
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    /* Nur browserlokal; die aktuelle Sitzung behält den Wert. */
  }
  listener.forEach((h) => h(settings))
}

export function resetCombatSceneSettings() {
  settings = {
    ...DEFAULTS,
    angriffseffekte: { ...DEFAULTS.angriffseffekte },
    kritTeile: { ...DEFAULTS.kritTeile },
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    /* Nur browserlokal; die aktuelle Sitzung behält den Wert. */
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
