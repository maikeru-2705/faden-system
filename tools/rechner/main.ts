/**
 * Vorhersage-Rechner für den Papier-Playtest (Phase 3).
 * Nutzt den echten Regelkern und die echten Spieldaten; wird mit `npm run rechner` zu einer HTML-Datei gebündelt.
 */
import {
  forecast,
  probeChance,
  resolveCombat,
  rollProbe,
  seededRngFromCrypto,
  type CombatUnit,
  type Difficulty,
  type Forecast,
  type ProcEffect,
  type SkillEffect,
} from './rules-bridge.ts'
import { enemyUnit, characterUnit, characterMental, toArt, type Content } from '@faden/content'
import { calculatorContent, type InjectedContent } from './content.ts'

/** Injected at build time (scripts/rechner.ts). */
declare const __CONTENT__: InjectedContent
const c: Content = calculatorContent(__CONTENT__)

// ── Helfer ───────────────────────────────────────────────────────────────────
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string) => {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
  if (text !== undefined) e.textContent = text
  return e
}
const option = (value: string, label: string) => el('option', { value }, label)
const fill = (select: HTMLSelectElement, items: Array<[string, string]>, keep = true) => {
  const prev = select.value
  select.replaceChildren(...items.map(([v, l]) => option(v, l)))
  if (keep && items.some(([v]) => v === prev)) select.value = prev
}

// One-Shot-Gegner mit ihrer Begegnungsstufe (für die Vorauswahl)
const ONE_SHOT_STUFE: Record<string, number> = {}
for (const b of c.encounters.values()) {
  for (const g of [...b.enemies, ...b.reinforcement]) ONE_SHOT_STUFE[g.template] ??= g.level
}

const UNITS: Array<[string, string]> = [
  ...[...c.characters.values()].map((f): [string, string] => [`figur:${f.id}`, `${f.name.split(' ')[0]} – ${c.classes.get(f.path.at(-1)!)!.name}`]),
  ...[...c.enemies.values()].filter((g) => ONE_SHOT_STUFE[g.id] !== undefined).map((g): [string, string] => [`gegner:${g.id}`, `${g.name} (Gegner)`]),
  ...[...c.enemies.values()].filter((g) => ONE_SHOT_STUFE[g.id] === undefined).map((g): [string, string] => [`gegner:${g.id}`, `${g.name} (Kampagne)`]),
]

const TERRAIN: Array<[string, string]> = [...c.terrain.values()]
  .filter((g) => g.cost.infantry !== null || g.cost.flier !== null)
  .map((g) => [
    g.id,
    g.bonus.avoid || g.bonus.def || g.bonus.res
      ? `${g.name} (Ausw. ${g.bonus.avoid > 0 ? '+' : ''}${g.bonus.avoid}${g.bonus.def ? `, Def +${g.bonus.def}` : ''}${g.bonus.res ? `, Res +${g.bonus.res}` : ''})`
      : g.name,
  ])

const PROC_NAME: Record<ProcEffect, string> = {
  second_strike: 'Zusatzschlag',
  halve_damage: 'Schaden halbiert',
  halve_defense: 'Verteidigung halbiert',
  damage_plus_50: 'Schaden ×1,5',
  guaranteed_crit: 'sicherer Krit',
  heal_from_damage: 'heilt',
  damage_plus_30: 'Schaden ×1,3',
  survive: 'überlebt mit 1 HP',
}

// ── Seiten (Angreifer / Verteidiger) ─────────────────────────────────────────
type Side = 'a' | 'd'

function sideRefs(s: Side) {
  return {
    unit: $<HTMLSelectElement>(`${s}-einheit`),
    level: $<HTMLInputElement>(`${s}-stufe`),
    levelWrap: $<HTMLElement>(`${s}-stufe-wrap`),
    weapon: $<HTMLSelectElement>(`${s}-waffe`),
    art: $<HTMLSelectElement>(`${s}-kunst`),
    artWrap: $<HTMLElement>(`${s}-kunst-wrap`),
    terrain: $<HTMLSelectElement>(`${s}-gelaende`),
    hp: $<HTMLInputElement>(`${s}-hp`),
    torpor: $<HTMLSelectElement>(`${s}-erstarrung`),
    predictable: $<HTMLInputElement>(`${s}-vorhersehbar`),
    spoken: $<HTMLInputElement>(`${s}-gesprochen`),
    spokenWrap: $<HTMLElement>(`${s}-gesprochen-wrap`),
    info: $<HTMLElement>(`${s}-info`),
  }
}

