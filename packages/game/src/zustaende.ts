/**
 * Zeitlich begrenzte Zustände von Einheiten (E-98/E-99): festgesetzt, handlungsunfähig, beschwert, markiert,
 * gestärkt, Tiergestalt. Erstarrung bleibt ein eigener Zähler (04 §1).
 */
import type { Seite, Spielstand } from './state.ts'

export type ZustandArt = 'festgesetzt' | 'handlungsunfaehig' | 'beschwert' | 'markiert' | 'gestaerkt' | 'tiergestalt'

export interface ZustandEintrag {
  art: ZustandArt
  /** Endet am Ende dieser Phase. Fehlt: bis er aufgehoben wird. */
  bis?: { runde: number; phase: Seite }
  /** Wer ihn verursacht hat (Name, für Protokoll und Hinweiskarte). */
  quelle?: string
}

export const ZUSTAND_NAME: Record<ZustandArt, string> = {
  festgesetzt: 'Festgesetzt',
  handlungsunfaehig: 'Handlungsunfähig',
  beschwert: 'Beschwert',
  markiert: 'Markiert',
  gestaerkt: 'Gestärkt',
  tiergestalt: 'Tiergestalt',
}

export const ZUSTAND_TEXT: Record<ZustandArt, string> = {
  festgesetzt: 'Mov 0',
  handlungsunfaehig: 'kann nicht ziehen, handeln oder kontern',
  beschwert: 'halbe Mov, kein Gegenangriff',
  markiert: 'bewegt sie sich in ihrer Phase höchstens 1 Feld, nimmt sie am Ende 30 % ihrer max HP Schaden',
  gestaerkt: 'Dex +3, Spd +3',
  tiergestalt: 'Str +5, Spd +3, Def +3, Mov +1; kämpft mit Krallen',
}

export const hatZustand = (e: { zustaende?: ZustandEintrag[] }, art: ZustandArt): boolean => !!e.zustaende?.some((z) => z.art === art)

/** Ende der nächsten eigenen Phase einer Seite (Reihenfolge je Runde: Spieler, dann Gegner). */
export function naechstesPhasenende(stand: Pick<Spielstand, 'runde' | 'phase'>, seite: Seite): { runde: number; phase: Seite } {
  if (stand.phase === seite) return { runde: stand.runde + 1, phase: seite }
  return { runde: seite === 'gegner' ? stand.runde : stand.runde + 1, phase: seite }
}

/** Ende der laufenden Phase. */
export const diesesPhasenende = (stand: Pick<Spielstand, 'runde' | 'phase'>) => ({ runde: stand.runde, phase: stand.phase })

/** Ordnungszahl einer Phase (Spieler vor Gegner je Runde). */
const ordnung = (b: { runde: number; phase: Seite }) => b.runde * 2 + (b.phase === 'gegner' ? 1 : 0)

/** Setzt einen Zustand (ersetzt einen gleichartigen; die spätere Dauer gewinnt, „ohne Ende“ schlägt alles). */
export function mitZustand(liste: ZustandEintrag[] | undefined, neu: ZustandEintrag): ZustandEintrag[] {
  const alt = (liste ?? []).find((z) => z.art === neu.art)
  let bis = neu.bis
  if (alt) bis = !alt.bis || !neu.bis ? undefined : ordnung(alt.bis) >= ordnung(neu.bis) ? alt.bis : neu.bis
  const eintrag: ZustandEintrag = { art: neu.art, ...(neu.quelle ? { quelle: neu.quelle } : {}), ...(bis ? { bis } : {}) }
  return [...(liste ?? []).filter((z) => z.art !== neu.art), eintrag]
}

/** Zustände nach dem Ende der Phase (runde, phase): abgelaufene fallen weg. */
export function nachPhasenende(liste: ZustandEintrag[] | undefined, runde: number, phase: Seite): ZustandEintrag[] | undefined {
  if (!liste?.length) return liste
  return liste.filter((z) => !z.bis || ordnung(z.bis) > ordnung({ runde, phase }))
}
