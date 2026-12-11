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
for (const b of c.begegnungen.values()) {
  for (const g of [...b.gegner, ...b.verstaerkung]) ONE_SHOT_STUFE[g.vorlage] ??= g.stufe
}

const UNITS: Array<[string, string]> = [
  ...[...c.figuren.values()].map((f): [string, string] => [`figur:${f.id}`, `${f.name.split(' ')[0]} – ${c.klassen.get(f.pfad.at(-1)!)!.name}`]),
  ...[...c.gegner.values()].filter((g) => ONE_SHOT_STUFE[g.id] !== undefined).map((g): [string, string] => [`gegner:${g.id}`, `${g.name} (Gegner)`]),
  ...[...c.gegner.values()].filter((g) => ONE_SHOT_STUFE[g.id] === undefined).map((g): [string, string] => [`gegner:${g.id}`, `${g.name} (Kampagne)`]),
]

const TERRAIN: Array<[string, string]> = [...c.gelaende.values()]
  .filter((g) => g.kosten.infanterie !== null || g.kosten.flieger !== null)
  .map((g) => [
    g.id,
    g.bonus.ausweichen || g.bonus.def || g.bonus.res
      ? `${g.name} (Ausw. ${g.bonus.ausweichen > 0 ? '+' : ''}${g.bonus.ausweichen}${g.bonus.def ? `, Def +${g.bonus.def}` : ''}${g.bonus.res ? `, Res +${g.bonus.res}` : ''})`
      : g.name,
  ])

const PROC_NAME: Record<ProcEffect, string> = {
  zweiter_schlag: 'Zusatzschlag',
  schaden_halbieren: 'Schaden halbiert',
  verteidigung_halbieren: 'Verteidigung halbiert',
  schaden_plus_50: 'Schaden ×1,5',
  krit_garantiert: 'sicherer Krit',
  heilen_schaden: 'heilt',
  schaden_plus_30: 'Schaden ×1,3',
  ueberleben: 'überlebt mit 1 HP',
}

// ── Seiten (Angreifer / Verteidiger) ─────────────────────────────────────────
type Side = 'a' | 'd'

function sideRefs(s: Side) {
  return {
    einheit: $<HTMLSelectElement>(`${s}-einheit`),
    stufe: $<HTMLInputElement>(`${s}-stufe`),
    stufeWrap: $<HTMLElement>(`${s}-stufe-wrap`),
    waffe: $<HTMLSelectElement>(`${s}-waffe`),
    kunst: $<HTMLSelectElement>(`${s}-kunst`),
    kunstWrap: $<HTMLElement>(`${s}-kunst-wrap`),
    gelaende: $<HTMLSelectElement>(`${s}-gelaende`),
    hp: $<HTMLInputElement>(`${s}-hp`),
    erstarrung: $<HTMLSelectElement>(`${s}-erstarrung`),
    vorhersehbar: $<HTMLInputElement>(`${s}-vorhersehbar`),
    gesprochen: $<HTMLInputElement>(`${s}-gesprochen`),
    gesprochenWrap: $<HTMLElement>(`${s}-gesprochen-wrap`),
    info: $<HTMLElement>(`${s}-info`),
  }
}

function parseUnit(v: string): { kind: 'figur' | 'gegner'; id: string } {
  const [kind, id] = v.split(':') as ['figur' | 'gegner', string]
  return { kind, id }
}

function weaponsFor(v: string): Array<[string, string]> {
  const { kind, id } = parseUnit(v)
  if (kind === 'figur') {
    return c.figuren.get(id)!.inventar.map((w) => [w, c.waffen.get(w)!.name])
  }
  const g = c.gegner.get(id)!
  const ids = [...new Set(g.linie.map((l) => l.waffe))]
  return ids.map((w) => [w, c.waffen.get(w)!.name])
}

