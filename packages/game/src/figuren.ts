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
  MENTAL_LABEL,
  rankTypeLabel,
} from '@faden/content'

export type Aptitudes = Record<(typeof MENTAL_KEYS)[number], number>

/** Was der Spieler bei der Erschaffung wählt (02 §2). */
export interface Creation {
  name: string
  description: string
  origin: (typeof ORIGINS)[number]['id']
  background: (typeof BACKGROUNDS)[number]['id']
  baseClass: (typeof BASE_CLASSES)[number]
  /** Verteilte Punkte je Wert (0–4; ein HP-Punkt = +2 HP). */
  points: Stats
  /** Persönliches Wachstum in % (Summe 350, je 5–90). */
  growthRates: Stats
  /** Anlagen ohne Herkunftsbonus (Summe 16, je 2–8). */
  aptitudes: Aptitudes
  /** Persönliche Fähigkeit aus der Liste, oder null mit Freitext. */
  personal: string | null
  personalText?: string
  /** Zwei Waffenarten mit Talent. */
  talents: WeaponType[]
}

export type CharacterStatus = 'submitted' | 'returned' | 'released'

export interface CharacterState {
  id: string
  /** Spieler-ID des Eigentümers (null = Figur der SL). */
  owner: string | null
  ownerName: string
  status: CharacterStatus
  /** Anmerkung der SL beim Zurückgeben. */
  comment?: string
  creation: Creation
  // ── ab der Freigabe ──
  level: number
  exp: number
  /** Persönliche Werte (gewürfelt). */
  stats: Stats
  classId: string
  rankExp: Partial<Record<WeaponType | MovementRankType, number>>
  classExp: Record<string, number>
  /** Gegenstände; die erste Waffe ist ausgerüstet. */
  inventory: string[]
  /** Verbleibende Ladungen der Gegenstände (Heiltrank, Dietrich …). */
  charges?: Record<string, number>
  /** Meisterklassen, die die SL per Story-Bedingung freigegeben hat (02 §3). */
  storyUnlocked: string[]
  /** Zustand seit dem letzten Lager (E-100). Fehlt: alles voll. */
  chapter?: ChapterState
  /** Belegte Slots (E-111). Fehlt: automatisch aus den gelernten (höchster Rang zuerst). */
  equipped?: Slots
  /** Von der SL verliehen (Story, Lore, eigene Fähigkeiten) bzw. entzogen (E-111). */
  granted?: Slots
  revoked?: Slots
}

/** Was an einer Figur zu Fähigkeiten gespeichert wird (E-111); bei Erben das Einzige (E-115). */
export type SlotChoice = Pick<CharacterState, 'equipped' | 'granted' | 'revoked'>

/** Fähigkeiten und Kampftechniken, z. B. ausgerüstet oder gelernt. */
export interface Slots {
  abilities: string[]
  arts: string[]
}

/** Was zwischen den Begegnungen eines Kapitels bleibt (E-33, E-100). */
export interface ChapterState {
  hp: number
  durability: Record<string, number>
  torpor: number
  wounds: number
}

/** Max HP mit Wunden: −20 % je Wunde, abgerundet (01 §5.3). */
export const maxHpWithWoundsOf = (max: number, wounds: number) => Math.max(1, Math.floor(max * (1 - 0.2 * wounds)))

/** Ab so vielen Wunden kann eine Figur bis zum Lager nicht eingesetzt werden. */
export const WOUND_LIMIT = 2

// ── Erschaffung ──────────────────────────────────────────────────────────────

export const emptyCreation = (): Creation => ({
  name: '',
  description: '',
  origin: 'wunsch',
  background: 'gardist',
  baseClass: 'rekrut',
  points: { hp: 0, str: 0, mag: 0, spd: 0, dex: 0, def: 0, res: 0, lck: 0, cha: 0 },
  growthRates: { hp: 50, str: 40, mag: 30, spd: 45, dex: 45, def: 35, res: 35, lck: 35, cha: 35 },
  aptitudes: { knowledge: 4, wisdom: 4, will: 4, wish: 4 },
  personal: null,
  talents: [],
})

