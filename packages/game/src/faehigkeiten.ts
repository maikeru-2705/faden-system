/**
 * Aktive Fähigkeiten mit echter Wirkung (E-98): Singen, Heilende Hand, Verwandeln, Wort der Ruhe,
 * Tröstende Hand, Vorbestimmter Schlag. Jede Fähigkeit beschreibt ihre Ziele und was sie bewirkt;
 * das Ergebnis ist ein Ereignis „aktion/wirkung“ mit allen Änderungen und Würfen.
 * Nutzungen und Abklingzeiten (E-97) prüft `faehigkeitFrei`.
 */
import { rollD100, type Rng } from '@faden/shared'
import { manhattan, statusChance } from '@faden/rules'
import type { Content } from '@faden/content'
import { kampfEinheit } from './einheiten.ts'
import type { Ereignis } from './events.ts'
import { kannHandeln, type EinheitState, type Spielstand } from './state.ts'
import { diesesPhasenende, hatZustand, mitZustand, naechstesPhasenende } from './zustaende.ts'

export type WirkungsEreignis = Extract<Ereignis, { typ: 'aktion/wirkung' }>
export type Aenderung = WirkungsEreignis['aenderungen'][number]

export interface FaehigkeitsZiel {
  id: string
  /** Für die Auswahlliste, z. B. „Bram (34/71)“ oder „Nima – Erstarrung +1: 64 %“. */
  text: string
}

interface Handler {
  /** 'selbst' = keine Zielwahl. */
  ziele: (c: Content, stand: Spielstand, e: EinheitState) => FaehigkeitsZiel[] | 'selbst'
  wirkung: (c: Content, stand: Spielstand, e: EinheitState, ziel: EinheitState | null, rng: Rng) => Omit<WirkungsEreignis, 'typ' | 'von' | 'faehigkeit'>
}

const verbuendete = (stand: Spielstand, e: EinheitState) => Object.values(stand.einheiten).filter((u) => u.aktiv && u.seite === e.seite && u.id !== e.id)
const gegner = (stand: Spielstand, e: EinheitState) => Object.values(stand.einheiten).filter((u) => u.aktiv && u.seite !== e.seite && !u.amBoden)
const inReichweite = (e: EinheitState, u: EinheitState, min: number, max: number) => manhattan(e, u) >= min && manhattan(e, u) <= max
const hp = (u: EinheitState) => `${u.hp}/${u.maxHp}`

/** Effekte eines bestimmten Typs aus den Fähigkeiten der Einheit. */
const effekte = <T extends string>(c: Content, stand: Spielstand, id: string, typ: T) =>
  (kampfEinheit(c, stand, id).effects ?? []).filter((x): x is Extract<typeof x, { typ: T }> => x.typ === typ)

/** Chance eines Zustands von `von` gegen `ziel` (E-95, mit Schutz aus Fähigkeiten und Auren). */
export function zustandsChance(c: Content, stand: Spielstand, von: string, ziel: string, zustand: 'erstarrung' | 'festgesetzt' | 'handlungsunfaehig' | 'beschwert', basis: number): number | null {
  const a = kampfEinheit(c, stand, von)
  const z = kampfEinheit(c, stand, ziel)
  const schutz = { minus: z.statusSchutz?.minus ?? 0, immun: [...(z.statusSchutz?.immun ?? [])] }
  let unverrueckbar = false
  for (const fx of z.effects ?? []) {
    if (fx.typ === 'zustandsschutz') {
      schutz.minus += fx.minus ?? 0
      schutz.immun.push(...(fx.immun ?? []))
    }
    if (fx.typ === 'regel' && fx.regel === 'unverrueckbar') unverrueckbar = true
  }
  return statusChance(a, z, { zustand, basis, fest: false }, schutz, unverrueckbar)
}

/** Heilt eine Einheit (nicht über max HP); mit Fürsorge heilt der Heiler sich um `selbstProzent` mit. */
function heilen(c: Content, stand: Spielstand, e: EinheitState, ziel: EinheitState, menge: number): Aenderung[] {
  const neu = Math.min(ziel.maxHp, ziel.hp + menge)
  const out: Aenderung[] = [{ id: ziel.id, hp: neu }]
  const selbst = effekte(c, stand, e.id, 'heilung').reduce((s, fx) => Math.max(s, fx.selbstProzent ?? 0), 0)
  if (selbst && ziel.id !== e.id && neu > ziel.hp) {
    const plus = Math.floor(((neu - ziel.hp) * selbst) / 100)
    if (plus > 0 && e.hp < e.maxHp) out.push({ id: e.id, hp: Math.min(e.maxHp, e.hp + plus) })
  }
  return out
}

