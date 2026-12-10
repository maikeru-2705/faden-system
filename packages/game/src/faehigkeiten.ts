/**
 * Aktive Fähigkeiten mit echter Wirkung (E-98): Singen, Heilende Hand, Tiergestalt, Wort der Ruhe,
 * Tröstende Hand, Vorbestimmter Schlag. Jede Fähigkeit beschreibt ihre Ziele und was sie bewirkt;
 * das Ergebnis ist ein Ereignis „aktion/wirkung“ mit allen Änderungen und Würfen.
 * Nutzungen und Abklingzeiten (E-97) prüft `faehigkeitFrei`.
 */
import { rollD100, type Rng } from '@faden/shared'
import { downed, gambitVorhersage, manhattan } from '@faden/rules'
import type { Content } from '@faden/content'
import { kampfEinheit } from './einheiten.ts'
import type { Ereignis } from './events.ts'
import { kannHandeln, type EinheitState, type Spielstand } from './state.ts'
import { diesesPhasenende, hatZustand, mitZustand, naechstesPhasenende } from './zustaende.ts'
import { gambitFelder, gambitOptionen, gambitZiele, RICHTUNG_NAME, zustandsChance, type GambitEffekt } from './flaeche.ts'
import { trefferZustand } from './texte.ts'

export type WirkungsEreignis = Extract<Ereignis, { typ: 'aktion/wirkung' }>
export type Aenderung = WirkungsEreignis['aenderungen'][number]

export interface FaehigkeitsZiel {
  id: string
  /** Für die Auswahlliste, z. B. „Bram (34/71)“ oder „Nima – Erstarrung +1: 64 %“. */
  text: string
  /** Gambit (E-96): betroffene Felder und Vorhersage je Ziel. */
  felder?: string[]
  vorschau?: Array<{ id: string; name: string; hit: number; schaden: number | null; zustand: string | null; art?: string; chance?: number }>
  /** Erwarteter Nutzen für die Gegner-KI (E-98). */
  wert?: number
}

/** Gewicht eines Zustands für die Gegner-KI (in „HP Schaden“). */
export const ZUSTAND_WERT: Record<string, number> = { erstarrung: 10, festgesetzt: 6, handlungsunfaehig: 15, beschwert: 5, zurueckstossen: 2, markiert: 6 }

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
  /** Wort der Ruhe: wie ein Zustandsstab, Reichweite 1–6, Erstarrung +1 (Basis 70). */
  wort_der_ruhe: {
    ziele: (c, stand, e) =>
      gegner(stand, e)
        .filter((u) => inReichweite(e, u, 1, 6) && u.erstarrung < 4)
        .map((u) => {
          const chance = zustandsChance(c, stand, e.id, u.id, 'erstarrung', 70) ?? 0
          return { id: u.id, text: `${u.name} – Erstarrung +1: ${chance} %`, wert: (chance / 100) * ZUSTAND_WERT.erstarrung! }
        }),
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
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})`, wert: Math.min(15, u.maxHp - u.hp) })),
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
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})`, wert: Math.floor(u.maxHp * 0.15) + ZUSTAND_WERT.markiert! / 2 })),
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

/** Gambit-Effekt einer Fähigkeit (E-96). */
export function gambitVon(c: Content, faehigkeit: string): GambitEffekt | undefined {
  return c.faehigkeiten.get(faehigkeit)?.effekte.find((x) => x.typ === 'gambit') as GambitEffekt | undefined
}

/** Hat eine Fähigkeit eine echte Wirkung in der Engine (eigene Wirkung oder Gambit)? */
export function hatWirkung(c: Content, faehigkeit: string): boolean {
  const aktion = aktionVon(c, faehigkeit)
  return (!!aktion && aktion in HANDLER) || !!gambitVon(c, faehigkeit)
}

