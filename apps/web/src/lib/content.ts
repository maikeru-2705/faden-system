/** Game data in the browser (the same as on the server) and small display helpers. */
import { useSyncExternalStore } from 'react'
import {
  ContentError,
  availablePlugins,
  type Plugin,
  legacyCounters,
  applyTermsToLabels,
  coreData,
  loadContent,
  withOwnContent,
  type Content,
  type TermsChange,
  CHECK_DIFFICULTY_LABEL,
} from '@faden/content'
import {
  withCharacters,
  hitStatus as hitStatusIn,
  SUPPORT_NAMES,
  STAT_LABELS,
  STATUS_NAME,
  type UnitState,
  type GameEvent,
  type StoredEvent,
  type GameState,
  countersText,
  outByCounter,
  sameCounters,
  type PluginActionInfo,
} from '@faden/game'

/**
 * Classes, weapons etc. are built in; maps and encounters come live from the server (E-66),
 * because the GM can change them in the workshop. `content` is a live binding: after
 * `inhaltSetzen` all modules see the new state.
 */
/** Core rules data plus the campaign's rule packs (they come with the content from the server). */
let core = coreData()
let coreKey = JSON.stringify([[], []])
export let content: Content = loadContent(withOwnContent(core, {}))
/** Game data incl. released player characters of this state (for all rule calls with game state). */
/** `basis`: pass the content object a memo depends on (it is replaced as a whole when new content arrives). */
export const contentFor = (s: GameState, base: Content = content): Content => withCharacters(base, s.characters, s.heirSlots)
/** Heroes for combat dialogues (E-133): heirs, companions and released player characters. */
export const heroOptions = (s: GameState) => [...contentFor(s).characters.values()].map((f) => ({ id: f.id, name: f.name }))

type OwnContent = {
  maps: unknown[]
  encounters: unknown[]
  scenes?: unknown[]
  abilities?: unknown[]
  combatArts?: unknown[]
  weapons?: unknown[]
  items?: unknown[]
  characters?: unknown[]
  enemies?: unknown[]
  categories?: unknown[]
  classes?: unknown[]
  /** The campaign's own plugins. */
  plugins?: Plugin[]
  /** Actions the switched-on plugins' rule scripts offer. */
  pluginActions?: PluginActionInfo[]
  packs?: readonly string[]
  terms?: TermsChange
}
/** Most recently loaded custom workshop content (for validating drafts). */
let own: OwnContent = { maps: [], encounters: [] }

/**
 * Validates a workshop draft with the same rules as the server before it is saved.
 * Returns the problems concerning this entry (empty = fine).
 */
export function checkDraft(kind: 'characters' | 'enemies' | 'weapons' | 'items', data: { id: string }): string[] {
  const old = (own[kind] ?? []).filter((x) => (x as { id?: string }).id !== data.id)
  try {
    loadContent(withOwnContent(core, { ...own, [kind]: [...old, data] }))
    return []
  } catch (err) {
    if (!(err instanceof ContentError)) return [(err as Error).message]
    const ownProblems = err.problems.filter((p) => p.includes(data.id))
    return ownProblems.length ? ownProblems : err.problems
  }
}

/** Actions the switched-on plugins offer (from the server; their scripts run there). */
export let pluginActions: readonly PluginActionInfo[] = []

let version = 0
const subscribers = new Set<() => void>()
const subscribeContent = (listener: () => void) => {
  subscribers.add(listener)
  return () => void subscribers.delete(listener)
}
/**
 * Counts up whenever new content arrives from the server. The components that call this re-render then;
 * editors list it in the dependencies of the effect that reloads their draft.
 */
export const useContentVersion = () =>
  useSyncExternalStore(
    subscribeContent,
    () => version,
    () => 0,
  )

