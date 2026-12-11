/**
 * Befehle rund um Spielerfiguren (Meilenstein 2b) und der automatische Fortschritt nach Kämpfen.
 */
import type { Rng } from '@faden/shared'
import {
  expForDefeat,
  expForExchange,
  expForSupport,
  MOVEMENT_RANK_TYPES,
  WEAPON_TYPES,
  type MovementRankType,
  type Stats,
  type WeaponType,
} from '@faden/rules'
import type { Content } from '@faden/content'
import { apply, type GameEvent } from './events.ts'
import { SLOTS, artSlotsOf } from '@faden/content'
import { emptyState } from './state.ts'
import {
  rollLevelUp,
  expFactor,
  heirEquipped,
  heirLearned,
  characterLearned,
  isHeir,
  classUnlocked,
  withClassFloor,
  checkCreation,
  startProgress,
  type Creation,
  type CharacterState,
  type Slots,
} from './figuren.ts'
import type { GameState } from './state.ts'

type Actor = { rolle: 'sl'; name: string } | { rolle: 'spieler'; id: string; name: string }
type Result = { ok: true; ereignisse: GameEvent[] } | { ok: false; fehler: string }
const ok = (...events: GameEvent[]): Result => ({ ok: true, ereignisse: events })
const error = (f: string): Result => ({ ok: false, fehler: f })

export const MAX_INVENTORY = 5

export type CharacterCommand =
  | { typ: 'figur_einreichen'; figur?: string; erschaffung: Creation }
  | { typ: 'figur_zurueckgeben'; figur: string; kommentar: string }
  | { typ: 'figur_freigeben'; figur: string; persoenlich?: string }
  | { typ: 'figur_loeschen'; figur: string }
  | { typ: 'ep_vergeben'; figuren: string[]; menge: number; grund?: string }
  | { typ: 'training'; figur: string; art: WeaponType | MovementRankType; menge: number }
  | { typ: 'klasse_wechseln'; figur: string; klasse: string }
  | { typ: 'story_freigeben'; figur: string; klasse: string }
  | { typ: 'inventar'; figur: string; aktion: 'ausruesten' | 'ablegen' | 'nehmen'; index: number }
  | { typ: 'gegenstand_geben'; figur: string | null; gegenstand: string }
  | { typ: 'gegenstand_entfernen'; figur: string | null; index: number }
  | { typ: 'faehigkeiten_ausruesten'; figur: string; faehigkeiten: string[]; kuenste: string[] }
  | { typ: 'faehigkeit_verleihen'; figur: string; art: 'faehigkeit' | 'kunst'; id: string; entziehen?: boolean }

/** New characters a player may have waiting for the GM at once (keeps the review list from being flooded). */
export const OPEN_DRAFTS = 5

export const CHARACTER_COMMANDS: ReadonlySet<string> = new Set([
  'figur_einreichen',
  'figur_zurueckgeben',
  'figur_freigeben',
  'figur_loeschen',
  'ep_vergeben',
  'training',
  'klasse_wechseln',
  'story_freigeben',
  'inventar',
  'gegenstand_geben',
  'gegenstand_entfernen',
  'faehigkeiten_ausruesten',
  'faehigkeit_verleihen',
])

/**
 * Hängt „figur/gelernt“ an, wenn die Ereignisse der Figur etwas Neues beibringen (E-112):
 * Rang erreicht, Meisterung geschafft, Klasse gewechselt (Klassenkünste), verliehen.
 */
export function withLearning(c: Content, f: CharacterState, events: GameEvent[], reason: string): GameEvent[] {
  const before = characterLearned(c, f)
  let s: GameState = { ...emptyState(), figuren: { [f.id]: f } }
  for (const ev of events) s = apply(s, ev)
  const laterOn = characterLearned(c, s.figuren[f.id]!)
  const abilities = laterOn.faehigkeiten.filter((id) => !before.faehigkeiten.includes(id))
  const arts = laterOn.kuenste.filter((id) => !before.kuenste.includes(id))
  if (!abilities.length && !arts.length) return events
  const artSlots = artSlotsOf(c.klassen.get(s.figuren[f.id]!.klasse))
  return [...events, { typ: 'figur/gelernt', figur: f.id, faehigkeiten: abilities, kuenste: arts, grund: reason, kunstSlots: artSlots }]
}