const HANDLER: Record<string, Handler> = {
  /** Singen (Lied): Nachbar, der schon gehandelt hat, darf noch einmal; Zusätze aus Mamas Lied und Erstem Lied. */
  lied: {
    ziele: (c, stand, e) =>
      verbuendete(stand, e)
        .filter((u) => manhattan(e, u) === 1 && u.hatGehandelt && kannHandeln(u) && !hatAktion(c, stand, u.id, 'lied'))
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})` })),
    wirkung: (c, stand, e, z) => {
      const zusatz = effekte(c, stand, e.id, 'lied')
      const minus = zusatz.reduce((s, fx) => s + (fx.erstarrungMinus ?? 0), 0)
      const staerken = zusatz.some((fx) => fx.staerken)
      const a: Aenderung = { id: z!.id, hatBewegt: false, hatGehandelt: false, bewegt: 0, rest: 0 }
      const teile = [`${z!.name} darf noch einmal handeln`]
      if (minus && z!.erstarrung > 0) {
        a.erstarrung = Math.max(0, z!.erstarrung - minus)
        teile.push(`Erstarrung ${a.erstarrung}`)
      }
      if (staerken) {
        a.zustaende = mitZustand(z!.zustaende, { art: 'gestaerkt', bis: diesesPhasenende(stand), quelle: e.name })
        teile.push('gestärkt')
      }
      return { ziel: z!.id, aenderungen: [a], text: teile.join(', ') }
    },
  },
  /** Heilende Hand: Nachbar heilt 10 + ⌊Mag/3⌋, ohne Stab. */
  heilende_hand: {
    ziele: (_c, stand, e) =>
      verbuendete(stand, e)
        .filter((u) => manhattan(e, u) === 1 && !u.amBoden && u.hp < u.maxHp)
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})` })),
    wirkung: (c, stand, e, z) => {
      const menge = 10 + Math.floor(kampfEinheit(c, stand, e.id).stats.mag / 3)
      const aenderungen = heilen(c, stand, e, z!, menge)
      return { ziel: z!.id, aenderungen, text: `${z!.name} heilt um ${aenderungen[0]!.hp! - z!.hp} HP` }
    },
  },
  /** Kein Drehbuch für Katzen: Katzengestalt an/aus. */
  katzengestalt: {
    ziele: () => 'selbst',
    wirkung: (_c, _stand, e) => {
      const katze = hatZustand(e, 'katze')
      const zustaende = katze ? (e.zustaende ?? []).filter((z) => z.art !== 'katze') : mitZustand(e.zustaende, { art: 'katze', quelle: e.name })
      return { aenderungen: [{ id: e.id, zustaende }], text: katze ? `${e.name} verwandelt sich zurück` : `${e.name} wird zur Streunerkatze` }
    },
  },
  /** Wort der Ruhe: wie ein Zustandsstab, Reichweite 1–6, Erstarrung +1 (Basis 70). */
  wort_der_ruhe: {
    ziele: (c, stand, e) =>
      gegner(stand, e)
        .filter((u) => inReichweite(e, u, 1, 6) && u.erstarrung < 4)
        .map((u) => ({ id: u.id, text: `${u.name} – Erstarrung +1: ${zustandsChance(c, stand, e.id, u.id, 'erstarrung', 70) ?? 0} %` })),
    wirkung: (c, stand, e, z, rng) => {
      const chance = zustandsChance(c, stand, e.id, z!.id, 'erstarrung', 70) ?? 0
      const wurf = rollD100(rng)
      const erfolg = wurf <= chance
      return {
        ziel: z!.id,
        aenderungen: erfolg ? [{ id: z!.id, erstarrung: Math.min(4, z!.erstarrung + 1) }] : [],
        wurf: { wurf, chance, erfolg },
        text: erfolg ? `${z!.name}: Erstarrung ${Math.min(4, z!.erstarrung + 1)}` : `${z!.name} widersteht`,
      }
    },
  },
  /** Tröstende Hand: ein Geschriebener in 1–3 Feldern heilt 15 HP (nicht der Gewissheitswächter). */
  troestende_hand: {
    ziele: (c, stand, e) =>
      verbuendete(stand, e)
        .filter((u) => {
          if (!inReichweite(e, u, 1, 3) || u.hp >= u.maxHp || u.quelle.kind !== 'gegner') return false
          return c.gegner.get(u.quelle.vorlage)?.familie === 'geschriebene' && u.quelle.vorlage !== 'gewissheitswaechter'
        })
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})` })),
    wirkung: (c, stand, e, z) => {
      const aenderungen = heilen(c, stand, e, z!, 15)
      return { ziel: z!.id, aenderungen, text: `${z!.name} heilt um ${aenderungen[0]!.hp! - z!.hp} HP` }
    },
  },
  /** Vorbestimmter Schlag: markiert ein Ziel in 1–6 Feldern bis zum Ende seiner nächsten Phase. */
  vorbestimmter_schlag: {
    ziele: (_c, stand, e) =>
      gegner(stand, e)
        .filter((u) => inReichweite(e, u, 1, 6) && !hatZustand(u, 'markiert'))
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})` })),
    wirkung: (_c, stand, e, z) => ({
      ziel: z!.id,
      aenderungen: [{ id: z!.id, zustaende: mitZustand(z!.zustaende, { art: 'markiert', bis: naechstesPhasenende(stand, z!.seite), quelle: e.name }) }],
      text: `${z!.name} ist markiert – wer stehen bleibt, den trifft es`,
    }),
  },
}

