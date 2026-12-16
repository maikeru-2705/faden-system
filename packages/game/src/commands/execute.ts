/**
 * Commands: who may do what, and what follows from it? The result is events (with all dice rolls) or an error.
 * The server calls this; the browser may use it for previews, but the server is authoritative.
 */
import { bondGrowth } from '../bonds.ts'
import { encounterDraft } from '../chronicleDrafts.ts'
import { nameOfThing, priceOf, receive, rewardEvents, sellPriceOf } from '../trade.ts'
import { type ScriptStep } from '@faden/content'
import { rollD100, rollDie, type Rng, isUnitImageKey, imageCharacter } from '@faden/shared'
import { changeCounter, counterOf, outByCounter, outText } from '../counters.ts'
import { chanceOf, healAmount, healingBonus, manhattan, probeChance, rollProbe } from '@faden/rules'
import { toWeapon, type Content } from '@faden/content'
import { type GameEvent } from '../events.ts'
import { moveRange, remainingAfterAction, combatUnit, range, weaponsOf } from '../units.ts'
import { resolveAnnounced, gambitAnnounceable } from '../combat/abilities.ts'
import { auraRolls, cloudAt, cloudRoll } from '../combat/areas.ts'
import { exploredFree, canAct, CHECK_MAX_HELPERS, type CheckRequest, type GameState } from '../state.ts'
import { checkValue, requestedCheck, STAT_LABELS } from '../characters/checks.ts'
import { checkOutcome } from '../encounter/victory.ts'
import { CHARACTER_COMMANDS, characterCommand, healProgress, idleProgress, type CharacterCommand } from '../characters/commands.ts'
import { withCharacters } from '../characters/rules.ts'
import { enemySuggestion, openEnemies } from '../encounter/enemyAi.ts'
import { pluginEvent, ruleContext, withHooks, type RuleHooks } from '../plugins.ts'
import { ACTION_COMMANDS, actionCommand, type ActionCommand } from '../combat/actions.ts'
import { EXPLORATION_COMMANDS, explorationCommand, ALLOWED_IN_EXPLORATION, campHp, type ExplorationCommand } from '../exploration.ts'
import { type Actor, type Result, fail, ok } from '../result.ts'
import { type Command } from './types.ts'
import { encounterUnits } from '../encounter/setup.ts'
import { checkCanAct, controllerOf, mayControl } from './permissions.ts'
import { attack } from '../combat/attack.ts'
import { abilityName, changePhase } from '../encounter/phases.ts'
import { apply } from '../reducer/index.ts'

// ── Execute a command ───────────────────────────────────────────────────────
/** What is still allowed once the outcome is decided (E-138): only closing, undoing, and whatever changes nothing on the map. */
const AFTER_OUTCOME = new Set<Command['type']>([
  'end_encounter',
  'encounter_outcome',
  'image_crop',
  'show_scene',
  'end_scene',
  'assign',
  'chat',
  'request_check',
  'cancel_check',
  'check',
  'request_group_check',
  'help_check',
  'opposed_check',
  'roll_dice',
])

/** Opposed checks: the one who succeeds wins; both succeed → the better margin (chance − roll); a tie or two failures → the defender (b). */
export function opposedWinner(a: { chance: number; roll: number; success: boolean }, b: { chance: number; roll: number; success: boolean }): 'a' | 'b' {
  if (a.success && !b.success) return 'a'
  if (!a.success) return 'b'
  return a.chance - a.roll > b.chance - b.roll ? 'a' : 'b'
}

/** The step after step `i`: an explicit target ('end' ends, an unknown ID ends), otherwise the next one down. */
export function stepAfter(steps: ScriptStep[], i: number, explicit?: string): string | null {
  if (explicit === 'end') return null
  if (explicit) return steps.some((x) => x.id === explicit) ? explicit : null
  return steps[i + 1]?.id ?? null
}

/** A roll (or a withdrawn request) that a script waits for moves it on: success/failure jump; withdrawn = go on below. */
function scriptAfterCheck(c: Content, gameState: GameState, request: string, success: boolean | null): GameEvent[] {
  const run = gameState.conversation?.script
  if (!run || run.pending?.type !== 'check' || run.pending.request !== request) return []
  const steps = c.scenes.get(run.scene)?.script ?? []
  const i = steps.findIndex((x) => x.id === run.cursor)
  const step = steps[i]
  if (step?.type !== 'check') return []
  const target = success === null ? undefined : success ? step.onSuccess : step.onFailure
  return [{ type: 'conversation/script', script: { ...run, cursor: stepAfter(steps, i, target), pending: null } }]
}

/** The last roll of a group check adds the verdict: it succeeds if at least half of them did. */
function groupSummary(gameState: GameState, a: CheckRequest, success: boolean): GameEvent[] {
  const group = a.group ? gameState.checkGroups?.[a.group] : undefined
  if (!a.group || !group) return []
  const results = [...group.results, success]
  if (results.length < group.size) return []
  const successes = results.filter(Boolean).length
  return [{ type: 'check/group', group: a.group, successes, size: group.size, success: successes * 2 >= group.size, ...(a.note ? { note: a.note } : {}) }]
}

/** Units that are out by a counter when the fight ends (only listed if there are any). */
function outList(c: Content, gameState: GameState): { out?: string[] } {
  const out = Object.values(gameState.units)
    .filter((e) => outByCounter(c, e))
    .map((e) => e.id)
  return out.length ? { out } : {}
}

