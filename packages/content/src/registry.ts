/**
 * Lädt und prüft die Spieldaten: Zod-Schemas + Referenzprüfung (Muster aus ttrpg-aldgrove, src/content/).
 * Fehler werden gesammelt und gemeinsam geworfen, damit man alle auf einmal sieht.
 */
import { items as itemsData } from './data/gegenstaende.ts'
import { abilities as abilitiesData } from './data/faehigkeiten.ts'
import { combatArts as combatArtsData } from './data/kampfkuenste.ts'
import { terrain as terrainData } from './data/gelaende.ts'
import { classes as classesData } from './data/klassen.ts'
import { weapons as weaponsData } from './data/waffen.ts'
import {
  EncounterSchema,
  SceneSchema,
  CategorySchema,
  CREATION,
  MapSchema,
  AbilitySchema,
  CharacterSchema,
  ItemSchema,
  LEVEL_FROM,
  CombatArtSchema,
  EnemySchema,
  TerrainSchema,
  CLASS_TIERS,
  ClassSchema,
  SLOTS,
  artSlotsOf,
  WeaponSchema,
  type Encounter,
  type Scene,
  type Category,
  type Ability,
  type Character,
  type Item,
  type GameMap,
  type CombatArtDef,
  type Enemy,
  type Terrain,
  type CharClass,
  type WeaponDef,
} from './schemas.ts'
import type { z } from 'zod'
import { learnedAbilities } from './units.ts'
import { RANKS, STAT_KEYS, type Rank } from '@faden/rules'

export interface Content {
  klassen: ReadonlyMap<string, CharClass>
  waffen: ReadonlyMap<string, WeaponDef>
  /** Gegenstände ohne Waffe (Verbrauch, Schlüssel, Dietrich). */
  gegenstaende: ReadonlyMap<string, Item>
  gelaende: ReadonlyMap<string, Terrain>
  gegner: ReadonlyMap<string, Enemy>
  faehigkeiten: ReadonlyMap<string, Ability>
  kampfkuenste: ReadonlyMap<string, CombatArtDef>
  figuren: ReadonlyMap<string, Character>
  karten: ReadonlyMap<string, GameMap>
  begegnungen: ReadonlyMap<string, Encounter>
  szenen: ReadonlyMap<string, Scene>
  /** Kategorien der SL für Figuren und Gegnervorlagen (E-136). */
  kategorien: ReadonlyMap<string, Category>
}

export interface RawContent {
  klassen: unknown[]
  waffen: unknown[]
  gegenstaende?: unknown[]
  gelaende: unknown[]
  gegner: unknown[]
  faehigkeiten: unknown[]
  kampfkuenste: unknown[]
  figuren?: unknown[]
  karten?: unknown[]
  begegnungen?: unknown[]
  szenen?: unknown[]
  kategorien?: unknown[]
}

export class ContentError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Spieldaten fehlerhaft:\n- ${problems.join('\n- ')}`)
  }
}

const TIER_ORDER = Object.fromEntries(CLASS_TIERS.map((s, i) => [s, i])) as Record<CharClass['stufe'], number>

function parseAll<T extends { id: string }>(kind: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>, rows: unknown[], problems: string[]): Map<string, T> {
  const out = new Map<string, T>()
  rows.forEach((row, i) => {
    const r = schema.safeParse(row)
    if (!r.success) {
      const label = (row as { id?: string })?.id ?? `#${i}`
      for (const issue of r.error.issues) problems.push(`${kind} ${label}: ${issue.path.join('.')} – ${issue.message}`)
      return
    }
    if (out.has(r.data.id)) problems.push(`${kind} ${r.data.id}: doppelte ID`)
    out.set(r.data.id, r.data)
  })
  return out
}