/** Hat die Einheit eine Fähigkeit mit dieser Aktion? */
function hatAktion(c: Content, stand: Spielstand, id: string, aktion: string): boolean {
  return effekte(c, stand, id, 'aktion').some((fx) => fx.aktion === aktion)
}

/** Aktionen, die nicht in den Kampf gehören oder schon anders eingebaut sind. */
const NICHT_IM_KAMPF = new Set(['herdfeuer', 'schloss_oeffnen'])

/** Hat die Aktion einer Fähigkeit eine echte Wirkung in der Engine? */
export const hatWirkung = (aktion: string) => aktion in HANDLER

/** Aktion (Schlüssel) einer Fähigkeit. */
export function aktionVon(c: Content, faehigkeit: string): string | undefined {
  const fx = c.faehigkeiten.get(faehigkeit)?.effekte.find((x) => x.typ === 'aktion')
  return fx && fx.typ === 'aktion' ? fx.aktion : undefined
}

/** Nutzungen und Abklingzeit (E-97): null = frei, sonst der Grund. */
export function faehigkeitFrei(c: Content, stand: Spielstand, e: EinheitState, faehigkeit: string): string | null {
  const f = c.faehigkeiten.get(faehigkeit)
  if (!f?.nutzung) return null
  const n = e.nutzungen?.[faehigkeit]
  if (!n) return null
  if (f.nutzung.proBegegnung && n.anzahl >= f.nutzung.proBegegnung) return 'in dieser Begegnung verbraucht'
  if (f.nutzung.abklingen && stand.runde < n.runde + f.nutzung.abklingen) return `wieder ab Runde ${n.runde + f.nutzung.abklingen}`
  return null
}

export interface AktiveFaehigkeit {
  id: string
  name: string
  aktion: string
  /** Hat eine automatische Wirkung (sonst: ansagen, die SL handhabt sie). */
  automatisch: boolean
  /** null = frei, sonst Grund (verbraucht, Abklingzeit). */
  gesperrt: string | null
  ziele: FaehigkeitsZiel[] | 'selbst'
}

/** Aktive Fähigkeiten der Einheit für Befehlsmenü und Seitenleiste. */
export function aktiveFaehigkeiten(c: Content, stand: Spielstand, id: string): AktiveFaehigkeit[] {
  const e = stand.einheiten[id]
  if (!e) return []
  const eigene = new Set(effekte(c, stand, id, 'aktion').map((fx) => fx.aktion))
  const out: AktiveFaehigkeit[] = []
  for (const f of c.faehigkeiten.values()) {
    const aktion = aktionVon(c, f.id)
    if (!aktion || !eigene.has(aktion) || NICHT_IM_KAMPF.has(aktion)) continue
    const h = HANDLER[aktion]
    out.push({ id: f.id, name: f.name, aktion, automatisch: !!h, gesperrt: faehigkeitFrei(c, stand, e, f.id), ziele: h ? h.ziele(c, stand, e) : [] })
  }
  return out
}

/** Führt eine Fähigkeit mit Wirkung aus (Prüfungen auf Steuern/Handeln macht der Aufrufer). */
export function faehigkeitWirken(c: Content, stand: Spielstand, e: EinheitState, faehigkeit: string, zielId: string | undefined, rng: Rng): WirkungsEreignis | string {
  const aktion = aktionVon(c, faehigkeit)
  const h = aktion ? HANDLER[aktion] : undefined
  if (!h) return 'Diese Fähigkeit hat keine automatische Wirkung.'
  const gesperrt = faehigkeitFrei(c, stand, e, faehigkeit)
  if (gesperrt) return `${c.faehigkeiten.get(faehigkeit)!.name}: ${gesperrt}.`
  const ziele = h.ziele(c, stand, e)
  let ziel: EinheitState | null = null
  if (ziele !== 'selbst') {
    if (!zielId) return 'Bitte ein Ziel wählen.'
    if (!ziele.some((z) => z.id === zielId)) return 'Dieses Ziel ist nicht möglich (Reichweite, Zustand oder schon voll).'
    ziel = stand.einheiten[zielId]!
  }
  return { typ: 'aktion/wirkung', von: e.id, faehigkeit, ...h.wirkung(c, stand, e, ziel, rng) }
}
