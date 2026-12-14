/**
 * Balance report: average characters of every playable class against standard enemies of the same level.
 * Ausgabe: docs/balance/bericht.md
 *
 * Usage: npm run balance
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  attackSpeed,
  avoid,
  canAttackWith,
  critRate,
  expectedStats,
  forecast,
  hitRate,
  STAT_KEYS,
  type CombatUnit,
  type Stats,
  type WeaponType,
} from '@faden/rules'
import { classCap, enemyUnit, characterUnit, characterMental, unitFromClass, type CharClass } from '@faden/content'
import { scriptContent } from './content.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const c = scriptContent()

// ── Assumptions ─────────────────────────────────────────────────
const st = (hp: number, str: number, mag: number, spd: number, dex: number, def: number, res: number, lck: number, cha: number): Stats => ({
  hp,
  str,
  mag,
  spd,
  dex,
  def,
  res,
  lck,
  cha,
})
/** Personal stats at level 1 (02 §2: baseline HP 18 / otherwise 4, +12 points). */
const BASE = { phys: st(22, 7, 4, 7, 6, 6, 4, 4, 4), mag: st(20, 4, 8, 6, 5, 4, 7, 5, 4) }
/** Personal growth (350 % distributed, 02 §2, E-51). */
const GROWTH = { phys: st(80, 55, 5, 50, 45, 40, 20, 35, 20), mag: st(60, 5, 60, 40, 40, 20, 50, 45, 30) }

const CHECK_LEVEL: Record<CharClass['level'], number> = { base: 1, beginner: 10, specialist: 25, advanced: 38, master: 45, lore: 1 }
const WEAPON_PER_TYPE: Partial<Record<WeaponType, [string, string, string]>> = {
  sword: ['eisenschwert', 'stahlschwert', 'silberschwert'],
  lance: ['eisenlanze', 'stahllanze', 'silberlanze'],
  axe: ['eisenaxt', 'stahlaxt', 'silberaxt'],
  bow: ['eisenbogen', 'stahlbogen', 'silberbogen'],
  fist: ['eisenfaust', 'stahlfaust', 'silberfaust'],
  white_magic: ['funke', 'lichtstrahl', 'morgenlicht'],
  black_magic: ['glut', 'flamme', 'lohe'],
}
const weaponLevel = (lvl: number) => (lvl < 20 ? 0 : lvl < 35 ? 1 : 2)
// Content IDs (German by design, see docs/glossar.md), not the movement type 'flier'.
const ENEMIES = ['soldat', 'soeldner', 'kaempfer', 'bogenschuetze', 'ritter', 'flieger', 'wunschmagier', 'willensmagier']

// ── Helden bauen ──────────────────────────────────────────────────────────
const isMagicClass = (k: CharClass) => ['white_magic', 'black_magic', 'staff'].includes(k.weapons.main[0]!)

function hero(k: CharClass, lvl: number): CombatUnit | null {
  const p = isMagicClass(k) ? 'mag' : 'phys'
  const growth = { ...GROWTH[p] }
  for (const s of STAT_KEYS) growth[s] += k.growthRates[s] ?? 0
  const maxPersonal = { ...BASE[p] }
  for (const s of STAT_KEYS) maxPersonal[s] = classCap(k, s) - (k.modifiers[s] ?? 0)
  const personal = expectedStats(BASE[p], growth, lvl - 1, maxPersonal)
  const kind = [...k.weapons.main, ...k.weapons.beside].find((a) => WEAPON_PER_TYPE[a])
  if (!kind) return null
  return unitFromClass(c, k.name, k.id, personal, WEAPON_PER_TYPE[kind]![weaponLevel(lvl)])
}

// ── Duell auswerten ─────────────────────────────────────────────────────────
interface Duel {
  hit: number
  dmg: number
  attacks: number
  /** Exchanges of blows until the target falls (all attacks hit, no crit); Infinity = never. */
  exchanges: number
}

function duel(a: CombatUnit, d: CombatUnit): Duel | null {
  if (!canAttackWith(a.weapon)) return null
  const fc = forecast(a, d, a.weapon.range[0]).attacker
  const perExchange = fc.damage * fc.attacks
  return { hit: fc.hit, dmg: fc.damage, attacks: fc.attacks, exchanges: perExchange > 0 ? Math.ceil(d.stats.hp / perExchange) : Infinity }
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN)
const f1 = (n: number) => (Number.isFinite(n) ? n.toFixed(1) : '∞')
const f0 = (n: number) => (Number.isFinite(n) ? n.toFixed(0) : '–')

// ── Bericht ─────────────────────────────────────────────────────────────────
const lines: string[] = []
const flags: string[] = []
const out = (s = '') => lines.push(s)