/** Persönliche Werte auf Stufe 1 aus der Grundlinie und den verteilten Punkten. */
export function startValues(e: Creation): Stats {
  const g = CREATION.baseline
  const out = {} as Stats
  for (const k of STAT_KEYS) out[k] = (k === 'hp' ? g.hp : g.other) + (e.points[k] ?? 0) * (k === 'hp' ? CREATION.hpPointValue : 1)
  return out
}

/** Anlagen mit Herkunftsbonus (+1 Wunsch bzw. Wille). */
export function aptitudesWithOrigin(e: Creation): Aptitudes {
  const h = ORIGINS.find((x) => x.id === e.origin)
  const a = { ...e.aptitudes }
  if (h) a[h.aptitude] += 1
  return a
}

/** Fertigkeiten aus Herkunft und Hintergrund (ohne Doppelte). */
export function skillsOf(e: Creation): string[] {
  const h = ORIGINS.find((x) => x.id === e.origin)
  const hg = BACKGROUNDS.find((x) => x.id === e.background)
  return [...new Set([...(h ? [h.skill] : []), ...(hg?.skills ?? [])])]
}

const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)

/** Alle Grenzen aus 02 §2. Leere Liste = in Ordnung. */
export function checkCreation(c: Content, e: Creation): string[] {
  const p: string[] = []
  const E = CREATION
  if (!e.name?.trim()) p.push('Die Figur braucht einen Namen.')
  if ((e.name ?? '').length > 60) p.push('Der Name ist zu lang (höchstens 60 Zeichen).')
  if (!ORIGINS.some((h) => h.id === e.origin)) p.push('Unbekannte Herkunft.')
  if (!BACKGROUNDS.some((h) => h.id === e.background)) p.push('Unbekannter Hintergrund.')
  if (!BASE_CLASSES.includes(e.baseClass)) p.push('Grundklasse muss Rekrut oder Novize sein.')
  for (const k of STAT_KEYS) {
    const v = e.points?.[k]
    if (!Number.isInteger(v) || v < 0 || v > E.maxPerStat) p.push(`Punkte in ${k.toUpperCase()}: 0 bis ${E.maxPerStat}.`)
  }
  if (e.points && sum(e.points) !== E.points) p.push(`Genau ${E.points} Punkte verteilen (jetzt ${sum(e.points)}).`)
  for (const k of STAT_KEYS) {
    const v = e.growthRates?.[k]
    if (!Number.isInteger(v) || v < E.growthMin || v > E.growthMax) p.push(`Wachstum ${k.toUpperCase()}: ${E.growthMin}–${E.growthMax} %.`)
  }
  if (e.growthRates && sum(e.growthRates) !== E.growthSum) p.push(`Wachstum muss zusammen ${E.growthSum} % ergeben (jetzt ${sum(e.growthRates)} %).`)
  for (const k of MENTAL_KEYS) {
    const v = e.aptitudes?.[k]
    if (!Number.isInteger(v) || v < E.aptitudeMin || v > E.aptitudeMax) p.push(`Anlage ${MENTAL_LABEL[k]}: ${E.aptitudeMin}–${E.aptitudeMax}.`)
  }
  if (e.aptitudes && sum(e.aptitudes) !== E.aptitudeSum) p.push(`Genau ${E.aptitudeSum} Anlagen-Punkte verteilen (jetzt ${sum(e.aptitudes)}).`)
  if (e.personal !== null) {
    const f = c.abilities.get(e.personal)
    if (!f || f.source !== 'personal') p.push('Unbekannte persönliche Fähigkeit.')
  } else if (!e.personalText?.trim()) p.push('Persönliche Fähigkeit wählen oder beschreiben.')
  const talents = new Set(e.talents ?? [])
  if (talents.size !== 2 || [...talents].some((t) => !WEAPON_TYPES.includes(t))) p.push('Genau zwei verschiedene Waffenarten als Talent wählen.')
  const k = c.classes.get(e.baseClass)
  if (k && !startWeaponOf(k, e)) p.push(`Kein Talent passt zu den Waffen der Grundklasse ${k.name} (${[...k.weapons.main, ...k.weapons.beside].join(', ')}).`)
  return p
}

