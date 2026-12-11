/**
 * Balance-Bericht: Durchschnittsfiguren jeder spielbaren Klasse gegen Standard-Gegner derselben Stufe.
 * Ausgabe: docs/balance/bericht.md
 *
 * Aufruf: npm run balance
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
import { scriptContent } from './inhalte.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const c = scriptContent()

// ── Annahmen ────────────────────────────────────────────────────────────────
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
/** Persönliche Werte Stufe 1 (02 §2: Grundlinie HP 18 / sonst 4, +12 Punkte). */
const BASE = { phys: st(22, 7, 4, 7, 6, 6, 4, 4, 4), mag: st(20, 4, 8, 6, 5, 4, 7, 5, 4) }
/** Persönliches Wachstum (350 % verteilt, 02 §2, E-51). */
const GROWTH = { phys: st(80, 55, 5, 50, 45, 40, 20, 35, 20), mag: st(60, 5, 60, 40, 40, 20, 50, 45, 30) }

const CHECK_LEVEL: Record<CharClass['stufe'], number> = { grund: 1, anfaenger: 10, spezialist: 25, fortgeschritten: 38, meister: 45, lore: 1 }
const WEAPON_PER_TYPE: Partial<Record<WeaponType, [string, string, string]>> = {
  schwert: ['eisenschwert', 'stahlschwert', 'silberschwert'],
  lanze: ['eisenlanze', 'stahllanze', 'silberlanze'],
  axt: ['eisenaxt', 'stahlaxt', 'silberaxt'],
  bogen: ['eisenbogen', 'stahlbogen', 'silberbogen'],
  faust: ['eisenfaust', 'stahlfaust', 'silberfaust'],
  wunschmagie: ['funke', 'lichtstrahl', 'morgenlicht'],
  willensmagie: ['glut', 'flamme', 'lohe'],
}
const weaponLevel = (lvl: number) => (lvl < 20 ? 0 : lvl < 35 ? 1 : 2)
const ENEMIES = ['soldat', 'soeldner', 'kaempfer', 'bogenschuetze', 'ritter', 'flieger', 'wunschmagier', 'willensmagier']

// ── Helden bauen ──────────────────────────────────────────────────────────
const isMagicClass = (k: CharClass) => ['wunschmagie', 'willensmagie', 'stab'].includes(k.waffen.haupt[0]!)

function hero(k: CharClass, lvl: number): CombatUnit | null {
  const p = isMagicClass(k) ? 'mag' : 'phys'
  const growth = { ...GROWTH[p] }
  for (const s of STAT_KEYS) growth[s] += k.wachstum[s] ?? 0
  const maxPersonal = { ...BASE[p] }
  for (const s of STAT_KEYS) maxPersonal[s] = classCap(k, s) - (k.modifikatoren[s] ?? 0)
  const personal = expectedStats(BASE[p], growth, lvl - 1, maxPersonal)
  const kind = [...k.waffen.haupt, ...k.waffen.neben].find((a) => WEAPON_PER_TYPE[a])
  if (!kind) return null
  return unitFromClass(c, k.name, k.id, personal, WEAPON_PER_TYPE[kind]![weaponLevel(lvl)])
}

// ── Duell auswerten ─────────────────────────────────────────────────────────
interface Duel {
  hit: number
  dmg: number
  attacks: number
  /** Schlagabtausche, bis das Ziel fällt (alle Angriffe treffen, kein Krit); Infinity = nie. */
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

const playable = [...c.klassen.values()].filter((k) => k.spielbar)
for (const k of playable) {
  const lvl = CHECK_LEVEL[k.stufe]
  const h = hero(k, lvl)
  if (!h || !canAttackWith(h.weapon)) {
    out(`| ${k.name} | ${k.stufe} | ${lvl} | – | – | – | – | – | – | – | – | – | – | – | – | (kein Angriff) |`)
    continue
  }
  const enemies = ENEMIES.filter((id) => c.gegner.get(id)!.linie[0]!.abStufe <= lvl).map((id) => enemyUnit(c, id, lvl))
  const mine = enemies.map((e) => duel(h, e)!)
  const theirs = enemies.map((e) => duel(e, h)).filter((d): d is Duel => d !== null)
  const doubles = enemies
    .filter((_, i) => mine[i]!.attacks === 2)
    .map((e) => e.name.split(' ')[0])
    .join(', ')

  const atk = h.weapon.damage === 'magisch' ? h.stats.mag + h.weapon.mt : h.stats.str + h.weapon.mt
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
    `| ${k.name} | ${k.stufe} | ${lvl} | ${h.stats.hp} | ${atk} | ${attackSpeed(h)} | ${hitRate(h)} | ${avoid(h)} | ${h.stats.def}/${h.stats.res} | ` +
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

// ── Erben (One-Shot) ─────────────────────────────────────────────────────────
/** One-Shot-Gegner mit ihrer Stufe in den Begegnungen (08 §5: Fußvolk −3, Standard ±0, Elite +2…3, Boss +5). */
const HEIR_ENEMIES: Array<[string, number]> = [
  ['geschriebener_soldat', 35],
  ['geschriebener_brecher', 36],
  ['vollstrecker', 40],
  ['gewissheitswaechter', 41],
  ['herold_der_stille', 43],
]
out()
// Begleiter (Lio, Jorin, E-129) haben Stufen der Kampagne, nicht des One-Shots
const heirCharacters = [...c.figuren.values()].filter((f) => !f.begleiter)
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
    `| ${f.name.split(' ')[0]} | ${c.klassen.get(f.pfad.at(-1)!)!.name} | ${s.hp} | ${s.str} | ${s.mag} | ${s.spd} | ${s.dex} | ${s.def} | ${s.res} | ${s.lck} | ${s.cha} | ` +
      `${attackSpeed(u)} | ${avoid(u)} | ${m.wissen} | ${m.weisheit} | ${m.wille} | ${m.wunsch} |`,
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
for (const g of c.gegner.values()) {
  for (const lvl of [1, 10, 25, 38, 45]) {
    if (lvl < g.linie[0]!.abStufe) continue
    const e = enemyUnit(c, g.id, lvl)
    const s = e.stats
    const step = [...g.linie].reverse().find((x) => x.abStufe <= lvl)!
    out(
      `| ${g.name} | ${lvl} | ${c.klassen.get(step.klasse)!.name} | ${e.weapon?.name ?? '–'} | ${s.hp} | ${s.str} | ${s.mag} | ${s.spd} | ${s.dex} | ${s.def} | ${s.res} | ${s.lck} | ` +
        `${attackSpeed(e)} | ${canAttackWith(e.weapon) ? hitRate(e) : '–'} | ${canAttackWith(e.weapon) ? critRate(e) : '–'} |`,
    )
  }
}

const file = resolve(root, 'docs/balance/bericht.md')
mkdirSync(dirname(file), { recursive: true })
writeFileSync(file, lines.join('\n') + '\n', 'utf8')
console.log(`Balance-Bericht geschrieben: ${file}`)
console.log(`${flags.length} Auffälligkeiten`)