export function loadContent(raw: RawContent): Content {
  const problems: string[] = []
  const classes = parseAll('Klasse', ClassSchema, raw.klassen, problems)
  const weapons = parseAll('Waffe', WeaponSchema, raw.waffen, problems)
  const items = parseAll('Gegenstand', ItemSchema, raw.gegenstaende ?? [], problems)
  for (const id of items.keys()) if (weapons.has(id)) problems.push(`Gegenstand ${id}: ID ist schon eine Waffe`)
  const terrain = parseAll('Gelände', TerrainSchema, raw.gelaende, problems)
  const enemy = parseAll('Gegner', EnemySchema, raw.gegner, problems)
  const abilities = parseAll('Fähigkeit', AbilitySchema, raw.faehigkeiten, problems)
  const combatArts = parseAll('Kampfkunst', CombatArtSchema, raw.kampfkuenste, problems)
  const characters = parseAll('Figur', CharacterSchema, raw.figuren ?? [], problems)
  const maps = parseAll('Karte', MapSchema, raw.karten ?? [], problems)
  const encounters = parseAll('Begegnung', EncounterSchema, raw.begegnungen ?? [], problems)
  const scenes = parseAll('Szene', SceneSchema, raw.szenen ?? [], problems)
  const categories = parseAll('Kategorie', CategorySchema, raw.kategorien ?? [], problems)
  // Kategorien (E-136): muss es geben und zur Art passen
  const checkCategory = (who: string, k: string, kind: 'figur' | 'vorlage') => {
    const cat = categories.get(k)
    if (!cat) problems.push(`${who}: Kategorie ${k} gibt es nicht`)
    else if (cat.art !== kind) problems.push(`${who}: Kategorie ${cat.name} ist für ${cat.art === 'figur' ? 'Figuren' : 'Gegnervorlagen'}`)
  }
  for (const g of enemy.values()) checkCategory(`Gegner ${g.id}`, g.kategorie, 'vorlage')
  // Beschwörungen (E-135): die gerufene Vorlage muss es geben
  for (const g of enemy.values())
    for (const fid of g.faehigkeiten)
      for (const fx of abilities.get(fid)?.effekte ?? [])
        if (fx.typ === 'phase' && fx.beschwoeren && !enemy.has(fx.beschwoeren.vorlage))
          problems.push(`Gegner ${g.id}: ${fid} ruft ${fx.beschwoeren.vorlage}, diese Vorlage gibt es nicht`)
  for (const f of characters.values()) checkCategory(`Figur ${f.id}`, f.kategorie, 'figur')

  // Fähigkeiten der Klassen
  for (const k of classes.values()) {
    for (const [tile, fid] of [
      ['faehigkeit', k.faehigkeit],
      ['meisterung', k.meisterung],
    ] as const) {
      if (fid && !abilities.has(fid)) problems.push(`Klasse ${k.id}: unbekannte ${tile} ${fid}`)
    }
    // Anfänger haben keine Klassenfähigkeit; jede spielbare Klasse hat eine Meisterung oder eine Meisterungs-Technik
    if (k.spielbar && !k.meisterung && !k.meisterKunst) problems.push(`Klasse ${k.id}: spielbare Klasse ohne Meisterung`)
    if (k.meisterKunst && !combatArts.has(k.meisterKunst)) problems.push(`Klasse ${k.id}: unbekannte Meisterungs-Technik ${k.meisterKunst}`)
  }
  for (const g of items.values()) if (g.faehigkeit && !abilities.has(g.faehigkeit)) problems.push(`Gegenstand ${g.id}: unbekannte Fähigkeit ${g.faehigkeit}`)
  // Kampftechniken: je physischer Waffenart mindestens eine je Rang D/C/B/A (E-47, E-117); Klassentechniken mit bekannter Klasse (E-113)
  for (const kind of ['schwert', 'lanze', 'axt', 'bogen', 'faust'] as const) {
    for (const rankValue of ['D', 'C', 'B', 'A'] as const) {
      if (![...combatArts.values()].some((k) => k.art === kind && k.rang === rankValue && !k.klasse && !k.nurMeisterung))
        problems.push(`Kampftechnik: keine für ${kind} Rang ${rankValue}`)
    }
  }
  for (const k of combatArts.values()) {
    if (!k.klasse) continue
    const kl = classes.get(k.klasse)
    if (!kl) problems.push(`Kampftechnik ${k.id}: unbekannte Klasse ${k.klasse}`)
    else if (![...kl.waffen.haupt, ...kl.waffen.neben].includes(k.art)) problems.push(`Kampftechnik ${k.id}: ${kl.name} führt keine Waffe der Art ${k.art}`)
  }
  for (const s of abilities.values()) {
    if (s.quelle === 'waffenrang' && !s.waffenrang) problems.push(`Fähigkeit ${s.id}: Waffenrang-Fähigkeit ohne Art und Rang`)
    if (s.stufe) {
      const from = abilities.get(s.stufe.von)
      if (s.quelle !== 'persoenlich') problems.push(`Fähigkeit ${s.id}: Stufenfähigkeiten gehören zu einer persönlichen Linie (quelle persoenlich)`)
      if (!from || from.quelle !== 'persoenlich' || from.stufe) problems.push(`Fähigkeit ${s.id}: ${s.stufe.von} ist keine persönliche Grundfähigkeit`)
    }
  }

  // Klassenbaum
  for (const k of classes.values()) {
    if (k.spielbar && k.stufe !== 'grund' && k.stufe !== 'lore' && k.von.length === 0) {
      problems.push(`Klasse ${k.id}: spielbare Klasse ohne Vorgänger (von)`)
    }
    for (const v of k.von) {
      const prev = classes.get(v)
      if (!prev) problems.push(`Klasse ${k.id}: unbekannter Vorgänger ${v}`)
      else if (TIER_ORDER[prev.stufe] >= TIER_ORDER[k.stufe]) {
        problems.push(`Klasse ${k.id}: Vorgänger ${v} ist nicht niedriger (${prev.stufe} → ${k.stufe})`)
      }
    }
  }
  // Erreichbarkeit aus den Grundklassen
  const reached = new Set([...classes.values()].filter((k) => k.stufe === 'grund').map((k) => k.id))
  let grew = true
  while (grew) {
    grew = false
    for (const k of classes.values()) {
      if (!reached.has(k.id) && k.von.some((v) => reached.has(v))) {
        reached.add(k.id)
        grew = true
      }
    }
  }
  for (const k of classes.values()) {
    if (k.spielbar && !reached.has(k.id)) problems.push(`Klasse ${k.id}: von den Grundklassen aus nicht erreichbar`)
  }

  // Gegnervorlagen
  for (const g of enemy.values()) {
    for (const step of g.linie) {
      const k = classes.get(step.klasse)
      const w = weapons.get(step.waffe)
      if (!k) problems.push(`Gegner ${g.id}: unbekannte Klasse ${step.klasse}`)
      if (!w) problems.push(`Gegner ${g.id}: unbekannte Waffe ${step.waffe}`)
      if (k && w && ![...k.waffen.haupt, ...k.waffen.neben].includes(w.art)) {
        problems.push(`Gegner ${g.id}: Klasse ${k.id} kann ${w.name} (${w.art}) nicht führen`)
      }
    }
    for (const fid of g.faehigkeiten) {
      if (!abilities.has(fid)) problems.push(`Gegner ${g.id}: unbekannte Fähigkeit ${fid}`)
    }
  }

  // Figuren
  const rankOk = (have: Rank | undefined, need: Rank) => have !== undefined && RANKS.indexOf(have) >= RANKS.indexOf(need)
  for (const f of characters.values()) {
    const p = (msg: string) => problems.push(`Figur ${f.id}: ${msg}`)
    f.pfad.forEach((kid, i) => {
      const k = classes.get(kid)
      if (!k) return p(`unbekannte Klasse ${kid}`)
      if (i === 0 && k.stufe !== 'grund') p(`Pfad beginnt nicht mit einer Grundklasse (${kid})`)
      if (i > 0 && !k.von.includes(f.pfad[i - 1]!)) p(`${kid} folgt nicht auf ${f.pfad[i - 1]}`)
    })
    const active = classes.get(f.pfad.at(-1)!)
    if (active && f.stufe < LEVEL_FROM[active.stufe]) p(`Stufe ${f.stufe} zu niedrig für ${active.name}`)
    // Erschaffung (02 §2)
    const E = CREATION
    let points = 0
    for (const s of STAT_KEYS) {
      const reason = s === 'hp' ? E.grundlinie.hp : E.grundlinie.sonst
      const extra = f.basis[s] - reason
      const pts = s === 'hp' ? extra / E.hpPunktWert : extra
      if (pts < 0 || pts > E.maxProWert || !Number.isInteger(pts)) p(`Basis ${s} = ${f.basis[s]} verletzt die Erschaffungsregeln`)
      points += pts
      if (f.wachstum[s] < E.wachstumMin || f.wachstum[s] > E.wachstumMax) p(`Wachstum ${s} = ${f.wachstum[s]} % außerhalb ${E.wachstumMin}–${E.wachstumMax}`)
    }
    if (points !== E.punkte) p(`${points} statt ${E.punkte} Erschaffungspunkte verteilt`)
    const wSum = STAT_KEYS.reduce((sum, s) => sum + f.wachstum[s], 0)
    if (wSum !== E.wachstumSumme) p(`Wachstum ${wSum} % statt ${E.wachstumSumme} %`)
    const aptitudes = Object.values(f.anlagen)
    if (aptitudes.reduce((a, b) => a + b, 0) !== E.anlagenSumme) p(`Anlagen ergeben nicht ${E.anlagenSumme}`)
    if (aptitudes.some((a) => a < E.anlageMin || a > E.anlageMax)) p(`Anlagen außerhalb ${E.anlageMin}–${E.anlageMax}`)
    // Fähigkeiten, Waffen, Künste
    for (const fid of [f.persoenlich, ...f.zusatzFaehigkeiten]) if (!abilities.has(fid)) p(`unbekannte Fähigkeit ${fid}`)
    for (const wid of f.inventar) {
      if (items.has(wid)) continue
      const w = weapons.get(wid)
      if (!w) {
        p(`unbekannte Waffe oder unbekannter Gegenstand ${wid}`)
        continue
      }
      if (active && ![...active.waffen.haupt, ...active.waffen.neben].includes(w.art)) p(`${active.name} kann ${w.name} nicht führen`)
      if (!rankOk(f.raenge[w.art], w.rang)) p(`${w.name} braucht Rang ${w.rang} in ${w.art}`)
    }
    for (const kid of f.kampfkuenste) {
      const k = combatArts.get(kid)
      if (!k) {
        p(`unbekannte Kampftechnik ${kid}`)
        continue
      }
      if (!rankOk(f.raenge[k.art], k.rang)) p(`${k.name} braucht Rang ${k.rang} in ${k.art}`)
      if (k.klasse && k.klasse !== f.pfad.at(-1)) p(`${k.name} ist eine Technik der Klasse ${k.klasse}`)
      if (k.nurMeisterung && !f.pfad.slice(0, -1).some((kl) => classes.get(kl)?.meisterKunst === kid)) p(`${k.name} lernt man nur mit einer Meisterung`)
    }
    if (f.kampfkuenste.length > artSlotsOf(active)) p(`mehr als ${artSlotsOf(active)} Kampftechniken ausgerüstet`)
    if (f.ausgeruestet) {
      const learned = new Set(learnedAbilities({ klassen: classes, faehigkeiten: abilities, kampfkuenste: combatArts }, f))
      for (const fid of f.ausgeruestet) if (!learned.has(fid)) p(`ausgerüstete Fähigkeit ${fid} ist nicht gelernt`)
      if (new Set(f.ausgeruestet).size !== f.ausgeruestet.length) p('eine Fähigkeit ist doppelt ausgerüstet')
    } else if (learnedAbilities({ klassen: classes, faehigkeiten: abilities, kampfkuenste: combatArts }, f).length > SLOTS.faehigkeiten) {
      p(`mehr als ${SLOTS.faehigkeiten} gelernte Fähigkeiten – \`ausgeruestet\` angeben`)
    }
    if (active) {
      const main = active.waffen.haupt[0]!
      const need = ({ anfaenger: 'D', spezialist: 'C', fortgeschritten: 'B', meister: 'A' } as Record<string, Rank>)[active.stufe]
      const kinds = active.stufe === 'anfaenger' ? [...active.waffen.haupt, ...active.waffen.neben] : [main]
      if (need && !kinds.some((a) => rankOk(f.raenge[a], need))) p(`${active.name} braucht Rang ${need} in ${kinds.join(' oder ')}`)
    }
  }

  // Karten: Legende verweist auf bekannte Gelände
  for (const k of maps.values()) {
    for (const [ch, gid] of Object.entries(k.legende)) if (!terrain.has(gid)) problems.push(`Karte ${k.id}: Zeichen „${ch}“ → unbekanntes Gelände ${gid}`)
    for (const o of k.objekte)
      if (o.inhalt && !items.has(o.inhalt) && !weapons.has(o.inhalt)) problems.push(`Karte ${k.id}: ${o.name} enthält Unbekanntes (${o.inhalt})`)
  }
  // Kampfgespräche (E-133): je Held höchstens eines, und höchstens ein allgemeines
  const duplicate = (where: string, gs: ReadonlyArray<{ mit?: string | undefined }> | undefined) => {
    const key = (gs ?? []).map((g) => g.mit ?? '')
    const d = key.find((x, i) => key.indexOf(x) !== i)
    if (d !== undefined) problems.push(`${where}: zwei Kampfgespräche ${d ? `mit ${d}` : 'für alle'}`)
  }
  for (const g of enemy.values()) duplicate(`Gegner ${g.id}`, g.gespraeche)
  for (const b of encounters.values()) b.gegner.forEach((g, i) => duplicate(`Begegnung ${b.id}, Gegner ${i + 1}`, g.gespraeche))
  // Begegnungen: Karte, Zonen, Gegner auf betretbaren, freien Feldern
  for (const b of encounters.values()) {
    const p = (msg: string) => problems.push(`Begegnung ${b.id}: ${msg}`)
    const k = maps.get(b.karte)
    if (!k) {
      p(`unbekannte Karte ${b.karte}`)
      continue
    }
    const zones = new Set(k.zonen.map((z) => z.id))
    for (const z of b.startzonen) if (!zones.has(z)) p(`Startzone ${z} gibt es auf ${k.id} nicht`)
    const occupied = new Set<string>()
    const checkTile = (template: string, [x, y]: [number, number]) => {
      const g = enemy.get(template)
      if (!g) return p(`unbekannte Gegnervorlage ${template}`)
      const line = k.zeilen[y]
      const ch = line?.[x]
      if (ch === undefined) return p(`${template} auf [${x}, ${y}] liegt außerhalb der Karte`)
      const ter = terrain.get(k.legende[ch]!)
      const kind = classes.get(g.linie[0]!.klasse)?.bewegungsart ?? 'infanterie'
      if (ter && ter.kosten[kind] === null) p(`${template} steht auf [${x}, ${y}] (${ter.name}), das für ${kind} nicht betretbar ist`)
      const key = `${x},${y}`
      if (occupied.has(key)) p(`zwei Einheiten auf [${x}, ${y}]`)
      occupied.add(key)
    }
    for (const e of b.gegner) checkTile(e.vorlage, e.feld)
    for (const v of b.verstaerkung) {
      if (v.zone && !zones.has(v.zone)) p(`Verstärkung: unbekannte Zone ${v.zone}`)
      if (!v.zone && v.felder.length === 0) p(`Verstärkung in Runde ${v.runde} ohne Felder oder Zone`)
      for (const f of v.felder) checkTile(v.vorlage, f)
      if (!enemy.has(v.vorlage)) p(`unbekannte Gegnervorlage ${v.vorlage}`)
    }
    for (const s of b.sieg) {
      if (s.art === 'feld_erreichen' && !zones.has(s.zone)) p(`Siegbedingung: unbekannte Zone ${s.zone}`)
      if (s.art === 'besiegen' && ![...b.gegner, ...b.verstaerkung].some((g) => g.vorlage === s.vorlage)) {
        p(`Siegbedingung: ${s.vorlage} kommt in dieser Begegnung nicht vor`)
      }
    }
  }

  if (problems.length > 0) throw new ContentError(problems)
  return {
    klassen: classes,
    waffen: weapons,
    gegenstaende: items,
    gelaende: terrain,
    gegner: enemy,
    faehigkeiten: abilities,
    kampfkuenste: combatArts,
    figuren: characters,
    karten: maps,
    begegnungen: encounters,
    szenen: scenes,
    kategorien: categories,
  }
}