/** Startwaffe: erste Talent-Waffenart, die die Grundklasse führt. */
export function startWeaponOf(k: CharClass, e: Pick<Creation, 'talents'>): string | undefined {
  const kinds = [...k.weapons.main, ...k.weapons.beside]
  const kind = e.talents.find((t) => kinds.includes(t))
  return kind ? START_WEAPON[kind] : undefined
}

/** Zustand einer Figur bei der Freigabe. */
export function startProgress(
  c: Content,
  e: Creation,
): Pick<CharacterState, 'level' | 'exp' | 'stats' | 'classId' | 'rankExp' | 'classExp' | 'inventory' | 'storyUnlocked'> {
  const k = c.classes.get(e.baseClass)!
  return {
    level: 1,
    exp: 0,
    stats: startValues(e),
    classId: k.id,
    rankExp: {},
    classExp: {},
    inventory: [startWeaponOf(k, e) ?? 'eisenschwert'],
    storyUnlocked: [],
  }
}

// ── Ränge, Meisterungen, Klassen ─────────────────────────────────────────────

export function rankOf(ep: number): Rank {
  let r: Rank = 'E'
  for (const x of RANKS) if (ep >= RANK_EXP[x]) r = x
  return r
}

export function ranksOf(f: Pick<CharacterState, 'rankExp'>): Partial<Record<WeaponType, Rank>> {
  const out: Partial<Record<WeaponType, Rank>> = {}
  for (const kind of WEAPON_TYPES) out[kind] = rankOf(f.rankExp[kind] ?? 0)
  return out
}

/** Gelernte Meisterungsfähigkeiten (bleiben nach dem Klassenwechsel, 02 §7). */
export function masteriesOf(c: Content, f: Pick<CharacterState, 'classExp'>): string[] {
  return masteredClasses(c, f).flatMap((kid) => c.classes.get(kid)?.mastery ?? [])
}

/** Klassen, deren Klassen-EP für die Meisterung reichen (02 §3). */
export function masteredClasses(c: Content, f: Pick<CharacterState, 'classExp'>): string[] {
  return Object.entries(f.classExp)
    .filter(([kid, ep]) => {
      const k = c.classes.get(kid)
      return !!k && ep >= MASTERY_NEED[k.level]
    })
    .map(([kid]) => kid)
}

const RANK_FOR_LEVEL: Partial<Record<CharClass['level'], Rank>> = { beginner: 'D', specialist: 'C', advanced: 'B', master: 'A' }

/** Ist die Klasse für die Figur freigeschaltet? (02 §3) Gibt den Grund zurück, wenn nicht. */
export function classUnlocked(c: Content, f: CharacterState, classIdOf: string): { free: boolean; reason?: string } {
  const k = c.classes.get(classIdOf)
  if (!k) return { free: false, reason: 'Unbekannte Klasse.' }
  if (k.level === 'lore') return { free: false, reason: 'Lore-Klassen gibt es nur für Gegner.' }
  if (f.level < LEVEL_FROM[k.level]) return { free: false, reason: `ab Stufe ${LEVEL_FROM[k.level]}` }
  const needs = RANK_FOR_LEVEL[k.level]
  if (needs) {
    const ranks = ranksOf(f)
    const kinds = k.level === 'beginner' ? [...k.weapons.main, ...k.weapons.beside] : [k.weapons.main[0]!]
    if (!kinds.some((a) => RANKS.indexOf(ranks[a] ?? 'E') >= RANKS.indexOf(needs)))
      return { free: false, reason: `braucht Rang ${needs} in ${kinds.map(rankTypeLabel).join(' oder ')}` }
  }
  if (k.level === 'master' && !f.storyUnlocked.includes(k.id)) return { free: false, reason: 'braucht die Story-Bedingung der SL' }
  return { free: true }
}

/** Klassenboden: persönliche Werte unter der Mindestbasis der Klasse werden angehoben (02 §3). */
export function withClassFloor(stats: Stats, k: CharClass): Stats {
  const out = { ...stats }
  for (const s of STAT_KEYS) {
    const min = k.minBase[s]
    if (min !== undefined && out[s] < min) out[s] = min
  }
  return out
}

