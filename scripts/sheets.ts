/**
 * Generates stat blocks (Markdown) for characters and enemies from the data: docs/boegen/*.md
 * These blocks are taken over into the vault (heir sheets, enemies of the last page).
 * Usage: npm run sheets
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  attackSpeed,
  attackStatValue,
  avoid,
  canAttackWith,
  critAvoid,
  critRate,
  evaluateSkills,
  healAmount,
  hitRate,
  STAT_KEYS,
  type CombatUnit,
} from '@faden/rules'
import {
  enemyUnit,
  characterUnit,
  characterWeapons,
  characterAbilities,
  characterMental,
  artSlotsOf,
  talismanAbilities,
  toWeapon,
  type Enemy,
  type Content,
  companionsOn,
  companionLevels,
  CharacterSchema,
} from '@faden/content'
import { scriptContent } from './content.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dir = resolve(root, 'docs/boegen')
mkdirSync(dir, { recursive: true })
const c = scriptContent()

const STAT_NAME: Record<string, string> = { hp: 'HP', str: 'Str', mag: 'Mag', spd: 'Spd', dex: 'Dex', def: 'Def', res: 'Res', lck: 'Lck', cha: 'Cha' }
const KIND: Record<string, string> = {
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
const HEADER = '> Erzeugt aus `packages/content` mit `npm run sheets`. Zahlen nicht von Hand ändern, sondern in den Daten.\n'

const statTable = (u: CombatUnit) =>
  [
    `| ${STAT_KEYS.map((s) => STAT_NAME[s]).join(' | ')} | Mov |`,
    `|${STAT_KEYS.map(() => '---').join('|')}|---|`,
    `| ${STAT_KEYS.map((s) => u.stats[s]).join(' | ')} | ${movOf(u)} |`,
  ].join('\n')

let movOf: (u: CombatUnit) => number = () => 0

/**
 * Unit with the ability bonuses that apply to its own attack with this weapon
 * (full HP, enemy without special tags, not predictable).
 */
function attackingWith(u: CombatUnit, w: ReturnType<typeof toWeapon>): CombatUnit {
  const ev = evaluateSkills(u.effects ?? [], u.stats, {
    initiated: true,
    distance: w.range[0],
    moved: 0,
    ownHp: u.stats.hp,
    ownMaxHp: u.maxHp ?? u.stats.hp,
    ownWeapon: w.type,
    enemyWeapon: null,
    enemyTags: [],
    enemyPredictable: false,
    ownPredictable: false,
  })
  return { ...u, weapon: w, bonus: ev.bonus }
}

/** Combat stats per weapon: attack, hit, crit, range – including abilities when attacking, without enemy and terrain. */
function weaponRows(u: CombatUnit, weaponIds: string[]) {
  const rows = ['| Waffe | Art | Rw | Angriff | Treffer | Krit | Hb | Besonderes |', '|---|---|---|---|---|---|---|---|']
  for (const wid of weaponIds) {
    const w = c.weapons.get(wid)
    if (!w) continue
    const unit = attackingWith(u, toWeapon(w))
    const rw = w.range[0] === w.range[1] ? `${w.range[0]}` : `${w.range[0]}–${w.range[1]}`
    const eff = [...w.effectiveAgainst.map((t) => `effektiv gg. ${t}`), ...w.superEffectiveAgainst.map((t) => `×3 gg. ${t}`)].join(', ')
    if (w.kind === 'staff') {
      rows.push(
        `| ${w.name} | ${w.spell ? 'Heilzauber' : 'Stab'} | ${rw} | Heilung ${healAmount(unit, unit.weapon!)} | – | – | ${w.spell ? `${w.uses}× je Kampf` : w.uses || '–'} | ${w.description ?? ''} |`,
      )
      continue
    }
    const atk = attackStatValue(unit, unit.weapon!) + w.mt + (unit.bonus?.atk ?? 0)
    rows.push(
      `| ${w.name} | ${KIND[w.kind]} | ${rw} | ${atk} | ${hitRate(unit)} | ${critRate(unit)} | ${w.spell ? `${w.uses}× je Kampf` : w.uses || '–'} | ${[eff, w.attackStat === 'str_dex' ? 'Angriff aus ⌊(Str + Dex) / 2⌋' : '', w.kind === 'sword' ? 'Nachsetzen ×1,2' : '', w.kind === 'axe' ? 'mind. 5 Schaden' : ''].filter(Boolean).join(', ') || '–'} |`,
    )
  }
  return rows.join('\n')
}

const skillLine = (fid: string) => {
  const f = c.abilities.get(fid)!
  return `- **${f.name}** – ${f.description}`
}