/** Präfix eigener Fähigkeiten und Kampftechniken aus der Werkstatt (E-114). */
export const OWN_PREFIX = 'eigen_'

/**
 * Kerndaten plus Inhalte aus der Werkstatt (E-66, E-114, E-135): Karten, Begegnungen, Szenen, Figuren, Gegnervorlagen und
 * Kategorien kommen ganz aus den Dateien; eigene Fähigkeiten und Kampftechniken kommen zu den eingebauten dazu.
 */
export function withOwnContent(
  core: RawContent,
  content: {
    karten?: unknown[]
    begegnungen?: unknown[]
    szenen?: unknown[]
    faehigkeiten?: unknown[]
    kampfkuenste?: unknown[]
    figuren?: unknown[]
    gegner?: unknown[]
    kategorien?: unknown[]
  },
): RawContent {
  return {
    ...core,
    karten: content.karten ?? [],
    begegnungen: content.begegnungen ?? [],
    szenen: content.szenen ?? [],
    kategorien: content.kategorien ?? [],
    faehigkeiten: [...core.faehigkeiten, ...(content.faehigkeiten ?? [])],
    kampfkuenste: [...core.kampfkuenste, ...(content.kampfkuenste ?? [])],
    figuren: content.figuren ?? [],
    gegner: content.gegner ?? [],
  }
}

/** Nur die eigenen (Werkstatt-)Einträge einer Liste. */
export const own = <T extends { id: string }>(m: ReadonlyMap<string, T>): T[] => [...m.values()].filter((x) => x.id.startsWith(OWN_PREFIX))

/**
 * Die mitgelieferten Regeldaten: Klassen, Waffen, Gegenstände, Gelände, Fähigkeiten, Kampftechniken.
 * Karten, Begegnungen, Szenen, Figuren, Gegnervorlagen und Kategorien liegen als Dateien in `inhalte/` (E-66, E-135).
 * Browser-tauglich; in Node lädt `loadCoreContent` aus `@faden/content/dateien` alles zusammen.
 */
export function coreData(): RawContent {
  return {
    klassen: classesData,
    waffen: weaponsData,
    gegenstaende: itemsData,
    gelaende: terrainData,
    gegner: [],
    faehigkeiten: abilitiesData,
    kampfkuenste: combatArtsData,
    figuren: [],
  }
}
