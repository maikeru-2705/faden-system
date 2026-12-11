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
  klasse: 'Klasse',
  meisterung: 'Meisterung',
  waffenrang: 'Waffenrang',
  persoenlich: 'Persönlich',
  persoenlich_stufe: 'Persönliche Linie',
  lore: 'Lore',
  gegner: 'Gegner',
}
const LEVEL_NAME: Record<string, string> = {
  grund: 'Grund',
  anfaenger: 'Anfänger',
  spezialist: 'Spezialist',
  fortgeschritten: 'Fortgeschritten',
  meister: 'Meister',
  lore: 'Lore',
}
export const MOVEMENT: Record<MovementType, { name: string; symbol: SymbolName; text: string }> = {
  infanterie: { name: 'Infanterie', symbol: 'infanterie', text: 'Zu Fuß: normale Geländekosten.' },
  gepanzert: { name: 'Gepanzert', symbol: 'gepanzert', text: 'Schwere Rüstung: langsam in schwerem Gelände; anfällig für Waffen gegen Gepanzerte.' },
  beritten: { name: 'Beritten', symbol: 'beritten', text: 'Zu Pferd: schnell auf Ebenen, schwer im Wald; anfällig für Waffen gegen Beritten.' },
  flieger: { name: 'Flieger', symbol: 'flieger', text: 'Fliegt über Gelände hinweg; Bögen treffen Flieger besonders hart.' },
  tier: { name: 'Tier', symbol: 'tier', text: 'Tiergestalt: bewegt sich wie ein Tier durchs Gelände.' },
}
const TAG_NAME: Record<string, string> = {
  gepanzert: 'Gepanzert',
  geschrieben: 'Geschriebener',
  leer: 'Leere',
  stille: 'Stille',
  gebrochen: 'Gebrochen',
  lied: 'Lied',
  beritten: 'Beritten',
  flieger: 'Flieger',
}
export const FAMILY_NAME: Record<string, string> = {
  mensch: 'Mensch',
  wunschlose: 'Wunschlose',
  willenlose: 'Willenlose',
  stille_haende: 'Stille Hände',
  geschriebene: 'Geschriebene',
  traumfresser: 'Traumfresser',
  einzigartig: 'Einzigartig',
}
export const ROLE_NAME: Record<string, string> = { fussvolk: 'Fußvolk', standard: 'Standard', elite: 'Elite', boss: 'Boss' }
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
  gut: boolean
  dauer?: string
  /** Stufen mit Markierung der aktuellen (Erstarrung). */
  stufen?: Array<{ text: string; aktiv: boolean }>
  tooltip?: string
}

/** Fähigkeiten-IDs einer Einheit: Figur (persönlich, Klasse, ausgerüstet) bzw. Gegnervorlage. */
export function abilitiesOf(c: Content, e: UnitState): string[] {
  if (e.quelle.kind === 'figur') return c.figuren.has(e.quelle.id) ? characterAbilities(c, e.quelle.id, e.inventar) : []
  return c.gegner.get(e.quelle.vorlage)?.faehigkeiten ?? []
}

/** Aktuelle Klasse und Stufe der Einheit. */
function classAndLevel(c: Content, e: UnitState): { klasse: CharClass | undefined; stufe: number } {
  if (e.quelle.kind === 'figur') {
    const f = c.figuren.get(e.quelle.id)
    return { klasse: c.klassen.get(f?.pfad.at(-1) ?? ''), stufe: f?.stufe ?? 0 }
  }
  const q = e.quelle
  const g = c.gegner.get(q.vorlage)
  const step = g ? ([...g.linie].reverse().find((s) => s.abStufe <= q.stufe) ?? g.linie[0]!) : null
  return { klasse: step ? c.klassen.get(step.klasse) : undefined, stufe: q.stufe }
}

