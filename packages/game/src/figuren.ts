/**
 * Spielerfiguren (Meilenstein 2b, E-69 bis E-74): Erschaffung prüfen, freigegebene Figuren als
 * Inhalt bereitstellen, Fortschritt (EP, Rang-EP, Klassen-EP) und Stufenaufstiege.
 * Alles rein – Würfe kommen über `rng` herein und landen als Ereignis im Protokoll.
 */
import type { Rng } from '@faden/shared'
import { levelUp, MENTAL_KEYS, RANKS, STAT_KEYS, WEAPON_TYPES, type MovementRankType, type Rank, type Stats, type WeaponType } from '@faden/rules'
import {
  classCap,
  ERSCHAFFUNG,
  gelernteFaehigkeiten,
  gelernteKuenste,
  SLOTS,
  kunstSlotsVon,
  GRUNDKLASSEN,
  HERKUENFTE,
  HINTERGRUENDE,
  MEISTERUNG_BEDARF,
  RANG_EP,
  STARTWAFFE,
  STUFE_AB,
  type Content,
  type Figur,
  type Klasse,
} from '@faden/content'

export type Anlagen = Record<(typeof MENTAL_KEYS)[number], number>

/** Was der Spieler bei der Erschaffung wählt (02 §2). */
export interface Erschaffung {
  name: string
  beschreibung: string
  herkunft: (typeof HERKUENFTE)[number]['id']
  hintergrund: (typeof HINTERGRUENDE)[number]['id']
  grundklasse: (typeof GRUNDKLASSEN)[number]
  /** Verteilte Punkte je Wert (0–4; ein HP-Punkt = +2 HP). */
  punkte: Stats
  /** Persönliches Wachstum in % (Summe 350, je 5–90). */
  wachstum: Stats
  /** Anlagen ohne Herkunftsbonus (Summe 16, je 2–8). */
  anlagen: Anlagen
  /** Persönliche Fähigkeit aus der Liste, oder null mit Freitext. */
  persoenlich: string | null
  persoenlichText?: string
  /** Zwei Waffenarten mit Talent. */
  talente: WeaponType[]
}

export type FigurStatus = 'eingereicht' | 'zurueck' | 'freigegeben'

export interface FigurState {
  id: string
  /** Spieler-ID des Eigentümers (null = Figur der SL). */
  besitzer: string | null
  besitzerName: string
  status: FigurStatus
  /** Anmerkung der SL beim Zurückgeben. */
  kommentar?: string
  erschaffung: Erschaffung
  // ── ab der Freigabe ──
  stufe: number
  ep: number
  /** Persönliche Werte (gewürfelt). */
  werte: Stats
  klasse: string
  rangEp: Partial<Record<WeaponType | MovementRankType, number>>
  klassenEp: Record<string, number>
  /** Gegenstände; die erste Waffe ist ausgerüstet. */
  inventar: string[]
  /** Verbleibende Ladungen der Gegenstände (Heiltrank, Dietrich …). */
  ladungen?: Record<string, number>
  /** Meisterklassen, die die SL per Story-Bedingung freigegeben hat (02 §3). */
  storyFrei: string[]
  /** Zustand seit dem letzten Lager (E-100). Fehlt: alles voll. */
  kapitel?: KapitelZustand
  /** Belegte Slots (E-111). Fehlt: automatisch aus den gelernten (höchster Rang zuerst). */
  ausgeruestet?: Slots
  /** Von der SL verliehen (Story, Lore, eigene Fähigkeiten) bzw. entzogen (E-111). */
  verliehen?: Slots
  entzogen?: Slots
}

/** Was an einer Figur zu Fähigkeiten gespeichert wird (E-111); bei Erben das Einzige (E-115). */
export type SlotWahl = Pick<FigurState, 'ausgeruestet' | 'verliehen' | 'entzogen'>

/** Fähigkeiten und Kampftechniken, z. B. ausgerüstet oder gelernt. */
export interface Slots {
  faehigkeiten: string[]
  kuenste: string[]
}