/** Optionen eines Gambits mit Vorschau (nur solche mit Zielen; Wolken auch ohne). */
function gambitListe(c: Content, stand: Spielstand, e: EinheitState, g: GambitEffekt): FaehigkeitsZiel[] {
  const karte = stand.karte ? c.karten.get(stand.karte) : undefined
  if (!karte) return []
  const breite = karte.zeilen[0]!.length
  const hoehe = karte.zeilen.length
  const a = kampfEinheit(c, stand, e.id)
  const out: FaehigkeitsZiel[] = []
  for (const option of gambitOptionen(stand, e, g)) {
    const felder = gambitFelder(g, e, option, breite, hoehe)
    const ziele = gambitZiele(stand, e, g, felder)
    if (ziele.length === 0 && !g.wolke) continue
    const vorschau = (g.mt !== undefined || g.zustand ? ziele : []).map((z) => {
      const v = gambitVorhersage(a, kampfEinheit(c, stand, z.id), g)
      return {
        id: z.id,
        name: z.name,
        hit: v.hit,
        schaden: v.damage,
        zustand: v.status ? `${trefferZustand(v.status)} ${v.status.chance} %` : null,
        ...(v.status ? { art: v.status.zustand, chance: v.status.chance } : {}),
      }
    })
    const wert = g.wolke
      ? ziele.filter((z) => z.seite !== e.seite).length * 8
      : vorschau.reduce((s, v) => s + (v.hit / 100) * ((v.schaden ?? 0) + ((v.chance ?? 0) / 100) * (ZUSTAND_WERT[v.art ?? ''] ?? 0)), 0)
    const wo =
      option in RICHTUNG_NAME
        ? `Richtung ${RICHTUNG_NAME[option as keyof typeof RICHTUNG_NAME]}`
        : option === 'hier'
          ? 'um sich'
          : `um ${Object.values(stand.einheiten).find((u) => u.aktiv && `${u.x},${u.y}` === option)?.name ?? option}`
    out.push({ id: option, text: `${wo}: ${ziele.length} ${ziele.length === 1 ? 'Ziel' : 'Ziele'}`, felder, vorschau, wert })
  }
  return out
}

/** Gambit ausführen: je Ziel ein Treffer-Wurf, Schaden, dann ggf. ein Zustands-Wurf (E-96). */
function gambitWirkung(
  c: Content,
  stand: Spielstand,
  e: EinheitState,
  g: GambitEffekt,
  option: string,
  rng: Rng,
): Omit<WirkungsEreignis, 'typ' | 'von' | 'faehigkeit'> {
  const karte = c.karten.get(stand.karte!)!
  const felder = gambitFelder(g, e, option, karte.zeilen[0]!.length, karte.zeilen.length)
  const a = kampfEinheit(c, stand, e.id)
  const aenderungen: Aenderung[] = []
  const treffer: NonNullable<WirkungsEreignis['treffer']> = []
  const wirktSofort = g.mt !== undefined || !!g.zustand
  for (const z of wirktSofort ? gambitZiele(stand, e, g, felder) : []) {
    const v = gambitVorhersage(a, kampfEinheit(c, stand, z.id), g)
    const wurf = rollD100(rng)
    const getroffen = wurf <= v.hit
    const schaden = getroffen ? (v.damage ?? 0) : 0
    const hpNeu = Math.max(0, z.hp - schaden)
    const aend: Aenderung = { id: z.id }
    if (schaden > 0) aend.hp = hpNeu
    if (hpNeu === 0 && schaden > 0) {
      if (z.seite === 'gegner') Object.assign(aend, { aktiv: false, status: 'gefallen' })
      else aend.amBoden = z.amBoden ?? downed(false)
    }
    let zustand: string | undefined
    if (getroffen && hpNeu > 0 && v.status && rollD100(rng) <= v.status.chance) {
      zustand = trefferZustand(v.status)
      if (v.status.zustand === 'erstarrung') aend.erstarrung = Math.min(4, z.erstarrung + v.status.stufen)
      else aend.zustaende = mitZustand(z.zustaende, { art: v.status.zustand as 'festgesetzt', bis: naechstesPhasenende(stand, z.seite), quelle: e.name })
    }
    if (Object.keys(aend).length > 1) aenderungen.push(aend)
    treffer.push({ id: z.id, wurf, chance: v.hit, getroffen, schaden, ...(zustand ? { zustand } : {}) })
  }
  const getroffene = treffer.filter((t) => t.getroffen).length
  const wolke = g.wolke
    ? { id: `w${stand.seq}`, felder, bisRunde: stand.runde + g.wolke.runden - 1, basis: g.wolke.basis, quelleMag: a.stats.mag, quelle: e.name }
    : undefined
  return {
    aenderungen,
    felder,
    treffer,
    ...(wolke ? { wolke } : {}),
    text: wolke ? `eine Kristallwolke liegt auf ${felder.length} Feldern (bis Ende Runde ${wolke.bisRunde})` : `${getroffene} von ${treffer.length} getroffen`,
  }
}