out('# Balance-Bericht')
out()
out(`> Erzeugt mit \`npm run balance\` am ${new Date().toISOString().slice(0, 10)}. **Nicht von Hand bearbeiten.**`)
out('> Durchschnittsfiguren (Erwartungswert des Wachstums, ohne Fähigkeiten und Kampfkünste) gegen Standard-Gegner derselben Stufe auf Ebene.')
out()
out('## Annahmen')
out()
out(
  '- **Stufe je Klassenstufe:** ' +
    Object.entries(CHECK_LEVEL)
      .filter(([s]) => s !== 'lore')
      .map(([s, l]) => `${s} Lv ${l}`)
      .join(' · '),
)
out('- **Persönliche Werte:** physische Klassen ' + JSON.stringify(BASE.phys) + ', magische ' + JSON.stringify(BASE.mag))
out('- **Persönliches Wachstum (350 %):** physisch ' + JSON.stringify(GROWTH.phys) + ', magisch ' + JSON.stringify(GROWTH.mag) + ', plus Klassenwachstum')
out('- **Waffen:** Eisen unter Lv 20, Stahl ab Lv 20, Silber ab Lv 35 (erste Waffenart der Klasse mit Angriff)')
out(
  '- **Gegner:** ' +
    ENEMIES.join(', ') +
    ' (je auf derselben Stufe; nur Gegner, die es auf dieser Stufe schon gibt – Ritter und Flieger ab Lv 5). Helden und Gegner tragen ihre Klassenfähigkeit, Gegner zusätzlich ihre Vorlagen-Fähigkeiten; Meisterungen und Kampfkünste nicht.',
)
out(
  '- **Tausche** = Schlagabtausche bis zum Sieg, wenn alles trifft und nichts kritisch trifft. Ziel: Held besiegt Standard-Gegner in **1–2**, Gegner braucht gegen den Helden **3–5**.',
)
out()
out('## Klassen gegen Standard-Gegner')
out()
out(
  '| Klasse | Stufe | Lv | HP | Atk | AT | Treffer | Ausw. | Def/Res | Ø Treffer % | Ø Schaden | Ø Tausche bis Sieg | Ø Gegner-Treffer % | Ø Tausche bis Niederlage | Ungefährdet durch | ×2 gegen |',
)
out('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')

const playable = [...c.classes.values()].filter((k) => k.playable)
for (const k of playable) {
  const lvl = CHECK_LEVEL[k.level]
  const h = hero(k, lvl)
  if (!h || !canAttackWith(h.weapon)) {
    out(`| ${k.name} | ${k.level} | ${lvl} | – | – | – | – | – | – | – | – | – | – | – | – | (kein Angriff) |`)
    continue
  }
  const enemies = ENEMIES.filter((id) => c.enemies.get(id)!.line[0]!.fromLevel <= lvl).map((id) => enemyUnit(c, id, lvl))
  const mine = enemies.map((e) => duel(h, e)!)
  const theirs = enemies.map((e) => duel(e, h)).filter((d): d is Duel => d !== null)
  const doubles = enemies
    .filter((_, i) => mine[i]!.attacks === 2)
    .map((e) => e.name.split(' ')[0])
    .join(', ')

  const atk = h.weapon.damage === 'magical' ? h.stats.mag + h.weapon.mt : h.stats.str + h.weapon.mt
  const killEx = avg(mine.map((d) => d.exchanges))
  const finite = theirs.filter((d) => Number.isFinite(d.exchanges))
  const dieEx = avg(finite.map((d) => d.exchanges))
  const immune = enemies
    .filter((e) => {
      const d = duel(e, h)
      return d !== null && !Number.isFinite(d.exchanges)
    })
    .map((e) => e.name.split(' ')[0])
    .join(', ')
  out(
    `| ${k.name} | ${k.level} | ${lvl} | ${h.stats.hp} | ${atk} | ${attackSpeed(h)} | ${hitRate(h)} | ${avoid(h)} | ${h.stats.def}/${h.stats.res} | ` +
      `${f0(avg(mine.map((d) => d.hit)))} | ${f1(avg(mine.map((d) => d.dmg)))} | ${f1(killEx)} | ${f0(avg(theirs.map((d) => d.hit)))} | ${f1(dieEx)} | ${immune || '–'} | ${doubles || '–'} |`,
  )

  enemies.forEach((e, i) => {
    const m = mine[i]!
    if (m.dmg === 0) flags.push(`**${k.name}** (Lv ${lvl}) macht gegen ${e.name} **keinen Schaden**.`)
    if (m.hit < 50) flags.push(`**${k.name}** (Lv ${lvl}) trifft ${e.name} nur zu ${m.hit} %.`)
  })
  if (killEx > 3 && lvl >= 5) flags.push(`**${k.name}** (Lv ${lvl}) braucht im Schnitt ${f1(killEx)} Tausche für einen Standard-Gegner (Ziel 1–2).`)
  if (dieEx < 2.5) flags.push(`**${k.name}** (Lv ${lvl}) fällt im Schnitt nach ${f1(dieEx)} Tauschen (Ziel 3–5).`)
}

