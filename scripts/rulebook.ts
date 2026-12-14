/**
 * Generates the readable rulebook from the game data (E-21): docs/regelwerk/*.md
 * Usage: npm run rulebook
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isBoardEffect, MOVEMENT_TYPES, RANKS, STAT_KEYS, WEAPON_TYPES } from '@faden/rules'
import { classCap, ABILITY_SOURCES, CLASS_TIERS, RANK_TO_UNLOCK, LEVEL_FROM, toEffect, type Ability, type CharClass } from '@faden/content'
import { scriptContent } from './content.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dir = resolve(root, 'docs/regelwerk')
mkdirSync(dir, { recursive: true })
const c = scriptContent()

const HEADER = (title: string) =>
  `# ${title}\n\n> Erzeugt aus \`packages/content\` mit \`npm run rulebook\`. **Nicht von Hand bearbeiten** – Änderungen in den Daten vornehmen.\n> Alle Namen sind Arbeitsnamen (O-02), alle Zahlen Startwerte (E-35).\n`

const LEVEL_NAME: Record<CharClass['level'], string> = {
  base: 'Grund',
  beginner: 'Anfänger',
  specialist: 'Spezialist',
  advanced: 'Fortgeschritten',
  master: 'Meister',
  lore: 'Lore',
}
const KIND_NAME: Record<string, string> = {
  sword: 'Schwert',
  lance: 'Lanze',
  axe: 'Axt',
  bow: 'Bogen',
  fist: 'Faust',
  white_magic: 'Wunschmagie',
  black_magic: 'Willensmagie',
  staff: 'Stab',
  infantry: 'Infanterie',
  armored: 'Gepanzert',
  cavalry: 'Beritten',
  flier: 'Flieger',
  beast: 'Tier',
}
const STAT_NAME: Record<string, string> = { hp: 'HP', str: 'Str', mag: 'Mag', spd: 'Spd', dex: 'Dex', def: 'Def', res: 'Res', lck: 'Lck', cha: 'Cha' }
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`)
const statList = (rec: Partial<Record<string, number>>) =>
  STAT_KEYS.filter((k) => rec[k])
    .map((k) => `${STAT_NAME[k]} ${signed(rec[k]!)}`)
    .join(', ') || '–'
/** Battlefield effects and pure rule texts (without effects) are implemented by the platform. */
const isBoardSkill = (f: Ability) => f.effects.length === 0 || f.effects.map(toEffect).some(isBoardEffect)
const skillText = (fid: string) => {
  const f = c.abilities.get(fid)!
  return `**${f.name}** – ${f.description}${isBoardSkill(f) ? ' *(Plattform)*' : ''}`
}
const weaponsOf = (k: CharClass) =>
  k.weapons.main
    .map((a) => `**${KIND_NAME[a]}**`)
    .concat(k.weapons.beside.map((a) => KIND_NAME[a]!))
    .join(', ')