/** Was zwischen den Begegnungen eines Kapitels bleibt (E-33, E-100). */
export interface KapitelZustand {
  hp: number
  haltbarkeit: Record<string, number>
  erstarrung: number
  wunden: number
}

/** Max HP mit Wunden: −20 % je Wunde, abgerundet (01 §5.3). */
export const maxHpMitWunden = (max: number, wunden: number) => Math.max(1, Math.floor(max * (1 - 0.2 * wunden)))

/** Ab so vielen Wunden kann eine Figur bis zum Lager nicht eingesetzt werden. */
export const WUNDEN_GRENZE = 2

// ── Erschaffung ──────────────────────────────────────────────────────────────

export const leereErschaffung = (): Erschaffung => ({
  name: '',
  beschreibung: '',
  herkunft: 'wunsch',
  hintergrund: 'gardist',
  grundklasse: 'rekrut',
  punkte: { hp: 0, str: 0, mag: 0, spd: 0, dex: 0, def: 0, res: 0, lck: 0, cha: 0 },
  wachstum: { hp: 50, str: 40, mag: 30, spd: 45, dex: 45, def: 35, res: 35, lck: 35, cha: 35 },
  anlagen: { wissen: 4, weisheit: 4, wille: 4, wunsch: 4 },
  persoenlich: null,
  talente: [],
})

/** Persönliche Werte auf Stufe 1 aus der Grundlinie und den verteilten Punkten. */
export function startwerte(e: Erschaffung): Stats {
  const g = ERSCHAFFUNG.grundlinie
  const out = {} as Stats
  for (const k of STAT_KEYS) out[k] = (k === 'hp' ? g.hp : g.sonst) + (e.punkte[k] ?? 0) * (k === 'hp' ? ERSCHAFFUNG.hpPunktWert : 1)
  return out
}

/** Anlagen mit Herkunftsbonus (+1 Wunsch bzw. Wille). */
export function anlagenMitHerkunft(e: Erschaffung): Anlagen {
  const h = HERKUENFTE.find((x) => x.id === e.herkunft)
  const a = { ...e.anlagen }
  if (h) a[h.anlage] += 1
  return a
}

/** Fertigkeiten aus Herkunft und Hintergrund (ohne Doppelte). */
export function fertigkeitenVon(e: Erschaffung): string[] {
  const h = HERKUENFTE.find((x) => x.id === e.herkunft)
  const hg = HINTERGRUENDE.find((x) => x.id === e.hintergrund)
  return [...new Set([...(h ? [h.fertigkeit] : []), ...(hg?.fertigkeiten ?? [])])]
}

const summe = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)