out()
out('## Auffälligkeiten')
out()
if (flags.length === 0) out('Keine.')
else for (const fl of flags) out(`- ${fl}`)

// ── Heirs (one-shot) ──────────────────────────────────────────────────
/** One-shot enemies with their level in the encounters (08 §5: footmen −3, standard ±0, elite +2…3, boss +5). */
const HEIR_ENEMIES: Array<[string, number]> = [
  ['geschriebener_soldat', 35],
  ['geschriebener_brecher', 36],
  ['vollstrecker', 40],
  ['gewissheitswaechter', 41],
  ['herold_der_stille', 43],
]
out()
// Companions (Lio, Jorin, E-129) have campaign levels, not one-shot ones
const heirCharacters = [...c.characters.values()].filter((f) => !f.companion)
out('## Erben (One-Shot) gegen die Gegner des One-Shots')
out()
out(
  `Vorgefertigte Figuren (\`inhalte/figuren/, Kategorie Erben\`) mit allen Fähigkeiten, gegen die Gegner des One-Shots auf ihrer Begegnungsstufe. Erben sind nicht vorhersehbar (sonst wirkt „Das Drehbuch kennt dich“: +30 Treffer).`,
)
out()
out('| Erbe | Klasse | HP | Str | Mag | Spd | Dex | Def | Res | Lck | Cha | AT | Ausw. | Wissen | Weisheit | Wille | Wunsch |')
out('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
for (const f of heirCharacters) {
  const u = characterUnit(c, f.id)
  const m = characterMental(c, f.id)
  const s = u.stats
  out(
    `| ${f.name.split(' ')[0]} | ${c.classes.get(f.path.at(-1)!)!.name} | ${s.hp} | ${s.str} | ${s.mag} | ${s.spd} | ${s.dex} | ${s.def} | ${s.res} | ${s.lck} | ${s.cha} | ` +
      `${attackSpeed(u)} | ${avoid(u)} | ${m.knowledge} | ${m.wisdom} | ${m.will} | ${m.wish} |`,
  )
}
out()
out('| Erbe | Waffe | Gegner | Treffer % | Schaden | ×2 | Tausche bis Sieg | Gegner-Treffer % | Tausche bis Niederlage |')
out('|---|---|---|---|---|---|---|---|---|')
for (const f of heirCharacters) {
  const u = characterUnit(c, f.id)
  for (const [gid, lvl] of HEIR_ENEMIES) {
    const e = enemyUnit(c, gid, lvl)
    const mine = duel(u, e)
    const theirs = duel(e, u)
    out(
      `| ${f.name.split(' ')[0]} | ${u.weapon?.name ?? '–'} | ${e.name} | ${mine ? mine.hit : '–'} | ${mine ? mine.dmg : '–'} | ${mine?.attacks === 2 ? 'ja' : '–'} | ` +
        `${mine ? f1(mine.exchanges) : '–'} | ${theirs ? theirs.hit : '–'} | ${theirs ? f1(theirs.exchanges) : '–'} |`,
    )
  }
}

out()
out('## Gegner je Stufe')
out()
out('| Gegner | Lv | Klasse | Waffe | HP | Str | Mag | Spd | Dex | Def | Res | Lck | AT | Treffer | Krit |')
out('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
for (const g of c.enemies.values()) {
  for (const lvl of [1, 10, 25, 38, 45]) {
    if (lvl < g.line[0]!.fromLevel) continue
    const e = enemyUnit(c, g.id, lvl)
    const s = e.stats
    const step = [...g.line].reverse().find((x) => x.fromLevel <= lvl)!
    out(
      `| ${g.name} | ${lvl} | ${c.classes.get(step.classId)!.name} | ${e.weapon?.name ?? '–'} | ${s.hp} | ${s.str} | ${s.mag} | ${s.spd} | ${s.dex} | ${s.def} | ${s.res} | ${s.lck} | ` +
        `${attackSpeed(e)} | ${canAttackWith(e.weapon) ? hitRate(e) : '–'} | ${canAttackWith(e.weapon) ? critRate(e) : '–'} |`,
    )
  }
}

const file = resolve(root, 'docs/balance/bericht.md')
mkdirSync(dirname(file), { recursive: true })
writeFileSync(file, lines.join('\n') + '\n', 'utf8')
console.log(`Balance-Bericht geschrieben: ${file}`)
console.log(`${flags.length} Auffälligkeiten`)
