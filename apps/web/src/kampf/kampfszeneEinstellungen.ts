import { useEffect, useState } from 'react'
import { WEAPON_TYPES, type WeaponType } from '@faden/rules'

export type Angriffseffekt = 'waffenart' | 'schnitt' | 'stich' | 'pfeil' | 'magie' | 'impuls' | 'aus'
export type KritTeil = 'cutin' | 'aufladen' | 'einschlag'

export interface KampfszeneEinstellungen {
  angriffTempo: number
  kritTempo: number
  angriffseffekte: Record<WeaponType, Angriffseffekt>
  kritTeile: Record<KritTeil, boolean>
}

type Patch = Partial<Omit<KampfszeneEinstellungen, 'angriffseffekte' | 'kritTeile'>> & {
  angriffseffekte?: Partial<Record<WeaponType, Angriffseffekt>>
  kritTeile?: Partial<Record<KritTeil, boolean>>
}

const SCHLUESSEL = 'faden_kampfszene_einstellungen'
const ALTER_SCHLUESSEL = 'faden_kampfszene_tempo'
const OPTIONEN: readonly Angriffseffekt[] = ['waffenart', 'schnitt', 'stich', 'pfeil', 'magie', 'impuls', 'aus']
/** Krit-Einblendung (Porträt, Schriftzug); muss zur Dauer in kampfszene.css passen. */
export const KRIT_CUTIN_MS = 900
/** Aufladen (Aura, Glanz) vor dem Krit-Move. */
export const KRIT_AUFLADEN_MS = 360
/** Krit-Move bis zum Einschlag: Bewegung bzw. Geschossflug enden genau hier (Treffer, Zahl, Blitz). */
export const KRIT_TREFFER_MS = 300
/** Krit-Move vom Start bis zum nächsten Schlag (Einschlag plus Nachwirkung). */
export const KRIT_SCHLAG_MS = 1150
const STANDARD: KampfszeneEinstellungen = {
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
let einstellungen = lies()
const hoerer = new Set<(v: KampfszeneEinstellungen) => void>()

function begrenzeTempo(v: unknown) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0.6, Math.min(1.6, v)) : 1
}

function istAngriffseffekt(v: unknown): v is Angriffseffekt {
  return typeof v === 'string' && OPTIONEN.includes(v as Angriffseffekt)
}

function lies(): KampfszeneEinstellungen {
  try {
    const gespeicherterWert = localStorage.getItem(SCHLUESSEL)
    const v = JSON.parse(gespeicherterWert ?? 'null') as Partial<KampfszeneEinstellungen> | null
    const alt = gespeicherterWert === null
      ? JSON.parse(localStorage.getItem(ALTER_SCHLUESSEL) ?? 'null') as { angriff?: unknown; krit?: unknown } | null
      : null
    const angriffseffekte = { ...STANDARD.angriffseffekte }
    for (const art of WEAPON_TYPES) {
      const effekt = v?.angriffseffekte?.[art]
      if (istAngriffseffekt(effekt)) angriffseffekte[art] = effekt
    }
    return {
      angriffTempo: begrenzeTempo(v?.angriffTempo ?? alt?.angriff),
      kritTempo: begrenzeTempo(v?.kritTempo ?? alt?.krit),
      angriffseffekte,
      kritTeile: {
        cutin: v?.kritTeile?.cutin === false ? false : true,
        aufladen: v?.kritTeile?.aufladen === false ? false : true,
        einschlag: v?.kritTeile?.einschlag === false ? false : true,
      },
    }
  } catch {
    return STANDARD
  }
}

export function leseKampfszeneEinstellungen() {
  return einstellungen
}

export function kritAblaufZeiten(startMs: number, tempo: number) {
  const t = begrenzeTempo(tempo)
  return {
    animationStart: startMs,
    treffer: startMs + KRIT_TREFFER_MS / t,
    naechsterSchlag: startMs + KRIT_SCHLAG_MS / t,
  }
}

export function setzeKampfszeneEinstellungen(patch: Patch) {
  einstellungen = {
    ...einstellungen,
    ...patch,
    angriffTempo: patch.angriffTempo === undefined ? einstellungen.angriffTempo : begrenzeTempo(patch.angriffTempo),
    kritTempo: patch.kritTempo === undefined ? einstellungen.kritTempo : begrenzeTempo(patch.kritTempo),
    angriffseffekte: { ...einstellungen.angriffseffekte, ...patch.angriffseffekte },
    kritTeile: { ...einstellungen.kritTeile, ...patch.kritTeile },
  }
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify(einstellungen))
  } catch {
    /* Nur browserlokal; die aktuelle Sitzung behält den Wert. */
  }
  hoerer.forEach((h) => h(einstellungen))
}

export function setzeKampfszeneStandard() {
  einstellungen = {
    ...STANDARD,
    angriffseffekte: { ...STANDARD.angriffseffekte },
    kritTeile: { ...STANDARD.kritTeile },
  }
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify(einstellungen))
  } catch {
    /* Nur browserlokal; die aktuelle Sitzung behält den Wert. */
  }
  hoerer.forEach((h) => h(einstellungen))
}

export function useKampfszeneEinstellungen() {
  const [v, setV] = useState(einstellungen)
  useEffect(() => {
    hoerer.add(setV)
    return () => void hoerer.delete(setV)
  }, [])
  return v
}