export function setContent(contentData: OwnContent) {
  own = contentData
  pluginActions = contentData.pluginActions ?? []
  try {
    const packs = contentData.packs ?? []
    const plugins = contentData.plugins ?? []
    const key = JSON.stringify([packs, plugins])
    if (key !== coreKey) {
      core = coreData(packs, plugins)
      coreKey = key
    }
    core = { ...core, terms: contentData.terms ?? {} }
    content = loadContent(withOwnContent(core, contentData))
    applyTermsToLabels(content.terms)
    version++
    subscribers.forEach((l) => l())
  } catch (err) {
    // Better keep playing with the old state than crash the page
    console.error('Karten/Begegnungen vom Server sind fehlerhaft, alter Stand bleibt:', err)
  }
}

export const weaponName = (id: string) => content.weapons.get(id)?.name ?? id
/** Suffix after a weapon in selection lists: uses of a spell (E-121) or durability. */
export function weaponExtra(e: { durability: Record<string, number>; source: { kind: string } }, id: string): string {
  const w = content.weapons.get(id)
  if (!w || w.uses <= 0) return ''
  if (w.spell) return e.source.kind === 'character' ? ` (${e.durability[id] ?? w.uses}/${w.uses} Nutzungen)` : ''
  return ` (Hb ${e.durability[id] ?? 0}/${w.uses})`
}
export const artName = (id: string) => content.combatArts.get(id)?.name ?? id

const name = (s: GameState, id: string) => s.units[id]?.name ?? id

/** Status from a hit, short ("Erstarrung +1", "Festgesetzt" …) with the campaign's counters. */
export const hitStatus = (z: { status: string; levels: number }) => hitStatusIn(content, z)

/** Counters after an event, also for stored events from before counters (torpor). */
const countersIn = (ev: { counters?: Record<string, number>; torpor?: number }) => ev.counters ?? legacyCounters(ev.torpor)
/** "Erstarrung 2" for the log; a counter at 0 is named too ("Erstarrung 0"), so lowering shows. */
const countersLine = (m: Record<string, number> | undefined, before?: Record<string, number>) =>
  [...content.counters.values()]
    .filter((d) => (m?.[d.id] ?? 0) > 0 || (before?.[d.id] ?? 0) > 0)
    .map((d) => `${d.name} ${m?.[d.id] ?? 0}`)
    .join(', ')

