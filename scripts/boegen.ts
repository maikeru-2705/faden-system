/**
 * Erzeugt Werteblöcke (Markdown) für Figuren und Gegner aus den Daten: docs/boegen/*.md
 * Diese Blöcke werden in den Vault übernommen (Erben-Bögen, Gegner der letzten Seite).
 * Aufruf: npm run boegen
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
import { scriptContent } from './inhalte.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dir = resolve(root, 'docs/boegen')
mkdirSync(dir, { recursive: true })
const c = scriptContent()

const STAT_NAME: Record<string, string> = { hp: 'HP', str: 'Str', mag: 'Mag', spd: 'Spd', dex: 'Dex', def: 'Def', res: 'Res', lck: 'Lck', cha: 'Cha' }
const KIND: Record<string, string> = {
  schwert: 'Schwert',
  lanze: 'Lanze',
  axt: 'Axt',
  bogen: 'Bogen',
  faust: 'Faust',
  wunschmagie: 'Wunschmagie',
  willensmagie: 'Willensmagie',
  stab: 'Stab',
  infanterie: 'Infanterie',
  gepanzert: 'Gepanzert',
  beritten: 'Beritten',
  flieger: 'Flieger',
  tier: 'Tier',
}
const HEADER = '> Erzeugt aus `packages/content` mit `npm run boegen`. Zahlen nicht von Hand ändern, sondern in den Daten.\n'

const statTable = (u: CombatUnit) =>
  [
    `| ${STAT_KEYS.map((s) => STAT_NAME[s]).join(' | ')} | Mov |`,
    `|${STAT_KEYS.map(() => '---').join('|')}|---|`,
    `| ${STAT_KEYS.map((s) => u.stats[s]).join(' | ')} | ${movOf(u)} |`,
  ].join('\n')

let movOf: (u: CombatUnit) => number = () => 0

/**
 * Einheit mit den Fähigkeits-Boni, die beim eigenen Angriff mit dieser Waffe gelten
 * (volle HP, Gegner ohne besondere Tags, nicht vorhersehbar).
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

/** Kampfwerte je Waffe: Angriff, Treffer, Krit, Reichweite – inkl. Fähigkeiten beim Angreifen, ohne Gegner und Gelände. */
function weaponRows(u: CombatUnit, weaponIds: string[]) {
  const rows = ['| Waffe | Art | Rw | Angriff | Treffer | Krit | Hb | Besonderes |', '|---|---|---|---|---|---|---|---|']
  for (const wid of weaponIds) {
    const w = c.waffen.get(wid)
    if (!w) continue
    const unit = attackingWith(u, toWeapon(w))
    const rw = w.rw[0] === w.rw[1] ? `${w.rw[0]}` : `${w.rw[0]}–${w.rw[1]}`
    const eff = [...w.effektivGegen.map((t) => `effektiv gg. ${t}`), ...w.superEffektivGegen.map((t) => `×3 gg. ${t}`)].join(', ')
    if (w.art === 'stab') {
      rows.push(
        `| ${w.name} | ${w.zauber ? 'Heilzauber' : 'Stab'} | ${rw} | Heilung ${healAmount(unit, unit.weapon!)} | – | – | ${w.zauber ? `${w.hb}× je Kampf` : w.hb || '–'} | ${w.beschreibung ?? ''} |`,
      )
      continue
    }
    const atk = attackStatValue(unit, unit.weapon!) + w.mt + (unit.bonus?.atk ?? 0)
    rows.push(
      `| ${w.name} | ${KIND[w.art]} | ${rw} | ${atk} | ${hitRate(unit)} | ${critRate(unit)} | ${w.zauber ? `${w.hb}× je Kampf` : w.hb || '–'} | ${[eff, w.angriffswert === 'str_dex' ? 'Angriff aus ⌊(Str + Dex) / 2⌋' : '', w.art === 'schwert' ? 'Nachsetzen ×1,2' : '', w.art === 'axt' ? 'mind. 5 Schaden' : ''].filter(Boolean).join(', ') || '–'} |`,
    )
  }
  return rows.join('\n')
}

const skillLine = (fid: string) => {
  const f = c.faehigkeiten.get(fid)!
  return `- **${f.name}** – ${f.beschreibung}`
}

