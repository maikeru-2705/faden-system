/**
 * Lädt und prüft die Spieldaten: Zod-Schemas + Referenzprüfung (Muster aus ttrpg-aldgrove, src/content/).
 * Fehler werden gesammelt und gemeinsam geworfen, damit man alle auf einmal sieht.
 */
import { erben as erbenDaten } from './data/erben.ts'
import { begleiter as begleiterDaten } from './data/begleiter.ts'
import { gegenstaende as gegenstaendeDaten } from './data/gegenstaende.ts'
import { faehigkeiten as faehigkeitenDaten } from './data/faehigkeiten.ts'
import { gegner as gegnerDaten } from './data/gegner.ts'
import { kampfkuenste as kampfkuensteDaten } from './data/kampfkuenste.ts'
import { gelaende as gelaendeDaten } from './data/gelaende.ts'
import { klassen as klassenDaten } from './data/klassen.ts'
import { waffen as waffenDaten } from './data/waffen.ts'
import {
  BegegnungSchema,
  SzeneSchema,
  KategorieSchema,
  ERSCHAFFUNG,
  KarteSchema,
  FaehigkeitSchema,
  FigurSchema,
  GegenstandSchema,
  STUFE_AB,
  KampfkunstSchema,
  GegnerSchema,
  GelaendeSchema,
  KLASSENSTUFEN,
  KlasseSchema,
  SLOTS,
  kunstSlotsVon,
  WaffeSchema,
  type Begegnung,
  type Szene,
  type Kategorie,
  type Faehigkeit,
  type Figur,
  type Gegenstand,
  type Karte,
  type Kampfkunst,
  type Gegner,
  type Gelaende,
  type Klasse,
  type Waffe,
} from './schemas.ts'
import type { z } from 'zod'
import { gelernteFaehigkeiten } from './units.ts'
import { RANKS, STAT_KEYS, type Rank } from '@faden/rules'