/** A log entry as a German sentence. */
export function describe(e: StoredEvent, s: GameState): string {
  const ev: GameEvent = e.event
  switch (ev.type) {
    case 'encounter/started': {
      const name = content.encounters.get(ev.encounter)?.name
      const kind = ev.starts === 'enemy' ? ' Hinterhalt – die Gegner sind zuerst dran!' : ''
      return (name ? `Begegnung „${name}“ beginnt.` : 'Kampf!') + kind
    }
    case 'encounter/outcome':
      if (!ev.outcome) return 'Die Spielleitung nimmt den Ausgang zurück – weiter geht es.'
      return (ev.outcome.kind === 'victory' ? 'Sieg!' : 'Niederlage.') + (ev.outcome.reason ? ' ' + ev.outcome.reason : '')
    case 'encounter/ended': {
      const how = ev.outcome === 'victory' ? 'gewonnen' : ev.outcome === 'defeat' ? 'verloren' : 'abgebrochen'
      return s.exploration ? `Der Kampf ist vorbei (${how}) – die Erkundung geht weiter.` : `Die Begegnung ist beendet (${how}).`
    }
    case 'dialogue/shown': {
      const who = (sp: 'enemy' | 'hero') => name(s, sp === 'enemy' ? ev.enemies : ev.hero)
      return ev.rows.map((z) => `${who(z.speaker)}: „${z.text}“`).join(' · ')
    }
    case 'exploration/started':
      return `Erkundung: ${content.maps.get(ev.map)?.name ?? ev.map}.`
    case 'unit/dragged':
      return `${name(s, ev.id)} geht weiter.`
    case 'area/revealed': {
      const z = s.exploration ? content.maps.get(s.exploration.map)?.zones.find((x) => x.id === ev.area) : undefined
      return ev.revealed ? `Aufgedeckt: ${z && z.name !== 'Verdeckt' ? z.name : 'ein neuer Bereich'}.` : 'Ein Bereich liegt wieder im Dunkeln.'
    }
    case 'exploration/locked':
      return ev.locked ? 'Die Spielleitung hält die Bewegung an.' : 'Ihr könnt euch wieder frei bewegen.'
    case 'marker/placed':
      return ev.unit.side === 'enemy' ? `${ev.unit.name} taucht auf.` : `${ev.unit.name} ist dabei.`
    case 'marker/removed':
      return `${name(s, ev.id)} ist nicht mehr auf der Karte.`
    case 'exploration/ended':
      return 'Die Erkundung ist beendet.'
    case 'unit/deployed':
      return `${name(s, ev.id)} stellt sich auf${ev.swap ? ` (tauscht mit ${name(s, ev.swap.id)})` : ''}.`
    case 'image/crop':
      return ev.crop ? 'Ein Krit-Ausschnitt wurde gesetzt.' : 'Ein Krit-Ausschnitt wurde entfernt.'
    case 'combat/started':
      return 'Aufstellung beendet – der Kampf beginnt.'
    case 'target/announcement_cleared':
      return 'Ziel angesagt. Los geht’s!'
    case 'check/requested':
      return `Die SL fordert eine Probe: ${content.characters.get(ev.request.character)?.name.split(' ')[0] ?? ev.request.character} – ${STAT_LABELS[ev.request.value] ?? ev.request.value} (${CHECK_DIFFICULTY_LABEL[ev.request.difficulty]}).`
    case 'check/cancelled':
      return 'Die SL zieht eine Probe zurück.'
    case 'scene/shown': {
      const t = content.scenes.get(ev.scene)?.title
      return `Die SL zeigt ${ev.on ? 'einzelnen Spielern ' : ''}eine Szene${t ? `: „${t}“` : ''}.`
    }
    case 'scene/ended':
      return 'Die Szene ist vorbei.'
    case 'camp/made':
      return 'Die Gruppe schlägt ein Lager auf: alle sind wieder bei vollen Kräften, Wunden sind verheilt.'
    case 'assignment/set':
      return `${content.characters.get(ev.character)?.name.split(' ')[0] ?? ev.character} wird gespielt von ${ev.playerName ?? (ev.player ? 'einem Spieler' : 'der SL')}.`
    case 'unit/moved':
      return `${name(s, ev.id)} bewegt sich (${ev.cost} Bewegung).`
    case 'unit/withdrawn':
      return `${name(s, ev.id)} kehrt auf das alte Feld zurück.`
    case 'unit/relocated':
      return ev.kind === 'shove'
        ? `${name(s, ev.from)} stößt ${name(s, ev.target)} ein Feld weiter.`
        : ev.kind === 'reposition'
          ? `${name(s, ev.from)} stellt ${name(s, ev.target)} auf die andere Seite.`
          : ev.kind === 'swap_places'
            ? `${name(s, ev.from)} tauscht den Platz mit ${name(s, ev.target)}.`
            : `${name(s, ev.from)} weicht zurück und zieht ${name(s, ev.target)} mit (${SUPPORT_NAMES[ev.kind]}).`
    case 'unit/weapon':
      return `${name(s, ev.id)} nimmt ${weaponName(ev.weapon)}.`
    case 'combat': {
      const a = name(s, ev.attacker)
      const d = name(s, ev.defender)
      const parts = ev.strikes.map((st) => {
        const who = st.by === 'attacker' ? a : d
        const kind = st.followUp ? 'setzt nach' : st.by === 'attacker' ? 'greift an' : 'kontert'
        if (!st.hit) return `${who} ${kind} und verfehlt (${st.hitRoll})`
        const closed = st.status?.length ? ` → ${st.status.map(hitStatus).join(', ')}` : ''
        return `${who} ${kind}: ${st.crit ? 'KRIT! ' : ''}${st.damage} Schaden (${st.hitRoll})${closed}`
      })
      const fallCase = ev.follow.filter((f) => f.hp === 0).map((f) => `${name(s, f.id)} ${f.fallen ? 'fällt' : 'geht zu Boden'}.`)
      return `${a} gegen ${d}${ev.art ? ` (${artName(ev.art)})` : ''}: ${parts.join(' · ')}.${fallCase.length ? ' ' + fallCase.join(' ') : ''}`
    }
    case 'healing':
      return `${name(s, ev.from)} heilt ${name(s, ev.target)}${content.weapons.get(ev.staff)?.spell ? ` mit ${weaponName(ev.staff)}` : ''} um ${ev.amount} HP${ev.standsUp ? ' – steht wieder auf' : ''}.${ev.triggered?.length ? ` ${ev.triggered.join(', ')}.` : ''}${ev.staff && content.weapons.get(ev.staff)?.spell && !ev.consumption && s.units[ev.from]?.source.kind === 'character' ? ' Keine Nutzung verbraucht.' : ''}`
    case 'roused':
      return `${name(s, ev.from)} rüttelt ${name(s, ev.target)} wach (${countersLine(countersIn({ ...ev, torpor: ev.torporAfter }), s.units[ev.target]?.counters) || 'nichts mehr'}).`
    case 'waited':
      return `${name(s, ev.id)} wartet.`
    case 'phase/changed': {
      const ground = ev.downed
        .map((b) =>
          outByCounter(content, { counters: countersIn(b) }) && b.downedState?.kind === 'countdown' && b.downedState.remaining <= 0
            ? `${name(s, b.id)} ist verloren (${countersLine(countersIn(b))}).`
            : !b.active
              ? `${name(s, b.id)} zieht sich zurück.`
              : `${name(s, b.id)}: Countdown ${b.downedState?.kind === 'countdown' ? b.downedState.remaining : '–'}.`,
        )
        .join(' ')
      return `Runde ${ev.round}, ${ev.phase === 'player' ? 'Spielerphase' : 'Gegnerphase'}.${ground ? ' ' + ground : ''}`
    }
    case 'gm/unit':
      return `SL ändert ${name(s, ev.id)}.`
    case 'unit/appeared':
      return `${ev.source} ruft: ${ev.unit.name} erscheint.`
    case 'unit/rest':
      return `${name(s, ev.id)} kann noch ${ev.rest} Felder weiterziehen.`
    case 'unit/status': {
      const z = ev.statuses.map((x) => STATUS_NAME[x.kind]).join(', ')
      const k = countersIn(ev)
      return `${name(s, ev.id)}: ${ev.reason ?? 'Zustand'}${k ? ` → ${countersLine(k, s.units[ev.id]?.counters)}` : ''}${z ? ` (${z})` : ''}.`
    }
    case 'check':
      return `Probe ${ev.who} (${ev.value}): ${ev.roll} gegen ${ev.chance} % – ${ev.large ? 'großer Erfolg' : ev.success ? 'Erfolg' : ev.patzer ? 'Patzer' : 'Misserfolg'}${ev.note ? ` (${ev.note})` : ''}.`
    case 'check/group':
      return `Gruppenprobe${ev.note ? ` (${ev.note})` : ''}: ${ev.successes} von ${ev.size} gelungen – ${ev.success ? 'die Gruppe schafft es' : 'die Gruppe scheitert'}.`
    case 'check/helper': {
      const who = content.characters.get(ev.helper)?.name.split(' ')[0] ?? ev.helper
      return ev.add ? `${who} hilft bei der Probe.` : `${who} hilft nicht mehr.`
    }
    case 'check/opposed': {
      const side = (x: typeof ev.a) => `${x.who} (${x.value}): ${x.roll} gegen ${x.chance} %`
      return `Vergleichsprobe${ev.note ? ` (${ev.note})` : ''}: ${side(ev.a)} – ${side(ev.b)}. ${ev.winner === 'a' ? ev.a.who : ev.b.who} gewinnt.`
    }
    case 'dice/rolled':
      return `${ev.from} würfelt ${ev.results.length}W${ev.sides}: ${ev.results.join(' + ')}${ev.results.length > 1 ? ` = ${ev.total}` : ''}.`
    case 'conversation/script':
      return ''
    case 'bond/grown': {
      const names = ev.pair.map((p) => content.characters.get(p)?.name.split(' ')[0] ?? p).join(' und ')
      if (ev.rank) return `Bindung ${names}: Rang ${ev.rank} erreicht!`
      return ev.reason === 'Spielleitung' ? `Bindung ${names}: ${ev.points > 0 ? '+' : ''}${ev.points} Punkte.` : ''
    }
    case 'chapters/changed':
      return ''
    case 'chronicle/added':
      return `Chronik: ${ev.entry.kind === 'quest' ? 'neuer Auftrag' : 'neuer Eintrag'} „${ev.entry.title}“.`
    case 'chronicle/edited': {
      const entry = s.chronicle?.find((x) => x.id === ev.id)
      if (entry && ev.patch.quest && ev.patch.quest !== 'open') return `Auftrag „${entry.title}“: ${ev.patch.quest === 'done' ? 'erledigt' : 'gescheitert'}.`
      return ''
    }
    case 'chronicle/removed':
    case 'chronicle/drafted':
    case 'chronicle/draft_gone':
      return ''
    case 'camp/broken':
      return 'Die Gruppe bricht das Lager ab.'
    case 'gold/changed':
      return `${content.characters.get(ev.character)?.name.split(' ')[0] ?? s.characters[ev.character]?.creation.name.split(' ')[0] ?? ev.character}: ${ev.delta > 0 ? '+' : ''}${ev.delta} Gold (${ev.reason}).`
    case 'loot/added':
      return `Beute: ${ev.items.map((i) => content.items.get(i)?.name ?? content.weapons.get(i)?.name ?? i).join(', ')}.`
    case 'loot/taken':
      return ''
    case 'shop/opened':
      return `Der Laden „${ev.name}“ öffnet.`
    case 'shop/stock':
      return ''
    case 'shop/closed':
      return 'Der Laden schließt.'
    case 'bond/talk':
      return 'Ein Unterstützungsgespräch beginnt.'
    case 'conversation/started':
      return `Gespräch „${ev.title}“ beginnt: ${ev.participants.map((p) => content.characters.get(p)?.name ?? p).join(', ')}.`
    case 'conversation/line':
      return ev.who ? `${content.characters.get(ev.who)?.name ?? ev.who}: ${ev.text}` : `(Erzähler) ${ev.text}`
    case 'conversation/settings':
      return ev.playersMaySpeak ? 'Die Spieler dürfen wieder sprechen.' : 'Die Spielleitung hält das Wort: Spieler sprechen gerade nicht.'
    case 'conversation/ended':
      return 'Das Gespräch endet.'
    case 'chat':
      return ev.on ? `(geflüstert an ${(ev.toNames ?? ev.on).join(', ')}) ${ev.text}` : ev.gmOnly ? `(an die SL) ${ev.text}` : ev.text
    case 'barrier/hit': {
      const who = name(s, ev.id)
      if (ev.reason) return `${ev.reason}: ein Kreis von ${who} zerbricht (${ev.circles} übrig).`
      if (ev.sealed) return `Nichts davon geschieht: Die Kreise von ${who} halten (versiegelt).`
      return ev.broken
        ? `Ein Kreis von ${who} zerbricht (${ev.circles} übrig).`
        : `Der äußere Kreis von ${who} bekommt Risse: ${ev.points} Punkte übrig (${ev.circles} Kreise).`
    }
    case 'barrier/opened':
      return `Das Siegel fällt: Die Kreise von ${name(s, ev.id)} lassen sich jetzt brechen.`
    case 'gambit/announced':
      return `${name(s, ev.announcement.from)} kündigt an: ${content.abilities.get(ev.announcement.ability)?.name ?? ev.announcement.ability} (${ev.announcement.tiles.length} Felder leuchten).`
    case 'gambit/announcement_cleared':
      return 'Eine Ankündigung ist erledigt.'
    case 'aura/rolled':
      return ev.rolls
        .map(
          (w) =>
            `${name(s, w.id)}: ${w.ability} ${w.chance === 0 ? 'erlischt' : w.active ? `wirkt (${w.roll} gegen ${w.chance} %)` : `wirkt nicht (${w.roll} gegen ${w.chance} %)`}`,
        )
        .join(' · ')
    case 'phase/effects':
      return ev.changes
        .map((x) => {
          const k = countersIn(x)
          const changed = k && !sameCounters(k, s.units[x.id]?.counters)
          return `${name(s, x.id)}: ${x.reason} → ${x.hp} HP${changed ? `, ${countersLine(k, s.units[x.id]?.counters)}` : ''}`
        })
        .join(' · ')
    case 'reinforcement/arrived':
      return `Verstärkung trifft ein: ${ev.units.map((x) => name(s, x.id)).join(', ')}.`
    case 'item/used': {
      const g = content.items.get(ev.item)?.name ?? ev.item
      const whom = ev.target === ev.from ? '' : ` für ${name(s, ev.target)}`
      return `${name(s, ev.from)} benutzt ${g}${whom}${ev.standsUp ? ` – ${name(s, ev.target)} steht auf` : ''} (noch ${ev.rest}).`
    }
    case 'unit/swapped':
      return `${name(s, ev.a)} und ${name(s, ev.b)} tauschen.`
    case 'unit/rescued':
      return `${name(s, ev.from)} nimmt ${name(s, ev.target)} auf.`
    case 'unit/dropped':
      return ev.action ? `${name(s, ev.from)} setzt ${name(s, ev.target)} ab.` : `${name(s, ev.from)} fällt – ${name(s, ev.target)} landet auf dem Boden.`
    case 'object/opened': {
      const was = ev.kind === 'lever' ? 'legt einen Hebel um' : ev.kind === 'chest' ? 'öffnet eine Truhe' : 'öffnet eine Tür'
      const withValue = ev.used ? ` (mit ${content.items.get(ev.used.item)?.name ?? ev.used.item})` : ''
      const found = ev.item
        ? `: ${content.items.get(ev.item)?.name ?? content.weapons.get(ev.item)?.name ?? ev.item}${ev.into === 'konvoi' ? ' (in den Konvoi)' : ''}`
        : ''
      return `${name(s, ev.from)} ${was}${withValue}${found}.`
    }
    case 'unit/item':
      return `SL gibt ${name(s, ev.id)}: ${content.items.get(ev.item)?.name ?? content.weapons.get(ev.item)?.name ?? ev.item}.`
    case 'action/effect': {
      const f = content.abilities.get(ev.ability)?.name ?? ev.ability
      const roll = ev.roll ? ` (${ev.roll.roll} gegen ${ev.roll.chance} %)` : ''
      return `${name(s, ev.from)}: ${f} – ${ev.text}${roll}.`
    }
    case 'plugin/effects': {
      const plugin = availablePlugins(content.ownPlugins).get(ev.plugin)?.name ?? ev.plugin
      if (ev.error) return `Plugin „${plugin}“ (${ev.hook}): ${ev.error}`
      const who = ev.changes.map((x) => name(s, x.id))
      const text = ev.messages.length ? ev.messages.join(' ') : who.length ? `wirkt auf ${who.join(', ')}.` : 'ohne Wirkung.'
      return ev.from ? `${name(s, ev.from)} (${plugin}): ${text}` : `${plugin}: ${text}`
    }
    case 'action/used':
      return `${name(s, ev.from)} setzt „${content.abilities.get(ev.ability)?.name ?? ev.ability}“ ein${ev.target ? ` (Ziel: ${name(s, ev.target)})` : ''}. Die SL handhabt die Wirkung.`
    case 'character/submitted':
      return `${ev.ownerName} reicht die Figur „${ev.creation.name}“ ein.`
    case 'character/returned':
      return `Die SL gibt „${fname(s, ev.character)}“ zur Überarbeitung zurück${ev.comment ? `: ${ev.comment}` : '.'}`
    case 'character/released':
      return `„${ev.creation.name}“ ist freigegeben und spielt mit.`
    case 'character/deleted':
      return `Figur „${fname(s, ev.character)}“ gelöscht.`
    case 'character/progress': {
      const ranks = Object.entries(ev.rankExp)
        .map(([a, n]) => `${a} +${n}`)
        .join(', ')
      return `${fname(s, ev.character)}: +${ev.exp} EP${ranks ? ` · Rang-EP ${ranks}` : ''} (${ev.reason}).`
    }
    case 'character/leveled_up': {
      const plus = (Object.entries(ev.gains) as [string, number][])
        .filter(([, n]) => n > 0)
        .map(([k, n]) => `${k.toUpperCase()} +${n}`)
        .join(', ')
      return `${fname(s, ev.character)} steigt auf Stufe ${ev.level}! ${plus || 'Keine Werte gestiegen.'}`
    }
    case 'character/class':
      return `${fname(s, ev.character)} wird ${content.classes.get(ev.classId)?.name ?? ev.classId}.`
    case 'character/story_unlocked':
      return `${fname(s, ev.character)}: Story-Bedingung für ${content.classes.get(ev.classId)?.name ?? ev.classId} erfüllt.`
    case 'character/inventory':
      return `${fname(s, ev.character)} ordnet das Inventar.`
    case 'character/learned': {
      const parts = [...ev.abilities.map((id) => content.abilities.get(id)?.name ?? id), ...ev.arts.map((id) => `die Technik ${artName(id)}`)]
      return `${fname(s, ev.character)} lernt ${listWords(parts)} (${ev.reason}).`
    }
    case 'character/equipped':
      return `${fname(s, ev.character)} legt Fähigkeiten und Kampftechniken neu fest.`
    case 'character/granted': {
      const was = ev.kind === 'art' ? `die Technik ${artName(ev.id)}` : `„${content.abilities.get(ev.id)?.name ?? ev.id}“`
      return ev.revoke ? `Die SL nimmt ${fname(s, ev.character)} ${was}.` : `Die SL verleiht ${fname(s, ev.character)} ${was}.`
    }
  }
}