/**
 * Verleihen bzw. Entziehen bei einem Erben (E-115). Haben die Slots noch keine eigene Wahl,
 * wird zuerst die aus den Daten festgehalten, damit Neues in freie Slots rücken kann.
 */
function grantToHeir(c: Content, gameState: GameState, id: string, ev: GameEvent & { typ: 'figur/verliehen' }): GameEvent[] {
  const base = c.figuren.get(id)!
  const w = gameState.erbenSlots?.[id] ?? {}
  if (ev.entziehen) return [ev]
  const before = heirLearned(c, base, w)
  const out: GameEvent[] = []
  if (!w.ausgeruestet) out.push({ typ: 'figur/ausgeruestet', figur: id, ...heirEquipped(c, base, w, before) })
  out.push(ev)
  let s: GameState = { ...emptyState(), erbenSlots: { [id]: w } }
  for (const e of out) s = apply(s, e)
  const laterOn = heirLearned(c, base, s.erbenSlots?.[id])
  const abilities = laterOn.faehigkeiten.filter((x) => !before.faehigkeiten.includes(x))
  const arts = laterOn.kuenste.filter((x) => !before.kuenste.includes(x))
  if (abilities.length || arts.length)
    out.push({
      typ: 'figur/gelernt',
      figur: id,
      faehigkeiten: abilities,
      kuenste: arts,
      grund: 'von der SL verliehen',
      kunstSlots: artSlotsOf(c.klassen.get(base.pfad.at(-1)!)),
    })
  return out
}

/** Neue, lesbare ID aus dem Namen (sf_ = Spielerfigur). */
export function characterIdFrom(name: string, assigned: Iterable<string>): string {
  const base =
    'sf_' +
    (name
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'figur')
  const set = new Set(assigned)
  if (!set.has(base)) return base
  for (let i = 2; ; i++) if (!set.has(`${base}_${i}`)) return `${base}_${i}`
}

const mayEditCharacter = (actor: Actor, f: CharacterState) => actor.rolle === 'sl' || f.besitzer === actor.id

/**
 * EP, Rang-EP und Klassen-EP gutschreiben; danach so viele Stufenaufstiege würfeln, wie die EP hergeben.
 * Gibt die Ereignisse zurück (Fortschritt, dann Aufstiege).
 */
export function progress(
  c: Content,
  f: CharacterState,
  gain: { ep: number; rangEp?: Partial<Record<WeaponType | MovementRankType, number>>; klassenEp?: number },
  reason: string,
  rng: Rng,
): GameEvent[] {
  const ep = Math.max(0, Math.round(gain.ep))
  const out: GameEvent[] = [{ typ: 'figur/fortschritt', figur: f.id, ep, rangEp: gain.rangEp ?? {}, klassenEp: gain.klassenEp ?? 0, grund: reason }]
  let act: CharacterState = { ...f, ep: f.ep + ep }
  while (act.ep >= 100 && act.stufe < 99) {
    const { gewinne: gains, versuche: attemptsList } = rollLevelUp(c, act, rng)
    const stats = { ...act.werte }
    for (const k of Object.keys(stats) as (keyof Stats)[]) stats[k] += gains[k]
    act = { ...act, stufe: act.stufe + 1, ep: act.ep - 100, werte: stats }
    out.push({ typ: 'figur/aufstieg', figur: f.id, stufe: act.stufe, gewinne: gains, versuche: attemptsList })
  }
  return withLearning(c, f, out, reason)
}

/** Spielerfigur hinter einer Einheit (nur freigegebene). */
const characterOfUnit = (gameState: GameState, unitId: string): CharacterState | undefined => {
  const e = gameState.einheiten[unitId]
  if (!e || e.quelle.kind !== 'figur') return undefined
  const f = gameState.figuren[e.quelle.id]
  return f?.status === 'freigegeben' ? f : undefined
}