// ── Figuren ─────────────────────────────────────────────────────────────────
/** Stat block of a character; `c` can be a copy with a different state of the character (companions). */
function characterBlock(c: Content, id: string, trackTitle: string, depth = '##'): string[] {
  const f = c.characters.get(id)!
  const u = characterUnit(c, f.id)
  const k = c.classes.get(f.path.at(-1)!)!
  movOf = () => k.mov
  const m = characterMental(c, f.id)
  const out: string[] = []
  out.push(`${depth} ${trackTitle}`)
  out.push('')
  out.push(`**${k.name}** (${KIND[k.movementType]}) · **Stufe ${f.level}** · Klassenweg: ${f.path.map((id) => c.classes.get(id)!.name).join(' → ')}`)
  out.push('')
  out.push(statTable(u))
  out.push('')
  out.push(
    `**Kampf:** Angriffstempo ${attackSpeed(u)} · Ausweichen ${avoid(u)} · Krit-Ausweichen ${critAvoid(u)} · Statur ${Math.max(0, Math.floor(u.stats.str / 5) + (k.bldBonus ?? 0))}`,
  )
  out.push(`**Mental:** Wissen ${m.knowledge} · Weisheit ${m.wisdom} · Wille ${m.will} · Wunsch ${m.wish}`)
  out.push(
    `**Waffenränge:** ${Object.entries(f.ranks)
      .map(([a, r]) => `${KIND[a]} ${r}`)
      .join(' · ')}`,
  )
  out.push('')
  out.push(`${depth}# Waffen`)
  out.push('')
  out.push(weaponRows(u, characterWeapons(c, f)))
  out.push('')
  out.push(
    'Angriff, Treffer und Krit gelten beim eigenen Angriff und enthalten deine Fähigkeiten. In der Vorhersage zieht man Schutz/Abwehr, Ausweichen bzw. Krit-Ausweichen des Ziels ab.',
  )
  out.push('')
  const sign = (n: number) => `${n > 0 ? '+' : ''}${n}`
  if (f.combatArts.length) {
    out.push(`${depth}# Kampftechniken (${artSlotsOf(k)} Slots)`)
    out.push('')
    for (const kid of f.combatArts) {
      const a = c.combatArts.get(kid)!
      const mods = [a.mt && `Mt ${sign(a.mt)}`, a.hit && `Treffer ${sign(a.hit)}`, a.crit && `Krit ${sign(a.crit)}`, a.rangePlus && `Rw +${a.rangePlus}`]
        .filter(Boolean)
        .join(', ')
      out.push(`- **${a.name}** (${KIND[a.kind]}, Rang ${a.rank}, Hb ${a.uses}${mods ? `, ${mods}` : ''}) – ${a.description}`)
    }
    out.push('')
    out.push('Der Bonus einer Kampftechnik gilt nur für den ersten Schlag; Nachsetzen ist ein normaler Schlag.')
    out.push('')
  }
  out.push(`${depth}# Fähigkeiten`)
  out.push('')
  const talisman = new Set(talismanAbilities(c, f.inventory))
  const origin = (fid: string) =>
    fid === f.personal
      ? ' *(persönlich)*'
      : k.abilities.includes(fid)
        ? ' *(Klasse)*'
        : talisman.has(fid)
          ? ' *(Talisman, solange getragen)*'
          : c.abilities.get(fid)?.source === 'lore'
            ? ' *(Lore, immer aktiv)*'
            : ''
  for (const fid of characterAbilities(c, f.id)) out.push(`${skillLine(fid)}${origin(fid)}`)
  out.push('')
  return out
}

for (const f of c.characters.values()) {
  if (f.companion) continue
  const block = characterBlock(c, f.id, '', '##').slice(2)
  writeFileSync(resolve(dir, `${f.id}.md`), [`## Werte – ${f.name.split(' ')[0]}`, '', HEADER, ...block].join('\n'), 'utf8')
}

// ── Companions: one section per stage of the level plan (E-129) ───────────────
for (const [id, states] of Object.entries(companionLevels)) {
  const out = [`## Werte – ${c.characters.get(id)!.name.split(' ')[0]}`, '', HEADER]
  for (const gameState of states) {
    const character = CharacterSchema.parse(companionsOn(c.characters.get(id)! as never, gameState))
    const copy: Content = { ...c, characters: new Map(c.characters).set(id, character) }
    out.push(...characterBlock(copy, id, `${gameState.when} – Stufe ${gameState.level}`, '###'))
  }
  writeFileSync(resolve(dir, `${id}.md`), out.join('\n'), 'utf8')
}