function syncSide(s: Side) {
  const r = sideRefs(s)
  const { kind, id } = parseUnit(r.einheit.value)
  r.stufeWrap.hidden = kind !== 'gegner'
  if (kind === 'gegner' && r.stufe.dataset.for !== id) {
    r.stufe.value = String(ONE_SHOT_STUFE[id] ?? 38)
    r.stufe.dataset.for = id
    r.hp.value = ''
  }
  if (kind === 'figur' && r.stufe.dataset.for !== id) {
    r.stufe.dataset.for = id
    r.hp.value = ''
  }
  fill(r.waffe, weaponsFor(r.einheit.value))
  if (kind === 'gegner') {
    // Waffe der Linie auf dieser Stufe vorwählen
    const g = c.gegner.get(id)!
    const lvl = Number(r.stufe.value) || 1
    const step = [...g.linie].reverse().find((l) => l.abStufe <= lvl) ?? g.linie[0]!
    if (r.waffe.dataset.lvl !== `${id}@${lvl}`) {
      r.waffe.value = step.waffe
      r.waffe.dataset.lvl = `${id}@${lvl}`
    }
  }
  // Kampfkünste nur für Figuren und nur für die gewählte Waffenart
  const weaponKind = c.waffen.get(r.waffe.value)?.art
  const arts: Array<[string, string]> =
    kind === 'figur'
      ? c.figuren
          .get(id)!
          .kampfkuenste.map((k) => c.kampfkuenste.get(k)!)
          .filter((k) => k.art === weaponKind)
          .map((k) => [k.id, `${k.name} (Hb ${k.hb})`])
      : []
  fill(r.kunst, [['', 'Normaler Angriff'], ...arts])
  r.kunstWrap.hidden = s !== 'a' || arts.length === 0
  // „Mit ihm gesprochen“ nur bei Gegnern mit „Ich vergebe dir“
  const hasAssigned = kind === 'gegner' && c.gegner.get(id)!.faehigkeiten.includes('ich_vergebe_dir')
  r.gesprochenWrap.hidden = !hasAssigned
}

function buildUnit(s: Side): CombatUnit {
  const r = sideRefs(s)
  const { kind, id } = parseUnit(r.einheit.value)
  const g = c.gelaende.get(r.gelaende.value)!
  const terrain = { avoid: g.bonus.ausweichen, def: g.bonus.def, res: g.bonus.res }
  const without = !r.gesprochenWrap.hidden && r.gesprochen.checked ? ['ich_vergebe_dir'] : []
  const opts = { terrain, waffe: r.waffe.value, ohneFaehigkeiten: without }
  let u = kind === 'figur' ? characterUnit(c, id, opts) : enemyUnit(c, id, Math.max(1, Number(r.stufe.value) || 1), opts)
  const maxHp = u.stats.hp
  const hp = r.hp.value === '' ? maxHp : Math.max(1, Math.min(maxHp, Number(r.hp.value)))
  const torpor = Number(r.erstarrung.value)
  u = {
    ...u,
    maxHp,
    stats: { ...u.stats, hp },
    predictable: r.vorhersehbar.checked,
    tags: torpor >= 1 ? [...u.tags, 'erstarrt'] : u.tags,
    bonus: { ...u.bonus, hit: (u.bonus?.hit ?? 0) + (torpor >= 1 ? -10 : 0) },
  }
  r.info.textContent = `HP ${hp}/${maxHp} · Str ${u.stats.str} · Mag ${u.stats.mag} · Spd ${u.stats.spd} · Dex ${u.stats.dex} · Def ${u.stats.def} · Res ${u.stats.res} · Lck ${u.stats.lck} · ${u.movement}`
  return u
}

// ── Kampf ────────────────────────────────────────────────────────────────────
let current: { a: CombatUnit; d: CombatUnit; distance: number; art?: ReturnType<typeof toArt> } | null = null

