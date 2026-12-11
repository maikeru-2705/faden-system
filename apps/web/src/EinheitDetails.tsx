/**
 * Statusbildschirm einer Einheit während der Begegnung (E-116), aufgeteilt in Seiten:
 * 1 Übersicht (Statuswerte mit Gesamtwert, Kampfwerte, Ausgerüstet und Inventar, Fähigkeitslevel, Fähigkeiten, Zustand),
 * 2 Techniken und Magie (Kampftechniken, Angriffsmagie, Beistehmagie), 3 Klassenübersicht, 4 Steckbrief, 5 Wichtiges.
 * Nur ansehen, nichts ändern. ← → (oder 1–5) blättern; Esc und „R“ schließen (in Spiel.tsx).
 */
import { useState } from 'react'
import {
  attackPower,
  attackSpeed,
  avoid,
  build,
  critAvoid,
  critRate,
  healAmount,
  healingBonus,
  hitRate,
  manhattan,
  MOVEMENT_RANK_TYPES,
  protection,
  STAT_KEYS,
  type CombatBonus,
  type CombatUnit,
  type MovementType,
} from '@faden/rules'
import {
  classCap,
  enemyUnit,
  characterUnit,
  characterAbilities,
  personalLine,
  terrainAt,
  toWeapon,
  spellsOf,
  type Content,
  type CharClass,
  type Profile,
} from '@faden/content'
import {
  masteredClasses,
  isPredictable,
  inventoryOf,
  combatUnit,
  artsOf,
  movOfUnit,
  rankOf,
  weaponsOf,
  spellUses,
  STATUS_NAME,
  STATUS_TEXT,
  type UnitState,
  type GameState,
} from '@faden/game'
import { contentFor } from './inhalt.ts'
import { TORPOR_REMOVAL, TORPOR_LEVELS, explanation, torporTooltip, torporEffect, STAT_EXPLANATION } from './erklaerungen.ts'
import { artInfo, WEAPON_TYPE_NAME, STAT_LABEL } from './figuren/bogen.ts'
import { Symbol, type SymbolName } from './Symbol.tsx'
import { inFormField, useKeyLayer } from './hooks/useKeyLayer.ts'
import { characterImageKey } from '@faden/shared'

const BONUS_NAME: Record<keyof CombatBonus, string> = {
  atk: 'Angriff',
  prot: 'Schutz/Abwehr',
  hit: 'Treffer',
  avoid: 'Ausweichen',
  crit: 'Krit',
  critAvoid: 'Krit-Ausweichen',
  as: 'AT',
}
const SOURCE_NAME: Record<string, string> = {
  class: 'Klasse',
  mastery: 'Meisterung',
  weapon_rank: 'Waffenrang',
  personal: 'Persönlich',
  persoenlich_stufe: 'Persönliche Linie',
  lore: 'Lore',
  enemy: 'Gegner',
}
const LEVEL_NAME: Record<string, string> = {
  base: 'Grund',
  beginner: 'Anfänger',
  specialist: 'Spezialist',
  advanced: 'Fortgeschritten',
  master: 'Meister',
  lore: 'Lore',
}
export const MOVEMENT: Record<MovementType, { name: string; symbol: SymbolName; text: string }> = {
  infantry: { name: 'Infanterie', symbol: 'infantry', text: 'Zu Fuß: normale Geländekosten.' },
  armored: { name: 'Gepanzert', symbol: 'armored', text: 'Schwere Rüstung: langsam in schwerem Gelände; anfällig für Waffen gegen Gepanzerte.' },
  cavalry: { name: 'Beritten', symbol: 'cavalry', text: 'Zu Pferd: schnell auf Ebenen, schwer im Wald; anfällig für Waffen gegen Beritten.' },
  flier: { name: 'Flieger', symbol: 'flier', text: 'Fliegt über Gelände hinweg; Bögen treffen Flieger besonders hart.' },
  beast: { name: 'Tier', symbol: 'beast', text: 'Tiergestalt: bewegt sich wie ein Tier durchs Gelände.' },
}
const TAG_NAME: Record<string, string> = {
  armored: 'Gepanzert',
  written: 'Geschriebener',
  hollow: 'Leere',
  silence: 'Stille',
  broken: 'Gebrochen',
  song: 'Lied',
  cavalry: 'Beritten',
  flier: 'Flieger',
}
export const FAMILY_NAME: Record<string, string> = {
  human: 'Mensch',
  wishless: 'Wunschlose',
  willless: 'Willenlose',
  silent_hands: 'Stille Hände',
  written: 'Geschriebene',
  dream_eater: 'Traumfresser',
  unique: 'Einzigartig',
}
export const ROLE_NAME: Record<string, string> = { footsoldier: 'Fußvolk', standard: 'Standard', elite: 'Elite', boss: 'Boss' }
const SIDES = ['Übersicht', 'Techniken und Magie', 'Klassen', 'Steckbrief', 'Wichtiges'] as const