// ── Enemy blocks at their encounter level ──────────────────────────────────
function enemyBlocks(trackTitle: string, entries: { template: string; level: number; wo?: string }[], file: string) {
  const out: string[] = [`# ${trackTitle}`, '', HEADER]
  const seen = new Set<string>()
  for (const e of entries) {
    const key = `${e.template}@${e.level}`
    if (seen.has(key)) continue
    seen.add(key)
    const g: Enemy = c.enemies.get(e.template)!
    const u = enemyUnit(c, g.id, e.level)
    const step = [...g.line].reverse().find((s) => s.fromLevel <= e.level)!
    const k = c.classes.get(step.classId)!
    movOf = () => k.mov
    out.push(`## ${g.name} – Stufe ${e.level}`)
    out.push('')
    if (e.wo) out.push(`*Kommt vor in:* ${e.wo}`, '')
    out.push(`*${g.description}*`)
    out.push('')
    out.push(
      `**Rolle:** ${g.role}${g.actionsPerPhase > 1 ? ` · **${g.actionsPerPhase} Aktionen pro Gegnerphase**` : ''} · **Bewegung:** ${KIND[k.movementType]} · **Tags:** ${u.tags.join(', ')}`,
    )
    out.push('')
    out.push(statTable(u))
    out.push('')
    if (canAttackWith(u.weapon)) {
      out.push(
        `**Kampf:** ${u.weapon.name} (${KIND[u.weapon.type]}, Rw ${u.weapon.range[0] === u.weapon.range[1] ? u.weapon.range[0] : u.weapon.range.join('–')}) · Angriff ${attackStatValue(u, u.weapon) + u.weapon.mt} · Treffer ${hitRate(u)} · Krit ${critRate(u)} · Angriffstempo ${attackSpeed(u)} · Ausweichen ${avoid(u)} · Krit-Ausweichen ${critAvoid(u)}`,
      )
      out.push('')
    }
    if (g.abilities.length) {
      out.push('**Fähigkeiten:**')
      for (const fid of g.abilities) out.push(skillLine(fid))
      out.push('')
    }
  }
  writeFileSync(resolve(dir, file), out.join('\n'), 'utf8')
}

// One-shot: from the encounters whose location begins with "One-Shot"
enemyBlocks(
  'Gegner des One-Shots – Werteblöcke',
  [...c.encounters.values()].filter((b) => b.place.startsWith('One-Shot')).flatMap((b) => [...b.enemies, ...b.reinforcement]),
  'gegner-oneshot.md',
)

// Campaign, arc 1 (levels 1–19, about 2 per session; E-130). Fixed list like arc 3.
enemyBlocks(
  'Gegner von Arc 1 – Werteblöcke',
  [
    { template: 'stille_hand', level: 1, wo: 'Session 1 (die Attentäter)' },
    { template: 'stille_hand', level: 3, wo: 'Session 2' },
    { template: 'soeldner', level: 1, wo: 'Session 2 (Schmuggler)' },
    { template: 'kaempfer', level: 3, wo: 'Session 2 (Anführer der Schmuggler)' },
    { template: 'stille_hand', level: 5, wo: 'Session 3' },
    { template: 'eiferer', level: 8, wo: 'Session 3 (Seher Ennor)' },
    { template: 'ritter', level: 5, wo: 'Session 3 (Caelith, nur wenn man sie angreift)' },
    { template: 'traumfresser', level: 9, wo: 'Session 5' },
    { template: 'treibender', level: 6, wo: 'Session 5 (Inselbewohner)' },
    { template: 'treibender', level: 8, wo: "Session 6 (Vael'goreths „Ware“)" },
    { template: 'soeldner', level: 11, wo: "Session 6 (Vael'goreths Späher)" },
    { template: 'traumfresser', level: 11, wo: 'Session 6' },
    { template: 'wunschbrunnen', level: 16, wo: 'Session 6 (Muttchen Grau, nur wenn es doch zum Kampf kommt)' },
    { template: 'soldat', level: 13, wo: 'Session 7 (Gildenwächter, optional)' },
    { template: 'kaempfer', level: 13, wo: 'Session 7 (ihr Hauptmann, optional)' },
    { template: 'wunschmagier', level: 15, wo: 'Session 8 (Klarträumer, falls es eskaliert)' },
    { template: 'soldat', level: 15, wo: 'Session 8 (Wachen der Werkstatt, falls es eskaliert)' },
    { template: 'stille_hand', level: 15, wo: 'Session 8' },
    { template: 'eiferer', level: 18, wo: 'Session 8 (Seher Ennor)' },
    { template: 'ritter', level: 20, wo: 'Session 9 (Sternwacht, optional)' },
    { template: 'stille_hand', level: 19, wo: 'Session 10' },
    { template: 'eiferer', level: 22, wo: 'Session 10 (Veyra Lunn, Seher Ennor)' },
    { template: 'geschriebener_soldat', level: 19, wo: 'Session 10 (ab Runde 3)' },
  ],
  'gegner-arc1.md',
)