/** Alle Grenzen aus 02 §2. Leere Liste = in Ordnung. */
export function pruefeErschaffung(c: Content, e: Erschaffung): string[] {
  const p: string[] = []
  const E = ERSCHAFFUNG
  if (!e.name?.trim()) p.push('Die Figur braucht einen Namen.')
  if ((e.name ?? '').length > 60) p.push('Der Name ist zu lang (höchstens 60 Zeichen).')
  if (!HERKUENFTE.some((h) => h.id === e.herkunft)) p.push('Unbekannte Herkunft.')
  if (!HINTERGRUENDE.some((h) => h.id === e.hintergrund)) p.push('Unbekannter Hintergrund.')
  if (!GRUNDKLASSEN.includes(e.grundklasse)) p.push('Grundklasse muss Rekrut oder Novize sein.')
  for (const k of STAT_KEYS) {
    const v = e.punkte?.[k]
    if (!Number.isInteger(v) || v < 0 || v > E.maxProWert) p.push(`Punkte in ${k.toUpperCase()}: 0 bis ${E.maxProWert}.`)
  }
  if (e.punkte && summe(e.punkte) !== E.punkte) p.push(`Genau ${E.punkte} Punkte verteilen (jetzt ${summe(e.punkte)}).`)
  for (const k of STAT_KEYS) {
    const v = e.wachstum?.[k]
    if (!Number.isInteger(v) || v < E.wachstumMin || v > E.wachstumMax) p.push(`Wachstum ${k.toUpperCase()}: ${E.wachstumMin}–${E.wachstumMax} %.`)
  }
  if (e.wachstum && summe(e.wachstum) !== E.wachstumSumme) p.push(`Wachstum muss zusammen ${E.wachstumSumme} % ergeben (jetzt ${summe(e.wachstum)} %).`)
  for (const k of MENTAL_KEYS) {
    const v = e.anlagen?.[k]
    if (!Number.isInteger(v) || v < E.anlageMin || v > E.anlageMax) p.push(`Anlage ${k}: ${E.anlageMin}–${E.anlageMax}.`)
  }
  if (e.anlagen && summe(e.anlagen) !== E.anlagenSumme) p.push(`Genau ${E.anlagenSumme} Anlagen-Punkte verteilen (jetzt ${summe(e.anlagen)}).`)
  if (e.persoenlich !== null) {
    const f = c.faehigkeiten.get(e.persoenlich)
    if (!f || f.quelle !== 'persoenlich') p.push('Unbekannte persönliche Fähigkeit.')
  } else if (!e.persoenlichText?.trim()) p.push('Persönliche Fähigkeit wählen oder beschreiben.')
  const talente = new Set(e.talente ?? [])
  if (talente.size !== 2 || [...talente].some((t) => !WEAPON_TYPES.includes(t))) p.push('Genau zwei verschiedene Waffenarten als Talent wählen.')
  const k = c.klassen.get(e.grundklasse)
  if (k && !startwaffeVon(k, e)) p.push(`Kein Talent passt zu den Waffen der Grundklasse ${k.name} (${[...k.waffen.haupt, ...k.waffen.neben].join(', ')}).`)
  return p
}

/** Startwaffe: erste Talent-Waffenart, die die Grundklasse führt. */
export function startwaffeVon(k: Klasse, e: Pick<Erschaffung, 'talente'>): string | undefined {
  const arten = [...k.waffen.haupt, ...k.waffen.neben]
  const art = e.talente.find((t) => arten.includes(t))
  return art ? STARTWAFFE[art] : undefined
}

/** Zustand einer Figur bei der Freigabe. */
export function startFortschritt(
  c: Content,
  e: Erschaffung,
): Pick<FigurState, 'stufe' | 'ep' | 'werte' | 'klasse' | 'rangEp' | 'klassenEp' | 'inventar' | 'storyFrei'> {
  const k = c.klassen.get(e.grundklasse)!
  return {
    stufe: 1,
    ep: 0,
    werte: startwerte(e),
    klasse: k.id,
    rangEp: {},
    klassenEp: {},
    inventar: [startwaffeVon(k, e) ?? 'eisenschwert'],
    storyFrei: [],
  }
}

// ── Ränge, Meisterungen, Klassen ─────────────────────────────────────────────

export function rangVon(ep: number): Rank {
  let r: Rank = 'E'
  for (const x of RANKS) if (ep >= RANG_EP[x]) r = x
  return r
}

export function raengeVon(f: Pick<FigurState, 'rangEp'>): Partial<Record<WeaponType, Rank>> {
  const out: Partial<Record<WeaponType, Rank>> = {}
  for (const art of WEAPON_TYPES) out[art] = rangVon(f.rangEp[art] ?? 0)
  return out
}

/** Gelernte Meisterungsfähigkeiten (bleiben nach dem Klassenwechsel, 02 §7). */
export function meisterungenVon(c: Content, f: Pick<FigurState, 'klassenEp'>): string[] {
  return gemeisterteKlassen(c, f).flatMap((kid) => c.klassen.get(kid)?.meisterung ?? [])
}

/** Klassen, deren Klassen-EP für die Meisterung reichen (02 §3). */
export function gemeisterteKlassen(c: Content, f: Pick<FigurState, 'klassenEp'>): string[] {
  return Object.entries(f.klassenEp)
    .filter(([kid, ep]) => {
      const k = c.klassen.get(kid)
      return !!k && ep >= MEISTERUNG_BEDARF[k.stufe]
    })
    .map(([kid]) => kid)
}