// ── Klassen ──────────────────────────────────────────────────────────────────
{
  const out: string[] = [HEADER('Klassen')]
  out.push('Angezeigter Wert = persönlicher Wert + Klassenmodifikator (02 §1). Fett = Hauptwaffe (für das Freischalten maßgeblich).\n')
  out.push('## Übersicht\n')
  out.push('| Klasse | Klassenstufe | ab Lv | Freischalten | Bewegung | Mov | Waffen | aus |')
  out.push('|---|---|---|---|---|---|---|---|')
  for (const level of CLASS_TIERS.filter((s) => s !== 'lore')) {
    for (const k of [...c.classes.values()].filter((k) => k.level === level && k.playable)) {
      const rankValue = RANK_TO_UNLOCK[k.level]
      const kinds = k.level === 'beginner' ? [...k.weapons.main, ...k.weapons.beside] : [k.weapons.main[0]!]
      const unlock = rankValue ? `${rankValue} in ${kinds.map((a) => KIND_NAME[a]).join(' oder ')}${k.level === 'master' ? ' + Story' : ''}` : '–'
      const from = k.from.map((v) => c.classes.get(v)!.name).join(' / ') || '–'
      out.push(
        `| ${k.name} | ${LEVEL_NAME[k.level]} | ${LEVEL_FROM[k.level]} | ${unlock} | ${KIND_NAME[k.movementType]} | ${k.mov} | ${weaponsOf(k)} | ${from} |`,
      )
    }
  }
  out.push('\n## Klassen im Detail\n')
  for (const level of CLASS_TIERS) {
    const list = [...c.classes.values()].filter((k) => k.level === level)
    if (list.length === 0) continue
    out.push(`### ${LEVEL_NAME[level]}${level === 'lore' ? ' (nicht spielbar)' : ` (ab Stufe ${LEVEL_FROM[level]})`}\n`)
    for (const k of list) {
      out.push(`#### ${k.name}\n`)
      out.push(`*${k.role}* – ${k.description}\n`)
      out.push(`- **Bewegung:** ${KIND_NAME[k.movementType]}, Mov ${k.mov}${k.bldBonus ? ` · Bld ${signed(k.bldBonus)}` : ''}`)
      out.push(`- **Waffen:** ${weaponsOf(k)}`)
      out.push(`- **Modifikatoren:** ${statList(k.modifiers)}`)
      out.push(`- **Wachstum:** ${statList(k.growthRates)}`)
      out.push(`- **Obergrenzen:** ${STAT_KEYS.map((s) => `${STAT_NAME[s]} ${classCap(k, s)}`).join(', ')}`)
      const mb = Object.entries(k.mentalBonus)
        .filter(([, v]) => v)
        .map(([m, v]) => `${m[0]!.toUpperCase()}${m.slice(1)} +${v}`)
      if (mb.length) out.push(`- **Mentalbonus:** ${mb.join(', ')}`)
      for (const a of k.abilities) out.push(`- **Klassenfähigkeit:** ${skillText(a)}`)
      if (k.artSlots) out.push(`- **Kampftechniken +${k.artSlots}** (${3 + k.artSlots} Slots)`)
      if (k.mastery) out.push(`- **Meisterung:** ${skillText(k.mastery)}`)
      if (k.masterArt) out.push(`- **Meisterung (Technik):** ${c.combatArts.get(k.masterArt)?.name ?? k.masterArt}`)
      if (k.from.length) out.push(`- **Aufstieg aus:** ${k.from.map((v) => c.classes.get(v)!.name).join(' oder ')}`)
      out.push('')
    }
  }
  writeFileSync(resolve(dir, 'klassen.md'), out.join('\n'), 'utf8')
}

// ── Waffen ───────────────────────────────────────────────────────────────────
{
  const out: string[] = [HEADER('Waffen')]
  out.push(
    'Haltbarkeit (Hb) verbrauchen nur Kampfkünste (E-13). Eigenschaften der Arten: Schwert – Nachsetzen ×1,2; Axt – Treffer macht mindestens 5 Schaden.\n',
  )
  for (const kind of WEAPON_TYPES) {
    const list = [...c.weapons.values()].filter((w) => w.kind === kind && !w.natural)
    if (list.length === 0) continue
    out.push(`## ${KIND_NAME[kind]}\n`)
    if (kind === 'staff') {
      out.push('| Stab | Heilung (Basis) | Wt | Rw | Rang |')
      out.push('|---|---|---|---|---|')
      for (const w of list) out.push(`| ${w.name} | ${w.mt} + ⌊Mag/3⌋ | ${w.wt} | ${w.range[0]}–${w.range[1]} | ${w.rank} |`)
    } else {
      out.push('| Waffe | Mt | Hit | Krit | Wt | Rw | Hb | Rang | Effektiv gegen |')
      out.push('|---|---|---|---|---|---|---|---|---|')
      for (const w of list) {
        const eff = [...w.effectiveAgainst.map((t) => `${t} ×2`), ...w.superEffectiveAgainst.map((t) => `${t} ×3`)].join(', ') || '–'
        const rw = w.range[0] === w.range[1] ? `${w.range[0]}` : `${w.range[0]}–${w.range[1]}`
        out.push(`| ${w.name} | ${w.mt} | ${w.hit} | ${w.crit} | ${w.wt} | ${rw} | ${w.uses} | ${w.rank} | ${eff} |`)
      }
    }
    out.push('')
  }
  const nat = [...c.weapons.values()].filter((w) => w.natural)
  out.push('## Natürliche Waffen (nur Gegner)\n')
  out.push('| Waffe | Art | Mt | Hit | Krit | Rw | Beschreibung |')
  out.push('|---|---|---|---|---|---|---|')
  for (const w of nat) out.push(`| ${w.name} | ${KIND_NAME[w.kind]} | ${w.mt} | ${w.hit} | ${w.crit} | ${w.range[0]}–${w.range[1]} | ${w.description ?? ''} |`)
  writeFileSync(resolve(dir, 'waffen.md'), out.join('\n') + '\n', 'utf8')
}