// ── Figuren ─────────────────────────────────────────────────────────────────
/** Werteblock einer Figur; `c` kann eine Kopie mit einem anderen Stand der Figur sein (Begleiter). */
function characterBlock(c: Content, id: string, trackTitle: string, depth = '##'): string[] {
  const f = c.figuren.get(id)!
  const u = characterUnit(c, f.id)
  const k = c.klassen.get(f.pfad.at(-1)!)!
  movOf = () => k.mov
  const m = characterMental(c, f.id)
  const out: string[] = []
  out.push(`${depth} ${trackTitle}`)
  out.push('')
  out.push(`**${k.name}** (${KIND[k.bewegungsart]}) · **Stufe ${f.stufe}** · Klassenweg: ${f.pfad.map((id) => c.klassen.get(id)!.name).join(' → ')}`)
  out.push('')
  out.push(statTable(u))
  out.push('')
  out.push(
    `**Kampf:** Angriffstempo ${attackSpeed(u)} · Ausweichen ${avoid(u)} · Krit-Ausweichen ${critAvoid(u)} · Statur ${Math.max(0, Math.floor(u.stats.str / 5) + (k.bldBonus ?? 0))}`,
  )
  out.push(`**Mental:** Wissen ${m.wissen} · Weisheit ${m.weisheit} · Wille ${m.wille} · Wunsch ${m.wunsch}`)
  out.push(
    `**Waffenränge:** ${Object.entries(f.raenge)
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
  if (f.kampfkuenste.length) {
    out.push(`${depth}# Kampftechniken (${artSlotsOf(k)} Slots)`)
    out.push('')
    for (const kid of f.kampfkuenste) {
      const a = c.kampfkuenste.get(kid)!
      const mods = [a.mt && `Mt ${sign(a.mt)}`, a.hit && `Treffer ${sign(a.hit)}`, a.krit && `Krit ${sign(a.krit)}`, a.rwPlus && `Rw +${a.rwPlus}`]
        .filter(Boolean)
        .join(', ')
      out.push(`- **${a.name}** (${KIND[a.art]}, Rang ${a.rang}, Hb ${a.hb}${mods ? `, ${mods}` : ''}) – ${a.beschreibung}`)
    }
    out.push('')
    out.push('Der Bonus einer Kampftechnik gilt nur für den ersten Schlag; Nachsetzen ist ein normaler Schlag.')
    out.push('')
  }
  out.push(`${depth}# Fähigkeiten`)
  out.push('')
  const talisman = new Set(talismanAbilities(c, f.inventar))
  const origin = (fid: string) =>
    fid === f.persoenlich
      ? ' *(persönlich)*'
      : fid === k.faehigkeit
        ? ' *(Klasse)*'
        : talisman.has(fid)
          ? ' *(Talisman, solange getragen)*'
          : c.faehigkeiten.get(fid)?.quelle === 'lore'
            ? ' *(Lore, immer aktiv)*'
            : ''
  for (const fid of characterAbilities(c, f.id)) out.push(`${skillLine(fid)}${origin(fid)}`)
  out.push('')
  return out
}

for (const f of c.figuren.values()) {
  if (f.begleiter) continue
  const block = characterBlock(c, f.id, '', '##').slice(2)
  writeFileSync(resolve(dir, `${f.id}.md`), [`## Werte – ${f.name.split(' ')[0]}`, '', HEADER, ...block].join('\n'), 'utf8')
}

// ── Begleiter: ein Abschnitt je Stand des Stufenplans (E-129) ───────────────
for (const [id, states] of Object.entries(companionLevels)) {
  const out = [`## Werte – ${c.figuren.get(id)!.name.split(' ')[0]}`, '', HEADER]
  for (const gameState of states) {
    const character = CharacterSchema.parse(companionsOn(c.figuren.get(id)! as never, gameState))
    const copy: Content = { ...c, figuren: new Map(c.figuren).set(id, character) }
    out.push(...characterBlock(copy, id, `${gameState.wann} – Stufe ${gameState.stufe}`, '###'))
  }
  writeFileSync(resolve(dir, `${id}.md`), out.join('\n'), 'utf8')
}