/** Optionen eines Gambits zum Ankündigen (E-124): wie beim Einsetzen, mit Feldern. */
export function gambitAnkuendbar(c: Content, stand: Spielstand, e: EinheitState, faehigkeit: string): FaehigkeitsZiel[] {
  const g = gambitVon(c, faehigkeit)
  return g ? gambitListe(c, stand, e, g) : []
}

/**
 * Angekündigtes Gambit ausführen (E-124): auf den angekündigten Feldern, auch wenn das Ziel inzwischen weggezogen ist.
 * Nutzung und Abklingzeit zählen wie beim Einsetzen.
 */
export function angekuendigtWirken(c: Content, stand: Spielstand, e: EinheitState, faehigkeit: string, option: string, rng: Rng): WirkungsEreignis | string {
  const g = gambitVon(c, faehigkeit)
  if (!g) return 'Nur Gambits lassen sich ankündigen.'
  return { typ: 'aktion/wirkung', von: e.id, faehigkeit, ...gambitWirkung(c, stand, e, g, option, rng) }
}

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
    const g = gambitVon(c, f.id)
    out.push({
      id: f.id,
      name: f.name,
      aktion,
      automatisch: !!h || !!g,
      gesperrt: faehigkeitFrei(c, stand, e, f.id),
      ziele: h ? h.ziele(c, stand, e) : g ? gambitListe(c, stand, e, g) : [],
    })
  }
  return out
}

/** Führt eine Fähigkeit mit Wirkung aus (Prüfungen auf Steuern/Handeln macht der Aufrufer). */
export function faehigkeitWirken(
  c: Content,
  stand: Spielstand,
  e: EinheitState,
  faehigkeit: string,
  zielId: string | undefined,
  rng: Rng,
): WirkungsEreignis | string {
  const aktion = aktionVon(c, faehigkeit)
  const h = aktion ? HANDLER[aktion] : undefined
  const g = gambitVon(c, faehigkeit)
  if (!h && !g) return 'Diese Fähigkeit hat keine automatische Wirkung.'
  const gesperrt = faehigkeitFrei(c, stand, e, faehigkeit)
  if (gesperrt) return `${c.faehigkeiten.get(faehigkeit)!.name}: ${gesperrt}.`
  if (g) {
    if (!zielId) return 'Bitte Richtung oder Ziel wählen.'
    if (!gambitListe(c, stand, e, g).some((o) => o.id === zielId)) return 'Diese Richtung bzw. dieses Ziel ist nicht möglich.'
    return { typ: 'aktion/wirkung', von: e.id, faehigkeit, ...gambitWirkung(c, stand, e, g, zielId, rng) }
  }
  if (!h) return 'Diese Fähigkeit hat keine automatische Wirkung.'
  const ziele = h.ziele(c, stand, e)
  let ziel: EinheitState | null = null
  if (ziele !== 'selbst') {
    if (!zielId) return 'Bitte ein Ziel wählen.'
    if (!ziele.some((z) => z.id === zielId)) return 'Dieses Ziel ist nicht möglich (Reichweite, Zustand oder schon voll).'
    ziel = stand.einheiten[zielId]!
  }
  return { typ: 'aktion/wirkung', von: e.id, faehigkeit, ...h.wirkung(c, stand, e, ziel, rng) }
}