function update() {
  syncSide('a')
  syncSide('d')
  const a = buildUnit('a')
  const d = buildUnit('d')
  const distance = Number($<HTMLSelectElement>('distanz').value)
  const artId = $<HTMLSelectElement>('a-kunst').value
  const weaponKind = artId ? toArt(c.kampfkuenste.get(artId)!) : undefined
  // Erstarrung 3+ beim Verteidiger: kein Gegenangriff (04 §1)
  const dTorpor = Number($<HTMLSelectElement>('d-erstarrung').value)
  const aTorpor = Number($<HTMLSelectElement>('a-erstarrung').value)
  const noCounter: SkillEffect = { typ: 'regel', regel: 'kein_gegenangriff_gegner' }
  const attacker = dTorpor >= 3 ? { ...a, effects: [...(a.effects ?? []), noCounter] } : a
  const out = $<HTMLElement>('forecast')
  const btn = $<HTMLButtonElement>('angreifen')
  if (aTorpor >= 4) {
    current = null
    out.replaceChildren(el('p', { class: 'warn' }, `${a.name} ist handlungsunfähig (Erstarrung 4) und kann nicht angreifen.`))
    btn.disabled = true
    return
  }
  let fc: Forecast
  try {
    fc = forecast(attacker, d, distance, weaponKind ? { art: weaponKind } : {})
  } catch (e) {
    current = null
    out.replaceChildren(el('p', { class: 'warn' }, (e as Error).message.replace('erreicht', 'erreicht mit dieser Waffe').concat('.')))
    btn.disabled = true
    return
  }
  current = { a: attacker, d, distance, ...(weaponKind ? { art: weaponKind } : {}) }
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
    box.append(el('div', { class: 'fc-weapon' }, `${u.weapon?.name ?? '–'}${side === 'a' && fc.art ? ` · ${c.kampfkuenste.get(fc.art.id)!.name}` : ''}`))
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
  const r = resolveCombat(current.a, current.d, current.distance, seededRngFromCrypto(), current.art ? { art: current.art } : {})
  const log = $<HTMLOListElement>('log')
  const entry = el('li', { class: 'log-entry' })
  entry.append(el('div', { class: 'log-head' }, `${current.a.name} greift ${current.d.name} an${current.art ? ` (${current.art.name})` : ''}`))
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
  result.textContent = `Ergebnis: ${current.a.name} ${r.attackerHp} HP · ${current.d.name} ${r.defenderHp} HP${r.defenderHp === 0 ? ` – ${current.d.name} ist am Boden` : ''}${r.attackerHp === 0 ? ` – ${current.a.name} ist am Boden` : ''}${r.forecast.art ? ` · Haltbarkeit −${r.forecast.art.hb}` : ''}`
  entry.append(result)
  log.prepend(entry)
  // HP für den nächsten Schlagabtausch übernehmen
  $<HTMLInputElement>('a-hp').value = String(r.attackerHp || 1)
  $<HTMLInputElement>('d-hp').value = String(r.defenderHp || 1)
  update()
}

function swap() {
  for (const key of ['einheit', 'stufe', 'gelaende', 'hp', 'erstarrung'] as const) {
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
  ['wissen', 'Wissen'],
  ['weisheit', 'Weisheit'],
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
    fill(r.einheit, UNITS, false)
    fill(r.gelaende, TERRAIN, false)
    fill(
      r.erstarrung,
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
    [...c.figuren.values()].map((f) => [f.id, f.name.split(' ')[0]!]),
    false,
  )
  fill($<HTMLSelectElement>('p-wert'), STATS, false)
  fill(
    $<HTMLSelectElement>('p-schwierigkeit'),
    [
      ['leicht', 'Leicht (+30)'],
      ['normal', 'Normal (0)'],
      ['schwer', 'Schwer (−20)'],
      ['sehr_schwer', 'Sehr schwer (−40)'],
      ['heroisch', 'Heroisch (−60)'],
    ],
    false,
  )
  $<HTMLSelectElement>('p-schwierigkeit').value = 'normal'

  document.querySelectorAll('#kampf select, #kampf input').forEach((e) => e.addEventListener('change', update))
  document.querySelectorAll('#kampf input[type=number]').forEach((e) => e.addEventListener('input', update))
  $<HTMLButtonElement>('angreifen').addEventListener('click', attack)
  $<HTMLButtonElement>('tauschen').addEventListener('click', swap)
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
    $<HTMLElement>('kampf').hidden = name !== 'kampf'
    $<HTMLElement>('probe').hidden = name !== 'probe'
  }
  tabs.forEach((t) => t.addEventListener('click', () => show(t.dataset.tab!)))
  show(location.hash === '#probe' ? 'probe' : 'kampf')

  probeFill()
  update()
}

init()