/** Fortschritt nach einem Schlagabtausch (02 §6, §7): für jede beteiligte Spielerfigur, die Schaden gemacht hat. */
export function combatProgress(c: Content, gameState: GameState, combat: Extract<GameEvent, { typ: 'kampf' }>, rng: Rng): GameEvent[] {
  const out: GameEvent[] = []
  for (const [role, ownId, enemyId] of [
    ['attacker', combat.angreifer, combat.verteidiger],
    ['defender', combat.verteidiger, combat.angreifer],
  ] as const) {
    const f = characterOfUnit(gameState, ownId)
    if (!f) continue
    const damage = combat.schlaege.some((s) => s.by === role && s.hit && s.damage > 0)
    if (!damage) continue
    const enemy = gameState.einheiten[enemyId]!
    const enemyLevelOf =
      enemy.quelle.kind === 'gegner' ? enemy.quelle.stufe : (gameState.figuren[enemy.quelle.id]?.stufe ?? c.figuren.get(enemy.quelle.id)?.stufe ?? f.stufe)
    const defeated = combat.folgen.some((x) => x.id === enemyId && x.gefallen)
    const enemyRole = enemy.quelle.kind === 'gegner' ? (c.gegner.get(enemy.quelle.vorlage)?.rolle ?? 'standard') : 'standard'
    let ep = defeated ? expForDefeat(f.stufe, enemyLevelOf, enemyRole) : expForExchange(f.stufe, enemyLevelOf)
    ep *= expFactor(c, f)
    // Waffe der Figur in diesem Schlagabtausch
    const weapon = role === 'attacker' ? combat.waffe : gameState.einheiten[ownId]!.waffe
    const kind = c.waffen.get(weapon)?.art
    const rankExp: Partial<Record<WeaponType | MovementRankType, number>> = {}
    if (kind) {
      const k = c.klassen.get(f.klasse)
      rankExp[kind] = 1 + (f.erschaffung.talente.includes(kind) ? 2 : 0) + (k?.waffen.haupt.includes(kind) ? 1 : 0)
    }
    const movementType = c.klassen.get(f.klasse)?.bewegungsart
    if (movementType && MOVEMENT_RANK_TYPES.includes(movementType as MovementRankType)) rankExp[movementType as MovementRankType] = 1
    const reason = defeated ? `${enemy.name} besiegt` : `Schlagabtausch mit ${enemy.name}`
    out.push(...progress(c, f, { ep, rangEp: rankExp, klassenEp: 1 }, reason, rng))
  }
  return out
}

/** Fortschritt nach einer Heilung (02 §7: 15 EP, +5 ab 10 geheilten HP). */
export function healProgress(c: Content, gameState: GameState, healing: Extract<GameEvent, { typ: 'heilung' }>, rng: Rng): GameEvent[] {
  const f = characterOfUnit(gameState, healing.von)
  if (!f) return []
  const target = gameState.einheiten[healing.ziel]
  const rankExp = { stab: 1 + (f.erschaffung.talente.includes('stab') ? 2 : 0) + (c.klassen.get(f.klasse)?.waffen.haupt.includes('stab') ? 1 : 0) }
  return progress(c, f, { ep: expForSupport(healing.menge) * expFactor(c, f), rangEp: rankExp, klassenEp: 1 }, `heilt ${target?.name ?? ''}`.trim(), rng)
}

/** Nicht eingesetzte Figuren: die Hälfte der durchschnittlichen EP der Kämpfenden (02 §7). */
export function idleProgress(c: Content, gameState: GameState, rng: Rng): GameEvent[] {
  const involved = new Set(
    Object.values(gameState.einheiten)
      .filter((e) => e.quelle.kind === 'figur')
      .map((e) => (e.quelle as { id: string }).id),
  )
  const stats = [...involved].filter((id) => gameState.figuren[id]?.status === 'freigegeben').map((id) => gameState.begegnungEp[id] ?? 0)
  if (stats.length === 0) return []
  const cut = stats.reduce((a, b) => a + b, 0) / stats.length
  const half = Math.round(cut / 2)
  if (half <= 0) return []
  return Object.values(gameState.figuren)
    .filter((f) => f.status === 'freigegeben' && !involved.has(f.id))
    .flatMap((f) => progress(c, f, { ep: half }, 'nicht eingesetzt (halber Schnitt)', rng))
}

// ── Befehle ──────────────────────────────────────────────────────────────────