// ── Als Inhalt für Kampf und Bogen ───────────────────────────────────────────

/** Feste Gruppe der Spielerfiguren in der Figuren-Ansicht (keine Kategorie der SL, E-136). */
export const PLAYER_CHARACTERS = 'spielerfiguren'

/** Spielerfigur als `Figur` ohne Slots (Grundlage für das Gelernte). */
function characterWithoutSlots(c: Content, f: CharacterState): Character {
  const e = f.creation
  const hg = BACKGROUNDS.find((h) => h.id === e.background)
  return {
    id: f.id,
    name: e.name,
    category: PLAYER_CHARACTERS,
    title: hg?.name ?? '',
    description: e.description,
    path: [f.classId],
    level: f.level,
    base: startValues(e),
    growthRates: e.growthRates,
    aptitudes: aptitudesWithOrigin(e),
    personal: e.personal ?? 'eigene',
    extraAbilities: [...(f.granted?.abilities ?? []).filter((id) => c.abilities.has(id)), ...masteriesOf(c, f)],
    ranks: ranksOf(f),
    inventory: f.inventory.length ? f.inventory : ['eisenschwert'],
    combatArts: [],
    stats: f.stats,
  }
}

/**
 * Was die Figur gelernt hat (E-111): Meisterungen, Waffenrang-Fähigkeiten, Waffen- und Klassenkünste,
 * Verliehenes – ohne Entzogenes, ohne persönliche und Klassenfähigkeit (die gelten immer).
 */
export function characterLearned(c: Content, f: CharacterState): Slots {
  const chr = characterWithoutSlots(c, f)
  const always = new Set([chr.personal, c.classes.get(f.classId)?.ability])
  const awayA = new Set(f.revoked?.abilities ?? [])
  const awayC = new Set(f.revoked?.arts ?? [])
  return {
    abilities: learnedAbilities(c, chr).filter((id) => !awayA.has(id) && !always.has(id)),
    arts: [...new Set([...(f.granted?.arts ?? []).filter((id) => c.combatArts.has(id)), ...learnedArts(c, chr, masteredClasses(c, f))])].filter(
      (id) => !awayC.has(id),
    ),
  }
}

/** Belegte Slots: die gewählten, soweit noch gelernt; ohne Wahl die ersten gelernten (E-111). */
export function equippedOf(c: Content, f: CharacterState, learned: Slots = characterLearned(c, f)): Slots {
  const maxK = artSlotsOf(c.classes.get(f.classId))
  if (!f.equipped) return { abilities: learned.abilities.slice(0, SLOTS.abilities), arts: learned.arts.slice(0, maxK) }
  return {
    abilities: f.equipped.abilities.filter((id) => learned.abilities.includes(id)).slice(0, SLOTS.abilities),
    arts: f.equipped.arts.filter((id) => learned.arts.includes(id)).slice(0, maxK),
  }
}

// ── Erben (E-115): feste Figuren aus den Daten, Slots und Verliehenes im Spielstand ─────

/** Ist die ID ein Erbe bzw. eine vorgefertigte Figur der Daten (keine Spielerfigur)? */
export const isHeir = (c: Content, gameState: { characters: Record<string, unknown> }, id: string): boolean => c.characters.has(id) && !gameState.characters[id]

/** Gelerntes eines Erben: aus Pfad und Rängen der Daten, dazu Verliehenes, ohne Entzogenes. */
export function heirLearned(c: Content, base: Character, w: SlotChoice = {}): Slots {
  const always = new Set([base.personal, c.classes.get(base.path.at(-1)!)?.ability])
  const awayA = new Set(w.revoked?.abilities ?? [])
  const awayC = new Set(w.revoked?.arts ?? [])
  const plusA = (w.granted?.abilities ?? []).filter((id) => c.abilities.has(id) && c.abilities.get(id)!.source !== 'lore')
  const plusC = (w.granted?.arts ?? []).filter((id) => c.combatArts.has(id))
  return {
    abilities: [...new Set([...learnedAbilities(c, base), ...plusA])].filter((id) => !awayA.has(id) && !always.has(id)),
    arts: [...new Set([...learnedArts(c, base), ...base.combatArts, ...plusC])].filter((id) => !awayC.has(id)),
  }
}