function parseUnit(v: string): { kind: 'character' | 'enemy'; id: string } {
  const [kind, id] = v.split(':') as ['character' | 'enemy', string]
  return { kind, id }
}

function weaponsFor(v: string): Array<[string, string]> {
  const { kind, id } = parseUnit(v)
  if (kind === 'character') {
    return c.characters.get(id)!.inventory.map((w) => [w, c.weapons.get(w)!.name])
  }
  const g = c.enemies.get(id)!
  const ids = [...new Set(g.line.map((l) => l.weapon))]
  return ids.map((w) => [w, c.weapons.get(w)!.name])
}

function syncSide(s: Side) {
  const r = sideRefs(s)
  const { kind, id } = parseUnit(r.unit.value)
  r.levelWrap.hidden = kind !== 'enemy'
  if (kind === 'enemy' && r.level.dataset.for !== id) {
    r.level.value = String(ONE_SHOT_STUFE[id] ?? 38)
    r.level.dataset.for = id
    r.hp.value = ''
  }
  if (kind === 'character' && r.level.dataset.for !== id) {
    r.level.dataset.for = id
    r.hp.value = ''
  }
  fill(r.weapon, weaponsFor(r.unit.value))
  if (kind === 'enemy') {
    // Waffe der Linie auf dieser Stufe vorwählen
    const g = c.enemies.get(id)!
    const lvl = Number(r.level.value) || 1
    const step = [...g.line].reverse().find((l) => l.fromLevel <= lvl) ?? g.line[0]!
    if (r.weapon.dataset.lvl !== `${id}@${lvl}`) {
      r.weapon.value = step.weapon
      r.weapon.dataset.lvl = `${id}@${lvl}`
    }
  }
  // Kampfkünste nur für Figuren und nur für die gewählte Waffenart
  const weaponKind = c.weapons.get(r.weapon.value)?.kind
  const arts: Array<[string, string]> =
    kind === 'character'
      ? c.characters
          .get(id)!
          .combatArts.map((k) => c.combatArts.get(k)!)
          .filter((k) => k.kind === weaponKind)
          .map((k) => [k.id, `${k.name} (Hb ${k.uses})`])
      : []
  fill(r.art, [['', 'Normaler Angriff'], ...arts])
  r.artWrap.hidden = s !== 'a' || arts.length === 0
  // „Mit ihm gesprochen“ nur bei Gegnern mit „Ich vergebe dir“
  const hasAssigned = kind === 'enemy' && c.enemies.get(id)!.abilities.includes('ich_vergebe_dir')
  r.spokenWrap.hidden = !hasAssigned
}

function buildUnit(s: Side): CombatUnit {
  const r = sideRefs(s)
  const { kind, id } = parseUnit(r.unit.value)
  const g = c.terrain.get(r.terrain.value)!
  const terrain = { avoid: g.bonus.avoid, def: g.bonus.def, res: g.bonus.res }
  const without = !r.spokenWrap.hidden && r.spoken.checked ? ['ich_vergebe_dir'] : []
  const opts = { terrain, weapon: r.weapon.value, withoutAbilities: without }
  let u = kind === 'character' ? characterUnit(c, id, opts) : enemyUnit(c, id, Math.max(1, Number(r.level.value) || 1), opts)
  const maxHp = u.stats.hp
  const hp = r.hp.value === '' ? maxHp : Math.max(1, Math.min(maxHp, Number(r.hp.value)))
  const torpor = Number(r.torpor.value)
  u = {
    ...u,
    maxHp,
    stats: { ...u.stats, hp },
    predictable: r.predictable.checked,
    tags: torpor >= 1 ? [...u.tags, 'torpid'] : u.tags,
    bonus: { ...u.bonus, hit: (u.bonus?.hit ?? 0) + (torpor >= 1 ? -10 : 0) },
  }
  r.info.textContent = `HP ${hp}/${maxHp} · Str ${u.stats.str} · Mag ${u.stats.mag} · Spd ${u.stats.spd} · Dex ${u.stats.dex} · Def ${u.stats.def} · Res ${u.stats.res} · Lck ${u.stats.lck} · ${u.movement}`
  return u
}