const vz = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`)
const bonuses = (b: Partial<CombatBonus>) =>
  (Object.entries(b) as [keyof CombatBonus, number][])
    .filter(([, v]) => v)
    .map(([k, v]) => `${BONUS_NAME[k]} ${vz(v)}`)
    .join(', ')

/** Wirkung, die gerade auf der Einheit liegt (für „Stärkungen“ und „Schwächungen“). */
interface EffectDef {
  name: string
  text: string
  good: boolean
  duration?: string
  /** Stufen mit Markierung der aktuellen (Erstarrung). */
  levels?: Array<{ text: string; active: boolean }>
  tooltip?: string
}

/** Fähigkeiten-IDs einer Einheit: Figur (persönlich, Klasse, ausgerüstet) bzw. Gegnervorlage. */
export function abilitiesOf(c: Content, e: UnitState): string[] {
  if (e.source.kind === 'character') return c.characters.has(e.source.id) ? characterAbilities(c, e.source.id, e.inventory) : []
  return c.enemies.get(e.source.template)?.abilities ?? []
}

/** Aktuelle Klasse und Stufe der Einheit. */
function classAndLevel(c: Content, e: UnitState): { classId: CharClass | undefined; level: number } {
  if (e.source.kind === 'character') {
    const f = c.characters.get(e.source.id)
    return { classId: c.classes.get(f?.path.at(-1) ?? ''), level: f?.level ?? 0 }
  }
  const q = e.source
  const g = c.enemies.get(q.template)
  const step = g ? ([...g.line].reverse().find((s) => s.fromLevel <= q.level) ?? g.line[0]!) : null
  return { classId: step ? c.classes.get(step.classId) : undefined, level: q.level }
}

/** Einheit ohne Spielzustand (ohne Gelände, Auren, Zustände) – Vergleichsbasis für die Boni. */
function reason(c: Content, e: UnitState, weapon: string): CombatUnit {
  return e.source.kind === 'character'
    ? characterUnit(c, e.source.id, { weapon: weapon, ...(e.inventory ? { inventory: e.inventory } : {}) })
    : enemyUnit(c, e.source.template, e.source.level, { weapon: weapon })
}

/** Auren anderer Einheiten auf dieser Einheit, je Quelle (vgl. `aurenWirkung`). */
function auras(c: Content, gameState: GameState, e: UnitState): EffectDef[] {
  const tags = combatUnit(c, gameState, e.id).tags
  const out: EffectDef[] = []
  for (const q of Object.values(gameState.units)) {
    if (!q.active || q.downed) continue
    const d = manhattan(q, e)
    for (const fid of abilitiesOf(c, q)) {
      const fx = c.abilities.get(fid)
      for (const a of fx?.effects ?? []) {
        if (a.type !== 'aura' || d > a.radius) continue
        if (q.id === e.id && !a.self) continue
        const fits = a.target === 'allies' ? q.side === e.side : q.side !== e.side
        if (!fits || (a.targetTags && !a.targetTags.some((t) => tags.includes(t)))) continue
        const parts = [
          bonuses(a.bonus),
          a.mov ? `Mov ${vz(a.mov)}` : '',
          a.protection?.minus ? `Zustandschancen gegen sie −${a.protection.minus}` : '',
          a.protection?.immune?.length ? `geschützt vor: ${a.protection.immune.map((z) => STATUS_NAME[z as keyof typeof STATUS_NAME] ?? z).join(', ')}` : '',
        ].filter(Boolean)
        out.push({ name: `${fx!.name} (${q.id === e.id ? 'selbst' : q.name})`, text: parts.join(' · ') || fx!.description, good: a.target === 'allies' })
      }
    }
  }
  return out
}

function effectList(c: Content, gameState: GameState, e: UnitState): EffectDef[] {
  const out: EffectDef[] = []
  for (const z of e.statuses ?? []) {
    out.push({
      name: STATUS_NAME[z.kind],
      text: STATUS_TEXT[z.kind],
      good: z.kind === 'empowered',
      duration: z.until ? `bis Ende Runde ${z.until.round}, ${z.until.phase === 'player' ? 'Spielerphase' : 'Gegnerphase'}` : 'bis aufgehoben',
      ...(z.source ? { name: `${STATUS_NAME[z.kind]} (durch ${z.source})` } : {}),
    })
  }
  if (e.torpor > 0)
    out.push({
      name: `Erstarrung ${e.torpor} von 4`,
      text: `Wirkt jetzt: ${torporEffect(e.torpor)}. ${TORPOR_REMOVAL}`,
      good: false,
      levels: TORPOR_LEVELS.map((s) => ({ text: `Stufe ${s.level}: ${s.text}`, active: s.level <= e.torpor })),
      tooltip: torporTooltip(e.torpor),
    })
  if (e.downed) out.push({ name: 'Am Boden', text: 'Kann nicht handeln, bis jemand hilft.', good: false })
  if (isPredictable(e))
    out.push({
      name: 'Vorhersehbar',
      text: 'Zweimal hintereinander dasselbe genutzt: „Das Drehbuch kennt dich“ wirkt gegen sie (Treffer +30, Krit +10).',
      good: false,
    })
  if (e.carries) out.push({ name: 'Trägt jemanden', text: `Spd und Dex halbiert (trägt ${gameState.units[e.carries]?.name ?? '…'}).`, good: false })
  if (gameState.clouds?.some((w) => w.tiles.includes(`${e.x},${e.y}`)))
    out.push({ name: 'In einer Kristallwolke', text: 'Treffer −10; zu Beginn der Phase droht Erstarrung.', good: false })
  const map = gameState.map ? c.maps.get(gameState.map) : undefined
  const g = map ? terrainAt(c, map, e.x, e.y) : undefined
  if (g && (g.bonus.avoid || g.bonus.def || g.bonus.res))
    out.push({
      name: `Gelände: ${g.name}`,
      text: [g.bonus.avoid && `Ausweichen ${vz(g.bonus.avoid)}`, g.bonus.def && `Def ${vz(g.bonus.def)}`, g.bonus.res && `Res ${vz(g.bonus.res)}`]
        .filter(Boolean)
        .join(', '),
      good: g.bonus.avoid + g.bonus.def + g.bonus.res >= 0,
    })
  return [...out, ...auras(c, gameState, e)]
}

interface Props {
  state: GameState
  e: UnitState
  images: Record<string, number>
  close: () => void
}

export function UnitDetails({ state: gameState, e, images: images, close: close }: Props) {
  const [side, setSide] = useState(0)
  // Side panel: uses arrows and 1–5, everything else (Esc, R) goes on to the game screen
  useKeyLayer(
    (ev) => {
      if (inFormField(ev)) return false
      if (ev.key === 'ArrowRight') setSide((s) => (s + 1) % SIDES.length)
      else if (ev.key === 'ArrowLeft') setSide((s) => (s + SIDES.length - 1) % SIDES.length)
      else if (/^[1-5]$/.test(ev.key)) setSide(Number(ev.key) - 1)
      else return false
      return true
    },
    { level: 'panel' },
  )

  const c = contentFor(gameState)
  const now = combatUnit(c, gameState, e.id)
  const base = reason(c, e, e.weapon)
  const { classId: classId, level: level } = classAndLevel(c, e)
  const fid = e.source.kind === 'character' ? e.source.id : null
  const image = fid ? images[characterImageKey(fid)] : undefined
  const movement = MOVEMENT[now.movement]
  const armored = now.movement === 'armored' || now.tags.includes('armored')
  const enemy = e.source.kind === 'enemy' ? c.enemies.get(e.source.template) : undefined
  // Art der Einheit (Tags), ohne Doppel zu Bewegung, Rüstung und Familie
  const family = enemy ? FAMILY_NAME[enemy.family]!.slice(0, 6) : ''
  const kinds = [...new Set(now.tags.filter((t) => TAG_NAME[t] && t !== 'armored' && t !== now.movement && (!family || !TAG_NAME[t]!.startsWith(family))))]

  return (
    <div className="details-hintergrund" onMouseDown={(ev) => ev.target === ev.currentTarget && close()}>
      <div className="details" role="dialog" aria-modal="true" aria-label={`Status von ${e.name}`}>
        <header className="details-kopf">
          <div className="details-bild-spalte">
            <div className={`details-bild ${e.side}`}>
              {image ? <img src={`/api/images/${characterImageKey(fid!)}?v=${image}`} alt="" /> : <span>{e.abbreviation || e.name[0]}</span>}
            </div>
            <ul className="details-marken" aria-label="Einheitentyp">
              <li title={`${movement.name}: ${movement.text}`}>
                <Symbol name={movement.symbol} size={16} /> {movement.name}
              </li>
              <li
                className={armored ? '' : 'leise'}
                title={armored ? 'Gepanzert: hoher Schutz, aber anfällig für Panzerbrecher und Hammer.' : 'Keine schwere Rüstung.'}
              >
                <Symbol name={armored ? 'armored' : 'unarmored'} size={16} /> {armored ? 'Rüstung' : 'Ohne Rüstung'}
              </li>
              {enemy && (
                <li title={`Familie: ${FAMILY_NAME[enemy.family]}`}>
                  <Symbol name="person" size={16} /> {FAMILY_NAME[enemy.family]}
                </li>
              )}
              {kinds.map((t) => (
                <li key={t}>
                  <Symbol name="star" size={16} /> {TAG_NAME[t]}
                </li>
              ))}
            </ul>
          </div>
          <div className="wachsen">
            <h2 className={`einheit-name ${e.side}`}>{e.name}</h2>
            <p className="hinweis">
              {classId?.name ?? '–'} · Stufe {level} · {e.side === 'player' ? 'Verbündet' : `Gegner${enemy ? ` (${ROLE_NAME[enemy.role]})` : ''}`}
              {e.hasActed ? ' · hat gehandelt' : ''}
            </p>
            <div className="details-hp" role="meter" aria-label="HP" aria-valuemin={0} aria-valuemax={e.maxHp} aria-valuenow={e.hp}>
              <span>
                HP <strong>{e.hp}</strong>/{e.maxHp}
              </span>
              <span className="ep-balken">
                <div style={{ width: `${Math.max(0, Math.min(100, (e.hp / e.maxHp) * 100))}%` }} />
              </span>
            </div>
            <nav className="details-seiten" role="tablist" aria-label="Seiten">
              {SIDES.map((s, i) => (
                <button
                  key={s}
                  role="tab"
                  aria-selected={i === side}
                  className={i === side ? 'gewaehlt' : 'leise'}
                  onClick={() => setSide(i)}
                  title={`Seite ${i + 1} (Taste ${i + 1}, ← →)`}
                >
                  <span className="seiten-nr">{i + 1}</span> {s}
                </button>
              ))}
            </nav>
          </div>
          <button className="symbol leise" aria-label="Schließen" title="Schließen (Esc)" onClick={close}>
            <Symbol name="close" />
          </button>
        </header>

        {side === 0 && <Overview c={c} state={gameState} e={e} now={now} base={base} classId={classId} />}
        {side === 1 && <TechniqueAndMagic c={c} e={e} now={now} />}
        {side === 2 && <Classes c={c} state={gameState} e={e} classId={classId} />}
        {side === 3 && <ProfilePage c={c} state={gameState} e={e} />}
        {side === 4 && <Essentials c={c} e={e} />}
        <p className="hinweis klein details-fuss">
          Seite {side + 1} von {SIDES.length} · ← → oder 1–5 zum Blättern · Esc schließt
        </p>
      </div>
    </div>
  )
}

// ── Seite 1: Übersicht ───────────────────────────────────────────────────────

function Overview({
  c,
  state: gameState,
  e,
  now: now,
  base: base,
  classId: classId,
}: {
  c: Content
  state: GameState
  e: UnitState
  now: CombatUnit
  base: CombatUnit
  classId: CharClass | undefined
}) {
  const mov = movOfUnit(c, e, gameState)
  const movBase = movOfUnit(c, e)
  const weapon = c.weapons.get(e.weapon)
  const combat: Array<[string, number, number]> = [
    ['Angriff', attackPower(now), attackPower(base)],
    ['AT', attackSpeed(now), attackSpeed(base)],
    ['Treffer', hitRate(now), hitRate(base)],
    ['Ausweichen', avoid(now), avoid(base)],
    ['Krit', critRate(now), critRate(base)],
    ['Krit-Ausw.', critAvoid(now), critAvoid(base)],
    ['Schutz', protection(now, 'physical'), protection(base, 'physical')],
    ['Abwehr', protection(now, 'magical'), protection(base, 'magical')],
    ['Bld', build(now), build(base)],
    ['Mov', mov, movBase],
  ]
  const stats = STAT_KEYS.map((s) => ({
    s,
    value: s === 'hp' ? e.maxHp : now.stats[s],
    reason: s === 'hp' ? e.maxHp : base.stats[s],
    limit: classId ? classCap(classId, s) : 0,
  }))
  const total = stats.reduce((n, w) => n + w.reason, 0)
  const list = effectList(c, gameState, e)
  const good = list.filter((w) => w.good)
  const bad = list.filter((w) => !w.good)
  const fx = abilitiesOf(c, e).flatMap((id) => {
    const x = c.abilities.get(id)
    if (!x) return []
    const n = e.uses?.[id]
    const use = x.use?.perEncounter
      ? `${Math.max(0, x.use.perEncounter - (n?.count ?? 0))}/${x.use.perEncounter} übrig`
      : x.use?.cooldown && n
        ? `zuletzt Runde ${n.round}`
        : null
    return [{ id, name: x.name, source: x.level ? 'persoenlich_stufe' : x.source, text: x.description, use: use }]
  })
  const personal = fx.filter((x) => x.source === 'personal')
  const rest = fx.filter((x) => x.source !== 'personal')
  // Persönliche Linie (E-123): die Stufenfähigkeiten mit ihrer Stufe, gelernt und ausgerüstet
  const { level: ownLevel } = classAndLevel(c, e)
  const line = personal[0] ? personalLine(c, personal[0].id).slice(1) : []
  const inventory = inventoryOf(c, e).map((id, i) => {
    const w = c.weapons.get(id)
    const g = c.items.get(id)
    const info = w ? weaponRow(c, e, id) : g ? `${e.charges?.[id] ?? g.charges}/${g.charges} Ladungen · ${g.description}` : ''
    return { key: `${id}${i}`, name: w?.name ?? g?.name ?? id, info, active: id === e.weapon, talisman: g?.kind === 'talisman' }
  })
  const ranks = ranksOfUnit(c, e, classId)
  const movementRanks = movementRanksOfUnit(gameState, e)

  return (
    <div className="details-raster">
      <section>
        <h3>Statuswerte</h3>
        <ul className="statusbalken">
          {stats.map((w) => {
            const d = w.value - w.reason
            return (
              <li key={w.s} className={w.limit && w.reason >= w.limit ? 'am-limit' : ''}>
                <span className="erklaert" title={STAT_EXPLANATION[w.s]}>
                  {STAT_LABEL[w.s]}
                </span>
                <strong>
                  {w.value}
                  {d !== 0 && <span className={`delta ${d > 0 ? 'plus' : 'minus'}`}>{vz(d)}</span>}
                </strong>
                <span className="balken" title={w.limit ? `Grenze der Klasse: ${w.limit}` : ''}>
                  <span style={{ width: `${w.limit ? Math.min(100, (w.reason / w.limit) * 100) : 0}%` }} />
                </span>
              </li>
            )
          })}
        </ul>
        <p className="gesamtwert erklaert" title="Summe aller Grundwerte (HP bis Cha) ohne Boni.">
          Macht (Gesamt) <strong>{total}</strong>
        </p>
      </section>

      <section>
        <h3>Kampfwerte</h3>
        <dl className="details-werte">
          {combat.map(([k, v, b]) => (
            <div key={k}>
              <dt className="erklaert" title={explanation(k)}>
                {k}
              </dt>
              <dd>
                {v}
                {v !== b && <span className={`delta ${v > b ? 'plus' : 'minus'}`}>{vz(v - b)}</span>}
              </dd>
            </div>
          ))}
        </dl>
        <h3>Ausgerüstet</h3>
        {weapon ? (
          <div className="ausgeruestet-karte">
            <Symbol name={weapon.spell ? 'spell' : 'attack'} />
            <div>
              <strong>{weapon.name}</strong>
              <span className="hinweis">{weaponRow(c, e, weapon.id)}</span>
            </div>
          </div>
        ) : (
          <p className="hinweis">Nichts.</p>
        )}
        <h3>Inventar</h3>
        <ul className="details-liste">
          {inventory.map((x) => (
            <li key={x.key} className={x.active ? 'aktiv' : ''}>
              <strong>{x.name}</strong>
              {x.active && <span className="abzeichen">ausgerüstet</span>}
              {x.talisman && <span className="abzeichen">getragen</span>}
              <span className="hinweis">{x.info}</span>
            </li>
          ))}
          {inventory.length === 0 && <li className="hinweis">Leer.</li>}
        </ul>
      </section>

      <section>
        <h3>Fähigkeitslevel</h3>
        {ranks.length ? (
          <ul className="rang-raster">
            {ranks.map((r) => (
              <li key={r.kind}>
                <span>{WEAPON_TYPE_NAME[r.kind]}</span>
                <strong className={`rang rang-${r.rank}`}>{r.rank}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hinweis">Keine Ränge (Gegner führen ihre Waffen ohne Rang).</p>
        )}
        {movementRanks.length > 0 && (
          <>
            <h3>Bewegungsränge</h3>
            <ul className="rang-raster">
              {movementRanks.map((r) => (
                <li key={r.kind}>
                  <span>{r.name}</span>
                  <strong className={`rang rang-${r.rank}`}>{r.rank}</strong>
                </li>
              ))}
            </ul>
          </>
        )}
        {e.barrier && (
          <>
            <h3>Kreise aus Gold</h3>
            <p className="hinweis">
              {e.barrier.circles} Kreise übrig
              {e.barrier.sealed ? ' · versiegelt: Treffer bewirken nichts' : ` · äußerer Kreis ${e.barrier.points}/${e.barrier.max} Punkte`}. Verliert nie HP.
            </p>
          </>
        )}
        <h3>Individuelle Fähigkeit</h3>
        {personal.length ? <ul className="details-liste">{personal.map((x) => abilityRow(x))}</ul> : <p className="hinweis">Keine.</p>}
        {line.length > 0 && (
          <ul className="linie-liste">
            {line.map((l) => {
              const x = c.abilities.get(l.id)!
              const learned = ownLevel >= (l.startAt ?? 0)
              const an = fx.some((y) => y.id === l.id)
              return (
                <li key={l.id} className={learned ? 'gelernt' : 'gesperrt'} title={x.description}>
                  <span className="abzeichen">Stufe {l.startAt}</span> <strong>{x.name}</strong>
                  {an ? <span className="abzeichen gut">ausgerüstet</span> : learned ? null : <span className="hinweis klein"> noch nicht gelernt</span>}
                  <span className="hinweis">{x.description}</span>
                </li>
              )
            })}
          </ul>
        )}
        <h3>Ausgerüstete Fähigkeiten</h3>
        {rest.length ? <ul className="details-liste">{rest.map((x) => abilityRow(x))}</ul> : <p className="hinweis">Keine.</p>}
      </section>

      <section className="details-zustand">
        <div>
          <h3>Stärkungen</h3>
          {good.length === 0 ? <p className="hinweis">Keine.</p> : <ul className="details-liste">{good.map((w) => effectRow(w))}</ul>}
        </div>
        <div>
          <h3>Schwächungen</h3>
          {bad.length === 0 ? <p className="hinweis">Keine.</p> : <ul className="details-liste">{bad.map((w) => effectRow(w))}</ul>}
        </div>
        <p className="hinweis klein">Farbige Zahlen: was gerade dazukommt oder fehlt (Gelände, Auren, Zustände).</p>
      </section>
    </div>
  )
}

function abilityRow(x: { id: string; name: string; source: string; text: string; use: string | null }) {
  return (
    <li key={x.id}>
      <strong>{x.name}</strong> <span className="abzeichen">{SOURCE_NAME[x.source] ?? x.source}</span>
      {x.use && <span className="abzeichen">{x.use}</span>}
      <span className="hinweis">{x.text}</span>
    </li>
  )
}

/** Werte einer Waffe in einer Zeile; Zauber mit Nutzungen, Waffen mit Haltbarkeit. */
function weaponRow(c: Content, e: UnitState, id: string): string {
  const w = c.weapons.get(id)
  if (!w) return ''
  const n = spellUses(c, e, id)
  const hb = n ? `Nutzungen ${n.rest}/${n.max}` : w.uses > 0 && !w.spell ? `Hb ${e.durability[id] ?? w.uses}/${w.uses}` : ''
  const stats = w.kind === 'staff' ? [`Heilt ${w.mt} + Mag ÷ 3`] : [`Mt ${w.mt}`, `Tr ${w.hit}`, `Kr ${w.crit}`, `Gw ${w.wt}`]
  return [`${WEAPON_TYPE_NAME[w.kind]} ${w.rank}`, ...stats, `Rw ${w.range[0] === w.range[1] ? w.range[0] : w.range.join('–')}`, hb].filter(Boolean).join(' · ')
}

/** Waffenränge: Figuren aus den Daten (E nur in Waffenarten der Klasse), Gegner keine. */
function ranksOfUnit(c: Content, e: UnitState, classId: CharClass | undefined) {
  if (e.source.kind !== 'character') return []
  const f = c.characters.get(e.source.id)
  if (!f) return []
  const classKinds = new Set<string>([...(classId?.weapons.main ?? []), ...(classId?.weapons.beside ?? [])])
  return (Object.entries(f.ranks) as Array<[keyof typeof WEAPON_TYPE_NAME, string]>)
    .filter(([kind, rankValue]) => rankValue !== 'E' || classKinds.has(kind))
    .map(([kind, rankValue]) => ({ kind: kind, rank: rankValue }))
}

function movementRanksOfUnit(gameState: GameState, e: UnitState) {
  if (e.source.kind !== 'character') return []
  const f = gameState.characters[e.source.id]
  if (!f) return []
  const name: Record<(typeof MOVEMENT_RANK_TYPES)[number], string> = {
    infantry: 'Infanterie',
    armored: 'Schwere Rüstung',
    cavalry: 'Reiten',
    flier: 'Fliegen',
  }
  return MOVEMENT_RANK_TYPES.map((kind) => ({ kind: kind, name: name[kind], rank: rankOf(f.rankExp[kind] ?? 0) }))
}

// ── Seite 2: Kampftechniken, Angriffsmagie, Beistehmagie ─────────────────────

function TechniqueAndMagic({ c, e, now: now }: { c: Content; e: UnitState; now: CombatUnit }) {
  const weapon = c.weapons.get(e.weapon)
  const arts = artsOf(c, e).flatMap((id) => {
    const k = c.combatArts.get(id)
    return k ? [{ id, name: k.name, kind: k.kind, rank: k.rank, text: artInfo(c, id), fits: k.kind === weapon?.kind }] : []
  })
  // Zauber: Figuren lernen sie über den Rang (auch aufgebrauchte zeigen), Gegner führen sie über ihre Linie
  const f = e.source.kind === 'character' ? c.characters.get(e.source.id) : undefined
  const spell = f
    ? spellsOf(c, f)
    : weaponsOf(c, e).filter((id) => ['wish_magic', 'will_magic'].includes(c.weapons.get(id)?.kind ?? '') || c.weapons.get(id)?.spell)
  const attack = spell.filter((id) => c.weapons.get(id)?.kind !== 'staff')
  const support = spell.filter((id) => c.weapons.get(id)?.kind === 'staff')
  const spellCard = (id: string) => {
    const w = c.weapons.get(id)!
    const n = spellUses(c, e, id)
    const empty = n ? n.rest <= 0 : false
    const heal = w.kind === 'staff' ? healAmount(now, toWeapon(w)) + healingBonus(now.effects ?? []) : null
    return (
      <li key={id} className={`${id === e.weapon ? 'aktiv' : ''} ${empty ? 'aus' : ''}`}>
        <Symbol name={w.kind === 'staff' ? 'heal' : 'spell'} size={16} />
        <strong>{w.name}</strong>
        <span className="abzeichen">{`${WEAPON_TYPE_NAME[w.kind]} ${w.rank}`}</span>
        {n && <span className={`abzeichen ${empty ? 'enemy' : ''}`} title="Nutzungen in dieser Begegnung">{`${n.rest}/${n.max}`}</span>}
        {id === e.weapon && <span className="abzeichen">ausgerüstet</span>}
        <span className="hinweis">
          {heal !== null ? `Heilt ${heal} HP · Rw ${w.range[0] === w.range[1] ? w.range[0] : w.range.join('–')}` : weaponRow(c, e, id)}
          {w.effectiveAgainst.length ? ` · effektiv gegen ${w.effectiveAgainst.join(', ')}` : ''}
          {w.description ? ` · ${w.description}` : ''}
        </span>
      </li>
    )
  }
  return (
    <div className="details-raster">
      <section>
        <h3>
          <Symbol name="attack" size={14} /> Kampftechniken
        </h3>
        {arts.length === 0 ? (
          <p className="hinweis">Keine.</p>
        ) : (
          <ul className="details-liste">
            {arts.map((k) => (
              <li key={k.id} className={k.fits ? '' : 'aus'}>
                <strong>{k.name}</strong> <span className="abzeichen">{`${WEAPON_TYPE_NAME[k.kind]} ${k.rank}`}</span>
                {!k.fits && <span className="abzeichen">braucht {WEAPON_TYPE_NAME[k.kind]}</span>}
                <span className="hinweis">{k.text}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="hinweis klein">Der Bonus einer Technik gilt für den ersten Schlag und kostet Haltbarkeit der Waffe.</p>
      </section>
      <section>
        <h3>
          <Symbol name="spell" size={14} /> Angriffsmagie
        </h3>
        {attack.length ? <ul className="details-liste">{attack.map(spellCard)}</ul> : <p className="hinweis">Keine.</p>}
      </section>
      <section>
        <h3>
          <Symbol name="heal" size={14} /> Beistehmagie
        </h3>
        {support.length ? <ul className="details-liste">{support.map(spellCard)}</ul> : <p className="hinweis">Keine.</p>}
        <p className="hinweis klein">Zauber lernt man über den Rang. Jeder Einsatz kostet eine Nutzung; nach dem Kampf sind alle wieder voll.</p>
      </section>
    </div>
  )
}

// ── Seite 3: Klassenübersicht ────────────────────────────────────────────────

function Classes({ c, state: gameState, e, classId: classId }: { c: Content; state: GameState; e: UnitState; classId: CharClass | undefined }) {
  let lines: Array<{ k: CharClass; status: string }> = []
  if (e.source.kind === 'character') {
    const id = e.source.id
    const pc = gameState.characters[id]
    if (pc) {
      const mastered = new Set(masteredClasses(c, pc))
      const ids = [...new Set([...Object.keys(pc.classExp).filter((k) => (pc.classExp[k] ?? 0) > 0), pc.classId])]
      lines = ids.flatMap((kid) => {
        const k = c.classes.get(kid)
        const ep = `${pc.classExp[kid] ?? 0} Klassen-EP`
        return k
          ? [{ k, status: kid === pc.classId ? (mastered.has(kid) ? 'aktiv · gemeistert' : `aktiv · ${ep}`) : mastered.has(kid) ? 'gemeistert' : ep }]
          : []
      })
    } else {
      const f = c.characters.get(id)
      lines = (f?.path ?? []).flatMap((kid, i, all) => {
        const k = c.classes.get(kid)
        return k ? [{ k, status: i === all.length - 1 ? 'aktiv' : 'gemeistert' }] : []
      })
    }
  } else {
    const q = e.source
    const g = c.enemies.get(q.template)
    lines = (g?.line ?? []).flatMap((l) => {
      const k = c.classes.get(l.classId)
      return k ? [{ k, status: k.id === classId?.id ? 'aktiv' : l.fromLevel > q.level ? `ab Stufe ${l.fromLevel}` : 'früher' }] : []
    })
  }
  return (
    <section className="details-klassen">
      <h3>Klassenübersicht</h3>
      <div className="tabelle-rahmen">
        <table className="klassen-tabelle">
          <thead>
            <tr>
              <th>Klasse</th>
              <th>Stufe</th>
              <th>Waffen</th>
              <th>Bewegung</th>
              <th>Klassenfähigkeit</th>
              <th>Meisterung</th>
              <th>Stand</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(({ k, status }) => (
              <tr key={k.id} className={status.startsWith('aktiv') ? 'aktiv' : status === 'gemeistert' ? 'gemeistert' : ''}>
                <th>{k.name}</th>
                <td>{LEVEL_NAME[k.level] ?? k.level}</td>
                <td>{[...k.weapons.main, ...k.weapons.beside].map((a) => WEAPON_TYPE_NAME[a]).join(', ')}</td>
                <td>
                  <span className="mit-symbol">
                    <Symbol name={MOVEMENT[k.movementType].symbol} size={14} /> {MOVEMENT[k.movementType].name} · Mov {k.mov}
                  </span>
                </td>
                <td title={c.abilities.get(k.ability ?? '')?.description}>{c.abilities.get(k.ability ?? '')?.name ?? '–'}</td>
                <td title={c.abilities.get(k.mastery ?? '')?.description}>{c.abilities.get(k.mastery ?? '')?.name ?? '–'}</td>
                <td>
                  <span className="mit-symbol">
                    {status.includes('gemeistert') && <Symbol name="check" size={14} />} {status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {classId && <p className="hinweis">{classId.description}</p>}
    </section>
  )
}

// ── Seite 4: Steckbrief ──────────────────────────────────────────────────────

function ProfilePage({ c, state: gameState, e }: { c: Content; state: GameState; e: UnitState }) {
  const empty = '—'
  if (e.source.kind === 'enemy') {
    const g = c.enemies.get(e.source.template)
    if (!g) return <p className="hinweis">Keine Angaben.</p>
    return (
      <section className="steckbrief">
        <dl className="steckbrief-daten">
          <div>
            <dt>Familie</dt>
            <dd>{FAMILY_NAME[g.family]}</dd>
          </div>
          <div>
            <dt>Rolle</dt>
            <dd>{ROLE_NAME[g.role]}</dd>
          </div>
          {g.actionsPerPhase > 1 && (
            <div>
              <dt>Aktionen</dt>
              <dd>{g.actionsPerPhase} pro Gegnerphase</dd>
            </div>
          )}
        </dl>
        <p>{g.description}</p>
      </section>
    )
  }
  const f = c.characters.get(e.source.id)
  const pc = gameState.characters[e.source.id]
  const s: Partial<Profile> = f?.profile ?? {}
  const data: Array<[string, string | undefined]> = [
    ['Titel', f?.title || undefined],
    ['Alter', s.age],
    ['Geburtstag', s.birthday],
    ['Größe', s.size],
    ['Herkunft', s.origin ?? pc?.creation.origin],
    ['Familie', s.family],
    ['Tiergestalt', f?.beastForm],
  ]
  const list = (trackTitle: string, xs: readonly string[] | undefined) => (
    <div>
      <h3>{trackTitle}</h3>
      {xs?.length ? (
        <ul className="schlagworte">
          {xs.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      ) : (
        <p className="hinweis">{empty}</p>
      )}
    </div>
  )
  return (
    <section className="steckbrief">
      {s.quote && <blockquote className="steckbrief-zitat">„{s.quote}“</blockquote>}
      <div className="steckbrief-raster">
        <div>
          <h3>Grunddaten</h3>
          <dl className="steckbrief-daten">
            {data.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd className={v ? '' : 'hinweis'}>{v || empty}</dd>
              </div>
            ))}
          </dl>
          {f?.description && <p className="hinweis">{f.description}</p>}
        </div>
        <div>
          <h3>Geschichte</h3>
          {s.story?.length ? (
            <ol className="zeitleiste">
              {s.story.map((g, i) => (
                <li key={i}>
                  <span className="wann">{g.when}</span>
                  <span>{g.text}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="hinweis">{empty}</p>
          )}
        </div>
        <div className="steckbrief-vorlieben">
          {list('Mag', s.mag)}
          {list('Mag nicht', s.notMag)}
          {list('Interessen', s.interests)}
        </div>
      </div>
    </section>
  )
}

// ── Seite 5: Wichtige Gegenstände ────────────────────────────────────────────

function Essentials({ c, e }: { c: Content; e: UnitState }) {
  const f = e.source.kind === 'character' ? c.characters.get(e.source.id) : undefined
  const inGame = inventoryOf(c, e).flatMap((id) => {
    const g = c.items.get(id)
    return g && (g.kind === 'talisman' || g.kind === 'key_item') ? [{ name: g.name, text: g.description, game: true }] : []
  })
  const story = (f?.profile?.important ?? []).filter((w) => !inGame.some((t) => t.name === w.name)).map((w) => ({ ...w, game: false }))
  const all = [...inGame, ...story]
  return (
    <section className="wichtiges">
      <h3>Wichtige Gegenstände</h3>
      {all.length ? (
        <ul className="wichtig-gitter">
          {all.map((w) => (
            <li key={w.name}>
              <Symbol name={w.game ? 'star' : 'book'} />
              <div>
                <strong>{w.name}</strong>
                {w.game && <span className="abzeichen">wirkt im Spiel</span>}
                {w.text && <p className="hinweis">{w.text}</p>}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hinweis">Keine.</p>
      )}
    </section>
  )
}

function effectRow(w: EffectDef) {
  return (
    <li key={w.name + w.text} title={w.tooltip}>
      <strong className={w.good ? 'gut' : 'schlecht'}>{w.name}</strong>
      {w.duration && <span className="abzeichen">{w.duration}</span>}
      <span className="hinweis">{w.text}</span>
      {w.levels && (
        <ol className="stufen-liste">
          {w.levels.map((s) => (
            <li key={s.text} className={s.active ? 'aktiv' : ''}>
              {s.text}
            </li>
          ))}
        </ol>
      )}
    </li>
  )
}