export interface Content {
  klassen: ReadonlyMap<string, Klasse>
  waffen: ReadonlyMap<string, Waffe>
  /** Gegenstände ohne Waffe (Verbrauch, Schlüssel, Dietrich). */
  gegenstaende: ReadonlyMap<string, Gegenstand>
  gelaende: ReadonlyMap<string, Gelaende>
  gegner: ReadonlyMap<string, Gegner>
  faehigkeiten: ReadonlyMap<string, Faehigkeit>
  kampfkuenste: ReadonlyMap<string, Kampfkunst>
  figuren: ReadonlyMap<string, Figur>
  karten: ReadonlyMap<string, Karte>
  begegnungen: ReadonlyMap<string, Begegnung>
  szenen: ReadonlyMap<string, Szene>
  /** Kategorien der SL für Figuren und Gegnervorlagen (E-136). */
  kategorien: ReadonlyMap<string, Kategorie>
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

const TIER_ORDER = Object.fromEntries(KLASSENSTUFEN.map((s, i) => [s, i])) as Record<Klasse['stufe'], number>

function parseAll<T extends { id: string }>(
  kind: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  rows: unknown[],
  problems: string[],
): Map<string, T> {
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
  const klassen = parseAll('Klasse', KlasseSchema, raw.klassen, problems)
  const waffen = parseAll('Waffe', WaffeSchema, raw.waffen, problems)
  const gegenstaende = parseAll('Gegenstand', GegenstandSchema, raw.gegenstaende ?? [], problems)
  for (const id of gegenstaende.keys()) if (waffen.has(id)) problems.push(`Gegenstand ${id}: ID ist schon eine Waffe`)
  const gelaende = parseAll('Gelände', GelaendeSchema, raw.gelaende, problems)
  const gegner = parseAll('Gegner', GegnerSchema, raw.gegner, problems)
  const faehigkeiten = parseAll('Fähigkeit', FaehigkeitSchema, raw.faehigkeiten, problems)
  const kampfkuenste = parseAll('Kampfkunst', KampfkunstSchema, raw.kampfkuenste, problems)
  const figuren = parseAll('Figur', FigurSchema, raw.figuren ?? [], problems)
  const karten = parseAll('Karte', KarteSchema, raw.karten ?? [], problems)
  const begegnungen = parseAll('Begegnung', BegegnungSchema, raw.begegnungen ?? [], problems)
  const szenen = parseAll('Szene', SzeneSchema, raw.szenen ?? [], problems)
  const kategorien = parseAll('Kategorie', KategorieSchema, raw.kategorien ?? [], problems)
  // Kategorien (E-136): muss es geben und zur Art passen
  const kategoriePruefen = (wer: string, k: string | undefined, art: 'figur' | 'vorlage') => {
    if (k === undefined) return
    const kat = kategorien.get(k)
    if (!kat) problems.push(`${wer}: Kategorie ${k} gibt es nicht`)
    else if (kat.art !== art) problems.push(`${wer}: Kategorie ${kat.name} ist für ${kat.art === 'figur' ? 'Figuren' : 'Gegnervorlagen'}`)
  }
  for (const g of gegner.values()) kategoriePruefen(`Gegner ${g.id}`, g.kategorie, 'vorlage')
  for (const f of figuren.values()) kategoriePruefen(`Figur ${f.id}`, f.kategorie, 'figur')

  // Fähigkeiten der Klassen
  for (const k of klassen.values()) {
    for (const [feld, fid] of [['faehigkeit', k.faehigkeit], ['meisterung', k.meisterung]] as const) {
      if (fid && !faehigkeiten.has(fid)) problems.push(`Klasse ${k.id}: unbekannte ${feld} ${fid}`)
    }
    // Anfänger haben keine Klassenfähigkeit; jede spielbare Klasse hat eine Meisterung oder eine Meisterungs-Technik
    if (k.spielbar && !k.meisterung && !k.meisterKunst) problems.push(`Klasse ${k.id}: spielbare Klasse ohne Meisterung`)
    if (k.meisterKunst && !kampfkuenste.has(k.meisterKunst)) problems.push(`Klasse ${k.id}: unbekannte Meisterungs-Technik ${k.meisterKunst}`)
  }
  for (const g of gegenstaende.values()) if (g.faehigkeit && !faehigkeiten.has(g.faehigkeit)) problems.push(`Gegenstand ${g.id}: unbekannte Fähigkeit ${g.faehigkeit}`)
  // Kampftechniken: je physischer Waffenart mindestens eine je Rang D/C/B/A (E-47, E-117); Klassentechniken mit bekannter Klasse (E-113)
  for (const art of ['schwert', 'lanze', 'axt', 'bogen', 'faust'] as const) {
    for (const rang of ['D', 'C', 'B', 'A'] as const) {
      if (![...kampfkuenste.values()].some((k) => k.art === art && k.rang === rang && !k.klasse && !k.nurMeisterung)) problems.push(`Kampftechnik: keine für ${art} Rang ${rang}`)
    }
  }
  for (const k of kampfkuenste.values()) {
    if (!k.klasse) continue
    const kl = klassen.get(k.klasse)
    if (!kl) problems.push(`Kampftechnik ${k.id}: unbekannte Klasse ${k.klasse}`)
    else if (![...kl.waffen.haupt, ...kl.waffen.neben].includes(k.art)) problems.push(`Kampftechnik ${k.id}: ${kl.name} führt keine Waffe der Art ${k.art}`)
  }
  for (const s of faehigkeiten.values()) {
    if (s.quelle === 'waffenrang' && !s.waffenrang) problems.push(`Fähigkeit ${s.id}: Waffenrang-Fähigkeit ohne Art und Rang`)
    if (s.stufe) {
      const von = faehigkeiten.get(s.stufe.von)
      if (s.quelle !== 'persoenlich') problems.push(`Fähigkeit ${s.id}: Stufenfähigkeiten gehören zu einer persönlichen Linie (quelle persoenlich)`)
      if (!von || von.quelle !== 'persoenlich' || von.stufe) problems.push(`Fähigkeit ${s.id}: ${s.stufe.von} ist keine persönliche Grundfähigkeit`)
    }
  }

  // Klassenbaum
  for (const k of klassen.values()) {
    if (k.spielbar && k.stufe !== 'grund' && k.stufe !== 'lore' && k.von.length === 0) {
      problems.push(`Klasse ${k.id}: spielbare Klasse ohne Vorgänger (von)`)
    }
    for (const v of k.von) {
      const prev = klassen.get(v)
      if (!prev) problems.push(`Klasse ${k.id}: unbekannter Vorgänger ${v}`)
      else if (TIER_ORDER[prev.stufe] >= TIER_ORDER[k.stufe]) {
        problems.push(`Klasse ${k.id}: Vorgänger ${v} ist nicht niedriger (${prev.stufe} → ${k.stufe})`)
      }
    }
  }
  // Erreichbarkeit aus den Grundklassen
  const reached = new Set([...klassen.values()].filter((k) => k.stufe === 'grund').map((k) => k.id))
  let grew = true
  while (grew) {
    grew = false
    for (const k of klassen.values()) {
      if (!reached.has(k.id) && k.von.some((v) => reached.has(v))) {
        reached.add(k.id)
        grew = true
      }
    }
  }
  for (const k of klassen.values()) {
    if (k.spielbar && !reached.has(k.id)) problems.push(`Klasse ${k.id}: von den Grundklassen aus nicht erreichbar`)
  }

  // Gegnervorlagen
  for (const g of gegner.values()) {
    for (const step of g.linie) {
      const k = klassen.get(step.klasse)
      const w = waffen.get(step.waffe)
      if (!k) problems.push(`Gegner ${g.id}: unbekannte Klasse ${step.klasse}`)
      if (!w) problems.push(`Gegner ${g.id}: unbekannte Waffe ${step.waffe}`)
      if (k && w && ![...k.waffen.haupt, ...k.waffen.neben].includes(w.art)) {
        problems.push(`Gegner ${g.id}: Klasse ${k.id} kann ${w.name} (${w.art}) nicht führen`)
      }
    }
    for (const fid of g.faehigkeiten) {
      if (!faehigkeiten.has(fid)) problems.push(`Gegner ${g.id}: unbekannte Fähigkeit ${fid}`)
    }
  }

  // Figuren
  const rankOk = (have: Rank | undefined, need: Rank) => have !== undefined && RANKS.indexOf(have) >= RANKS.indexOf(need)
  for (const f of figuren.values()) {
    const p = (msg: string) => problems.push(`Figur ${f.id}: ${msg}`)
    f.pfad.forEach((kid, i) => {
      const k = klassen.get(kid)
      if (!k) return p(`unbekannte Klasse ${kid}`)
      if (i === 0 && k.stufe !== 'grund') p(`Pfad beginnt nicht mit einer Grundklasse (${kid})`)
      if (i > 0 && !k.von.includes(f.pfad[i - 1]!)) p(`${kid} folgt nicht auf ${f.pfad[i - 1]}`)
    })
    const aktiv = klassen.get(f.pfad.at(-1)!)
    if (aktiv && f.stufe < STUFE_AB[aktiv.stufe]) p(`Stufe ${f.stufe} zu niedrig für ${aktiv.name}`)
    // Erschaffung (02 §2)
    const E = ERSCHAFFUNG
    let punkte = 0
    for (const s of STAT_KEYS) {
      const grund = s === 'hp' ? E.grundlinie.hp : E.grundlinie.sonst
      const extra = f.basis[s] - grund
      const pts = s === 'hp' ? extra / E.hpPunktWert : extra
      if (pts < 0 || pts > E.maxProWert || !Number.isInteger(pts)) p(`Basis ${s} = ${f.basis[s]} verletzt die Erschaffungsregeln`)
      punkte += pts
      if (f.wachstum[s] < E.wachstumMin || f.wachstum[s] > E.wachstumMax) p(`Wachstum ${s} = ${f.wachstum[s]} % außerhalb ${E.wachstumMin}–${E.wachstumMax}`)
    }
    if (punkte !== E.punkte) p(`${punkte} statt ${E.punkte} Erschaffungspunkte verteilt`)
    const wSumme = STAT_KEYS.reduce((sum, s) => sum + f.wachstum[s], 0)
    if (wSumme !== E.wachstumSumme) p(`Wachstum ${wSumme} % statt ${E.wachstumSumme} %`)
    const anlagen = Object.values(f.anlagen)
    if (anlagen.reduce((a, b) => a + b, 0) !== E.anlagenSumme) p(`Anlagen ergeben nicht ${E.anlagenSumme}`)
    if (anlagen.some((a) => a < E.anlageMin || a > E.anlageMax)) p(`Anlagen außerhalb ${E.anlageMin}–${E.anlageMax}`)
    // Fähigkeiten, Waffen, Künste
    for (const fid of [f.persoenlich, ...f.zusatzFaehigkeiten]) if (!faehigkeiten.has(fid)) p(`unbekannte Fähigkeit ${fid}`)
    for (const wid of f.inventar) {
      if (gegenstaende.has(wid)) continue
      const w = waffen.get(wid)
      if (!w) { p(`unbekannte Waffe oder unbekannter Gegenstand ${wid}`); continue }
      if (aktiv && ![...aktiv.waffen.haupt, ...aktiv.waffen.neben].includes(w.art)) p(`${aktiv.name} kann ${w.name} nicht führen`)
      if (!rankOk(f.raenge[w.art], w.rang)) p(`${w.name} braucht Rang ${w.rang} in ${w.art}`)
    }
    for (const kid of f.kampfkuenste) {
      const k = kampfkuenste.get(kid)
      if (!k) { p(`unbekannte Kampftechnik ${kid}`); continue }
      if (!rankOk(f.raenge[k.art], k.rang)) p(`${k.name} braucht Rang ${k.rang} in ${k.art}`)
      if (k.klasse && k.klasse !== f.pfad.at(-1)) p(`${k.name} ist eine Technik der Klasse ${k.klasse}`)
      if (k.nurMeisterung && !f.pfad.slice(0, -1).some((kl) => klassen.get(kl)?.meisterKunst === kid)) p(`${k.name} lernt man nur mit einer Meisterung`)
    }
    if (f.kampfkuenste.length > kunstSlotsVon(aktiv)) p(`mehr als ${kunstSlotsVon(aktiv)} Kampftechniken ausgerüstet`)
    if (f.ausgeruestet) {
      const gelernt = new Set(gelernteFaehigkeiten({ klassen, faehigkeiten, kampfkuenste }, f))
      for (const fid of f.ausgeruestet) if (!gelernt.has(fid)) p(`ausgerüstete Fähigkeit ${fid} ist nicht gelernt`)
      if (new Set(f.ausgeruestet).size !== f.ausgeruestet.length) p('eine Fähigkeit ist doppelt ausgerüstet')
    } else if (gelernteFaehigkeiten({ klassen, faehigkeiten, kampfkuenste }, f).length > SLOTS.faehigkeiten) {
      p(`mehr als ${SLOTS.faehigkeiten} gelernte Fähigkeiten – \`ausgeruestet\` angeben`)
    }
    if (aktiv) {
      const haupt = aktiv.waffen.haupt[0]!
      const need = ({ anfaenger: 'D', spezialist: 'C', fortgeschritten: 'B', meister: 'A' } as Record<string, Rank>)[aktiv.stufe]
      const arten = aktiv.stufe === 'anfaenger' ? [...aktiv.waffen.haupt, ...aktiv.waffen.neben] : [haupt]
      if (need && !arten.some((a) => rankOk(f.raenge[a], need))) p(`${aktiv.name} braucht Rang ${need} in ${arten.join(' oder ')}`)
    }
  }

  // Karten: Legende verweist auf bekannte Gelände
  for (const k of karten.values()) {
    for (const [ch, gid] of Object.entries(k.legende)) if (!gelaende.has(gid)) problems.push(`Karte ${k.id}: Zeichen „${ch}“ → unbekanntes Gelände ${gid}`)
    for (const o of k.objekte) if (o.inhalt && !gegenstaende.has(o.inhalt) && !waffen.has(o.inhalt)) problems.push(`Karte ${k.id}: ${o.name} enthält Unbekanntes (${o.inhalt})`)
  }
  // Kampfgespräche (E-133): je Held höchstens eines, und höchstens ein allgemeines
  const doppelt = (wo: string, gs: ReadonlyArray<{ mit?: string | undefined }> | undefined) => {
    const schl = (gs ?? []).map((g) => g.mit ?? '')
    const d = schl.find((x, i) => schl.indexOf(x) !== i)
    if (d !== undefined) problems.push(`${wo}: zwei Kampfgespräche ${d ? `mit ${d}` : 'für alle'}`)
  }
  for (const g of gegner.values()) doppelt(`Gegner ${g.id}`, g.gespraeche)
  for (const b of begegnungen.values()) b.gegner.forEach((g, i) => doppelt(`Begegnung ${b.id}, Gegner ${i + 1}`, g.gespraeche))
  // Begegnungen: Karte, Zonen, Gegner auf betretbaren, freien Feldern
  for (const b of begegnungen.values()) {
    const p = (msg: string) => problems.push(`Begegnung ${b.id}: ${msg}`)
    const k = karten.get(b.karte)
    if (!k) { p(`unbekannte Karte ${b.karte}`); continue }
    const zonen = new Set(k.zonen.map((z) => z.id))
    for (const z of b.startzonen) if (!zonen.has(z)) p(`Startzone ${z} gibt es auf ${k.id} nicht`)
    const belegt = new Set<string>()
    const pruefeFeld = (vorlage: string, [x, y]: [number, number]) => {
      const g = gegner.get(vorlage)
      if (!g) return p(`unbekannte Gegnervorlage ${vorlage}`)
      const zeile = k.zeilen[y]
      const ch = zeile?.[x]
      if (ch === undefined) return p(`${vorlage} auf [${x}, ${y}] liegt außerhalb der Karte`)
      const gel = gelaende.get(k.legende[ch]!)
      const art = klassen.get(g.linie[0]!.klasse)?.bewegungsart ?? 'infanterie'
      if (gel && gel.kosten[art] === null) p(`${vorlage} steht auf [${x}, ${y}] (${gel.name}), das für ${art} nicht betretbar ist`)
      const key = `${x},${y}`
      if (belegt.has(key)) p(`zwei Einheiten auf [${x}, ${y}]`)
      belegt.add(key)
    }
    for (const e of b.gegner) pruefeFeld(e.vorlage, e.feld)
    for (const v of b.verstaerkung) {
      if (v.zone && !zonen.has(v.zone)) p(`Verstärkung: unbekannte Zone ${v.zone}`)
      if (!v.zone && v.felder.length === 0) p(`Verstärkung in Runde ${v.runde} ohne Felder oder Zone`)
      for (const f of v.felder) pruefeFeld(v.vorlage, f)
      if (!gegner.has(v.vorlage)) p(`unbekannte Gegnervorlage ${v.vorlage}`)
    }
    for (const s of b.sieg) {
      if (s.art === 'feld_erreichen' && !zonen.has(s.zone)) p(`Siegbedingung: unbekannte Zone ${s.zone}`)
      if (s.art === 'besiegen' && ![...b.gegner, ...b.verstaerkung].some((g) => g.vorlage === s.vorlage)) {
        p(`Siegbedingung: ${s.vorlage} kommt in dieser Begegnung nicht vor`)
      }
    }
  }

  if (problems.length > 0) throw new ContentError(problems)
  return { klassen, waffen, gegenstaende, gelaende, gegner, faehigkeiten, kampfkuenste, figuren, karten, begegnungen, szenen, kategorien }
}

/** Präfix eigener Fähigkeiten und Kampftechniken aus der Werkstatt (E-114). */
export const EIGEN_PRAEFIX = 'eigen_'

/**
 * Kerndaten plus Inhalte aus der Werkstatt (E-66, E-114): Karten, Begegnungen und Szenen kommen ganz aus den Dateien,
 * eigene Fähigkeiten und Kampftechniken kommen zu den eingebauten dazu, Erben und Gegner überschreiben sie (E-122).
 */
export function mitEigenenInhalten(
  kern: RawContent,
  inhalte: { karten?: unknown[]; begegnungen?: unknown[]; szenen?: unknown[]; faehigkeiten?: unknown[]; kampfkuenste?: unknown[]; figuren?: unknown[]; gegner?: unknown[]; kategorien?: unknown[] },
): RawContent {
  return {
    ...kern,
    karten: inhalte.karten ?? [],
    begegnungen: inhalte.begegnungen ?? [],
    szenen: inhalte.szenen ?? [],
    kategorien: inhalte.kategorien ?? [],
    faehigkeiten: [...kern.faehigkeiten, ...(inhalte.faehigkeiten ?? [])],
    kampfkuenste: [...kern.kampfkuenste, ...(inhalte.kampfkuenste ?? [])],
    figuren: ueberschreiben(kern.figuren ?? [], inhalte.figuren),
    gegner: ueberschreiben(kern.gegner, inhalte.gegner),
  }
}

/** Einträge mit gleicher ID ersetzen den eingebauten (an seiner Stelle), neue kommen hinten dazu (E-122). */
function ueberschreiben(kern: readonly unknown[], eigene: readonly unknown[] | undefined): unknown[] {
  if (!eigene?.length) return [...kern]
  const id = (x: unknown) => (x as { id?: unknown }).id
  const neu = new Map(eigene.map((x) => [id(x), x]))
  return [...kern.map((x) => neu.get(id(x)) ?? x), ...eigene.filter((x) => !kern.some((k) => id(k) === id(x)))]
}

/**
 * Erben bzw. Gegner, die von den eingebauten abweichen oder neu sind (Werkstatt, E-122) – das, was in inhalte/ liegt.
 * `basis`: die geladenen Kerndaten ohne Werkstatt-Inhalte.
 */
export function abweichend<T extends { id: string }>(m: ReadonlyMap<string, T>, basis: ReadonlyMap<string, T>): T[] {
  return [...m.values()].filter((x) => {
    const b = basis.get(x.id)
    return !b || JSON.stringify(b) !== JSON.stringify(x)
  })
}

/** Nur die eigenen (Werkstatt-)Einträge einer Liste. */
export const eigene = <T extends { id: string }>(m: ReadonlyMap<string, T>): T[] => [...m.values()].filter((x) => x.id.startsWith(EIGEN_PRAEFIX))

/**
 * Die mitgelieferten Kerndaten ohne Karten und Begegnungen (die liegen als Dateien in `inhalte/`, E-66).
 * Browser-tauglich; in Node lädt `loadCoreContent` aus `@faden/content/dateien` alles zusammen.
 */
export function kernDaten(): RawContent {
  return {
    klassen: klassenDaten,
    waffen: waffenDaten,
    gegenstaende: gegenstaendeDaten,
    gelaende: gelaendeDaten,
    gegner: gegnerDaten,
    faehigkeiten: faehigkeitenDaten,
    kampfkuenste: kampfkuensteDaten,
    figuren: [...erbenDaten, ...begleiterDaten],
  }
}
