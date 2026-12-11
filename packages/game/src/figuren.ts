/**
 * Spielerfiguren (Meilenstein 2b, E-69 bis E-74): Erschaffung prüfen, freigegebene Figuren als
 * Inhalt bereitstellen, Fortschritt (EP, Rang-EP, Klassen-EP) und Stufenaufstiege.
 * Alles rein – Würfe kommen über `rng` herein und landen als Ereignis im Protokoll.
 */
import type { Rng } from '@faden/shared'
import { levelUp, MENTAL_KEYS, RANKS, STAT_KEYS, WEAPON_TYPES, type MovementRankType, type Rank, type Stats, type WeaponType } from '@faden/rules'
import {
  classCap,
  CREATION,
  learnedAbilities,
  learnedArts,
  SLOTS,
  artSlotsOf,
  BASE_CLASSES,
  ORIGINS,
  BACKGROUNDS,
  MASTERY_NEED,
  RANK_EXP,
  START_WEAPON,
  LEVEL_FROM,
  type Content,
  type Character,
  type CharClass,
} from '@faden/content'

export type Aptitudes = Record<(typeof MENTAL_KEYS)[number], number>

/** Was der Spieler bei der Erschaffung wählt (02 §2). */
export interface Creation {
  name: string
  beschreibung: string
  herkunft: (typeof ORIGINS)[number]['id']
  hintergrund: (typeof BACKGROUNDS)[number]['id']
  grundklasse: (typeof BASE_CLASSES)[number]
  /** Verteilte Punkte je Wert (0–4; ein HP-Punkt = +2 HP). */
  punkte: Stats
  /** Persönliches Wachstum in % (Summe 350, je 5–90). */
  wachstum: Stats
  /** Anlagen ohne Herkunftsbonus (Summe 16, je 2–8). */
  anlagen: Aptitudes
  /** Persönliche Fähigkeit aus der Liste, oder null mit Freitext. */
  persoenlich: string | null
  persoenlichText?: string
  /** Zwei Waffenarten mit Talent. */
  talente: WeaponType[]
}

export type CharacterStatus = 'eingereicht' | 'zurueck' | 'freigegeben'

export interface CharacterState {
  id: string
  /** Spieler-ID des Eigentümers (null = Figur der SL). */
  besitzer: string | null
  besitzerName: string
  status: CharacterStatus
  /** Anmerkung der SL beim Zurückgeben. */
  kommentar?: string
  erschaffung: Creation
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
  kapitel?: ChapterState
  /** Belegte Slots (E-111). Fehlt: automatisch aus den gelernten (höchster Rang zuerst). */
  ausgeruestet?: Slots
  /** Von der SL verliehen (Story, Lore, eigene Fähigkeiten) bzw. entzogen (E-111). */
  verliehen?: Slots
  entzogen?: Slots
}

/** Was an einer Figur zu Fähigkeiten gespeichert wird (E-111); bei Erben das Einzige (E-115). */
export type SlotChoice = Pick<CharacterState, 'ausgeruestet' | 'verliehen' | 'entzogen'>

/** Fähigkeiten und Kampftechniken, z. B. ausgerüstet oder gelernt. */
export interface Slots {
  faehigkeiten: string[]
  kuenste: string[]
}

/** Was zwischen den Begegnungen eines Kapitels bleibt (E-33, E-100). */
export interface ChapterState {
  hp: number
  haltbarkeit: Record<string, number>
  erstarrung: number
  wunden: number
}

/** Max HP mit Wunden: −20 % je Wunde, abgerundet (01 §5.3). */
export const maxHpWithWoundsOf = (max: number, wounds: number) => Math.max(1, Math.floor(max * (1 - 0.2 * wounds)))

/** Ab so vielen Wunden kann eine Figur bis zum Lager nicht eingesetzt werden. */
export const WOUND_LIMIT = 2

// ── Erschaffung ──────────────────────────────────────────────────────────────

