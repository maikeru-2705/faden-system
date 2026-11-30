/**
 * Lädt und prüft die Spieldaten: Zod-Schemas + Referenzprüfung (Muster aus ttrpg-aldgrove, src/content/).
 * Fehler werden gesammelt und gemeinsam geworfen, damit man alle auf einmal sieht.
 */
import { faehigkeiten as faehigkeitenDaten } from './data/faehigkeiten.ts'
import { gegner as gegnerDaten } from './data/gegner.ts'
import { kampfkuenste as kampfkuensteDaten } from './data/kampfkuenste.ts'
import { gelaende as gelaendeDaten } from './data/gelaende.ts'
import { klassen as klassenDaten } from './data/klassen.ts'
import { waffen as waffenDaten } from './data/waffen.ts'
import {
  FaehigkeitSchema,
  KampfkunstSchema,
  GegnerSchema,
  GelaendeSchema,
  KLASSENSTUFEN,
  KlasseSchema,
  WaffeSchema,
  type Faehigkeit,
  type Kampfkunst,
  type Gegner,
  type Gelaende,
  type Klasse,
  type Waffe,
} from './schemas.ts'
import type { z } from 'zod'

export interface Content {
  klassen: ReadonlyMap<string, Klasse>
  waffen: ReadonlyMap<string, Waffe>
  gelaende: ReadonlyMap<string, Gelaende>
  gegner: ReadonlyMap<string, Gegner>
  faehigkeiten: ReadonlyMap<string, Faehigkeit>
  kampfkuenste: ReadonlyMap<string, Kampfkunst>
}

export interface RawContent {
  klassen: unknown[]
  waffen: unknown[]
  gelaende: unknown[]
  gegner: unknown[]
  faehigkeiten: unknown[]
  kampfkuenste: unknown[]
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
  const gelaende = parseAll('Gelände', GelaendeSchema, raw.gelaende, problems)
  const gegner = parseAll('Gegner', GegnerSchema, raw.gegner, problems)
  const faehigkeiten = parseAll('Fähigkeit', FaehigkeitSchema, raw.faehigkeiten, problems)
  const kampfkuenste = parseAll('Kampfkunst', KampfkunstSchema, raw.kampfkuenste, problems)

  // Fähigkeiten der Klassen
  for (const k of klassen.values()) {
    for (const [feld, fid] of [['faehigkeit', k.faehigkeit], ['meisterung', k.meisterung]] as const) {
      if (fid && !faehigkeiten.has(fid)) problems.push(`Klasse ${k.id}: unbekannte ${feld} ${fid}`)
      if (!fid && k.spielbar) problems.push(`Klasse ${k.id}: spielbare Klasse ohne ${feld}`)
    }
  }
  // Kampfkünste: genau eine je Waffenart und Rang D/C/B/A
  for (const k of kampfkuenste.values()) {
    const twins = [...kampfkuenste.values()].filter((o) => o.art === k.art && o.rang === k.rang)
    if (twins.length > 1 && twins[0]!.id === k.id) problems.push(`Kampfkunst: ${twins.length}× ${k.art} Rang ${k.rang}`)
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

  if (problems.length > 0) throw new ContentError(problems)
  return { klassen, waffen, gelaende, gegner, faehigkeiten, kampfkuenste }
}

/** Die mitgelieferten Kerndaten. */
export function loadCoreContent(): Content {
  return loadContent({
    klassen: klassenDaten,
    waffen: waffenDaten,
    gelaende: gelaendeDaten,
    gegner: gegnerDaten,
    faehigkeiten: faehigkeitenDaten,
    kampfkuenste: kampfkuensteDaten,
  })
}