export function characterCommand(c: Content, gameState: GameState, actor: Actor, b: CharacterCommand, rng: Rng): Result {
  const gm = actor.rolle === 'sl'
  const gmOnly = () => (gm ? null : error('Das darf nur die Spielleitung.'))
  const inCamp = () => (gameState.begegnung ? error('Das geht nur im Lager (wenn keine Begegnung läuft).') : null)
  const character = (id: string): CharacterState | string => {
    const f = gameState.figuren[id]
    if (!f) return 'Diese Figur gibt es nicht.'
    if (!mayEditCharacter(actor, f)) return 'Das ist nicht deine Figur.'
    return f
  }
  const released = (id: string): CharacterState | string => {
    const f = character(id)
    if (typeof f === 'string') return f
    if (f.status !== 'freigegeben') return `${f.erschaffung.name} ist noch nicht freigegeben.`
    return f
  }

  switch (b.typ) {
    case 'figur_einreichen': {
      const p = checkCreation(c, b.erschaffung)
      if (p.length) return error(p.join(' '))
      const e: Creation = { ...b.erschaffung, name: b.erschaffung.name.trim(), beschreibung: (b.erschaffung.beschreibung ?? '').slice(0, 2000) }
      if (b.figur) {
        const f = character(b.figur)
        if (typeof f === 'string') return error(f)
        if (f.status === 'freigegeben') return error('Freigegebene Figuren lassen sich nicht neu einreichen.')
        return ok({ typ: 'figur/eingereicht', figur: f.id, besitzer: f.besitzer, besitzerName: f.besitzerName, erschaffung: e })
      }
      if (!gm && Object.values(gameState.figuren).filter((x) => x.besitzer === actor.id && x.status !== 'freigegeben').length >= OPEN_DRAFTS)
        return error(`Du hast schon ${OPEN_DRAFTS} Figuren, die auf die Spielleitung warten. Überarbeite eine davon.`)
      const id = characterIdFrom(e.name, [...Object.keys(gameState.figuren), ...c.figuren.keys()])
      return ok({ typ: 'figur/eingereicht', figur: id, besitzer: gm ? null : actor.id, besitzerName: actor.name, erschaffung: e })
    }
    case 'figur_zurueckgeben': {
      const no = gmOnly()
      if (no) return no
      const f = gameState.figuren[b.figur]
      if (!f || f.status !== 'eingereicht') return error('Nur eingereichte Figuren lassen sich zurückgeben.')
      return ok({ typ: 'figur/zurueckgegeben', figur: f.id, kommentar: b.kommentar.trim().slice(0, 1000) })
    }
    case 'figur_freigeben': {
      const no = gmOnly()
      if (no) return no
      const f = gameState.figuren[b.figur]
      if (!f || f.status === 'freigegeben') return error('Diese Figur wartet nicht auf Freigabe.')
      const e: Creation = b.persoenlich ? { ...f.erschaffung, persoenlich: b.persoenlich } : f.erschaffung
      const p = checkCreation(c, e)
      if (p.length) return error(p.join(' '))
      return ok(
        { typ: 'figur/freigegeben', figur: f.id, erschaffung: e, start: startProgress(c, e) },
        { typ: 'zuteilung/gesetzt', figur: f.id, spieler: f.besitzer, spielerName: f.besitzerName },
      )
    }
    case 'figur_loeschen': {
      const f = character(b.figur)
      if (typeof f === 'string') return error(f)
      if (f.status === 'freigegeben' && !gm) return error('Freigegebene Figuren kann nur die SL löschen.')
      if (gameState.einheiten[`figur:${f.id}`]) return error('Die Figur kämpft gerade.')
      return ok({ typ: 'figur/geloescht', figur: f.id })
    }
    case 'ep_vergeben': {
      const no = gmOnly()
      if (no) return no
      if (!Number.isFinite(b.menge) || b.menge <= 0 || b.menge > 1000) return error('EP: 1 bis 1000.')
      const out: GameEvent[] = []
      for (const id of b.figuren) {
        const f = gameState.figuren[id]
        if (!f || f.status !== 'freigegeben') return error(`Figur ${id} ist nicht freigegeben.`)
        out.push(...progress(c, f, { ep: b.menge }, b.grund?.trim() || 'Meilenstein', rng))
      }
      return out.length ? ok(...out) : error('Keine Figur gewählt.')
    }
    case 'training': {
      const no = gmOnly() ?? inCamp()
      if (no) return no
      const f = gameState.figuren[b.figur]
      if (!f || f.status !== 'freigegeben') return error('Diese Figur ist nicht freigegeben.')
      if (!WEAPON_TYPES.includes(b.art as WeaponType) && !MOVEMENT_RANK_TYPES.includes(b.art as MovementRankType))
        return error('Unbekannte Waffen- oder Bewegungsart.')
      if (!Number.isInteger(b.menge) || b.menge < 1 || b.menge > 20) return error('Training: 1 bis 20 Rang-EP (02 §6: üblich 5–10).')
      return ok(
        ...withLearning(
          c,
          f,
          [{ typ: 'figur/fortschritt', figur: f.id, ep: 0, rangEp: { [b.art]: b.menge }, klassenEp: 0, grund: 'Training im Lager' }],
          'Training im Lager',
        ),
      )
    }
    case 'klasse_wechseln': {
      const no = inCamp()
      if (no) return no
      const f = released(b.figur)
      if (typeof f === 'string') return error(f)
      const k = c.klassen.get(b.klasse)
      if (!k) return error('Unbekannte Klasse.')
      if (k.id === f.klasse) return error(`${f.erschaffung.name} ist schon ${k.name}.`)
      const free = classUnlocked(c, f, k.id)
      if (!free.frei && !gm) return error(`${k.name} ist noch nicht freigeschaltet: ${free.grund}.`)
      return ok(...withLearning(c, f, [{ typ: 'figur/klasse', figur: f.id, klasse: k.id, werte: withClassFloor(f.werte, k) }], `wird ${k.name}`))
    }
    case 'story_freigeben': {
      const no = gmOnly()
      if (no) return no
      const f = gameState.figuren[b.figur]
      const k = c.klassen.get(b.klasse)
      if (!f || !k) return error('Figur oder Klasse unbekannt.')
      return ok({ typ: 'figur/storyfrei', figur: f.id, klasse: k.id })
    }
    case 'inventar': {
      const no = inCamp()
      if (no) return no
      const f = released(b.figur)
      if (typeof f === 'string') return error(f)
      const inv = [...f.inventar]
      const convoy = [...gameState.konvoi]
      if (b.aktion === 'ausruesten') {
        const [x] = inv.splice(b.index, 1)
        if (!x) return error('Diesen Gegenstand gibt es nicht.')
        inv.unshift(x)
      } else if (b.aktion === 'ablegen') {
        if (inv.length <= 1) return error('Mindestens ein Gegenstand bleibt bei der Figur.')
        const [x] = inv.splice(b.index, 1)
        if (!x) return error('Diesen Gegenstand gibt es nicht.')
        convoy.push(x)
      } else {
        if (inv.length >= MAX_INVENTORY) return error(`Höchstens ${MAX_INVENTORY} Gegenstände pro Figur.`)
        const [x] = convoy.splice(b.index, 1)
        if (!x) return error('Diesen Gegenstand gibt es im Konvoi nicht.')
        inv.push(x)
      }
      return ok({ typ: 'figur/inventar', figur: f.id, inventar: inv, konvoi: convoy })
    }
    case 'gegenstand_geben': {
      const no = gmOnly()
      if (no) return no
      if (!c.waffen.has(b.gegenstand) && !c.gegenstaende.has(b.gegenstand)) return error('Unbekannter Gegenstand.')
      if (b.figur === null) {
        const f = Object.values(gameState.figuren).find((x) => x.status === 'freigegeben')
        if (!f) return error('Der Konvoi gehört zur Gruppe; erst muss eine Figur freigegeben sein.')
        return ok({ typ: 'figur/inventar', figur: f.id, inventar: f.inventar, konvoi: [...gameState.konvoi, b.gegenstand] })
      }
      const f = gameState.figuren[b.figur]
      if (!f || f.status !== 'freigegeben') return error('Diese Figur ist nicht freigegeben.')
      if (f.inventar.length >= MAX_INVENTORY)
        return ok({ typ: 'figur/inventar', figur: f.id, inventar: f.inventar, konvoi: [...gameState.konvoi, b.gegenstand] })
      return ok({ typ: 'figur/inventar', figur: f.id, inventar: [...f.inventar, b.gegenstand], konvoi: gameState.konvoi })
    }
    case 'gegenstand_entfernen': {
      const no = gmOnly()
      if (no) return no
      if (b.figur === null) {
        const f = Object.values(gameState.figuren).find((x) => x.status === 'freigegeben')
        if (!f || !gameState.konvoi[b.index]) return error('Diesen Gegenstand gibt es im Konvoi nicht.')
        return ok({ typ: 'figur/inventar', figur: f.id, inventar: f.inventar, konvoi: gameState.konvoi.filter((_, i) => i !== b.index) })
      }
      const f = gameState.figuren[b.figur]
      if (!f || !f.inventar[b.index]) return error('Diesen Gegenstand gibt es nicht.')
      if (f.inventar.length <= 1) return error('Mindestens ein Gegenstand bleibt bei der Figur.')
      return ok({ typ: 'figur/inventar', figur: f.id, inventar: f.inventar.filter((_, i) => i !== b.index), konvoi: gameState.konvoi })
    }
    case 'faehigkeiten_ausruesten': {
      const no = gm ? null : inCamp()
      if (no) return no
      let name: string
      let g: Slots
      if (isHeir(c, gameState, b.figur)) {
        // Erben (E-115): die SL, oder wer den Erben spielt
        if (!gm && gameState.zuteilung[b.figur] !== (actor as { id: string }).id) return error('Das ist nicht deine Figur.')
        const base = c.figuren.get(b.figur)!
        name = base.name
        g = heirLearned(c, base, gameState.erbenSlots?.[b.figur])
      } else {
        const f = released(b.figur)
        if (typeof f === 'string') return error(f)
        name = f.erschaffung.name
        g = characterLearned(c, f)
      }
      const abl = b.faehigkeiten ?? []
      const art = b.kuenste ?? []
      if (new Set(abl).size !== abl.length || new Set(art).size !== art.length) return error('Nichts doppelt ausrüsten.')
      if (abl.length > SLOTS.faehigkeiten) return error(`Höchstens ${SLOTS.faehigkeiten} Fähigkeiten.`)
      const maxK = artSlotsOf(c.klassen.get(isHeir(c, gameState, b.figur) ? c.figuren.get(b.figur)!.pfad.at(-1)! : gameState.figuren[b.figur]!.klasse))
      if (art.length > maxK) return error(`Höchstens ${maxK} Kampftechniken.`)
      const foreignA = abl.find((id) => !g.faehigkeiten.includes(id))
      if (foreignA) return error(`${c.faehigkeiten.get(foreignA)?.name ?? foreignA} hat ${name} nicht gelernt.`)
      const foreignC = art.find((id) => !g.kuenste.includes(id))
      if (foreignC) return error(`${c.kampfkuenste.get(foreignC)?.name ?? foreignC} hat ${name} nicht gelernt.`)
      return ok({ typ: 'figur/ausgeruestet', figur: b.figur, faehigkeiten: abl, kuenste: art })
    }
    case 'faehigkeit_verleihen': {
      const no = gmOnly()
      if (no) return no
      const heir = isHeir(c, gameState, b.figur)
      const f = gameState.figuren[b.figur]
      if (!heir && (!f || f.status !== 'freigegeben')) return error('Diese Figur ist nicht freigegeben.')
      const known = b.art === 'kunst' ? c.kampfkuenste.get(b.id) : c.faehigkeiten.get(b.id)
      if (!known) return error(b.art === 'kunst' ? 'Unbekannte Kampftechnik.' : 'Unbekannte Fähigkeit.')
      if (b.art === 'faehigkeit' && (known as { quelle: string }).quelle === 'klasse') return error('Klassenfähigkeiten kommen mit der Klasse.')
      const ev: GameEvent = { typ: 'figur/verliehen', figur: b.figur, art: b.art, id: b.id, entziehen: !!b.entziehen }
      if (heir) return ok(...grantToHeir(c, gameState, b.figur, ev))
      return ok(...(b.entziehen ? [ev] : withLearning(c, f!, [ev], 'von der SL verliehen')))
    }
  }
}