/** Belegte Slots eines Erben: die gewählten, sonst die aus den Daten (soweit noch gelernt). */
export function heirEquipped(c: Content, base: Character, w: SlotChoice = {}, learned: Slots = heirLearned(c, base, w)): Slots {
  const choice = w.equipped ?? { abilities: base.equipped ?? learned.abilities, arts: base.combatArts }
  return {
    abilities: choice.abilities.filter((id) => learned.abilities.includes(id)).slice(0, SLOTS.abilities),
    arts: choice.arts.filter((id) => learned.arts.includes(id)).slice(0, artSlotsOf(c.classes.get(base.path.at(-1)!))),
  }
}

/** Erbe mit den Slots aus dem Spielstand; Verliehenes zählt als Zusatz. */
export function asHeir(c: Content, base: Character, w: SlotChoice): Character {
  const s = heirEquipped(c, base, w)
  return { ...base, equipped: s.abilities, combatArts: s.arts }
}

/** Gelerntes einer Spieler- oder Erben-Figur (für Befehle und Bogen). */
export function learnedOf(
  c: Content,
  gameState: { characters: Record<string, CharacterState>; heirSlots?: Record<string, SlotChoice> },
  id: string,
): Slots | null {
  const f = gameState.characters[id]
  if (f) return characterLearned(c, f)
  const base = c.characters.get(id)
  return base ? heirLearned(c, base, gameState.heirSlots?.[id]) : null
}

/** Freigegebene Spielerfigur als `Figur` der Spieldaten (für Kampfwerte, Bogen, Begegnungen). */
export function asCharacter(c: Content, f: CharacterState): Character {
  const slots = equippedOf(c, f)
  return { ...characterWithoutSlots(c, f), equipped: slots.abilities, combatArts: slots.arts }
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
  const map = new Map(c.characters)
  for (const [id, w] of Object.entries(heirSlots)) {
    const base = c.characters.get(id)
    if (base && !characters[id]) map.set(id, asHeir(c, base, w))
  }
  for (const f of Object.values(characters)) if (f.status === 'released') map.set(f.id, asCharacter(c, f))
  const isNew = { ...c, characters: map }
  proA.set(heirSlots, isNew)
  return isNew
}

// ── Stufenaufstieg ───────────────────────────────────────────────────────────

/** Effektives Wachstum: persönlich + Klasse (02 §5). */
export function growthOf(c: Content, f: CharacterState): Stats {
  const k = c.classes.get(f.classId)!
  const out = {} as Stats
  for (const s of STAT_KEYS) out[s] = Math.max(0, f.creation.growthRates[s] + (k.growthRates[s] ?? 0))
  return out
}

/** Höchster persönlicher Wert = Klassenobergrenze − Klassenmodifikator. */
export function maxPersonalOf(k: CharClass): Stats {
  const out = {} as Stats
  for (const s of STAT_KEYS) out[s] = classCap(k, s) - (k.modifiers[s] ?? 0)
  return out
}

export function rollLevelUp(c: Content, f: CharacterState, rng: Rng): { gains: Stats; attempts: number } {
  const k = c.classes.get(f.classId)!
  const r = levelUp({ growth: growthOf(c, f), personal: f.stats, maxPersonal: maxPersonalOf(k) }, rng)
  return { gains: r.gains, attempts: r.attempts }
}

/** EP-Bonus aus Fähigkeiten (Effekt `ep`, z. B. „Lernbegierig“ +20 %): persönlich und ausgerüstet. */
export function expFactor(c: Content, f: CharacterState): number {
  const ids = [f.creation.personal ?? 'eigene', ...equippedOf(c, f).abilities]
  let percent = 0
  for (const id of ids) for (const e of c.abilities.get(id)?.effects ?? []) if (e.type === 'exp') percent += e.percent
  return 1 + percent / 100
}