/** `hooks`: the plugins' rule scripts (server only); without them plugin actions fail and no hook runs. */
export function executeCommand(contentData: Content, gameState: GameState, actor: Actor, b: Command, rng: Rng, hooks?: RuleHooks): Result {
  if (gameState.outcome && !AFTER_OUTCOME.has(b.type))
    return fail(
      gameState.outcome.kind === 'victory'
        ? 'Die Begegnung ist gewonnen – die Spielleitung schließt sie ab.'
        : 'Die Begegnung ist verloren – die Spielleitung schließt sie ab.',
    )
  const raw = commandRaw(contentData, gameState, actor, b, rng, hooks)
  if (!raw.ok || b.type === 'encounter_outcome') return raw
  const r = hooks ? { ok: true as const, events: withHooks(contentData, gameState, raw.events, b.type, hooks, rng) } : raw
  // Detect victory or defeat automatically (E-138)
  let isNew = gameState
  for (const ev of r.events) isNew = apply(isNew, ev)
  const a = checkOutcome(withCharacters(contentData, isNew.characters, isNew.heirSlots), isNew)
  return a ? ok(...r.events, { type: 'encounter/outcome', outcome: a }) : r
}

function commandRaw(contentData: Content, gameState: GameState, actor: Actor, b: Command, rng: Rng, hooks?: RuleHooks): Result {
  // Released player characters count as game data from here on (E-70)
  const c = withCharacters(contentData, gameState.characters, gameState.heirSlots)
  const gmOnly = () => (actor.role === 'gm' ? null : fail('Das darf nur die Spielleitung.'))
  // Exploration without combat (E-132): no turns, no attacks – only free actions
  if (
    exploredFree(gameState) &&
    'id' in b &&
    !ALLOWED_IN_EXPLORATION.has(b.type) &&
    !EXPLORATION_COMMANDS.has(b.type) &&
    !['gm_unit', 'cancel_check', 'image_crop'].includes(b.type)
  )
    return fail('Das geht nur im Kampf.')
  if (exploredFree(gameState) && ['end_phase', 'enemy_turn', 'begin_combat', 'deploy'].includes(b.type)) return fail('Das geht nur im Kampf.')
  if (EXPLORATION_COMMANDS.has(b.type)) return explorationCommand(c, gameState, actor, b as ExplorationCommand, rng)
  switch (b.type) {
    case 'start_encounter': {
      const no = gmOnly()
      if (no) return no
      if (gameState.conversation) return fail('Erst das Gespräch beenden, dann die Begegnung starten.')
      if (gameState.exploration) return fail('Während der Erkundung beginnt der Kampf auf der Karte („Kampf hier beginnen“).')
      const units = encounterUnits(c, gameState, b.encounter, b.startZone, b.participants)
      if (typeof units === 'string') return fail(units)
      const enc = c.encounters.get(b.encounter)!
      // Setup (E-104): start tiles of the chosen zone; the players rearrange, the GM starts the fight
      const zone = c.maps.get(enc.map)!.zones.find((z) => z.id === (b.startZone ?? enc.startZones[0]))
      const deployment = b.deployment && zone ? zone.tiles.map(([x, y]) => `${x},${y}`) : undefined
      const start: GameEvent = {
        type: 'encounter/started',
        encounter: b.encounter,
        map: enc.map,
        units,
        noRetreat: b.encounter.startsWith('oneshot'),
        ...(deployment ? { deployment } : {}),
        ...(b.starts === 'enemy' ? { starts: 'enemy' as const } : {}),
      }
      // Without a setup phase the fight starts immediately: auras with a chance for the first phase (E-123)
      const auras = deployment ? null : auraRolls(c, apply(gameState, start), b.starts ?? 'player', rng)
      return ok(start, ...(auras ? [auras] : []))
    }
    case 'deploy': {
      if (!gameState.deployment) return fail('Der Kampf läuft schon – aufstellen geht nur davor.')
      const e = gameState.units[b.id]
      if (!e || !e.active || e.side !== 'player') return fail('Nur eigene Einheiten lassen sich aufstellen.')
      if (actor.role !== 'gm' && e.playerId !== actor.id) return fail(`${e.name} wird nicht von dir gesteuert.`)
      if (!gameState.deployment.includes(`${b.x},${b.y}`)) return fail('Nur auf die Startfelder.')
      const here = Object.values(gameState.units).find((u) => u.active && u.id !== e.id && u.x === b.x && u.y === b.y)
      if (here && here.side !== 'player') return fail('Dort steht ein Gegner.')
      return ok({ type: 'unit/deployed', id: e.id, x: b.x, y: b.y, ...(here ? { swap: { id: here.id, x: e.x, y: e.y } } : {}) })
    }
    case 'image_crop': {
      // GM: any image; player: only portrait/close-up of their own character (as when uploading, E-94)
      if (!isUnitImageKey(b.key)) return fail('Ausschnitte gibt es nur für Figuren- und Gegnerbilder.')
      const owner = imageCharacter(b.key)
      if (actor.role !== 'gm' && (!owner || gameState.characters[owner]?.owner !== actor.id)) return fail('Nur das Bild deiner eigenen Figur.')
      const a = b.crop
      if (a) {
        const valid =
          [a.x, a.y, a.w, a.h].every((v) => typeof v === 'number' && v >= 0 && v <= 1) && a.w > 0.02 && a.h > 0.02 && a.x + a.w <= 1.0001 && a.y + a.h <= 1.0001
        if (!valid || (a.form !== 'circle' && a.form !== 'square')) return fail('Ungültiger Ausschnitt.')
      }
      return ok({ type: 'image/crop', key: b.key, crop: a ? { x: a.x, y: a.y, w: a.w, h: a.h, form: a.form } : null })
    }
    case 'open_barrier': {
      const no = gmOnly()
      if (no) return no
      const e = gameState.units[b.id]
      if (!e?.barrier) return fail('Diese Einheit hat keine Barriere.')
      if (!e.barrier.sealed) return fail('Die Barriere ist schon offen.')
      return ok({ type: 'barrier/opened', id: e.id })
    }
    case 'break_circle': {
      const no = gmOnly()
      if (no) return no
      const e = gameState.units[b.id]
      if (!e?.barrier) return fail('Diese Einheit hat keine Barriere.')
      if (e.barrier.circles <= 0) return fail('Alle Kreise sind schon gebrochen.')
      return ok({
        type: 'barrier/hit',
        id: e.id,
        damage: 0,
        circles: e.barrier.circles - 1,
        points: e.barrier.max,
        broken: 1,
        sealed: e.barrier.sealed,
        ...(b.reason ? { reason: b.reason } : {}),
      })
    }
    case 'announce': {
      const no = gmOnly()
      if (no) return no
      const e = gameState.units[b.id]
      if (!e || !e.active) return fail('Einheit nicht auf der Karte.')
      const o = gambitAnnounceable(c, gameState, e, b.ability).find((x) => x.id === b.option)
      if (!o) return fail('Diese Richtung bzw. dieses Ziel ist nicht möglich.')
      return ok({
        type: 'gambit/announced',
        announcement: { id: `a${gameState.seq}`, from: e.id, ability: b.ability, option: b.option, tiles: o.tiles ?? [], round: gameState.round },
      })
    }
    case 'execute_announced': {
      const no = gmOnly()
      if (no) return no
      const a = gameState.announcements?.find((x) => x.id === b.announcement)
      if (!a) return fail('Diese Ankündigung gibt es nicht mehr.')
      const e = checkCanAct(c, gameState, actor, a.from)
      if (typeof e === 'string') return fail(e)
      const w = resolveAnnounced(c, gameState, e, a.ability, a.option, rng)
      if (typeof w === 'string') return fail(w)
      return ok({ type: 'gambit/announcement_cleared', id: a.id }, w)
    }
    case 'discard_announcement': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.announcements?.some((x) => x.id === b.announcement)) return fail('Diese Ankündigung gibt es nicht mehr.')
      return ok({ type: 'gambit/announcement_cleared', id: b.announcement })
    }
    case 'close_target_announcement':
      if (!gameState.encounter || !gameState.targetAnnouncement) return fail('Gerade gibt es keine Zielansage.')
      return ok({ type: 'target/announcement_cleared' })
    case 'begin_combat': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.deployment) return fail('Der Kampf läuft schon.')
      const auras = auraRolls(c, gameState, gameState.phase, rng)
      return ok({ type: 'combat/started' }, ...(auras ? [auras] : []))
    }
    case 'request_check': {
      const no = gmOnly()
      if (no) return no
      const f = c.characters.get(b.character)
      if (!f) return fail('Diese Figur gibt es nicht.')
      const player = controllerOf(gameState, b.character)
      return ok({
        type: 'check/requested',
        request: {
          id: `pa${gameState.seq}`,
          character: b.character,
          player,
          value: b.value,
          difficulty: b.difficulty,
          ...(b.skill ? { skill: b.skill } : {}),
          ...(b.bonus ? { bonus: b.bonus } : {}),
          ...(b.note ? { note: b.note } : {}),
        },
      })
    }
    case 'request_group_check': {
      const no = gmOnly()
      if (no) return no
      const people = [...new Set(b.characters)]
      if (people.length < 2) return fail('Eine Gruppenprobe braucht mindestens zwei Figuren.')
      if (people.some((p) => !c.characters.has(p))) return fail('Diese Figur gibt es nicht.')
      const group = `gp${gameState.seq}`
      return ok(
        ...people.map((who, i) => ({
          type: 'check/requested' as const,
          ...(i === 0 ? { groupSize: people.length } : {}),
          request: {
            id: `${group}_${i}`,
            character: who,
            player: controllerOf(gameState, who),
            value: b.value,
            difficulty: b.difficulty,
            group,
            ...(b.skill ? { skill: b.skill } : {}),
            ...(b.bonus ? { bonus: b.bonus } : {}),
            ...(b.note ? { note: b.note } : {}),
          },
        })),
      )
    }
    case 'help_check': {
      const a = gameState.checkRequests?.find((x) => x.id === b.request)
      if (!a) return fail('Diese Probe ist nicht mehr offen.')
      if (!c.characters.has(b.helper)) return fail('Diese Figur gibt es nicht.')
      if (b.helper === a.character) return fail('Die Figur würfelt selbst.')
      if (actor.role !== 'gm' && controllerOf(gameState, b.helper) !== actor.id) return fail('Du kannst nur mit deinen eigenen Figuren helfen.')
      const has = a.helpers?.includes(b.helper) ?? false
      if (b.remove) return has ? ok({ type: 'check/helper', request: a.id, helper: b.helper, add: false }) : fail('Diese Figur hilft nicht.')
      if (has) return fail('Diese Figur hilft schon.')
      if ((a.helpers?.length ?? 0) >= CHECK_MAX_HELPERS) return fail(`Mehr als ${CHECK_MAX_HELPERS} Helfer bringen nichts.`)
      return ok({ type: 'check/helper', request: a.id, helper: b.helper, add: true })
    }
    case 'opposed_check': {
      const no = gmOnly()
      if (no) return no
      const [fa, fb] = [c.characters.get(b.character), c.characters.get(b.against)]
      if (!fa || !fb) return fail('Diese Figur gibt es nicht.')
      if (fa.id === fb.id) return fail('Eine Figur kann nicht gegen sich selbst würfeln.')
      const side = (f: typeof fa, value: string) => {
        const chance = probeChance({ value: checkValue(c, f.id, value), difficulty: 'normal' })
        const r = rollProbe(chance, rng)
        return { who: f.name.split(' ')[0]!, value: STAT_LABELS[value] ?? value, chance, roll: r.roll, success: r.success }
      }
      const a = side(fa, b.value)
      const d = side(fb, b.againstValue)
      return ok({ type: 'check/opposed', from: actor.name, a, b: d, winner: opposedWinner(a, d), ...(b.note ? { note: b.note.trim() } : {}) })
    }
    case 'roll_dice': {
      if (![2, 3, 4, 6, 8, 10, 12, 20, 100].includes(b.sides)) return fail('Diesen Würfel gibt es nicht.')
      const results = Array.from({ length: b.count }, () => rollDie(rng, b.sides))
      return ok({ type: 'dice/rolled', from: actor.name, sides: b.sides, results, total: results.reduce((x, y) => x + y, 0) })
    }
    case 'cancel_check': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.checkRequests?.some((a) => a.id === b.id)) return fail('Diese Anfrage gibt es nicht mehr.')
      return ok({ type: 'check/cancelled', id: b.id }, ...scriptAfterCheck(c, gameState, b.id, null))
    }
    case 'open_conversation': {
      const no = gmOnly()
      if (no) return no
      if (gameState.encounter) return fail('Während einer Begegnung gibt es kein Gespräch auf der Bühne.')
      if (gameState.conversation) return fail('Es läuft schon ein Gespräch. Erst beenden.')
      const people = [...new Set(b.participants)]
      const unknown = people.find((p) => !c.characters.has(p))
      if (unknown) return fail('Diese Figur gibt es nicht.')
      if (b.backdrop && !c.scenes.has(b.backdrop)) return fail('Diese Szene gibt es nicht.')
      const title = b.title.trim()
      if (!title) return fail('Bitte einen Titel angeben.')
      const steps = b.script && b.backdrop ? (c.scenes.get(b.backdrop)?.script ?? []) : []
      if (b.script && steps.length === 0) return fail('Diese Szene hat kein Drehbuch.')
      const missing = [...new Set(steps.map((x) => x.who).filter((w): w is string => !!w))].filter((w) => !people.includes(w))
      if (missing.length)
        return fail(`Im Drehbuch sprechen Figuren, die nicht im Gespräch sind: ${missing.map((m) => c.characters.get(m)?.name ?? m).join(', ')}.`)
      const support = b.script && b.backdrop ? c.scenes.get(b.backdrop)?.support : undefined
      return ok(...(support ? [{ type: 'bond/talk' as const, scene: b.backdrop! }] : []), {
        type: 'conversation/started',
        id: `ge${gameState.seq}`,
        title,
        backdrop: b.backdrop ?? null,
        participants: people,
        playersMaySpeak: true,
        ...(steps.length ? { script: { scene: b.backdrop!, cursor: steps[0]!.id, pending: null } } : {}),
      })
    }
    case 'chapters_set': {
      const no = gmOnly()
      if (no) return no
      if (b.chapters.some((x) => !x.title.trim())) return fail('Jedes Kapitel braucht einen Titel.')
      return ok({ type: 'chapters/changed', chapters: b.chapters })
    }
    case 'chapter_finish': {
      const no = gmOnly()
      if (no) return no
      const ch = gameState.chapters?.find((x) => x.id === b.id)
      if (!ch) return fail('Dieses Kapitel gibt es nicht.')
      if (ch.done) return fail('Das Kapitel ist schon abgeschlossen.')
      return ok(
        { type: 'chapters/changed', chapters: gameState.chapters!.map((x) => (x.id === b.id ? { ...x, done: true } : x)) },
        {
          type: 'chronicle/drafted',
          draft: { id: `cd${gameState.seq}`, kind: 'event', title: `${ch.title}: abgeschlossen`, text: ch.summary, when: ch.title },
        },
      )
    }
    case 'chronicle_add': {
      const no = gmOnly()
      if (no) return no
      const title = b.title.trim()
      if (!title) return fail('Bitte einen Titel angeben.')
      return ok({
        type: 'chronicle/added',
        entry: {
          id: `ch${gameState.seq}`,
          kind: b.kind,
          title,
          text: b.text.trim(),
          when: b.when.trim(),
          hidden: b.hidden ?? false,
          ...(b.kind === 'quest' ? { quest: b.quest ?? 'open' } : {}),
        },
      })
    }
    case 'chronicle_edit': {
      const no = gmOnly()
      if (no) return no
      const old = gameState.chronicle?.find((e) => e.id === b.id)
      if (!old) return fail('Diesen Eintrag gibt es nicht.')
      const patch = { ...b.patch }
      if (patch.title !== undefined && !patch.title.trim()) return fail('Der Titel darf nicht leer sein.')
      // A quest state only makes sense for quests; a quest always has one
      if ((patch.kind ?? old.kind) === 'quest') patch.quest = patch.quest ?? old.quest ?? 'open'
      else if (patch.kind) delete patch.quest
      return ok({ type: 'chronicle/edited', id: b.id, patch })
    }
    case 'chronicle_remove': {
      const no = gmOnly()
      if (no) return no
      return gameState.chronicle?.some((e) => e.id === b.id) ? ok({ type: 'chronicle/removed', id: b.id }) : fail('Diesen Eintrag gibt es nicht.')
    }
    case 'chronicle_publish': {
      const no = gmOnly()
      if (no) return no
      const d = gameState.chronicleDrafts?.find((x) => x.id === b.draft)
      if (!d) return fail('Diesen Vorschlag gibt es nicht mehr.')
      const title = (b.title ?? d.title).trim()
      if (!title) return fail('Bitte einen Titel angeben.')
      return ok(
        {
          type: 'chronicle/added',
          entry: { id: `ch${gameState.seq}`, kind: d.kind, title, text: (b.text ?? d.text).trim(), when: (b.when ?? d.when).trim(), hidden: b.hidden ?? false },
        },
        { type: 'chronicle/draft_gone', id: d.id },
      )
    }
    case 'chronicle_discard': {
      const no = gmOnly()
      if (no) return no
      return gameState.chronicleDrafts?.some((x) => x.id === b.draft)
        ? ok({ type: 'chronicle/draft_gone', id: b.draft })
        : fail('Diesen Vorschlag gibt es nicht mehr.')
    }
    case 'grant_gold': {
      const no = gmOnly()
      if (no) return no
      if (b.amount === 0) return fail('Null Gold ändern nichts.')
      const who = b.character === null ? Object.values(gameState.characters).filter((f) => f.status === 'released') : [gameState.characters[b.character]]
      const people = who.filter((f): f is NonNullable<typeof f> => !!f && f.status === 'released')
      if (people.length === 0) return fail('Diese Figur ist nicht freigegeben.')
      return ok(...people.map((f) => ({ type: 'gold/changed' as const, character: f.id, delta: b.amount, reason: 'Spielleitung' })))
    }
    case 'add_loot': {
      const no = gmOnly()
      if (no) return no
      if (b.items.some((i) => priceOf(c, i) === null && !c.items.has(i) && !c.weapons.has(i))) return fail('Unbekannter Gegenstand.')
      return ok({ type: 'loot/added', items: b.items })
    }
    case 'claim_loot': {
      const item = gameState.loot?.[b.index]
      if (!item) return fail('Diese Beute gibt es nicht mehr.')
      const f = gameState.characters[b.character]
      if (!f || f.status !== 'released') return fail('Diese Figur ist nicht freigegeben.')
      if (actor.role !== 'gm' && controllerOf(gameState, f.id) !== actor.id) return fail('Beute nimmst du nur für deine eigenen Figuren.')
      return ok({ type: 'loot/taken', index: b.index }, receive(gameState, f.id, item))
    }
    case 'open_shop': {
      const no = gmOnly()
      if (no) return no
      if (gameState.encounter) return fail('Während einer Begegnung gibt es keinen Laden.')
      const name = b.name.trim()
      if (!name) return fail('Bitte dem Laden einen Namen geben.')
      const stock = b.stock.map((l) => ({ item: l.item, count: l.count ?? null }))
      const bad = stock.find((l) => priceOf(c, l.item) === null)
      if (bad) return fail(`${nameOfThing(c, bad.item)} hat keinen Preis und kann nicht verkauft werden.`)
      return ok({ type: 'shop/opened', name, stock })
    }
    case 'close_shop': {
      const no = gmOnly()
      if (no) return no
      return gameState.shop ? ok({ type: 'shop/closed' }) : fail('Es ist kein Laden offen.')
    }
    case 'buy': {
      const shop = gameState.shop
      if (!shop) return fail('Es ist kein Laden offen.')
      const f = gameState.characters[b.character]
      if (!f || f.status !== 'released') return fail('Diese Figur ist nicht freigegeben.')
      if (actor.role !== 'gm' && controllerOf(gameState, f.id) !== actor.id) return fail('Du kaufst nur für deine eigenen Figuren.')
      const line = shop.stock.find((l) => l.item === b.item)
      if (!line || (line.count !== null && line.count <= 0)) return fail('Das gibt es hier nicht (mehr).')
      const price = priceOf(c, b.item)
      if (price === null) return fail('Das hat keinen Preis.')
      if ((f.gold ?? 0) < price) return fail(`Zu wenig Gold: ${nameOfThing(c, b.item)} kostet ${price}, ${f.creation.name.split(' ')[0]} hat ${f.gold ?? 0}.`)
      const stock = shop.stock.map((l) => (l === line && l.count !== null ? { ...l, count: l.count - 1 } : l))
      return ok({ type: 'gold/changed', character: f.id, delta: -price, reason: `Kauf: ${nameOfThing(c, b.item)}` }, receive(gameState, f.id, b.item), {
        type: 'shop/stock',
        stock,
      })
    }
    case 'sell': {
      if (!gameState.shop) return fail('Es ist kein Laden offen.')
      const f = gameState.characters[b.character]
      if (!f || f.status !== 'released') return fail('Diese Figur ist nicht freigegeben.')
      if (actor.role !== 'gm' && controllerOf(gameState, f.id) !== actor.id) return fail('Du verkaufst nur, was deine Figuren tragen.')
      const item = f.inventory[b.index]
      if (!item) return fail('Diesen Gegenstand gibt es nicht.')
      const price = sellPriceOf(c, item)
      if (price === null) return fail('Dafür zahlt der Laden nichts.')
      if (c.weapons.has(item) && f.inventory.filter((x) => c.weapons.has(x)).length <= 1) return fail('Die letzte Waffe behält die Figur.')
      const inventory = f.inventory.filter((_, i) => i !== b.index)
      return ok(
        { type: 'gold/changed', character: f.id, delta: price, reason: `Verkauf: ${nameOfThing(c, item)}` },
        { type: 'character/inventory', character: f.id, inventory, konvoi: gameState.konvoi },
      )
    }
    case 'award_bond': {
      const no = gmOnly()
      if (no) return no
      const [p, q] = b.pair
      if (p === q) return fail('Eine Figur kann keine Bindung mit sich selbst haben.')
      if (!c.characters.has(p) || !c.characters.has(q)) return fail('Diese Figur gibt es nicht.')
      if (b.points === 0) return fail('Null Punkte ändern nichts.')
      return ok(bondGrowth(gameState, p, q, b.points, 'Spielleitung'))
    }
    case 'script_next': {
      const no = gmOnly()
      if (no) return no
      const run = gameState.conversation?.script
      if (!run) return fail('Es läuft kein Drehbuch.')
      if (run.pending) return fail('Das Drehbuch wartet auf eine Antwort oder einen Wurf.')
      const steps = c.scenes.get(run.scene)?.script ?? []
      const i = steps.findIndex((x) => x.id === run.cursor)
      const step = steps[i]
      if (!step) return fail('Das Drehbuch ist zu Ende.')
      if (step.type === 'line') {
        return ok(
          { type: 'conversation/line', who: step.who, text: step.text, by: null },
          { type: 'conversation/script', script: { ...run, cursor: stepAfter(steps, i, step.next) } },
        )
      }
      if (step.type === 'choice')
        return ok({
          type: 'conversation/script',
          script: { ...run, cursor: step.id, pending: { type: 'choice', step: step.id, who: step.who, options: step.options.map((o) => o.text) } },
        })
      const request = `sk${gameState.seq}`
      return ok(
        {
          type: 'check/requested',
          request: { id: request, character: step.who, player: controllerOf(gameState, step.who), value: step.value, difficulty: step.difficulty },
        },
        { type: 'conversation/script', script: { ...run, cursor: step.id, pending: { type: 'check', request } } },
      )
    }
    case 'script_choose': {
      const run = gameState.conversation?.script
      const steps = run ? (c.scenes.get(run.scene)?.script ?? []) : []
      const i = steps.findIndex((x) => x.id === run?.cursor)
      const step = steps[i]
      if (!run || run.pending?.type !== 'choice' || step?.type !== 'choice') return fail('Gerade gibt es nichts zu wählen.')
      const owner = controllerOf(gameState, step.who)
      if (actor.role !== 'gm' && owner !== actor.id) return fail('Diese Antwort gibt der Spieler der angesprochenen Figur.')
      const option = step.options[b.option]
      if (!option) return fail('Diese Antwort gibt es nicht.')
      return ok(
        { type: 'conversation/line', who: step.who, text: option.text, by: actor.role === 'gm' ? null : actor.id },
        { type: 'conversation/script', script: { ...run, cursor: stepAfter(steps, i, option.next), pending: null } },
      )
    }
    case 'script_leave': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.conversation?.script) return fail('Es läuft kein Drehbuch.')
      return ok({ type: 'conversation/script', script: null })
    }
    case 'say': {
      const talk = gameState.conversation
      if (!talk) return fail('Es läuft kein Gespräch.')
      const text = b.text.trim()
      if (!text) return fail('Leere Nachricht.')
      if (actor.role === 'gm') {
        if (b.character !== null && !talk.participants.includes(b.character)) return fail('Diese Figur ist nicht im Gespräch.')
      } else {
        if (!talk.playersMaySpeak) return fail('Die Spielleitung hat das Sprechen gerade nicht freigegeben.')
        if (b.character === null || !talk.participants.includes(b.character))
          return fail('Du kannst nur als deine Figur sprechen, und sie muss im Gespräch sein.')
        if (controllerOf(gameState, b.character) !== actor.id) return fail('Diese Figur wird nicht von dir gesteuert.')
      }
      return ok({ type: 'conversation/line', who: b.character, text: text.slice(0, 1000), by: actor.role === 'gm' ? null : actor.id })
    }
    case 'conversation_settings': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.conversation) return fail('Es läuft kein Gespräch.')
      return ok({ type: 'conversation/settings', playersMaySpeak: b.playersMaySpeak })
    }
    case 'close_conversation': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.conversation) return fail('Es läuft kein Gespräch.')
      return ok({ type: 'conversation/ended' })
    }
    case 'show_scene': {
      const no = gmOnly()
      if (no) return no
      if (!c.scenes.has(b.scene)) return fail('Diese Szene gibt es nicht.')
      const an = b.on && b.on.length ? [...new Set(b.on)] : null
      return ok({ type: 'scene/shown', scene: b.scene, on: an })
    }
    case 'end_scene': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.scene) return fail('Es wird gerade keine Szene gezeigt.')
      return ok({ type: 'scene/ended' })
    }
    case 'make_camp': {
      const no = gmOnly()
      if (no) return no
      if (gameState.encounter) return fail('Erst die Begegnung beenden, dann das Lager aufschlagen.')
      const hp = campHp(c, gameState)
      return ok({ type: 'camp/made', ...(hp ? { hp } : {}) })
    }
    case 'break_camp': {
      const no = gmOnly()
      if (no) return no
      return gameState.camp ? ok({ type: 'camp/broken' }) : fail('Die Gruppe lagert nicht.')
    }
    case 'end_encounter':
      return (
        gmOnly() ??
        ok(...rewardEvents(c, gameState), ...encounterDraft(c, gameState), ...idleProgress(c, gameState, rng), {
          type: 'encounter/ended',
          ...(gameState.outcome ? { outcome: gameState.outcome.kind } : {}),
          ...outList(c, gameState),
        })
      )
    case 'encounter_outcome': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.encounter) return fail('Es läuft keine Begegnung.')
      if (b.kind === null) return gameState.outcome ? ok({ type: 'encounter/outcome', outcome: null }) : fail('Es steht noch kein Ausgang fest.')
      const reason = b.reason?.trim().slice(0, 200)
      return ok({ type: 'encounter/outcome', outcome: { kind: b.kind, ...(reason ? { reason } : {}) } })
    }
    case 'assign': {
      const no = gmOnly()
      if (no) return no
      if (!c.characters.has(b.character)) return fail(`Figur ${b.character} gibt es nicht.`)
      return ok({ type: 'assignment/set', character: b.character, player: b.player, ...(b.playerName ? { playerName: b.playerName } : {}) })
    }
    case 'move': {
      const canto = gameState.units[b.id]
      const e = canto?.hasActed && (canto.rest ?? 0) > 0 && canAct(c, canto) ? canto : checkCanAct(c, gameState, actor, b.id)
      if (typeof e === 'string') return fail(e)
      if (e === canto && e.hasActed) {
        const d = mayControl(gameState, actor, e)
        if (d) return fail(d)
      } else if (e.hasMoved) return fail(`${e.name} hat sich schon bewegt.`)
      const cost = moveRange(c, gameState, e.id).get(`${b.x},${b.y}`)
      if (cost === undefined) return fail('Dieses Feld ist nicht erreichbar.')
      const cloud = cloudAt(gameState, b.x, b.y)
      const enters = cloud && cloudAt(gameState, e.x, e.y)?.id !== cloud.id
      // Whoever enters a cloud has rolled: this turn cannot be undone
      const moved: GameEvent = { type: 'unit/moved', id: e.id, x: b.x, y: b.y, cost, ...(enters ? { final: true } : {}) }
      return ok(moved, ...(enters ? cloudRoll(c, apply(gameState, moved), cloud, { ...e, x: b.x, y: b.y }, rng, 'betreten') : []))
    }
    case 'undo_turn': {
      const e = checkCanAct(c, gameState, actor, b.id)
      if (typeof e === 'string') return fail(e)
      if (!e.hasMoved) return fail(`${e.name} hat sich noch nicht bewegt.`)
      if (!e.before) return fail(`Der Zug von ${e.name} lässt sich nicht mehr zurücknehmen.`)
      const [x, y] = e.before
      if (Object.values(gameState.units).some((u) => u.active && u.id !== e.id && u.x === x && u.y === y)) return fail('Das alte Feld ist inzwischen besetzt.')
      return ok({ type: 'unit/withdrawn', id: e.id, x, y })
    }
    case 'switch_weapon': {
      const e = gameState.units[b.id]
      if (!e) return fail('Diese Einheit gibt es nicht.')
      const d = mayControl(gameState, actor, e)
      if (d) return fail(d)
      if (!weaponsOf(c, e).includes(b.weapon)) return fail('Diese Waffe hat die Einheit nicht.')
      return ok({ type: 'unit/weapon', id: e.id, weapon: b.weapon })
    }
    case 'attack':
      return attack(c, gameState, actor, b, rng)
    case 'heal': {
      const e = checkCanAct(c, gameState, actor, b.id)
      if (typeof e === 'string') return fail(e)
      const target = gameState.units[b.target]
      if (!target || target.side !== e.side || !target.active) return fail('Nur verbündete Einheiten auf der Karte können geheilt werden.')
      const staff = c.weapons.get(b.staff)
      if (!staff || staff.kind !== 'staff' || !weaponsOf(c, e).includes(staff.id))
        return fail(staff?.spell ? `${staff.name} ist für diese Begegnung aufgebraucht.` : 'Dafür braucht es einen Stab oder Heilzauber.')
      const [min, max] = range(c, gameState, e.id, staff.id)
      const d = manhattan(e, target)
      if (d < min || d > max) return fail(`${target.name} ist außer Reichweite von ${staff.name} (${min}–${max}).`)
      if (target.downed && outByCounter(c, target)) return fail(outText(c, target))
      if (target.downed && target.stoodUpUsed) return fail(`${target.name} ist in diesem Kampf schon einmal durch Heilen aufgestanden.`)
      if (!target.downed && target.hp >= target.maxHp) return fail(`${target.name} hat volle HP.`)
      const healer = combatUnit(c, gameState, e.id, staff.id)
      // Healing abilities with a chance (E-123): bonus or free healing spell
      const triggered: string[] = []
      let extra = 0
      let free = false
      for (const fx of healer.effects ?? []) {
        if (fx.type !== 'healing' || !fx.chance) continue
        if (fx.free && !staff.spell) continue
        const chance = chanceOf(fx.chance, healer.stats)
        const roll = rollD100(rng)
        if (roll > chance) continue
        extra += fx.plus
        if (fx.free) free = true
        triggered.push(`${abilityName(c, fx)} (${roll} gegen ${chance} %)`)
      }
      const amount = healAmount(healer, toWeapon(staff)) + healingBonus(healer.effects ?? []) + extra
      const hpAfter = Math.min(target.maxHp, target.hp + amount)
      // Care: a healer also heals themselves for a share of it
      const self = (healer.effects ?? []).reduce((m, fx) => (fx.type === 'healing' ? Math.max(m, fx.selfPercent ?? 0) : m), 0)
      const plus = self && target.id !== e.id ? Math.floor(((hpAfter - target.hp) * self) / 100) : 0
      const healing: Extract<GameEvent, { type: 'healing' }> = {
        type: 'healing',
        from: e.id,
        target: target.id,
        staff: staff.id,
        amount: hpAfter - target.hp,
        hpAfter,
        standsUp: target.downed !== null,
        ...(staff.spell && staff.uses > 0 && e.source.kind === 'character' && !free ? { consumption: 1 } : {}),
        ...(triggered.length ? { triggered } : {}),
        ...(plus > 0 && e.hp < e.maxHp ? { selfHpAfter: Math.min(e.maxHp, e.hp + plus) } : {}),
      }
      return ok(healing, ...remainingAfterAction(c, e), ...healProgress(c, gameState, healing, rng))
    }
    case 'rouse': {
      const e = checkCanAct(c, gameState, actor, b.id)
      if (typeof e === 'string') return fail(e)
      const target = gameState.units[b.target]
      if (!target || target.side !== e.side || !target.active) return fail('Nur Verbündete lassen sich wachrütteln.')
      if (manhattan(e, target) !== 1) return fail('Wachrütteln geht nur bei benachbarten Einheiten.')
      // Every raised counter that can be roused drops by its amount
      const raised = Object.keys(target.counters ?? {}).filter((id) => counterOf(target, id) > 0 && (c.counters.get(id)?.rouse ?? 0) > 0)
      if (!raised.length) return fail(`${target.name} muss nicht wachgerüttelt werden.`)
      let counters = target.counters ?? {}
      for (const id of raised) counters = changeCounter(c, { counters }, id, -c.counters.get(id)!.rouse)
      return ok({ type: 'roused', from: e.id, target: target.id, counters })
    }
    case 'wait': {
      const e = checkCanAct(c, gameState, actor, b.id)
      if (typeof e === 'string') return fail(e)
      return ok({ type: 'waited', id: e.id })
    }
    case 'end_phase': {
      if (!gameState.encounter) return fail('Es läuft keine Begegnung.')
      // Only the GM ends a phase, so no player cuts the others' turns short (Phase 5 decision)
      if (actor.role !== 'gm') return fail('Die Phase beendet die Spielleitung.')
      if (gameState.deployment) return fail('Erst den Kampf beginnen.')
      return ok(...changePhase(c, gameState, rng))
    }
    case 'gm_unit': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.units[b.id]) return fail('Diese Einheit gibt es nicht.')
      return ok({ type: 'gm/unit', id: b.id, patch: b.patch })
    }
    case 'check': {
      if (b.request) {
        const a = gameState.checkRequests?.find((x) => x.id === b.request)
        if (!a) return fail('Diese Probe ist nicht mehr offen.')
        if (actor.role !== 'gm' && a.player !== actor.id) return fail('Diese Probe ist für jemand anderen.')
        const p = requestedCheck(c, gameState, a)
        const r = rollProbe(p.chance, rng)
        return ok(
          {
            type: 'check',
            from: actor.name,
            who: p.who,
            value: p.statName,
            chance: p.chance,
            roll: r.roll,
            success: r.success,
            large: r.great,
            patzer: r.fumble,
            request: a.id,
            ...(a.group ? { group: a.group } : {}),
            ...(p.helpers ? { helpers: p.helpers } : {}),
            ...(p.note ? { note: p.note } : {}),
          },
          ...groupSummary(gameState, a, r.success),
          ...scriptAfterCheck(c, gameState, a.id, r.success),
        )
      }
      // Free checks: players roll only for figures they control; the name comes from the content, not from the client
      let who = b.who
      if (actor.role !== 'gm') {
        const f = b.character ? c.characters.get(b.character) : undefined
        if (!f || controllerOf(gameState, f.id) !== actor.id) return fail('Proben würfelst du nur für deine eigenen Figuren.')
        who = f.name.split(' ')[0]!
      }
      const chance = probeChance({
        value: b.number,
        difficulty: b.difficulty,
        skill: b.skill ?? 0,
        helpers: b.helper ?? 0,
        bonus: b.bonus ?? 0,
      })
      const r = rollProbe(chance, rng)
      return ok({
        type: 'check',
        from: actor.name,
        who,
        value: b.value,
        chance,
        roll: r.roll,
        success: r.success,
        large: r.great,
        patzer: r.fumble,
        ...(b.note ? { note: b.note } : {}),
      })
    }
    case 'chat': {
      const text = b.text.trim().slice(0, 1000)
      if (!text) return fail('Leere Nachricht.')
      const an = b.on?.length ? [...new Set(b.on)] : undefined
      return ok({
        type: 'chat',
        from: actor.name,
        fromId: actor.role === 'gm' ? null : actor.id,
        text,
        ...(b.gmOnly ? { gmOnly: true } : {}),
        ...(an && !b.gmOnly ? { on: an, ...(b.toNames ? { toNames: b.toNames.slice(0, an.length) } : {}) } : {}),
      })
    }
    case 'enemy_turn': {
      const no = gmOnly()
      if (no) return no
      if (!gameState.encounter) return fail('Es läuft keine Begegnung.')
      if (gameState.phase !== 'enemy') return fail('Gegner ziehen in der Gegnerphase.')
      const ids = b.id ? [b.id] : openEnemies(c, gameState).map((e) => e.id)
      let s = gameState
      const out: GameEvent[] = []
      // Once the encounter is decided (e.g. the last hero falls), the remaining enemies stop; what happened so far stays
      enemy: for (const id of ids) {
        // Bosses with several turns (E-99): on "Alle ausführen" (execute all) all turns, otherwise one
        const turns = b.id ? 1 : (s.units[id]?.turnsPerPhase ?? 1)
        for (let turn = 0; turn < turns; turn++) {
          const v = enemySuggestion(c, s, id)
          if (!v) {
            if (b.id && turn === 0) return fail('Dieser Gegner kann nicht mehr handeln.')
            break
          }
          const e = s.units[id]!
          const steps: Command[] = []
          if (v.tile[0] !== e.x || v.tile[1] !== e.y) steps.push({ type: 'move', id, x: v.tile[0], y: v.tile[1] })
          steps.push(
            v.ability
              ? { type: 'use_ability', id, ability: v.ability.id, ...(v.ability.target ? { target: v.ability.target } : {}) }
              : v.attack
                ? { type: 'attack', id, target: v.attack.target, weapon: v.attack.weapon }
                : { type: 'wait', id },
          )
          for (const step of steps) {
            if (s.outcome) break enemy
            const r = executeCommand(contentData, s, actor, step, rng)
            if (!r.ok) return fail(`${e.name}: ${r.error}`)
            for (const ev of r.events) {
              s = apply(s, ev)
              out.push(ev)
            }
          }
          if (s.outcome) break enemy
        }
      }
      return out.length ? ok(...out) : fail('Kein Gegner kann in dieser Phase noch handeln.')
    }
    case 'plugin_action': {
      if (!hooks) return fail('Plugin-Aktionen laufen nur auf dem Server.')
      if (!c.packs.includes(b.plugin)) return fail('Dieses Plugin ist nicht eingeschaltet.')
      const e = checkCanAct(c, gameState, actor, b.id)
      if (typeof e === 'string') return fail(e)
      if (b.target && !gameState.units[b.target]?.active) return fail('Dieses Ziel gibt es nicht.')
      const ctx = { ...ruleContext(gameState, 'action', e.id, b.target), ...(b.x !== undefined && b.y !== undefined ? { tile: { x: b.x, y: b.y } } : {}) }
      const answer = hooks.action(b.plugin, b.action, ctx, rng)
      if ('error' in answer) return fail(answer.error)
      const ev = pluginEvent(c, gameState, b.plugin, `action:${b.action}`, answer, e.id)!
      if (ev.error) return fail(ev.error)
      return ok(ev, ...remainingAfterAction(c, e))
    }
    default:
      if (ACTION_COMMANDS.has(b.type)) return actionCommand(c, gameState, actor, b as ActionCommand, rng)
      if (CHARACTER_COMMANDS.has(b.type)) return characterCommand(c, gameState, actor, b as CharacterCommand, rng)
      return fail('Unbekannter Befehl.')
  }
}