// ── Kampf ────────────────────────────────────────────────────────────────────
let current: { a: CombatUnit; d: CombatUnit; distance: number; kind?: ReturnType<typeof toArt> } | null = null

function update() {
  syncSide('a')
  syncSide('d')
  const a = buildUnit('a')
  const d = buildUnit('d')
  const distance = Number($<HTMLSelectElement>('distanz').value)
  const artId = $<HTMLSelectElement>('a-kunst').value
  const weaponKind = artId ? toArt(c.combatArts.get(artId)!) : undefined
  // Erstarrung 3+ beim Verteidiger: kein Gegenangriff (04 §1)
  const dTorpor = Number($<HTMLSelectElement>('d-erstarrung').value)
  const aTorpor = Number($<HTMLSelectElement>('a-erstarrung').value)
  const noCounter: SkillEffect = { type: 'rule', rule: 'no_enemy_counter' }
  const attacker = dTorpor >= 3 ? { ...a, effects: [...(a.effects ?? []), noCounter] } : a
  const out = $<HTMLElement>('forecast')
  const btn = $<HTMLButtonElement>('attack')
  if (aTorpor >= 4) {
    current = null
    out.replaceChildren(el('p', { class: 'warn' }, `${a.name} ist handlungsunfähig (Erstarrung 4) und kann nicht angreifen.`))
    btn.disabled = true
    return
  }
  let fc: Forecast
  try {
    fc = forecast(attacker, d, distance, weaponKind ? { kind: weaponKind } : {})
  } catch (e) {
    current = null
    out.replaceChildren(el('p', { class: 'warn' }, (e as Error).message.replace('erreicht', 'erreicht mit dieser Waffe').concat('.')))
    btn.disabled = true
    return
  }
  current = { a: attacker, d, distance, ...(weaponKind ? { kind: weaponKind } : {}) }
  btn.disabled = false
  renderForecast(fc, a, d)
}

function renderForecast(fc: Forecast, a: CombatUnit, d: CombatUnit) {
  const out = $<HTMLElement>('forecast')
  const col = (side: 'a' | 'd') => {
    const u = side === 'a' ? a : d
    const f = side === 'a' ? fc.attacker : fc.defender
    const box = el('div', { class: `fc-side fc-${side}` })
    box.append(el('div', { class: 'fc-name' }, u.name))
    box.append(el('div', { class: 'fc-weapon' }, `${u.weapon?.name ?? '–'}${side === 'a' && fc.kind ? ` · ${c.combatArts.get(fc.kind.id)!.name}` : ''}`))
    const rows: Array<[string, string]> = f
      ? [
          ['HP', `${u.stats.hp}`],
          ['Schaden', `${f.damage}${f.strikes === 2 ? ' ×2 Schläge' : ''}${f.attacks === 2 ? ' · nachsetzen' : ''}`],
          ['Treffer', `${f.hit} %`],
          ['Krit', `${f.crit} %`],
        ]
      : [
          ['HP', `${u.stats.hp}`],
          ['Schaden', '–'],
          ['Treffer', '–'],
          ['Krit', '–'],
        ]
    for (const [k, v] of rows) {
      const row = el('div', { class: 'fc-row' })
      row.append(el('span', { class: 'fc-k' }, k), el('span', { class: 'fc-v' }, v))
      box.append(row)
    }
    const tags: string[] = []
    if (f && f.effectiveness > 1) tags.push(f.effectiveness === 3 ? 'super-effektiv ×3' : 'effektiv ×2')
    if (!f && side === 'd') tags.push('kein Gegenangriff')
    if (side === 'd' && a.predictable) tags.push('Angreifer ist vorhersehbar')
    if (side === 'a' && d.predictable) tags.push('Ziel ist vorhersehbar')
    if (tags.length) box.append(el('div', { class: 'fc-tags' }, tags.join(' · ')))
    return box
  }
  out.replaceChildren(col('a'), col('d'))
}