export const emptyCreation = (): Creation => ({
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
export function startValues(e: Creation): Stats {
  const g = CREATION.grundlinie
  const out = {} as Stats
  for (const k of STAT_KEYS) out[k] = (k === 'hp' ? g.hp : g.sonst) + (e.punkte[k] ?? 0) * (k === 'hp' ? CREATION.hpPunktWert : 1)
  return out
}

/** Anlagen mit Herkunftsbonus (+1 Wunsch bzw. Wille). */
export function aptitudesWithOrigin(e: Creation): Aptitudes {
  const h = ORIGINS.find((x) => x.id === e.herkunft)
  const a = { ...e.anlagen }
  if (h) a[h.anlage] += 1
  return a
}

/** Fertigkeiten aus Herkunft und Hintergrund (ohne Doppelte). */
export function skillsOf(e: Creation): string[] {
  const h = ORIGINS.find((x) => x.id === e.herkunft)
  const hg = BACKGROUNDS.find((x) => x.id === e.hintergrund)
  return [...new Set([...(h ? [h.fertigkeit] : []), ...(hg?.fertigkeiten ?? [])])]
}

const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)

/** Alle Grenzen aus 02 §2. Leere Liste = in Ordnung. */
export function checkCreation(c: Content, e: Creation): string[] {
  const p: string[] = []
  const E = CREATION
  if (!e.name?.trim()) p.push('Die Figur braucht einen Namen.')
  if ((e.name ?? '').length > 60) p.push('Der Name ist zu lang (höchstens 60 Zeichen).')
  if (!ORIGINS.some((h) => h.id === e.herkunft)) p.push('Unbekannte Herkunft.')
  if (!BACKGROUNDS.some((h) => h.id === e.hintergrund)) p.push('Unbekannter Hintergrund.')
  if (!BASE_CLASSES.includes(e.grundklasse)) p.push('Grundklasse muss Rekrut oder Novize sein.')
  for (const k of STAT_KEYS) {
    const v = e.punkte?.[k]
    if (!Number.isInteger(v) || v < 0 || v > E.maxProWert) p.push(`Punkte in ${k.toUpperCase()}: 0 bis ${E.maxProWert}.`)
  }
  if (e.punkte && sum(e.punkte) !== E.punkte) p.push(`Genau ${E.punkte} Punkte verteilen (jetzt ${sum(e.punkte)}).`)
  for (const k of STAT_KEYS) {
    const v = e.wachstum?.[k]
    if (!Number.isInteger(v) || v < E.wachstumMin || v > E.wachstumMax) p.push(`Wachstum ${k.toUpperCase()}: ${E.wachstumMin}–${E.wachstumMax} %.`)
  }
  if (e.wachstum && sum(e.wachstum) !== E.wachstumSumme) p.push(`Wachstum muss zusammen ${E.wachstumSumme} % ergeben (jetzt ${sum(e.wachstum)} %).`)
  for (const k of MENTAL_KEYS) {
    const v = e.anlagen?.[k]
    if (!Number.isInteger(v) || v < E.anlageMin || v > E.anlageMax) p.push(`Anlage ${k}: ${E.anlageMin}–${E.anlageMax}.`)
  }
  if (e.anlagen && sum(e.anlagen) !== E.anlagenSumme) p.push(`Genau ${E.anlagenSumme} Anlagen-Punkte verteilen (jetzt ${sum(e.anlagen)}).`)
  if (e.persoenlich !== null) {
    const f = c.faehigkeiten.get(e.persoenlich)
    if (!f || f.quelle !== 'persoenlich') p.push('Unbekannte persönliche Fähigkeit.')
  } else if (!e.persoenlichText?.trim()) p.push('Persönliche Fähigkeit wählen oder beschreiben.')
  const talents = new Set(e.talente ?? [])
  if (talents.size !== 2 || [...talents].some((t) => !WEAPON_TYPES.includes(t))) p.push('Genau zwei verschiedene Waffenarten als Talent wählen.')
  const k = c.klassen.get(e.grundklasse)
  if (k && !startWeaponOf(k, e)) p.push(`Kein Talent passt zu den Waffen der Grundklasse ${k.name} (${[...k.waffen.haupt, ...k.waffen.neben].join(', ')}).`)
  return p
}

/** Startwaffe: erste Talent-Waffenart, die die Grundklasse führt. */
export function startWeaponOf(k: CharClass, e: Pick<Creation, 'talente'>): string | undefined {
  const kinds = [...k.waffen.haupt, ...k.waffen.neben]
  const kind = e.talente.find((t) => kinds.includes(t))
  return kind ? START_WEAPON[kind] : undefined
}

/** Zustand einer Figur bei der Freigabe. */
export function startProgress(
  c: Content,
  e: Creation,
): Pick<CharacterState, 'stufe' | 'ep' | 'werte' | 'klasse' | 'rangEp' | 'klassenEp' | 'inventar' | 'storyFrei'> {
  const k = c.klassen.get(e.grundklasse)!
  return {
    stufe: 1,
    ep: 0,
    werte: startValues(e),
    klasse: k.id,
    rangEp: {},
    klassenEp: {},
    inventar: [startWeaponOf(k, e) ?? 'eisenschwert'],
    storyFrei: [],
  }
}

// ── Ränge, Meisterungen, Klassen ─────────────────────────────────────────────

export function rankOf(ep: number): Rank {
  let r: Rank = 'E'
  for (const x of RANKS) if (ep >= RANK_EXP[x]) r = x
  return r
}

export function ranksOf(f: Pick<CharacterState, 'rangEp'>): Partial<Record<WeaponType, Rank>> {
  const out: Partial<Record<WeaponType, Rank>> = {}
  for (const kind of WEAPON_TYPES) out[kind] = rankOf(f.rangEp[kind] ?? 0)
  return out
}

/** Gelernte Meisterungsfähigkeiten (bleiben nach dem Klassenwechsel, 02 §7). */
export function masteriesOf(c: Content, f: Pick<CharacterState, 'klassenEp'>): string[] {
  return masteredClasses(c, f).flatMap((kid) => c.klassen.get(kid)?.meisterung ?? [])
}

/** Klassen, deren Klassen-EP für die Meisterung reichen (02 §3). */
export function masteredClasses(c: Content, f: Pick<CharacterState, 'klassenEp'>): string[] {
  return Object.entries(f.klassenEp)
    .filter(([kid, ep]) => {
      const k = c.klassen.get(kid)
      return !!k && ep >= MASTERY_NEED[k.stufe]
    })
    .map(([kid]) => kid)
}

const RANK_FOR_LEVEL: Partial<Record<CharClass['stufe'], Rank>> = { anfaenger: 'D', spezialist: 'C', fortgeschritten: 'B', meister: 'A' }

/** Ist die Klasse für die Figur freigeschaltet? (02 §3) Gibt den Grund zurück, wenn nicht. */
export function classUnlocked(c: Content, f: CharacterState, classIdOf: string): { frei: boolean; grund?: string } {
  const k = c.klassen.get(classIdOf)
  if (!k) return { frei: false, grund: 'Unbekannte Klasse.' }
  if (k.stufe === 'lore') return { frei: false, grund: 'Lore-Klassen gibt es nur für Gegner.' }
  if (f.stufe < LEVEL_FROM[k.stufe]) return { frei: false, grund: `ab Stufe ${LEVEL_FROM[k.stufe]}` }
  const needs = RANK_FOR_LEVEL[k.stufe]
  if (needs) {
    const ranks = ranksOf(f)
    const kinds = k.stufe === 'anfaenger' ? [...k.waffen.haupt, ...k.waffen.neben] : [k.waffen.haupt[0]!]
    if (!kinds.some((a) => RANKS.indexOf(ranks[a] ?? 'E') >= RANKS.indexOf(needs)))
      return { frei: false, grund: `braucht Rang ${needs} in ${kinds.join(' oder ')}` }
  }
  if (k.stufe === 'meister' && !f.storyFrei.includes(k.id)) return { frei: false, grund: 'braucht die Story-Bedingung der SL' }
  return { frei: true }
}

/** Klassenboden: persönliche Werte unter der Mindestbasis der Klasse werden angehoben (02 §3). */
export function withClassFloor(stats: Stats, k: CharClass): Stats {
  const out = { ...stats }
  for (const s of STAT_KEYS) {
    const min = k.mindestbasis[s]
    if (min !== undefined && out[s] < min) out[s] = min
  }
  return out
}

// ── Als Inhalt für Kampf und Bogen ───────────────────────────────────────────

/** Feste Gruppe der Spielerfiguren in der Figuren-Ansicht (keine Kategorie der SL, E-136). */
export const PLAYER_CHARACTERS = 'spielerfiguren'

/** Spielerfigur als `Figur` ohne Slots (Grundlage für das Gelernte). */
function characterWithoutSlots(c: Content, f: CharacterState): Character {
  const e = f.erschaffung
  const hg = BACKGROUNDS.find((h) => h.id === e.hintergrund)
  return {
    id: f.id,
    name: e.name,
    kategorie: PLAYER_CHARACTERS,
    titel: hg?.name ?? '',
    beschreibung: e.beschreibung,
    pfad: [f.klasse],
    stufe: f.stufe,
    basis: startValues(e),
    wachstum: e.wachstum,
    anlagen: aptitudesWithOrigin(e),
    persoenlich: e.persoenlich ?? 'eigene',
    zusatzFaehigkeiten: [...(f.verliehen?.faehigkeiten ?? []).filter((id) => c.faehigkeiten.has(id)), ...masteriesOf(c, f)],
    raenge: ranksOf(f),
    inventar: f.inventar.length ? f.inventar : ['eisenschwert'],
    kampfkuenste: [],
    werte: f.werte,
  }
}

/**
 * Was die Figur gelernt hat (E-111): Meisterungen, Waffenrang-Fähigkeiten, Waffen- und Klassenkünste,
 * Verliehenes – ohne Entzogenes, ohne persönliche und Klassenfähigkeit (die gelten immer).
 */
export function characterLearned(c: Content, f: CharacterState): Slots {
  const chr = characterWithoutSlots(c, f)
  const always = new Set([chr.persoenlich, c.klassen.get(f.klasse)?.faehigkeit])
  const awayA = new Set(f.entzogen?.faehigkeiten ?? [])
  const awayC = new Set(f.entzogen?.kuenste ?? [])
  return {
    faehigkeiten: learnedAbilities(c, chr).filter((id) => !awayA.has(id) && !always.has(id)),
    kuenste: [...new Set([...(f.verliehen?.kuenste ?? []).filter((id) => c.kampfkuenste.has(id)), ...learnedArts(c, chr, masteredClasses(c, f))])].filter(
      (id) => !awayC.has(id),
    ),
  }
}

/** Belegte Slots: die gewählten, soweit noch gelernt; ohne Wahl die ersten gelernten (E-111). */
export function equippedOf(c: Content, f: CharacterState, learned: Slots = characterLearned(c, f)): Slots {
  const maxK = artSlotsOf(c.klassen.get(f.klasse))
  if (!f.ausgeruestet) return { faehigkeiten: learned.faehigkeiten.slice(0, SLOTS.faehigkeiten), kuenste: learned.kuenste.slice(0, maxK) }
  return {
    faehigkeiten: f.ausgeruestet.faehigkeiten.filter((id) => learned.faehigkeiten.includes(id)).slice(0, SLOTS.faehigkeiten),
    kuenste: f.ausgeruestet.kuenste.filter((id) => learned.kuenste.includes(id)).slice(0, maxK),
  }
}

// ── Erben (E-115): feste Figuren aus den Daten, Slots und Verliehenes im Spielstand ─────

/** Ist die ID ein Erbe bzw. eine vorgefertigte Figur der Daten (keine Spielerfigur)? */
export const isHeir = (c: Content, gameState: { figuren: Record<string, unknown> }, id: string): boolean => c.figuren.has(id) && !gameState.figuren[id]

/** Gelerntes eines Erben: aus Pfad und Rängen der Daten, dazu Verliehenes, ohne Entzogenes. */
export function heirLearned(c: Content, base: Character, w: SlotChoice = {}): Slots {
  const always = new Set([base.persoenlich, c.klassen.get(base.pfad.at(-1)!)?.faehigkeit])
  const awayA = new Set(w.entzogen?.faehigkeiten ?? [])
  const awayC = new Set(w.entzogen?.kuenste ?? [])
  const plusA = (w.verliehen?.faehigkeiten ?? []).filter((id) => c.faehigkeiten.has(id) && c.faehigkeiten.get(id)!.quelle !== 'lore')
  const plusC = (w.verliehen?.kuenste ?? []).filter((id) => c.kampfkuenste.has(id))
  return {
    faehigkeiten: [...new Set([...learnedAbilities(c, base), ...plusA])].filter((id) => !awayA.has(id) && !always.has(id)),
    kuenste: [...new Set([...learnedArts(c, base), ...base.kampfkuenste, ...plusC])].filter((id) => !awayC.has(id)),
  }
}

/** Belegte Slots eines Erben: die gewählten, sonst die aus den Daten (soweit noch gelernt). */
export function heirEquipped(c: Content, base: Character, w: SlotChoice = {}, learned: Slots = heirLearned(c, base, w)): Slots {
  const choice = w.ausgeruestet ?? { faehigkeiten: base.ausgeruestet ?? learned.faehigkeiten, kuenste: base.kampfkuenste }
  return {
    faehigkeiten: choice.faehigkeiten.filter((id) => learned.faehigkeiten.includes(id)).slice(0, SLOTS.faehigkeiten),
    kuenste: choice.kuenste.filter((id) => learned.kuenste.includes(id)).slice(0, artSlotsOf(c.klassen.get(base.pfad.at(-1)!))),
  }
}

/** Erbe mit den Slots aus dem Spielstand; Verliehenes zählt als Zusatz. */
export function asHeir(c: Content, base: Character, w: SlotChoice): Character {
  const s = heirEquipped(c, base, w)
  return { ...base, ausgeruestet: s.faehigkeiten, kampfkuenste: s.kuenste }
}

/** Gelerntes einer Spieler- oder Erben-Figur (für Befehle und Bogen). */
export function learnedOf(
  c: Content,
  gameState: { figuren: Record<string, CharacterState>; erbenSlots?: Record<string, SlotChoice> },
  id: string,
): Slots | null {
  const f = gameState.figuren[id]
  if (f) return characterLearned(c, f)
  const base = c.figuren.get(id)
  return base ? heirLearned(c, base, gameState.erbenSlots?.[id]) : null
}

/** Freigegebene Spielerfigur als `Figur` der Spieldaten (für Kampfwerte, Bogen, Begegnungen). */
export function asCharacter(c: Content, f: CharacterState): Character {
  const slots = equippedOf(c, f)
  return { ...characterWithoutSlots(c, f), ausgeruestet: slots.faehigkeiten, kampfkuenste: slots.kuenste }
}

const cache = new WeakMap<Content, WeakMap<object, WeakMap<object, Content>>>()
const NO_HEIR_SLOTS = {}
/**
 * Spieldaten plus freigegebene Spielerfiguren und die Slots der Erben (E-115). Zwischengespeichert
 * je Figuren- und Erben-Objekt, die sich nur ändern, wenn ein Figuren-Ereignis kommt.
 */
export function withCharacters(c: Content, characters: Record<string, CharacterState>, heirSlots: Record<string, SlotChoice> = NO_HEIR_SLOTS): Content {
  let proC = cache.get(c)
  if (!proC) cache.set(c, (proC = new WeakMap()))
  let proA = proC.get(characters)
  if (!proA) proC.set(characters, (proA = new WeakMap()))
  const hit = proA.get(heirSlots)
  if (hit) return hit
  const map = new Map(c.figuren)
  for (const [id, w] of Object.entries(heirSlots)) {
    const base = c.figuren.get(id)
    if (base && !characters[id]) map.set(id, asHeir(c, base, w))
  }
  for (const f of Object.values(characters)) if (f.status === 'freigegeben') map.set(f.id, asCharacter(c, f))
  const isNew = { ...c, figuren: map }
  proA.set(heirSlots, isNew)
  return isNew
}

// ── Stufenaufstieg ───────────────────────────────────────────────────────────

/** Effektives Wachstum: persönlich + Klasse (02 §5). */
export function growthOf(c: Content, f: CharacterState): Stats {
  const k = c.klassen.get(f.klasse)!
  const out = {} as Stats
  for (const s of STAT_KEYS) out[s] = Math.max(0, f.erschaffung.wachstum[s] + (k.wachstum[s] ?? 0))
  return out
}

/** Höchster persönlicher Wert = Klassenobergrenze − Klassenmodifikator. */
export function maxPersonalOf(k: CharClass): Stats {
  const out = {} as Stats
  for (const s of STAT_KEYS) out[s] = classCap(k, s) - (k.modifikatoren[s] ?? 0)
  return out
}

export function rollLevelUp(c: Content, f: CharacterState, rng: Rng): { gewinne: Stats; versuche: number } {
  const k = c.klassen.get(f.klasse)!
  const r = levelUp({ growth: growthOf(c, f), personal: f.werte, maxPersonal: maxPersonalOf(k) }, rng)
  return { gewinne: r.gains, versuche: r.attempts }
}

/** EP-Bonus aus Fähigkeiten (Effekt `ep`, z. B. „Lernbegierig“ +20 %): persönlich und ausgerüstet. */
export function expFactor(c: Content, f: CharacterState): number {
  const ids = [f.erschaffung.persoenlich ?? 'eigene', ...equippedOf(c, f).faehigkeiten]
  let percent = 0
  for (const id of ids) for (const e of c.faehigkeiten.get(id)?.effekte ?? []) if (e.typ === 'ep') percent += e.prozent
  return 1 + percent / 100
}
