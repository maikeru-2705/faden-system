/**
 * Ereignisse und Reducer. Ereignisse sind Fakten mit allen Würfelergebnissen;
 * der Reducer ist rein und deterministisch, damit Server und Browser denselben Stand haben.
 */
import type { DownedState, Strike } from '@faden/rules'
import type { EinheitState, Seite, Spielstand } from './state.ts'
import { leererStand } from './state.ts'

export interface KampfFolge {
  id: string
  hp: number
  /** Auf 0 HP gefallen: Spielerseite → am Boden, Gegner → gefallen. */
  amBoden: DownedState | null
  gefallen: boolean
}

export type Ereignis =
  | { typ: 'begegnung/gestartet'; begegnung: string; karte: string; einheiten: EinheitState[]; keinRueckzug: boolean }
  | { typ: 'begegnung/beendet' }
  | { typ: 'zuteilung/gesetzt'; figur: string; spieler: string | null; spielerName?: string }
  | { typ: 'einheit/bewegt'; id: string; x: number; y: number; kosten: number }
  | { typ: 'einheit/waffe'; id: string; waffe: string }
  | {
      typ: 'kampf'
      angreifer: string
      verteidiger: string
      distanz: number
      kunst: string | null
      waffe: string
      schlaege: Strike[]
      folgen: KampfFolge[]
      /** Haltbarkeitsverbrauch durch die Kampfkunst. */
      haltbarkeit: number
    }
  | { typ: 'heilung'; von: string; ziel: string; stab: string; menge: number; hpDanach: number; stehtAuf: boolean }
  | { typ: 'wachgeruettelt'; von: string; ziel: string; erstarrungDanach: number }
  | { typ: 'gewartet'; id: string }
  | {
      typ: 'phase/gewechselt'
      phase: Seite
      runde: number
      /** Countdown-Ergebnisse zu Beginn der neuen Phase (01 §5.1). */
      amBoden: Array<{ id: string; zustand: DownedState | null; erstarrung: number; aktiv: boolean; status: EinheitState['status'] }>
    }
  | { typ: 'sl/einheit'; id: string; patch: Partial<Pick<EinheitState, 'x' | 'y' | 'hp' | 'erstarrung' | 'aktiv' | 'hatGehandelt' | 'hatBewegt' | 'amBoden' | 'status' | 'waffe'>> }
  | { typ: 'probe'; von: string; wer: string; wert: string; chance: number; wurf: number; erfolg: boolean; gross: boolean; patzer: boolean; notiz?: string }
  | { typ: 'chat'; von: string; text: string; nurSl?: boolean }

/** Ereignis mit Laufnummer und Zeitpunkt, wie es gespeichert und verschickt wird. */
export interface GespeichertesEreignis {
  seq: number
  zeit: string
  von: string
  ereignis: Ereignis
}

const mitEinheit = (s: Spielstand, id: string, f: (e: EinheitState) => EinheitState): Spielstand => {
  const e = s.einheiten[id]
  if (!e) return s
  return { ...s, einheiten: { ...s.einheiten, [id]: f(e) } }
}

const merkeAktion = (e: EinheitState, schluessel: string): string[] => [...e.aktionen, schluessel].slice(-2)

export function anwenden(stand: Spielstand, ev: Ereignis): Spielstand {
  const s = { ...stand, seq: stand.seq + 1 }
  switch (ev.typ) {
    case 'begegnung/gestartet':
      return {
        ...s,
        begegnung: ev.begegnung,
        karte: ev.karte,
        runde: 1,
        phase: 'spieler',
        einheiten: Object.fromEntries(ev.einheiten.map((e) => [e.id, e])),
        regeln: { keinRueckzug: ev.keinRueckzug },
      }
    case 'begegnung/beendet':
      return { ...s, begegnung: null, karte: null, runde: 0, einheiten: {} }
    case 'zuteilung/gesetzt': {
      const einheiten = { ...s.einheiten }
      const id = `figur:${ev.figur}`
      if (einheiten[id]) einheiten[id] = { ...einheiten[id]!, spielerId: ev.spieler }
      return { ...s, zuteilung: { ...s.zuteilung, [ev.figur]: ev.spieler }, einheiten }
    }
    case 'einheit/bewegt':
      return mitEinheit(s, ev.id, (e) => ({ ...e, x: ev.x, y: ev.y, hatBewegt: true, bewegt: e.bewegt + ev.kosten }))
    case 'einheit/waffe':
      return mitEinheit(s, ev.id, (e) => ({ ...e, waffe: ev.waffe }))
    case 'kampf': {
      let next = mitEinheit(s, ev.angreifer, (e) => ({
        ...e,
        hatGehandelt: true,
        aktionen: merkeAktion(e, ev.kunst ? `kunst:${ev.kunst}` : `waffe:${ev.waffe}`),
        haltbarkeit: ev.haltbarkeit
          ? { ...e.haltbarkeit, [ev.waffe]: Math.max(0, (e.haltbarkeit[ev.waffe] ?? 0) - ev.haltbarkeit) }
          : e.haltbarkeit,
      }))
      for (const f of ev.folgen) {
        next = mitEinheit(next, f.id, (e) => ({
          ...e,
          hp: f.hp,
          amBoden: f.amBoden ?? e.amBoden,
          ...(f.gefallen ? { aktiv: false, status: 'gefallen' as const } : {}),
        }))
      }
      return next
    }
    case 'heilung': {
      const next = mitEinheit(s, ev.von, (e) => ({ ...e, hatGehandelt: true, aktionen: merkeAktion(e, 'keine') }))
      return mitEinheit(next, ev.ziel, (e) => ({
        ...e,
        hp: ev.hpDanach,
        ...(ev.stehtAuf ? { amBoden: null, aufgestandenGenutzt: true, hatGehandelt: true } : {}),
      }))
    }
    case 'wachgeruettelt': {
      const next = mitEinheit(s, ev.von, (e) => ({ ...e, hatGehandelt: true, aktionen: merkeAktion(e, 'keine') }))
      return mitEinheit(next, ev.ziel, (e) => ({ ...e, erstarrung: ev.erstarrungDanach }))
    }
    case 'gewartet':
      return mitEinheit(s, ev.id, (e) => ({ ...e, hatGehandelt: true, aktionen: merkeAktion(e, 'keine') }))
    case 'phase/gewechselt': {
      const einheiten: Record<string, EinheitState> = {}
      for (const e of Object.values(s.einheiten)) {
        const neu = e.seite === ev.phase ? { ...e, hatBewegt: false, hatGehandelt: false, bewegt: 0 } : e
        einheiten[e.id] = neu
      }
      for (const b of ev.amBoden) {
        const e = einheiten[b.id]
        if (e) einheiten[b.id] = { ...e, amBoden: b.zustand, erstarrung: b.erstarrung, aktiv: b.aktiv, status: b.status }
      }
      return { ...s, phase: ev.phase, runde: ev.runde, einheiten }
    }
    case 'sl/einheit':
      return mitEinheit(s, ev.id, (e) => ({ ...e, ...ev.patch }))
    case 'probe':
    case 'chat':
      return s
  }
}

/** Stand aus einer Ereignisfolge neu aufbauen (z. B. nach „Rückgängig“). */
export function aufbauen(ereignisse: readonly Ereignis[], start: Spielstand = leererStand()): Spielstand {
  return ereignisse.reduce(anwenden, start)
}