function attack() {
  if (!current) return
  const r = resolveCombat(current.a, current.d, current.distance, seededRngFromCrypto(), current.kind ? { kind: current.kind } : {})
  const log = $<HTMLOListElement>('log')
  const entry = el('li', { class: 'log-entry' })
  entry.append(el('div', { class: 'log-head' }, `${current.a.name} greift ${current.d.name} an${current.kind ? ` (${current.kind.name})` : ''}`))
  const list = el('ul')
  for (const s of r.strikes) {
    const who = s.by === 'attacker' ? current.a.name : current.d.name
    const kind = s.followUp ? 'setzt nach' : s.by === 'attacker' ? 'greift an' : 'kontert'
    const hitTxt = s.hit ? `trifft (Wurf ${s.hitRoll})` : `verfehlt (Wurf ${s.hitRoll})`
    const crit = s.crit ? ' · KRIT' : ''
    const procs = s.procs.length ? ` · ${s.procs.map((p) => PROC_NAME[p]).join(', ')}` : ''
    const dmg = s.hit ? ` → ${s.damage} Schaden, Ziel noch ${s.targetHpAfter} HP${s.healed ? `, heilt ${s.healed}` : ''}` : ''
    list.append(el('li', { class: s.hit ? (s.crit ? 'crit' : 'hit') : 'miss' }, `${who} ${kind}: ${hitTxt}${crit}${procs}${dmg}`))
  }
  entry.append(list)
  const result = el('div', { class: 'log-result' })
  result.textContent = `Ergebnis: ${current.a.name} ${r.attackerHp} HP · ${current.d.name} ${r.defenderHp} HP${r.defenderHp === 0 ? ` – ${current.d.name} ist am Boden` : ''}${r.attackerHp === 0 ? ` – ${current.a.name} ist am Boden` : ''}${r.forecast.kind ? ` · Haltbarkeit −${r.forecast.kind.uses}` : ''}`
  entry.append(result)
  log.prepend(entry)
  // HP für den nächsten Schlagabtausch übernehmen
  $<HTMLInputElement>('a-hp').value = String(r.attackerHp || 1)
  $<HTMLInputElement>('d-hp').value = String(r.defenderHp || 1)
  update()
}

function swap() {
  for (const key of ['einheit', 'stufe', 'gelaende', 'hp', 'torpor'] as const) {
    const a = $<HTMLInputElement>(`a-${key}`)
    const d = $<HTMLInputElement>(`d-${key}`)
    const t = a.value
    a.value = d.value
    d.value = t
  }
  for (const key of ['vorhersehbar'] as const) {
    const a = $<HTMLInputElement>(`a-${key}`)
    const d = $<HTMLInputElement>(`d-${key}`)
    const t = a.checked
    a.checked = d.checked
    d.checked = t
  }
  $<HTMLInputElement>('a-stufe').dataset.for = ''
  $<HTMLInputElement>('d-stufe').dataset.for = ''
  const aLevel = $<HTMLInputElement>('a-stufe').value
  const dLevel = $<HTMLInputElement>('d-stufe').value
  const aHp = $<HTMLInputElement>('a-hp').value
  const dHp = $<HTMLInputElement>('d-hp').value
  syncSide('a')
  syncSide('d')
  $<HTMLInputElement>('a-stufe').value = aLevel
  $<HTMLInputElement>('d-stufe').value = dLevel
  $<HTMLInputElement>('a-hp').value = aHp
  $<HTMLInputElement>('d-hp').value = dHp
  update()
}

// ── Proben ───────────────────────────────────────────────────────────────────
const STATS: Array<[string, string]> = [
  ['knowledge', 'Wissen'],
  ['wisdom', 'Weisheit'],
  ['wille', 'Wille'],
  ['wunsch', 'Wunsch'],
  ['str', 'Str'],
  ['spd', 'Spd'],
  ['dex', 'Dex'],
  ['cha', 'Cha'],
  ['lck', 'Lck'],
]

function probeFill() {
  const fid = $<HTMLSelectElement>('p-figur').value
  const value = $<HTMLSelectElement>('p-wert').value
  if (!fid) return
  const m = characterMental(c, fid) as Record<string, number>
  const s = characterUnit(c, fid).stats as unknown as Record<string, number>
  $<HTMLInputElement>('p-value').value = String(m[value] ?? s[value] ?? 0)
  probeUpdate()
}