// ── Gegnerblöcke auf ihrer Begegnungsstufe ──────────────────────────────────
function enemyBlocks(trackTitle: string, entries: { vorlage: string; stufe: number; wo?: string }[], file: string) {
  const out: string[] = [`# ${trackTitle}`, '', HEADER]
  const seen = new Set<string>()
  for (const e of entries) {
    const key = `${e.vorlage}@${e.stufe}`
    if (seen.has(key)) continue
    seen.add(key)
    const g: Enemy = c.gegner.get(e.vorlage)!
    const u = enemyUnit(c, g.id, e.stufe)
    const step = [...g.linie].reverse().find((s) => s.abStufe <= e.stufe)!
    const k = c.klassen.get(step.klasse)!
    movOf = () => k.mov
    out.push(`## ${g.name} – Stufe ${e.stufe}`)
    out.push('')
    if (e.wo) out.push(`*Kommt vor in:* ${e.wo}`, '')
    out.push(`*${g.beschreibung}*`)
    out.push('')
    out.push(
      `**Rolle:** ${g.rolle}${g.aktionenProPhase > 1 ? ` · **${g.aktionenProPhase} Aktionen pro Gegnerphase**` : ''} · **Bewegung:** ${KIND[k.bewegungsart]} · **Tags:** ${u.tags.join(', ')}`,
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
    if (g.faehigkeiten.length) {
      out.push('**Fähigkeiten:**')
      for (const fid of g.faehigkeiten) out.push(skillLine(fid))
      out.push('')
    }
  }
  writeFileSync(resolve(dir, file), out.join('\n'), 'utf8')
}

// One-Shot: aus den Begegnungen, deren Ort mit „One-Shot“ beginnt
enemyBlocks(
  'Gegner des One-Shots – Werteblöcke',
  [...c.begegnungen.values()].filter((b) => b.ort.startsWith('One-Shot')).flatMap((b) => [...b.gegner, ...b.verstaerkung]),
  'gegner-oneshot.md',
)

// Kampagne, Arc 1 (Stufen 1–19, etwa 2 pro Session; E-130). Feste Liste wie Arc 3.
enemyBlocks(
  'Gegner von Arc 1 – Werteblöcke',
  [
    { vorlage: 'stille_hand', stufe: 1, wo: 'Session 1 (die Attentäter)' },
    { vorlage: 'stille_hand', stufe: 3, wo: 'Session 2' },
    { vorlage: 'soeldner', stufe: 1, wo: 'Session 2 (Schmuggler)' },
    { vorlage: 'kaempfer', stufe: 3, wo: 'Session 2 (Anführer der Schmuggler)' },
    { vorlage: 'stille_hand', stufe: 5, wo: 'Session 3' },
    { vorlage: 'eiferer', stufe: 8, wo: 'Session 3 (Seher Ennor)' },
    { vorlage: 'ritter', stufe: 5, wo: 'Session 3 (Caelith, nur wenn man sie angreift)' },
    { vorlage: 'traumfresser', stufe: 9, wo: 'Session 5' },
    { vorlage: 'treibender', stufe: 6, wo: 'Session 5 (Inselbewohner)' },
    { vorlage: 'treibender', stufe: 8, wo: "Session 6 (Vael'goreths „Ware“)" },
    { vorlage: 'soeldner', stufe: 11, wo: "Session 6 (Vael'goreths Späher)" },
    { vorlage: 'traumfresser', stufe: 11, wo: 'Session 6' },
    { vorlage: 'wunschbrunnen', stufe: 16, wo: 'Session 6 (Muttchen Grau, nur wenn es doch zum Kampf kommt)' },
    { vorlage: 'soldat', stufe: 13, wo: 'Session 7 (Gildenwächter, optional)' },
    { vorlage: 'kaempfer', stufe: 13, wo: 'Session 7 (ihr Hauptmann, optional)' },
    { vorlage: 'wunschmagier', stufe: 15, wo: 'Session 8 (Klarträumer, falls es eskaliert)' },
    { vorlage: 'soldat', stufe: 15, wo: 'Session 8 (Wachen der Werkstatt, falls es eskaliert)' },
    { vorlage: 'stille_hand', stufe: 15, wo: 'Session 8' },
    { vorlage: 'eiferer', stufe: 18, wo: 'Session 8 (Seher Ennor)' },
    { vorlage: 'ritter', stufe: 20, wo: 'Session 9 (Sternwacht, optional)' },
    { vorlage: 'stille_hand', stufe: 19, wo: 'Session 10' },
    { vorlage: 'eiferer', stufe: 22, wo: 'Session 10 (Veyra Lunn, Seher Ennor)' },
    { vorlage: 'geschriebener_soldat', stufe: 19, wo: 'Session 10 (ab Runde 3)' },
  ],
  'gegner-arc1.md',
)

// Kampagne, Arc 2 (Stufen 20–33, etwa 1,5 pro Session; E-131). Feste Liste wie Arc 1 und 3.
enemyBlocks(
  'Gegner von Arc 2 – Werteblöcke',
  [
    { vorlage: 'erfahrene_stille_hand', stufe: 23, wo: 'Session 11' },
    { vorlage: 'stille_hand', stufe: 20, wo: 'Session 11' },
    { vorlage: 'soeldner', stufe: 20, wo: 'Session 11 (Späher in fremder Uniform)' },
    { vorlage: 'eiferer', stufe: 24, wo: 'Session 12 (Selm Ardig)' },
    { vorlage: 'erfahrene_stille_hand', stufe: 24, wo: 'Session 12' },
    { vorlage: 'stille_hand', stufe: 21, wo: 'Session 12' },
    { vorlage: 'geschriebener_soldat', stufe: 21, wo: 'Session 12' },
    { vorlage: 'riss_echo', stufe: 23, wo: 'Session 13 (Krieger)' },
    { vorlage: 'riss_echo', stufe: 26, wo: 'Session 13 (Feldherr)' },
    { vorlage: 'geschriebener_soldat', stufe: 23, wo: 'Session 13 (Rückblende)' },
    { vorlage: 'vollstrecker', stufe: 26, wo: 'Session 13 (Rückblende)' },
    { vorlage: 'ritter', stufe: 27, wo: 'Session 14 (Wächter des Ordens, optional)' },
    { vorlage: 'kaempfer', stufe: 24, wo: 'Session 14 (optional)' },
    { vorlage: 'kaempfer', stufe: 26, wo: 'Session 15 (Unbeugsame, optional)' },
    { vorlage: 'vollzieher', stufe: 27, wo: 'Session 16' },
    { vorlage: 'ritter', stufe: 30, wo: 'Session 16 (Ordensritter mit Fesseln)' },
    { vorlage: 'richter_torvek', stufe: 30, wo: 'Session 16 (nur Runde 1)' },
    { vorlage: 'eiserner', stufe: 32, wo: 'Session 17' },
    { vorlage: 'vollzieher', stufe: 29, wo: 'Session 17' },
    { vorlage: 'fundamentwaechter', stufe: 33, wo: 'Session 18' },
    { vorlage: 'kaempfer', stufe: 35, wo: 'Session 19 (Thessa Grimwald)' },
    { vorlage: 'ritter', stufe: 35, wo: 'Session 19 (Unbeugsame)' },
    { vorlage: 'vollstrecker', stufe: 35, wo: 'Session 19' },
    { vorlage: 'geschriebener_soldat', stufe: 32, wo: 'Session 19' },
    { vorlage: 'gewissheitswaechter', stufe: 36, wo: 'Session 20' },
    { vorlage: 'vollstrecker', stufe: 36, wo: 'Session 20' },
    { vorlage: 'geschriebener_soldat', stufe: 33, wo: 'Session 20 (die Schieber)' },
    { vorlage: 'erfahrene_stille_hand', stufe: 36, wo: 'Session 20 (bedrängen Lio)' },
  ],
  'gegner-arc2.md',
)

// Kampagne, Arc 3 (Stufen 35–45; Gegnerstufe = Gruppenstufe ± Rolle, 08 §3). Noch ohne Karten, darum als feste Liste.
enemyBlocks(
  'Gegner von Arc 3 – Werteblöcke',
  [
    { vorlage: 'vollstrecker', stufe: 38, wo: 'Session 21' },
    { vorlage: 'soldat', stufe: 35, wo: 'Session 21 (Unbeugsame)' },
    { vorlage: 'eiserner', stufe: 38, wo: 'Session 21 (Willensbrecher)' },
    { vorlage: 'stille_hand', stufe: 35, wo: 'Session 21, 22, 23' },
    { vorlage: 'kaempfer', stufe: 38, wo: 'Session 21 (Thessa, wenn sie frei ist)' },
    { vorlage: 'gewissheitswaechter', stufe: 38, wo: 'Session 22' },
    { vorlage: 'geschriebener_soldat', stufe: 35, wo: 'Session 22' },
    { vorlage: 'verhuellter_mund', stufe: 40, wo: 'Session 23 (optional)' },
    { vorlage: 'vollstrecker', stufe: 41, wo: 'Session 24' },
    { vorlage: 'geschriebener_soldat', stufe: 38, wo: 'Session 24' },
    { vorlage: 'vaelgoreth', stufe: 41, wo: 'Session 25' },
    { vorlage: 'richter_torvek', stufe: 41, wo: 'Session 25' },
    { vorlage: 'traumfresser', stufe: 38, wo: 'Session 25' },
    { vorlage: 'willenloser_rekrut', stufe: 35, wo: 'Session 25' },
    { vorlage: 'traumfresser', stufe: 41, wo: 'Session 26 (optional: Erstarrte Erwachte)' },
    { vorlage: 'geschriebener_soldat', stufe: 41, wo: 'Session 27' },
    { vorlage: 'vollstrecker', stufe: 44, wo: 'Session 27' },
    { vorlage: 'gewissheitswaechter', stufe: 44, wo: 'Session 27' },
    { vorlage: 'aldeon', stufe: 50, wo: 'Session 29 (Endkampf)' },
    { vorlage: 'vollstrecker', stufe: 48, wo: 'Session 29' },
    { vorlage: 'geschriebener_soldat', stufe: 45, wo: 'Session 29 (Phase 2)' },
  ],
  'gegner-arc3.md',
)

console.log(`Bögen geschrieben: ${dir}`)