// ── Terrain ──────────────────────────────────────────────────────────────────
{
  const out: string[] = [HEADER('Gelände')]
  out.push('1 Feld = 3 m (E-31). Kosten je Bewegungsart; – = nicht betretbar. Flieger bekommen keine Geländeboni.\n')
  out.push(`| Gelände | ${MOVEMENT_TYPES.map((m) => KIND_NAME[m]).join(' | ')} | Ausweichen | Def | Res | Heilung | Hinweis |`)
  out.push(`|---|${MOVEMENT_TYPES.map(() => '---').join('|')}|---|---|---|---|---|`)
  for (const g of c.terrain.values()) {
    const cost = MOVEMENT_TYPES.map((m) => g.cost[m] ?? '–').join(' | ')
    out.push(
      `| ${g.name} | ${cost} | ${signed(g.bonus.avoid)} | ${signed(g.bonus.def)} | ${signed(g.bonus.res)} | ${g.healingPercent ? `${g.healingPercent} %` : '–'} | ${g.hint ?? ''} |`,
    )
  }
  writeFileSync(resolve(dir, 'gelaende.md'), out.join('\n') + '\n', 'utf8')
}

// ── Gegner ───────────────────────────────────────────────────────────────────
{
  const out: string[] = [HEADER('Gegnervorlagen')]
  out.push('Wert auf Stufe L = Basis + ⌊(L − 1) × Wachstum / 100⌋ + Klassenmodifikator. Fertige Werte je Stufe: `docs/balance/bericht.md`.\n')
  // by the categories of the GM (E-136), in their order
  const cats = [...c.categories.values()].filter((k) => k.kind === 'template').sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
  for (const cat of cats) {
    const list = [...c.enemies.values()].filter((g) => g.category === cat.id)
    if (!list.length) continue
    out.push(`## ${cat.name}\n`)
    for (const g of list) {
      out.push(`### ${g.name} (${g.role})\n`)
      out.push(`${g.description}${g.old5e ? ` *Alt (5e): ${g.old5e}.*` : ''}\n`)
      out.push(`- **Basis:** ${STAT_KEYS.map((s) => `${STAT_NAME[s]} ${g.base[s]}`).join(', ')}`)
      out.push(`- **Wachstum:** ${STAT_KEYS.map((s) => `${STAT_NAME[s]} ${g.growthRates[s]} %`).join(', ')}`)
      out.push(`- **Linie:** ${g.line.map((l) => `ab Lv ${l.fromLevel}: ${c.classes.get(l.classId)!.name} mit ${c.weapons.get(l.weapon)!.name}`).join(' → ')}`)
      if (g.tags.length) out.push(`- **Tags:** ${g.tags.join(', ')}`)
      if (g.abilities.length) {
        out.push('- **Fähigkeiten:**')
        for (const fid of g.abilities) out.push(`  - ${skillText(fid)}`)
      }
      out.push('')
    }
  }
  writeFileSync(resolve(dir, 'gegner.md'), out.join('\n'), 'utf8')
}

// ── Abilities ──────────────────────────────────────────────────────────────
{
  const SOURCE: Record<Ability['source'], string> = {
    class: 'Klassenfähigkeiten',
    mastery: 'Meisterungen',
    weapon_rank: 'Waffenrang-Fähigkeiten',
    personal: 'Persönliche Fähigkeiten (Auswahl bei der Erschaffung)',
    lore: 'Lore',
    enemy: 'Gegnerfähigkeiten',
  }
  const out: string[] = [HEADER('Fähigkeiten')]
  out.push(
    'Klassenfähigkeiten gelten, solange die Klasse aktiv ist. Meisterungen lernt man mit Klassen-EP; sie bleiben nach einem Klassenwechsel. Slots: 1 persönlich, 1 Klasse, 5 frei (02 §8).\n',
  )
  out.push(
    '*(Plattform)* = wirkt auf dem Spielfeld oder außerhalb des Schlagabtauschs (Auren, Phasenbeginn, Bewegung, Befehle, Gambits); die Plattform rechnet es selbst (E-95 bis E-99). Lager-Fähigkeiten wie Herdfeuer kommen mit dem Kampagnenrahmen.\n',
  )
  const userOf = new Map<string, string[]>()
  for (const k of c.classes.values()) {
    for (const fid of [...k.abilities, k.mastery]) if (fid) userOf.set(fid, [...(userOf.get(fid) ?? []), k.name])
  }
  for (const g of c.enemies.values()) {
    for (const fid of g.abilities) userOf.set(fid, [...(userOf.get(fid) ?? []), g.name])
  }
  for (const q of ABILITY_SOURCES) {
    const list = [...c.abilities.values()].filter((f) => f.source === q)
    out.push(`## ${SOURCE[q]}\n`)
    if (q === 'weapon_rank') {
      out.push('| Fähigkeit | Waffenart | Rang | Wirkung |')
      out.push('|---|---|---|---|')
      for (const f of list) out.push(`| ${f.name} | ${KIND_NAME[f.weaponRank!.kind]} | ${f.weaponRank!.rank} | ${f.description} |`)
    } else {
      out.push(`| Fähigkeit | Wirkung | ${q === 'enemy' ? 'Gegner' : 'Klassen'} |`)
      out.push('|---|---|---|')
      for (const f of list) {
        const board = isBoardSkill(f) ? ' *(Plattform)*' : ''
        out.push(`| **${f.name}** | ${f.description}${board} | ${userOf.get(f.id)?.join(', ') ?? '–'} |`)
      }
    }
    out.push('')
  }
  writeFileSync(resolve(dir, 'faehigkeiten.md'), out.join('\n'), 'utf8')
}