function probeUpdate() {
  const chance = probeChance({
    value: Number($<HTMLInputElement>('p-value').value) || 0,
    difficulty: $<HTMLSelectElement>('p-schwierigkeit').value as Difficulty,
    skill: Number($<HTMLSelectElement>('p-fertigkeit').value),
    helpers: Number($<HTMLSelectElement>('p-hilfe').value),
    bonus: Number($<HTMLInputElement>('p-bonus').value) || 0,
  })
  $<HTMLElement>('p-chance').textContent = `${chance} %`
  return chance
}

function probeRoll() {
  const chance = probeUpdate()
  const r = rollProbe(chance, seededRngFromCrypto())
  const label = r.great ? 'Großer Erfolg' : r.success ? 'Erfolg' : r.fumble ? 'Patzer' : 'Misserfolg'
  const li = el(
    'li',
    { class: r.success ? 'hit' : 'miss' },
    `${$<HTMLSelectElement>('p-figur').selectedOptions[0]?.text ?? ''} ${$<HTMLSelectElement>('p-wert').selectedOptions[0]?.text ?? ''}: Wurf ${r.roll} gegen ${chance} % – ${label}`,
  )
  $<HTMLOListElement>('p-log').prepend(li)
}

// ── Start ────────────────────────────────────────────────────────────────────
function init() {
  for (const s of ['a', 'd'] as Side[]) {
    const r = sideRefs(s)
    fill(r.unit, UNITS, false)
    fill(r.terrain, TERRAIN, false)
    fill(
      r.torpor,
      [
        ['0', 'keine'],
        ['1', 'Stufe 1'],
        ['2', 'Stufe 2'],
        ['3', 'Stufe 3'],
        ['4', 'Stufe 4'],
      ],
      false,
    )
  }
  $<HTMLSelectElement>('a-einheit').value = 'figur:ysolde'
  $<HTMLSelectElement>('d-einheit').value = 'gegner:geschriebener_soldat'
  fill(
    $<HTMLSelectElement>('p-figur'),
    [...c.characters.values()].map((f) => [f.id, f.name.split(' ')[0]!]),
    false,
  )
  fill($<HTMLSelectElement>('p-wert'), STATS, false)
  fill(
    $<HTMLSelectElement>('p-schwierigkeit'),
    [
      ['easy', 'Leicht (+30)'],
      ['normal', 'Normal (0)'],
      ['hard', 'Schwer (−20)'],
      ['very_hard', 'Sehr schwer (−40)'],
      ['heroic', 'Heroisch (−60)'],
    ],
    false,
  )
  $<HTMLSelectElement>('p-schwierigkeit').value = 'normal'

  document.querySelectorAll('#kampf select, #kampf input').forEach((e) => e.addEventListener('change', update))
  document.querySelectorAll('#kampf input[type=number]').forEach((e) => e.addEventListener('input', update))
  $<HTMLButtonElement>('attack').addEventListener('click', attack)
  $<HTMLButtonElement>('swap').addEventListener('click', swap)
  $<HTMLButtonElement>('reset-hp').addEventListener('click', () => {
    $<HTMLInputElement>('a-hp').value = ''
    $<HTMLInputElement>('d-hp').value = ''
    update()
  })
  $<HTMLButtonElement>('log-leeren').addEventListener('click', () => $<HTMLOListElement>('log').replaceChildren())

  $<HTMLSelectElement>('p-figur').addEventListener('change', probeFill)
  $<HTMLSelectElement>('p-wert').addEventListener('change', probeFill)
  document.querySelectorAll('#probe input, #probe select').forEach((e) => e.addEventListener('input', probeUpdate))
  $<HTMLButtonElement>('p-wuerfeln').addEventListener('click', probeRoll)

  // Tabs
  const tabs = document.querySelectorAll<HTMLButtonElement>('[role=tab]')
  const show = (name: string) => {
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)))
    $<HTMLElement>('combat').hidden = name !== 'combat'
    $<HTMLElement>('check').hidden = name !== 'check'
  }
  tabs.forEach((t) => t.addEventListener('click', () => show(t.dataset.tab!)))
  show(location.hash === '#probe' ? 'check' : 'combat')

  probeFill()
  update()
}

init()