/** Einheit ohne Spielzustand (ohne Gelände, Auren, Zustände) – Vergleichsbasis für die Boni. */
function reason(c: Content, e: UnitState, weapon: string): CombatUnit {
  return e.quelle.kind === 'figur'
    ? characterUnit(c, e.quelle.id, { waffe: weapon, ...(e.inventar ? { inventar: e.inventar } : {}) })
    : enemyUnit(c, e.quelle.vorlage, e.quelle.stufe, { waffe: weapon })
}

/** Auren anderer Einheiten auf dieser Einheit, je Quelle (vgl. `aurenWirkung`). */
function auras(c: Content, gameState: GameState, e: UnitState): EffectDef[] {
  const tags = combatUnit(c, gameState, e.id).tags
  const out: EffectDef[] = []
  for (const q of Object.values(gameState.einheiten)) {
    if (!q.aktiv || q.amBoden) continue
    const d = manhattan(q, e)
    for (const fid of abilitiesOf(c, q)) {
      const fx = c.faehigkeiten.get(fid)
      for (const a of fx?.effekte ?? []) {
        if (a.typ !== 'aura' || d > a.radius) continue
        if (q.id === e.id && !a.selbst) continue
        const fits = a.ziel === 'verbuendete' ? q.seite === e.seite : q.seite !== e.seite
        if (!fits || (a.zielTags && !a.zielTags.some((t) => tags.includes(t)))) continue
        const parts = [
          bonuses(a.bonus),
          a.mov ? `Mov ${vz(a.mov)}` : '',
          a.schutz?.minus ? `Zustandschancen gegen sie −${a.schutz.minus}` : '',
          a.schutz?.immun?.length ? `geschützt vor: ${a.schutz.immun.map((z) => STATUS_NAME[z as keyof typeof STATUS_NAME] ?? z).join(', ')}` : '',
        ].filter(Boolean)
        out.push({ name: `${fx!.name} (${q.id === e.id ? 'selbst' : q.name})`, text: parts.join(' · ') || fx!.beschreibung, gut: a.ziel === 'verbuendete' })
      }
    }
  }
  return out
}

function effectList(c: Content, gameState: GameState, e: UnitState): EffectDef[] {
  const out: EffectDef[] = []
  for (const z of e.zustaende ?? []) {
    out.push({
      name: STATUS_NAME[z.art],
      text: STATUS_TEXT[z.art],
      gut: z.art === 'gestaerkt',
      dauer: z.bis ? `bis Ende Runde ${z.bis.runde}, ${z.bis.phase === 'spieler' ? 'Spielerphase' : 'Gegnerphase'}` : 'bis aufgehoben',
      ...(z.quelle ? { name: `${STATUS_NAME[z.art]} (durch ${z.quelle})` } : {}),
    })
  }
  if (e.erstarrung > 0)
    out.push({
      name: `Erstarrung ${e.erstarrung} von 4`,
      text: `Wirkt jetzt: ${torporEffect(e.erstarrung)}. ${TORPOR_REMOVAL}`,
      gut: false,
      stufen: TORPOR_LEVELS.map((s) => ({ text: `Stufe ${s.stufe}: ${s.text}`, aktiv: s.stufe <= e.erstarrung })),
      tooltip: torporTooltip(e.erstarrung),
    })
  if (e.amBoden) out.push({ name: 'Am Boden', text: 'Kann nicht handeln, bis jemand hilft.', gut: false })
  if (isPredictable(e))
    out.push({
      name: 'Vorhersehbar',
      text: 'Zweimal hintereinander dasselbe genutzt: „Das Drehbuch kennt dich“ wirkt gegen sie (Treffer +30, Krit +10).',
      gut: false,
    })
  if (e.traegt) out.push({ name: 'Trägt jemanden', text: `Spd und Dex halbiert (trägt ${gameState.einheiten[e.traegt]?.name ?? '…'}).`, gut: false })
  if (gameState.wolken?.some((w) => w.felder.includes(`${e.x},${e.y}`)))
    out.push({ name: 'In einer Kristallwolke', text: 'Treffer −10; zu Beginn der Phase droht Erstarrung.', gut: false })
  const map = gameState.karte ? c.karten.get(gameState.karte) : undefined
  const g = map ? terrainAt(c, map, e.x, e.y) : undefined
  if (g && (g.bonus.ausweichen || g.bonus.def || g.bonus.res))
    out.push({
      name: `Gelände: ${g.name}`,
      text: [g.bonus.ausweichen && `Ausweichen ${vz(g.bonus.ausweichen)}`, g.bonus.def && `Def ${vz(g.bonus.def)}`, g.bonus.res && `Res ${vz(g.bonus.res)}`]
        .filter(Boolean)
        .join(', '),
      gut: g.bonus.ausweichen + g.bonus.def + g.bonus.res >= 0,
    })
  return [...out, ...auras(c, gameState, e)]
}