const RANG_FUER_STUFE: Partial<Record<Klasse['stufe'], Rank>> = { anfaenger: 'D', spezialist: 'C', fortgeschritten: 'B', meister: 'A' }

/** Ist die Klasse für die Figur freigeschaltet? (02 §3) Gibt den Grund zurück, wenn nicht. */
export function klasseFrei(c: Content, f: FigurState, klasseId: string): { frei: boolean; grund?: string } {
  const k = c.klassen.get(klasseId)
  if (!k) return { frei: false, grund: 'Unbekannte Klasse.' }
  if (k.stufe === 'lore') return { frei: false, grund: 'Lore-Klassen gibt es nur für Gegner.' }
  if (f.stufe < STUFE_AB[k.stufe]) return { frei: false, grund: `ab Stufe ${STUFE_AB[k.stufe]}` }
  const braucht = RANG_FUER_STUFE[k.stufe]
  if (braucht) {
    const raenge = raengeVon(f)
    const arten = k.stufe === 'anfaenger' ? [...k.waffen.haupt, ...k.waffen.neben] : [k.waffen.haupt[0]!]
    if (!arten.some((a) => RANKS.indexOf(raenge[a] ?? 'E') >= RANKS.indexOf(braucht)))
      return { frei: false, grund: `braucht Rang ${braucht} in ${arten.join(' oder ')}` }
  }
  if (k.stufe === 'meister' && !f.storyFrei.includes(k.id)) return { frei: false, grund: 'braucht die Story-Bedingung der SL' }
  return { frei: true }
}

/** Klassenboden: persönliche Werte unter der Mindestbasis der Klasse werden angehoben (02 §3). */
export function mitKlassenboden(werte: Stats, k: Klasse): Stats {
  const out = { ...werte }
  for (const s of STAT_KEYS) {
    const min = k.mindestbasis[s]
    if (min !== undefined && out[s] < min) out[s] = min
  }
  return out
}

// ── Als Inhalt für Kampf und Bogen ───────────────────────────────────────────

/** Feste Gruppe der Spielerfiguren in der Figuren-Ansicht (keine Kategorie der SL, E-136). */
export const SPIELERFIGUREN = 'spielerfiguren'

/** Spielerfigur als `Figur` ohne Slots (Grundlage für das Gelernte). */
function figurOhneSlots(c: Content, f: FigurState): Figur {
  const e = f.erschaffung
  const hg = HINTERGRUENDE.find((h) => h.id === e.hintergrund)
  return {
    id: f.id,
    name: e.name,
    kategorie: SPIELERFIGUREN,
    titel: hg?.name ?? '',
    beschreibung: e.beschreibung,
    pfad: [f.klasse],
    stufe: f.stufe,
    basis: startwerte(e),
    wachstum: e.wachstum,
    anlagen: anlagenMitHerkunft(e),
    persoenlich: e.persoenlich ?? 'eigene',
    zusatzFaehigkeiten: [...(f.verliehen?.faehigkeiten ?? []).filter((id) => c.faehigkeiten.has(id)), ...meisterungenVon(c, f)],
    raenge: raengeVon(f),
    inventar: f.inventar.length ? f.inventar : ['eisenschwert'],
    kampfkuenste: [],
    werte: f.werte,
  }
}

/**
 * Was die Figur gelernt hat (E-111): Meisterungen, Waffenrang-Fähigkeiten, Waffen- und Klassenkünste,
 * Verliehenes – ohne Entzogenes, ohne persönliche und Klassenfähigkeit (die gelten immer).
 */
