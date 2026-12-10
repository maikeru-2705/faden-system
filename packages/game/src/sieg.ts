/**
 * Siegbedingungen (E-84): für alle sichtbarer Text mit Fortschritt, automatisch geprüft.
 * Eine erfüllte Bedingung genügt („oder“). Ist eine erfüllt, steht der Sieg fest (E-138, `ausgangPruefen`);
 * abschließen bleibt Sache der SL (E-80).
 */
import type { Content, Sieg } from '@faden/content'
import { SPONTAN, type Ausgang, type EinheitState, type Spielstand } from './state.ts'

export interface SiegZeile {
  text: string
  fortschritt: string
  erfuellt: boolean
}

export interface SiegStand {
  zeilen: SiegZeile[]
  erfuellt: boolean
  /** Keine automatische Bedingung: die SL sagt das Ziel an. */
  nurSl: boolean
}

/** Besiegt = vom Feld (gefallen/zurückgezogen) oder ganz erstarrt; wartende Verstärkung zählt als noch nicht besiegt. */
export const besiegt = (e: EinheitState) => (!e.aktiv && e.status !== 'wartet_auf_einsatz') || e.erstarrung >= 4

export function siegStand(c: Content, stand: Spielstand): SiegStand | null {
  const b = stand.begegnung ? c.begegnungen.get(stand.begegnung) : undefined
  if (!b) return null
  const karte = c.karten.get(b.karte)
  const gegner = Object.values(stand.einheiten).filter((e) => e.seite === 'gegner')
  const spieler = Object.values(stand.einheiten).filter((e) => e.seite === 'spieler' && e.aktiv)
  const zeile = (s: Sieg): SiegZeile => {
    switch (s.art) {
      case 'alle_besiegen': {
        const weg = gegner.filter(besiegt).length
        return { text: 'Alle Gegner besiegen', fortschritt: `${weg}/${gegner.length} besiegt`, erfuellt: gegner.length > 0 && weg === gegner.length }
      }
      case 'besiegen': {
        const ziele = gegner.filter((e) => e.quelle.kind === 'gegner' && e.quelle.vorlage === s.vorlage)
        const name = c.gegner.get(s.vorlage)?.name ?? s.vorlage
        const weg = ziele.filter(besiegt).length
        return {
          text: `${name} besiegen`,
          fortschritt: ziele.length > 1 ? `${weg}/${ziele.length} besiegt` : weg ? 'besiegt' : 'steht noch',
          erfuellt: ziele.length > 0 && weg === ziele.length,
        }
      }
      case 'feld_erreichen': {
        const zone = karte?.zonen.find((z) => z.id === s.zone)
        const felder = new Set(zone?.felder.map(([x, y]) => `${x},${y}`) ?? [])
        const drin = spieler.filter((e) => !e.amBoden && felder.has(`${e.x},${e.y}`)).length
        const frist = s.bisRunde ? ` bis zum Ende von Runde ${s.bisRunde}` : ''
        const wer = s.wer === 'alle' ? 'Alle Figuren' : 'Eine Figur'
        const zeitVorbei = s.bisRunde !== undefined && stand.runde > s.bisRunde
        // Erst nach der Barriere (E-124: die Naht öffnet sich, wenn Omnis' Kreise gebrochen sind)
        const b = s.nachBarriere
          ? Object.values(stand.einheiten).find((e) => e.quelle.kind === 'gegner' && e.quelle.vorlage === s.nachBarriere && e.barriere)
          : undefined
        const offen = !s.nachBarriere || (b?.barriere?.kreise ?? 0) <= 0
        const bName = s.nachBarriere ? (c.gegner.get(s.nachBarriere)?.name ?? s.nachBarriere) : ''
        return {
          text: `${wer}: ${zone?.name ?? s.zone} erreichen${frist}${s.nachBarriere ? `, sobald die Kreise von ${bName} gebrochen sind` : ''}`,
          fortschritt: `${drin}/${spieler.length} dort${s.bisRunde ? ` · Runde ${Math.min(stand.runde, s.bisRunde)}/${s.bisRunde}` : ''}${b?.barriere ? ` · Kreise ${b.barriere.kreise} übrig` : ''}`,
          erfuellt: offen && !zeitVorbei && (s.wer === 'alle' ? spieler.length > 0 && drin === spieler.length : drin > 0),
        }
      }
      case 'ueberleben': {
        // Erfüllt, sobald Runde n vorbei ist (also ab der Spielerphase von Runde n + 1)
        const geschafft = stand.runde > s.runden
        return {
          text: `Bis zum Ende von Runde ${s.runden} durchhalten`,
          fortschritt: `Runde ${Math.min(stand.runde, s.runden)}/${s.runden}`,
          erfuellt: geschafft,
        }
      }
    }
  }
  const zeilen = b.sieg.map(zeile)
  return { zeilen, erfuellt: zeilen.some((z) => z.erfuellt), nurSl: zeilen.length === 0 }
}

/**
 * Steht der Ausgang fest (E-138)? Sieg: eine Siegbedingung ist erfüllt (spontaner Kampf: alle Gegner besiegt).
 * Niederlage: kein Held steht mehr (alle gefallen, am Boden, zurückgezogen oder ganz erstarrt).
 * Nicht während der Aufstellung, nicht wenn die SL zurückgenommen hat.
 */
export function ausgangPruefen(c: Content, stand: Spielstand): Ausgang | null {
  if (!stand.begegnung || stand.ausgang || stand.ausgangAus || stand.aufstellung) return null
  const einheiten = Object.values(stand.einheiten)
  const helden = einheiten.filter((e) => e.seite === 'spieler' && e.status !== 'wartet_auf_einsatz')
  if (helden.length > 0 && helden.every((e) => !e.aktiv || e.amBoden !== null || e.erstarrung >= 4))
    return { art: 'niederlage', grund: 'Keiner der Helden steht mehr.', auto: true }
  const s = siegStand(c, stand)
  if (s?.erfuellt)
    return {
      art: 'sieg',
      grund: s.zeilen
        .filter((z) => z.erfuellt)
        .map((z) => z.text)
        .join(' · '),
      auto: true,
    }
  if (!s && stand.begegnung === SPONTAN) {
    const gegner = einheiten.filter((e) => e.seite === 'gegner')
    if (gegner.length > 0 && gegner.every(besiegt)) return { art: 'sieg', grund: 'Alle Gegner besiegt', auto: true }
  }
  return null
}