// ── Kampftechniken (E-117) ───────────────────────────────────────────────────
{
  const out: string[] = [HEADER('Kampftechniken')]
  out.push(
    'Man lernt sie beim Erreichen des Waffenrangs; Astra nur mit der Meisterung der Klingenheiligen. Eine Kampftechnik ersetzt den normalen Angriff und kostet Haltbarkeit (Hb). **Ihr Bonus gilt nur für den ersten Schlag**; setzt der Angreifer nach, ist das ein normaler Schlag (außer „kein Nachsetzen“). **3 Slots + Klassenbonus** („Kampftechniken +1 bis +3“), im Lager frei zu belegen (E-111). Stäbe und Magie haben keine Kampftechniken.\n',
  )
  for (const kind of ['sword', 'lance', 'axe', 'bow', 'fist'] as const) {
    out.push(`## ${KIND_NAME[kind]}\n`)
    out.push('| Rang | Technik | Hb | Mt | Hit | Krit | Rw | Besonderes |')
    out.push('|---|---|---|---|---|---|---|---|')
    const list = [...c.combatArts.values()].filter((k) => k.kind === kind && !k.classId).sort((a, b) => RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank))
    for (const k of list) {
      const b = k.bonus ?? {}
      const extra =
        [
          k.strikes && `${k.strikes.count} Schl${k.strikes.count > 1 ? 'äge' : 'ag'} à ${k.strikes.percent} %`,
          k.brave && 'zwei Schläge',
          k.magical && 'magical',
          k.minDamage && `mindestens ${k.minDamage} Schaden`,
          k.proc && `Auslöser ${STAT_NAME[k.proc.value]}/${k.proc.divisor} %: Angriff +${k.proc.atk}`,
          b.avoid && `Ausweichen +${b.avoid}`,
          b.prot && `Schutz/Abwehr +${b.prot}`,
          b.as && `AT +${b.as}`,
          k.noFollowUp && 'kein Nachsetzen',
          k.noCounter && 'kein Gegenangriff',
          k.halveDefense && 'halbiert Schutz/Abwehr',
          k.healDamage && 'heilt um den Schaden',
          k.knockback > 0 && `stößt ${k.knockback} Feld zurück`,
          k.effectiveAgainst.length > 0 && `effektiv gegen ${k.effectiveAgainst.join(', ')}`,
          k.masteryOnly && 'nur über Meisterung',
        ]
          .filter(Boolean)
          .join(', ') || '–'
      out.push(
        `| ${k.rank} | **${k.name}** | ${k.uses} | ${signed(k.mt)} | ${signed(k.hit)} | ${signed(k.crit)} | ${k.rangePlus ? `+${k.rangePlus}` : '–'} | ${extra} |`,
      )
    }
    out.push('')
  }
  const classTechniques = [...c.combatArts.values()].filter((k) => k.classId)
  if (classTechniques.length) {
    out.push('## Klassentechniken (eigene)\n')
    out.push('| Klasse | Technik | Art | Rang | Hb | Mt | Hit | Krit | Rw | Beschreibung |')
    out.push('|---|---|---|---|---|---|---|---|---|---|')
    for (const k of classTechniques) {
      out.push(
        `| ${c.classes.get(k.classId!)?.name ?? k.classId} | **${k.name}** | ${KIND_NAME[k.kind]} | ${k.rank} | ${k.uses} | ${signed(k.mt)} | ${signed(k.hit)} | ${signed(k.crit)} | ${k.rangePlus ? `+${k.rangePlus}` : '–'} | ${k.description} |`,
      )
    }
    out.push('')
  }
  writeFileSync(resolve(dir, 'kampfkuenste.md'), out.join('\n'), 'utf8')
}

console.log(`Regelwerk geschrieben: ${dir}`)
