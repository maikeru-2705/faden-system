/**
 * Vorschläge für die Gegnerphase (E-78, E-79): Zug und Ziel je Gegner nach seinem Verhalten.
 * Rein und deterministisch – dieselbe Funktion zeigt der Browser als Vorschau und führt der Server aus.
 */
import { manhattan, type Forecast } from '@faden/rules'
import type { Content } from '@faden/content'
import { anwenden } from './events.ts'
import { bewegungsbereich, waffenVon } from './einheiten.ts'
import { kannHandeln, type EinheitState, type Spielstand } from './state.ts'
import { angriffVorhersage } from './befehle.ts'
import { hatZustand } from './zustaende.ts'
import { aktiveFaehigkeiten } from './faehigkeiten.ts'

export interface Vorschlag {
  id: string
  /** Zielfeld (gleich dem aktuellen = stehen bleiben). */
  feld: [number, number]
  kosten: number
  angriff: { ziel: string; waffe: string; fc: Forecast } | null
  /** Statt anzugreifen: eine Fähigkeit einsetzen (E-98). */
  faehigkeit?: { id: string; ziel?: string }
  /** Kurze Begründung für die SL. */
  text: string
}

/** Radius um den Startpunkt für „bereich_bewachen“. */
export const WACHBEREICH = 3

/** Erwarteter Schaden einer Seite (Treffer- und Krit-Chance eingerechnet). */
function erwartet(s: Forecast['attacker']): number {
  const proSchlag = s.damage * (1 + (2 * s.crit) / 100)
  return (s.hit / 100) * proSchlag * s.attacks * s.strikes
}

/** Die Gegner, die in dieser Phase noch handeln können (in fester Reihenfolge). */
export function offeneGegner(stand: Spielstand): EinheitState[] {
  return Object.values(stand.einheiten)
    .filter((e) => e.seite === 'gegner' && kannHandeln(e) && !e.hatGehandelt)
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
}

export function gegnerVorschlag(c: Content, stand: Spielstand, id: string): Vorschlag | null {
  const e = stand.einheiten[id]
  if (!e || e.seite !== 'gegner' || !kannHandeln(e) || e.hatGehandelt) return null
  const verhalten = e.verhalten ?? 'angreifen'
  const hier: [number, number] = [e.x, e.y]
  const bleiben: Vorschlag = { id, feld: hier, kosten: 0, angriff: null, text: 'wartet' }
  if (verhalten === 'ignoriert') return { ...bleiben, text: 'greift nicht ein' }

  const start = e.start ?? hier
  const imBereich = ([x, y]: [number, number]) => manhattan({ x, y }, { x: start[0], y: start[1] }) <= WACHBEREICH
  const bereich = verhalten === 'halten' || e.hatBewegt ? new Map([[`${e.x},${e.y}`, 0]]) : bewegungsbereich(c, stand, id)
  const felder = [...bereich.entries()]
    .map(([k, kosten]) => ({ feld: k.split(',').map(Number) as [number, number], kosten }))
    .filter(({ feld }) => verhalten !== 'bereich_bewachen' || imBereich(feld))
  const ziele = Object.values(stand.einheiten).filter((u) => u.aktiv && u.seite === 'spieler' && !u.amBoden && !hatZustand(u, 'katze'))
  if (ziele.length === 0) return { ...bleiben, text: 'kein Ziel' }

  // Alle Angriffe aus allen erreichbaren Feldern bewerten
  let bester: { wert: number; v: Vorschlag } | null = null
  for (const { feld, kosten } of felder) {
    const gezogen =
      feld[0] === e.x && feld[1] === e.y ? stand : anwenden(stand, { typ: 'einheit/bewegt', id, x: feld[0], y: feld[1], kosten })
    for (const z of ziele) {
      for (const w of waffenVon(c, e)) {
        const fc = angriffVorhersage(c, gezogen, id, z.id, w)
        if (typeof fc === 'string') continue
        const schaden = erwartet(fc.attacker)
        const sieg = fc.attacker.damage * fc.attacker.attacks * fc.attacker.strikes >= z.hp ? 50 * (fc.attacker.hit / 100) : 0
        const gegen = fc.defender ? erwartet(fc.defender) : 0
        const wert = schaden + sieg - gegen / 2 - kosten * 0.01
        if (!bester || wert > bester.wert) {
          const art = fc.attacker.attacks === 2 ? ' ×2' : ''
          bester = {
            wert,
            v: {
              id,
              feld,
              kosten,
              angriff: { ziel: z.id, waffe: w, fc },
              text: `greift ${z.name} an: ${fc.attacker.damage}${art} Schaden, ${fc.attacker.hit} % Treffer${fc.attacker.crit ? `, ${fc.attacker.crit} % Krit` : ''}`,
            },
          }
        }
      }
    }
  }
  // Fähigkeiten (E-98): von jedem Feld aus bewerten; besser als der beste Angriff → einsetzen
  for (const { feld, kosten } of felder) {
    const gezogen = feld[0] === e.x && feld[1] === e.y ? stand : anwenden(stand, { typ: 'einheit/bewegt', id, x: feld[0], y: feld[1], kosten })
    for (const a of aktiveFaehigkeiten(c, gezogen, id)) {
      if (!a.automatisch || a.gesperrt) continue
      const optionen = a.ziele === 'selbst' ? [] : a.ziele
      for (const o of optionen) {
        const wert = (o.wert ?? 0) - kosten * 0.01
        if (wert <= 0 || (bester && wert <= bester.wert)) continue
        bester = { wert, v: { id, feld, kosten, angriff: null, faehigkeit: { id: a.id, ziel: o.id }, text: `${a.name}: ${o.text}` } }
      }
    }
  }
  if (bester) return bester.v
  if (verhalten === 'halten') return { ...bleiben, text: 'hält die Stellung (niemand in Reichweite)' }

  // Kein Angriff möglich: auf das nächste Ziel zurücken (bei „bereich_bewachen“ nur, wenn es nahe am Bereich ist)
  const abstand = ([x, y]: [number, number]) => Math.min(...ziele.map((z) => manhattan({ x, y }, z)))
  if (verhalten === 'bereich_bewachen' && Math.min(...ziele.map((z) => manhattan(z, { x: start[0], y: start[1] }))) > WACHBEREICH * 2) {
    return { ...bleiben, text: 'bewacht seinen Bereich' }
  }
  const ziel = felder.reduce((a, b) => (abstand(b.feld) < abstand(a.feld) || (abstand(b.feld) === abstand(a.feld) && b.kosten < a.kosten) ? b : a))
  if (ziel.feld[0] === e.x && ziel.feld[1] === e.y) return { ...bleiben, text: 'kommt nicht näher heran' }
  const naechster = ziele.reduce((a, b) => (manhattan(b, { x: ziel.feld[0], y: ziel.feld[1] }) < manhattan(a, { x: ziel.feld[0], y: ziel.feld[1] }) ? b : a))
  return { id, feld: ziel.feld, kosten: ziel.kosten, angriff: null, text: `rückt auf ${naechster.name} vor` }
}