export function figurGelernt(c: Content, f: FigurState): Slots {
  const fig = figurOhneSlots(c, f)
  const immer = new Set([fig.persoenlich, c.klassen.get(f.klasse)?.faehigkeit])
  const wegF = new Set(f.entzogen?.faehigkeiten ?? [])
  const wegK = new Set(f.entzogen?.kuenste ?? [])
  return {
    faehigkeiten: gelernteFaehigkeiten(c, fig).filter((id) => !wegF.has(id) && !immer.has(id)),
    kuenste: [
      ...new Set([...(f.verliehen?.kuenste ?? []).filter((id) => c.kampfkuenste.has(id)), ...gelernteKuenste(c, fig, gemeisterteKlassen(c, f))]),
    ].filter((id) => !wegK.has(id)),
  }
}

/** Belegte Slots: die gewählten, soweit noch gelernt; ohne Wahl die ersten gelernten (E-111). */
export function ausgeruestetVon(c: Content, f: FigurState, gelernt: Slots = figurGelernt(c, f)): Slots {
  const maxK = kunstSlotsVon(c.klassen.get(f.klasse))
  if (!f.ausgeruestet) return { faehigkeiten: gelernt.faehigkeiten.slice(0, SLOTS.faehigkeiten), kuenste: gelernt.kuenste.slice(0, maxK) }
  return {
    faehigkeiten: f.ausgeruestet.faehigkeiten.filter((id) => gelernt.faehigkeiten.includes(id)).slice(0, SLOTS.faehigkeiten),
    kuenste: f.ausgeruestet.kuenste.filter((id) => gelernt.kuenste.includes(id)).slice(0, maxK),
  }
}

// ── Erben (E-115): feste Figuren aus den Daten, Slots und Verliehenes im Spielstand ─────

/** Ist die ID ein Erbe bzw. eine vorgefertigte Figur der Daten (keine Spielerfigur)? */
export const istErbe = (c: Content, stand: { figuren: Record<string, unknown> }, id: string): boolean => c.figuren.has(id) && !stand.figuren[id]

/** Gelerntes eines Erben: aus Pfad und Rängen der Daten, dazu Verliehenes, ohne Entzogenes. */
export function erbeGelernt(c: Content, basis: Figur, w: SlotWahl = {}): Slots {
  const immer = new Set([basis.persoenlich, c.klassen.get(basis.pfad.at(-1)!)?.faehigkeit])
  const wegF = new Set(w.entzogen?.faehigkeiten ?? [])
  const wegK = new Set(w.entzogen?.kuenste ?? [])
  const plusF = (w.verliehen?.faehigkeiten ?? []).filter((id) => c.faehigkeiten.has(id) && c.faehigkeiten.get(id)!.quelle !== 'lore')
  const plusK = (w.verliehen?.kuenste ?? []).filter((id) => c.kampfkuenste.has(id))
  return {
    faehigkeiten: [...new Set([...gelernteFaehigkeiten(c, basis), ...plusF])].filter((id) => !wegF.has(id) && !immer.has(id)),
    kuenste: [...new Set([...gelernteKuenste(c, basis), ...basis.kampfkuenste, ...plusK])].filter((id) => !wegK.has(id)),
  }
}

/** Belegte Slots eines Erben: die gewählten, sonst die aus den Daten (soweit noch gelernt). */
export function erbeAusgeruestet(c: Content, basis: Figur, w: SlotWahl = {}, gelernt: Slots = erbeGelernt(c, basis, w)): Slots {
  const wahl = w.ausgeruestet ?? { faehigkeiten: basis.ausgeruestet ?? gelernt.faehigkeiten, kuenste: basis.kampfkuenste }
  return {
    faehigkeiten: wahl.faehigkeiten.filter((id) => gelernt.faehigkeiten.includes(id)).slice(0, SLOTS.faehigkeiten),
    kuenste: wahl.kuenste.filter((id) => gelernt.kuenste.includes(id)).slice(0, kunstSlotsVon(c.klassen.get(basis.pfad.at(-1)!))),
  }
}

/** Erbe mit den Slots aus dem Spielstand; Verliehenes zählt als Zusatz. */
export function alsErbe(c: Content, basis: Figur, w: SlotWahl): Figur {
  const s = erbeAusgeruestet(c, basis, w)
  return { ...basis, ausgeruestet: s.faehigkeiten, kampfkuenste: s.kuenste }
}