// Campaign, arc 2 (levels 20–33, about 1.5 per session; E-131). Fixed list like arc 1 and 3.
enemyBlocks(
  'Gegner von Arc 2 – Werteblöcke',
  [
    { template: 'erfahrene_stille_hand', level: 23, wo: 'Session 11' },
    { template: 'stille_hand', level: 20, wo: 'Session 11' },
    { template: 'soeldner', level: 20, wo: 'Session 11 (Späher in fremder Uniform)' },
    { template: 'eiferer', level: 24, wo: 'Session 12 (Selm Ardig)' },
    { template: 'erfahrene_stille_hand', level: 24, wo: 'Session 12' },
    { template: 'stille_hand', level: 21, wo: 'Session 12' },
    { template: 'geschriebener_soldat', level: 21, wo: 'Session 12' },
    { template: 'riss_echo', level: 23, wo: 'Session 13 (Krieger)' },
    { template: 'riss_echo', level: 26, wo: 'Session 13 (Feldherr)' },
    { template: 'geschriebener_soldat', level: 23, wo: 'Session 13 (Rückblende)' },
    { template: 'vollstrecker', level: 26, wo: 'Session 13 (Rückblende)' },
    { template: 'ritter', level: 27, wo: 'Session 14 (Wächter des Ordens, optional)' },
    { template: 'kaempfer', level: 24, wo: 'Session 14 (optional)' },
    { template: 'kaempfer', level: 26, wo: 'Session 15 (Unbeugsame, optional)' },
    { template: 'vollzieher', level: 27, wo: 'Session 16' },
    { template: 'ritter', level: 30, wo: 'Session 16 (Ordensritter mit Fesseln)' },
    { template: 'richter_torvek', level: 30, wo: 'Session 16 (nur Runde 1)' },
    { template: 'eiserner', level: 32, wo: 'Session 17' },
    { template: 'vollzieher', level: 29, wo: 'Session 17' },
    { template: 'fundamentwaechter', level: 33, wo: 'Session 18' },
    { template: 'kaempfer', level: 35, wo: 'Session 19 (Thessa Grimwald)' },
    { template: 'ritter', level: 35, wo: 'Session 19 (Unbeugsame)' },
    { template: 'vollstrecker', level: 35, wo: 'Session 19' },
    { template: 'geschriebener_soldat', level: 32, wo: 'Session 19' },
    { template: 'gewissheitswaechter', level: 36, wo: 'Session 20' },
    { template: 'vollstrecker', level: 36, wo: 'Session 20' },
    { template: 'geschriebener_soldat', level: 33, wo: 'Session 20 (die Schieber)' },
    { template: 'erfahrene_stille_hand', level: 36, wo: 'Session 20 (bedrängen Lio)' },
  ],
  'gegner-arc2.md',
)

// Campaign, arc 3 (levels 35–45; enemy level = group level ± role, 08 §3). Still without maps, hence as a fixed list.
enemyBlocks(
  'Gegner von Arc 3 – Werteblöcke',
  [
    { template: 'vollstrecker', level: 38, wo: 'Session 21' },
    { template: 'soldat', level: 35, wo: 'Session 21 (Unbeugsame)' },
    { template: 'eiserner', level: 38, wo: 'Session 21 (Willensbrecher)' },
    { template: 'stille_hand', level: 35, wo: 'Session 21, 22, 23' },
    { template: 'kaempfer', level: 38, wo: 'Session 21 (Thessa, wenn sie frei ist)' },
    { template: 'gewissheitswaechter', level: 38, wo: 'Session 22' },
    { template: 'geschriebener_soldat', level: 35, wo: 'Session 22' },
    { template: 'verhuellter_mund', level: 40, wo: 'Session 23 (optional)' },
    { template: 'vollstrecker', level: 41, wo: 'Session 24' },
    { template: 'geschriebener_soldat', level: 38, wo: 'Session 24' },
    { template: 'vaelgoreth', level: 41, wo: 'Session 25' },
    { template: 'richter_torvek', level: 41, wo: 'Session 25' },
    { template: 'traumfresser', level: 38, wo: 'Session 25' },
    { template: 'willenloser_rekrut', level: 35, wo: 'Session 25' },
    { template: 'traumfresser', level: 41, wo: 'Session 26 (optional: Erstarrte Erwachte)' },
    { template: 'geschriebener_soldat', level: 41, wo: 'Session 27' },
    { template: 'vollstrecker', level: 44, wo: 'Session 27' },
    { template: 'gewissheitswaechter', level: 44, wo: 'Session 27' },
    { template: 'aldeon', level: 50, wo: 'Session 29 (Endkampf)' },
    { template: 'vollstrecker', level: 48, wo: 'Session 29' },
    { template: 'geschriebener_soldat', level: 45, wo: 'Session 29 (Phase 2)' },
  ],
  'gegner-arc3.md',
)

console.log(`Bögen geschrieben: ${dir}`)