/** "A, B und C" */
export const listWords = (t: string[]) => (t.length <= 1 ? (t[0] ?? '') : `${t.slice(0, -1).join(', ')} und ${t.at(-1)}`)

const fname = (s: GameState, id: string) => s.characters[id]?.creation.name ?? content.characters.get(id)?.name.split(' ')[0] ?? id

/** Color and pattern per terrain (color language of the combat maps). */
export const TERRAIN_STYLE: Record<string, { fill: string; label: string }> = {
  ebene: { fill: 'var(--t-layer)', label: '' },
  beet: { fill: 'var(--t-bed)', label: '' },
  truemmer: { fill: 'var(--t-rubble)', label: '' },
  sand: { fill: 'var(--t-sand)', label: '' },
  wald: { fill: 'var(--t-forest)', label: '' },
  saeule: { fill: 'var(--t-cover)', label: '' },
  festung: { fill: 'var(--t-fortress)', label: '' },
  treppe: { fill: 'var(--t-stairs)', label: '' },
  haengesteg: { fill: 'var(--t-bridge)', label: '' },
  abgrund: { fill: 'var(--t-chasm)', label: '' },
  mauer: { fill: 'var(--t-wall)', label: '' },
  stillstaub: { fill: 'var(--t-silence)', label: '' },
  riss_rand: { fill: 'var(--t-rift)', label: '' },
  flachwasser: { fill: 'var(--t-water)', label: '' },
  unbekannt: { fill: 'var(--t-fog)', label: '' },
}

export const shortStatus = (e: UnitState) =>
  !e.active
    ? e.status === 'fallen'
      ? 'gefallen'
      : e.status === 'retreated'
        ? 'zurückgezogen'
        : 'noch nicht im Kampf'
    : e.downed
      ? e.downed.kind === 'countdown'
        ? e.downed.remaining > 0
          ? `am Boden (Countdown ${e.downed.remaining})`
          : outByCounter(content, e)
            ? `am Boden, ${countersText(content, e)}`
            : 'am Boden, Zeit abgelaufen'
        : 'am Boden (Todesproben)'
      : e.hasActed
        ? 'hat gehandelt'
        : e.hasMoved
          ? 'hat sich bewegt'
          : 'bereit'