interface Props {
  stand: GameState
  e: UnitState
  bilder: Record<string, number>
  schliessen: () => void
}

export function UnitDetails({ stand: gameState, e, bilder: images, schliessen: close }: Props) {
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
  const base = reason(c, e, e.waffe)
  const { klasse: classId, stufe: level } = classAndLevel(c, e)
  const fid = e.quelle.kind === 'figur' ? e.quelle.id : null
  const image = fid ? images[`figur_${fid}`] : undefined
  const movement = MOVEMENT[now.movement]
  const armored = now.movement === 'gepanzert' || now.tags.includes('gepanzert')
  const enemy = e.quelle.kind === 'gegner' ? c.gegner.get(e.quelle.vorlage) : undefined
  // Art der Einheit (Tags), ohne Doppel zu Bewegung, Rüstung und Familie
  const family = enemy ? FAMILY_NAME[enemy.familie]!.slice(0, 6) : ''
  const kinds = [...new Set(now.tags.filter((t) => TAG_NAME[t] && t !== 'gepanzert' && t !== now.movement && (!family || !TAG_NAME[t]!.startsWith(family))))]

  return (
    <div className="details-hintergrund" onMouseDown={(ev) => ev.target === ev.currentTarget && close()}>
      <div className="details" role="dialog" aria-modal="true" aria-label={`Status von ${e.name}`}>
        <header className="details-kopf">
          <div className="details-bild-spalte">
            <div className={`details-bild ${e.seite}`}>
              {image ? <img src={`/api/bilder/figur_${fid}?v=${image}`} alt="" /> : <span>{e.kuerzel || e.name[0]}</span>}
            </div>
            <ul className="details-marken" aria-label="Einheitentyp">
              <li title={`${movement.name}: ${movement.text}`}>
                <Symbol name={movement.symbol} groesse={16} /> {movement.name}
              </li>
              <li
                className={armored ? '' : 'leise'}
                title={armored ? 'Gepanzert: hoher Schutz, aber anfällig für Panzerbrecher und Hammer.' : 'Keine schwere Rüstung.'}
              >
                <Symbol name={armored ? 'gepanzert' : 'ungepanzert'} groesse={16} /> {armored ? 'Rüstung' : 'Ohne Rüstung'}
              </li>
              {enemy && (
                <li title={`Familie: ${FAMILY_NAME[enemy.familie]}`}>
                  <Symbol name="person" groesse={16} /> {FAMILY_NAME[enemy.familie]}
                </li>
              )}
              {kinds.map((t) => (
                <li key={t}>
                  <Symbol name="stern" groesse={16} /> {TAG_NAME[t]}
                </li>
              ))}
            </ul>
          </div>
          <div className="wachsen">
            <h2 className={`einheit-name ${e.seite}`}>{e.name}</h2>
            <p className="hinweis">
              {classId?.name ?? '–'} · Stufe {level} · {e.seite === 'spieler' ? 'Verbündet' : `Gegner${enemy ? ` (${ROLE_NAME[enemy.rolle]})` : ''}`}
              {e.hatGehandelt ? ' · hat gehandelt' : ''}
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
            <Symbol name="schliessen" />
          </button>
        </header>

        {side === 0 && <Overview c={c} stand={gameState} e={e} jetzt={now} basis={base} klasse={classId} />}
        {side === 1 && <TechniqueAndMagic c={c} e={e} jetzt={now} />}
        {side === 2 && <Classes c={c} stand={gameState} e={e} klasse={classId} />}
        {side === 3 && <ProfilePage c={c} stand={gameState} e={e} />}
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
  stand: gameState,
  e,
  jetzt: now,
  basis: base,
  klasse: classId,
}: {
  c: Content
  stand: GameState
  e: UnitState
  jetzt: CombatUnit
  basis: CombatUnit
  klasse: CharClass | undefined
}) {
  const mov = movOfUnit(c, e, gameState)
  const movBase = movOfUnit(c, e)
  const weapon = c.waffen.get(e.waffe)
  const combat: Array<[string, number, number]> = [
    ['Angriff', attackPower(now), attackPower(base)],
    ['AT', attackSpeed(now), attackSpeed(base)],
    ['Treffer', hitRate(now), hitRate(base)],
    ['Ausweichen', avoid(now), avoid(base)],
    ['Krit', critRate(now), critRate(base)],
    ['Krit-Ausw.', critAvoid(now), critAvoid(base)],
    ['Schutz', protection(now, 'physisch'), protection(base, 'physisch')],
    ['Abwehr', protection(now, 'magisch'), protection(base, 'magisch')],
    ['Bld', build(now), build(base)],
    ['Mov', mov, movBase],
  ]
  const stats = STAT_KEYS.map((s) => ({
    s,
    wert: s === 'hp' ? e.maxHp : now.stats[s],
    grund: s === 'hp' ? e.maxHp : base.stats[s],
    grenze: classId ? classCap(classId, s) : 0,
  }))
  const total = stats.reduce((n, w) => n + w.grund, 0)
  const list = effectList(c, gameState, e)
  const good = list.filter((w) => w.gut)
  const bad = list.filter((w) => !w.gut)
  const fx = abilitiesOf(c, e).flatMap((id) => {
    const x = c.faehigkeiten.get(id)
    if (!x) return []
    const n = e.nutzungen?.[id]
    const use = x.nutzung?.proBegegnung
      ? `${Math.max(0, x.nutzung.proBegegnung - (n?.anzahl ?? 0))}/${x.nutzung.proBegegnung} übrig`
      : x.nutzung?.abklingen && n
        ? `zuletzt Runde ${n.runde}`
        : null
    return [{ id, name: x.name, quelle: x.stufe ? 'persoenlich_stufe' : x.quelle, text: x.beschreibung, nutzung: use }]
  })
  const personal = fx.filter((x) => x.quelle === 'persoenlich')
  const rest = fx.filter((x) => x.quelle !== 'persoenlich')
  // Persönliche Linie (E-123): die Stufenfähigkeiten mit ihrer Stufe, gelernt und ausgerüstet
  const { stufe: ownLevel } = classAndLevel(c, e)
  const line = personal[0] ? personalLine(c, personal[0].id).slice(1) : []
  const inventory = inventoryOf(c, e).map((id, i) => {
    const w = c.waffen.get(id)
    const g = c.gegenstaende.get(id)
    const info = w ? weaponRow(c, e, id) : g ? `${e.ladungen?.[id] ?? g.ladungen}/${g.ladungen} Ladungen · ${g.beschreibung}` : ''
    return { key: `${id}${i}`, name: w?.name ?? g?.name ?? id, info, aktiv: id === e.waffe, talisman: g?.art === 'talisman' }
  })
  const ranks = ranksOfUnit(c, e, classId)
  const movementRanks = movementRanksOfUnit(gameState, e)

  return (
    <div className="details-raster">
      <section>
        <h3>Statuswerte</h3>
        <ul className="statusbalken">
          {stats.map((w) => {
            const d = w.wert - w.grund
            return (
              <li key={w.s} className={w.grenze && w.grund >= w.grenze ? 'am-limit' : ''}>
                <span className="erklaert" title={STAT_EXPLANATION[w.s]}>
                  {STAT_LABEL[w.s]}
                </span>
                <strong>
                  {w.wert}
                  {d !== 0 && <span className={`delta ${d > 0 ? 'plus' : 'minus'}`}>{vz(d)}</span>}
                </strong>
                <span className="balken" title={w.grenze ? `Grenze der Klasse: ${w.grenze}` : ''}>
                  <span style={{ width: `${w.grenze ? Math.min(100, (w.grund / w.grenze) * 100) : 0}%` }} />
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
            <Symbol name={weapon.zauber ? 'zauber' : 'angriff'} />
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
            <li key={x.key} className={x.aktiv ? 'aktiv' : ''}>
              <strong>{x.name}</strong>
              {x.aktiv && <span className="abzeichen">ausgerüstet</span>}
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
              <li key={r.art}>
                <span>{WEAPON_TYPE_NAME[r.art]}</span>
                <strong className={`rang rang-${r.rang}`}>{r.rang}</strong>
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
                <li key={r.art}>
                  <span>{r.name}</span>
                  <strong className={`rang rang-${r.rang}`}>{r.rang}</strong>
                </li>
              ))}
            </ul>
          </>
        )}
        {e.barriere && (
          <>
            <h3>Kreise aus Gold</h3>
            <p className="hinweis">
              {e.barriere.kreise} Kreise übrig
              {e.barriere.versiegelt ? ' · versiegelt: Treffer bewirken nichts' : ` · äußerer Kreis ${e.barriere.punkte}/${e.barriere.max} Punkte`}. Verliert
              nie HP.
            </p>
          </>
        )}
        <h3>Individuelle Fähigkeit</h3>
        {personal.length ? <ul className="details-liste">{personal.map((x) => abilityRow(x))}</ul> : <p className="hinweis">Keine.</p>}
        {line.length > 0 && (
          <ul className="linie-liste">
            {line.map((l) => {
              const x = c.faehigkeiten.get(l.id)!
              const learned = ownLevel >= (l.ab ?? 0)
              const an = fx.some((y) => y.id === l.id)
              return (
                <li key={l.id} className={learned ? 'gelernt' : 'gesperrt'} title={x.beschreibung}>
                  <span className="abzeichen">Stufe {l.ab}</span> <strong>{x.name}</strong>
                  {an ? <span className="abzeichen gut">ausgerüstet</span> : learned ? null : <span className="hinweis klein"> noch nicht gelernt</span>}
                  <span className="hinweis">{x.beschreibung}</span>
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

function abilityRow(x: { id: string; name: string; quelle: string; text: string; nutzung: string | null }) {
  return (
    <li key={x.id}>
      <strong>{x.name}</strong> <span className="abzeichen">{SOURCE_NAME[x.quelle] ?? x.quelle}</span>
      {x.nutzung && <span className="abzeichen">{x.nutzung}</span>}
      <span className="hinweis">{x.text}</span>
    </li>
  )
}

/** Werte einer Waffe in einer Zeile; Zauber mit Nutzungen, Waffen mit Haltbarkeit. */
function weaponRow(c: Content, e: UnitState, id: string): string {
  const w = c.waffen.get(id)
  if (!w) return ''
  const n = spellUses(c, e, id)
  const hb = n ? `Nutzungen ${n.rest}/${n.max}` : w.hb > 0 && !w.zauber ? `Hb ${e.haltbarkeit[id] ?? w.hb}/${w.hb}` : ''
  const stats = w.art === 'stab' ? [`Heilt ${w.mt} + Mag ÷ 3`] : [`Mt ${w.mt}`, `Tr ${w.hit}`, `Kr ${w.krit}`, `Gw ${w.wt}`]
  return [`${WEAPON_TYPE_NAME[w.art]} ${w.rang}`, ...stats, `Rw ${w.rw[0] === w.rw[1] ? w.rw[0] : w.rw.join('–')}`, hb].filter(Boolean).join(' · ')
}

/** Waffenränge: Figuren aus den Daten (E nur in Waffenarten der Klasse), Gegner keine. */
function ranksOfUnit(c: Content, e: UnitState, classId: CharClass | undefined) {
  if (e.quelle.kind !== 'figur') return []
  const f = c.figuren.get(e.quelle.id)
  if (!f) return []
  const classKinds = new Set<string>([...(classId?.waffen.haupt ?? []), ...(classId?.waffen.neben ?? [])])
  return (Object.entries(f.raenge) as Array<[keyof typeof WEAPON_TYPE_NAME, string]>)
    .filter(([kind, rankValue]) => rankValue !== 'E' || classKinds.has(kind))
    .map(([kind, rankValue]) => ({ art: kind, rang: rankValue }))
}

function movementRanksOfUnit(gameState: GameState, e: UnitState) {
  if (e.quelle.kind !== 'figur') return []
  const f = gameState.figuren[e.quelle.id]
  if (!f) return []
  const name: Record<(typeof MOVEMENT_RANK_TYPES)[number], string> = {
    infanterie: 'Infanterie',
    gepanzert: 'Schwere Rüstung',
    beritten: 'Reiten',
    flieger: 'Fliegen',
  }
  return MOVEMENT_RANK_TYPES.map((kind) => ({ art: kind, name: name[kind], rang: rankOf(f.rangEp[kind] ?? 0) }))
}

// ── Seite 2: Kampftechniken, Angriffsmagie, Beistehmagie ─────────────────────

function TechniqueAndMagic({ c, e, jetzt: now }: { c: Content; e: UnitState; jetzt: CombatUnit }) {
  const weapon = c.waffen.get(e.waffe)
  const arts = artsOf(c, e).flatMap((id) => {
    const k = c.kampfkuenste.get(id)
    return k ? [{ id, name: k.name, art: k.art, rang: k.rang, text: artInfo(c, id), passt: k.art === weapon?.art }] : []
  })
  // Zauber: Figuren lernen sie über den Rang (auch aufgebrauchte zeigen), Gegner führen sie über ihre Linie
  const f = e.quelle.kind === 'figur' ? c.figuren.get(e.quelle.id) : undefined
  const spell = f
    ? spellsOf(c, f)
    : weaponsOf(c, e).filter((id) => ['wunschmagie', 'willensmagie'].includes(c.waffen.get(id)?.art ?? '') || c.waffen.get(id)?.zauber)
  const attack = spell.filter((id) => c.waffen.get(id)?.art !== 'stab')
  const support = spell.filter((id) => c.waffen.get(id)?.art === 'stab')
  const spellCard = (id: string) => {
    const w = c.waffen.get(id)!
    const n = spellUses(c, e, id)
    const empty = n ? n.rest <= 0 : false
    const heal = w.art === 'stab' ? healAmount(now, toWeapon(w)) + healingBonus(now.effects ?? []) : null
    return (
      <li key={id} className={`${id === e.waffe ? 'aktiv' : ''} ${empty ? 'aus' : ''}`}>
        <Symbol name={w.art === 'stab' ? 'heilen' : 'zauber'} groesse={16} />
        <strong>{w.name}</strong>
        <span className="abzeichen">{`${WEAPON_TYPE_NAME[w.art]} ${w.rang}`}</span>
        {n && <span className={`abzeichen ${empty ? 'gegner' : ''}`} title="Nutzungen in dieser Begegnung">{`${n.rest}/${n.max}`}</span>}
        {id === e.waffe && <span className="abzeichen">ausgerüstet</span>}
        <span className="hinweis">
          {heal !== null ? `Heilt ${heal} HP · Rw ${w.rw[0] === w.rw[1] ? w.rw[0] : w.rw.join('–')}` : weaponRow(c, e, id)}
          {w.effektivGegen.length ? ` · effektiv gegen ${w.effektivGegen.join(', ')}` : ''}
          {w.beschreibung ? ` · ${w.beschreibung}` : ''}
        </span>
      </li>
    )
  }
  return (
    <div className="details-raster">
      <section>
        <h3>
          <Symbol name="angriff" groesse={14} /> Kampftechniken
        </h3>
        {arts.length === 0 ? (
          <p className="hinweis">Keine.</p>
        ) : (
          <ul className="details-liste">
            {arts.map((k) => (
              <li key={k.id} className={k.passt ? '' : 'aus'}>
                <strong>{k.name}</strong> <span className="abzeichen">{`${WEAPON_TYPE_NAME[k.art]} ${k.rang}`}</span>
                {!k.passt && <span className="abzeichen">braucht {WEAPON_TYPE_NAME[k.art]}</span>}
                <span className="hinweis">{k.text}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="hinweis klein">Der Bonus einer Technik gilt für den ersten Schlag und kostet Haltbarkeit der Waffe.</p>
      </section>
      <section>
        <h3>
          <Symbol name="zauber" groesse={14} /> Angriffsmagie
        </h3>
        {attack.length ? <ul className="details-liste">{attack.map(spellCard)}</ul> : <p className="hinweis">Keine.</p>}
      </section>
      <section>
        <h3>
          <Symbol name="heilen" groesse={14} /> Beistehmagie
        </h3>
        {support.length ? <ul className="details-liste">{support.map(spellCard)}</ul> : <p className="hinweis">Keine.</p>}
        <p className="hinweis klein">Zauber lernt man über den Rang. Jeder Einsatz kostet eine Nutzung; nach dem Kampf sind alle wieder voll.</p>
      </section>
    </div>
  )
}

// ── Seite 3: Klassenübersicht ────────────────────────────────────────────────

function Classes({ c, stand: gameState, e, klasse: classId }: { c: Content; stand: GameState; e: UnitState; klasse: CharClass | undefined }) {
  let lines: Array<{ k: CharClass; status: string }> = []
  if (e.quelle.kind === 'figur') {
    const id = e.quelle.id
    const pc = gameState.figuren[id]
    if (pc) {
      const mastered = new Set(masteredClasses(c, pc))
      const ids = [...new Set([...Object.keys(pc.klassenEp).filter((k) => (pc.klassenEp[k] ?? 0) > 0), pc.klasse])]
      lines = ids.flatMap((kid) => {
        const k = c.klassen.get(kid)
        const ep = `${pc.klassenEp[kid] ?? 0} Klassen-EP`
        return k
          ? [{ k, status: kid === pc.klasse ? (mastered.has(kid) ? 'aktiv · gemeistert' : `aktiv · ${ep}`) : mastered.has(kid) ? 'gemeistert' : ep }]
          : []
      })
    } else {
      const f = c.figuren.get(id)
      lines = (f?.pfad ?? []).flatMap((kid, i, all) => {
        const k = c.klassen.get(kid)
        return k ? [{ k, status: i === all.length - 1 ? 'aktiv' : 'gemeistert' }] : []
      })
    }
  } else {
    const q = e.quelle
    const g = c.gegner.get(q.vorlage)
    lines = (g?.linie ?? []).flatMap((l) => {
      const k = c.klassen.get(l.klasse)
      return k ? [{ k, status: k.id === classId?.id ? 'aktiv' : l.abStufe > q.stufe ? `ab Stufe ${l.abStufe}` : 'früher' }] : []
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
                <td>{LEVEL_NAME[k.stufe] ?? k.stufe}</td>
                <td>{[...k.waffen.haupt, ...k.waffen.neben].map((a) => WEAPON_TYPE_NAME[a]).join(', ')}</td>
                <td>
                  <span className="mit-symbol">
                    <Symbol name={MOVEMENT[k.bewegungsart].symbol} groesse={14} /> {MOVEMENT[k.bewegungsart].name} · Mov {k.mov}
                  </span>
                </td>
                <td title={c.faehigkeiten.get(k.faehigkeit ?? '')?.beschreibung}>{c.faehigkeiten.get(k.faehigkeit ?? '')?.name ?? '–'}</td>
                <td title={c.faehigkeiten.get(k.meisterung ?? '')?.beschreibung}>{c.faehigkeiten.get(k.meisterung ?? '')?.name ?? '–'}</td>
                <td>
                  <span className="mit-symbol">
                    {status.includes('gemeistert') && <Symbol name="haken" groesse={14} />} {status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {classId && <p className="hinweis">{classId.beschreibung}</p>}
    </section>
  )
}

// ── Seite 4: Steckbrief ──────────────────────────────────────────────────────

function ProfilePage({ c, stand: gameState, e }: { c: Content; stand: GameState; e: UnitState }) {
  const empty = '—'
  if (e.quelle.kind === 'gegner') {
    const g = c.gegner.get(e.quelle.vorlage)
    if (!g) return <p className="hinweis">Keine Angaben.</p>
    return (
      <section className="steckbrief">
        <dl className="steckbrief-daten">
          <div>
            <dt>Familie</dt>
            <dd>{FAMILY_NAME[g.familie]}</dd>
          </div>
          <div>
            <dt>Rolle</dt>
            <dd>{ROLE_NAME[g.rolle]}</dd>
          </div>
          {g.aktionenProPhase > 1 && (
            <div>
              <dt>Aktionen</dt>
              <dd>{g.aktionenProPhase} pro Gegnerphase</dd>
            </div>
          )}
        </dl>
        <p>{g.beschreibung}</p>
      </section>
    )
  }
  const f = c.figuren.get(e.quelle.id)
  const pc = gameState.figuren[e.quelle.id]
  const s: Partial<Profile> = f?.steckbrief ?? {}
  const data: Array<[string, string | undefined]> = [
    ['Titel', f?.titel || undefined],
    ['Alter', s.alter],
    ['Geburtstag', s.geburtstag],
    ['Größe', s.groesse],
    ['Herkunft', s.herkunft ?? pc?.erschaffung.herkunft],
    ['Familie', s.familie],
    ['Tiergestalt', f?.tierform],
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
      {s.zitat && <blockquote className="steckbrief-zitat">„{s.zitat}“</blockquote>}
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
          {f?.beschreibung && <p className="hinweis">{f.beschreibung}</p>}
        </div>
        <div>
          <h3>Geschichte</h3>
          {s.geschichte?.length ? (
            <ol className="zeitleiste">
              {s.geschichte.map((g, i) => (
                <li key={i}>
                  <span className="wann">{g.wann}</span>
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
          {list('Mag nicht', s.magNicht)}
          {list('Interessen', s.interessen)}
        </div>
      </div>
    </section>
  )
}

// ── Seite 5: Wichtige Gegenstände ────────────────────────────────────────────

function Essentials({ c, e }: { c: Content; e: UnitState }) {
  const f = e.quelle.kind === 'figur' ? c.figuren.get(e.quelle.id) : undefined
  const inGame = inventoryOf(c, e).flatMap((id) => {
    const g = c.gegenstaende.get(id)
    return g && (g.art === 'talisman' || g.art === 'schluessel') ? [{ name: g.name, text: g.beschreibung, spiel: true }] : []
  })
  const story = (f?.steckbrief?.wichtig ?? []).filter((w) => !inGame.some((t) => t.name === w.name)).map((w) => ({ ...w, spiel: false }))
  const all = [...inGame, ...story]
  return (
    <section className="wichtiges">
      <h3>Wichtige Gegenstände</h3>
      {all.length ? (
        <ul className="wichtig-gitter">
          {all.map((w) => (
            <li key={w.name}>
              <Symbol name={w.spiel ? 'stern' : 'buch'} />
              <div>
                <strong>{w.name}</strong>
                {w.spiel && <span className="abzeichen">wirkt im Spiel</span>}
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
      <strong className={w.gut ? 'gut' : 'schlecht'}>{w.name}</strong>
      {w.dauer && <span className="abzeichen">{w.dauer}</span>}
      <span className="hinweis">{w.text}</span>
      {w.stufen && (
        <ol className="stufen-liste">
          {w.stufen.map((s) => (
            <li key={s.text} className={s.aktiv ? 'aktiv' : ''}>
              {s.text}
            </li>
          ))}
        </ol>
      )}
    </li>
  )
}