/** Gelerntes einer Spieler- oder Erben-Figur (für Befehle und Bogen). */
export function gelerntVon(c: Content, stand: { figuren: Record<string, FigurState>; erbenSlots?: Record<string, SlotWahl> }, id: string): Slots | null {
  const f = stand.figuren[id]
  if (f) return figurGelernt(c, f)
  const basis = c.figuren.get(id)
  return basis ? erbeGelernt(c, basis, stand.erbenSlots?.[id]) : null
}

/** Freigegebene Spielerfigur als `Figur` der Spieldaten (für Kampfwerte, Bogen, Begegnungen). */
export function alsFigur(c: Content, f: FigurState): Figur {
  const slots = ausgeruestetVon(c, f)
  return { ...figurOhneSlots(c, f), ausgeruestet: slots.faehigkeiten, kampfkuenste: slots.kuenste }
}

const cache = new WeakMap<Content, WeakMap<object, WeakMap<object, Content>>>()
const KEINE_ERBEN_SLOTS = {}
/**
 * Spieldaten plus freigegebene Spielerfiguren und die Slots der Erben (E-115). Zwischengespeichert
 * je Figuren- und Erben-Objekt, die sich nur ändern, wenn ein Figuren-Ereignis kommt.
 */
export function mitFiguren(c: Content, figuren: Record<string, FigurState>, erbenSlots: Record<string, SlotWahl> = KEINE_ERBEN_SLOTS): Content {
  let proC = cache.get(c)
  if (!proC) cache.set(c, (proC = new WeakMap()))
  let proF = proC.get(figuren)
  if (!proF) proC.set(figuren, (proF = new WeakMap()))
  const hit = proF.get(erbenSlots)
  if (hit) return hit
  const map = new Map(c.figuren)
  for (const [id, w] of Object.entries(erbenSlots)) {
    const basis = c.figuren.get(id)
    if (basis && !figuren[id]) map.set(id, alsErbe(c, basis, w))
  }
  for (const f of Object.values(figuren)) if (f.status === 'freigegeben') map.set(f.id, alsFigur(c, f))
  const neu = { ...c, figuren: map }
  proF.set(erbenSlots, neu)
  return neu
}

// ── Stufenaufstieg ───────────────────────────────────────────────────────────

/** Effektives Wachstum: persönlich + Klasse (02 §5). */
export function wachstumVon(c: Content, f: FigurState): Stats {
  const k = c.klassen.get(f.klasse)!
  const out = {} as Stats
  for (const s of STAT_KEYS) out[s] = Math.max(0, f.erschaffung.wachstum[s] + (k.wachstum[s] ?? 0))
  return out
}

/** Höchster persönlicher Wert = Klassenobergrenze − Klassenmodifikator. */
export function maxPersoenlich(k: Klasse): Stats {
  const out = {} as Stats
  for (const s of STAT_KEYS) out[s] = classCap(k, s) - (k.modifikatoren[s] ?? 0)
  return out
}

export function aufstiegWuerfeln(c: Content, f: FigurState, rng: Rng): { gewinne: Stats; versuche: number } {
  const k = c.klassen.get(f.klasse)!
  const r = levelUp({ growth: wachstumVon(c, f), personal: f.werte, maxPersonal: maxPersoenlich(k) }, rng)
  return { gewinne: r.gains, versuche: r.attempts }
}

/** EP-Bonus aus Fähigkeiten (Effekt `ep`, z. B. „Lernbegierig“ +20 %): persönlich und ausgerüstet. */
export function epFaktor(c: Content, f: FigurState): number {
  const ids = [f.erschaffung.persoenlich ?? 'eigene', ...ausgeruestetVon(c, f).faehigkeiten]
  let prozent = 0
  for (const id of ids) for (const e of c.faehigkeiten.get(id)?.effekte ?? []) if (e.typ === 'ep') prozent += e.prozent
  return 1 + prozent / 100
}
