/**
 * Aktive Fähigkeiten mit echter Wirkung (E-98): Singen, Heilende Hand, Tiergestalt, Wort der Ruhe,
 * Tröstende Hand, Vorbestimmter Schlag. Jede Fähigkeit beschreibt ihre Ziele und was sie bewirkt;
 * das Ergebnis ist ein Ereignis „aktion/wirkung“ mit allen Änderungen und Würfen.
 * Nutzungen und Abklingzeiten (E-97) prüft `faehigkeitFrei`.
 */
import { rollD100, type Rng } from '@faden/shared'
import { downed, gambitForecast, manhattan } from '@faden/rules'
import type { Content } from '@faden/content'
import { combatUnit } from './einheiten.ts'
import type { GameEvent } from './events.ts'
import { canAct, type UnitState, type GameState } from './state.ts'
import { thisPhaseEnd, hasStatus, withStatus, nextPhaseEnd } from './zustaende.ts'
import { gambitTiles, gambitOptions, gambitTargets, DIRECTION_NAME, statusChanceOf, type GambitEffect } from './flaeche.ts'
import { hitStatus } from './texte.ts'

export type EffectEvent = Extract<GameEvent, { typ: 'aktion/wirkung' }>
export type Change = EffectEvent['aenderungen'][number]

export interface AbilityTarget {
  id: string
  /** Für die Auswahlliste, z. B. „Bram (34/71)“ oder „Nima – Erstarrung +1: 64 %“. */
  text: string
  /** Gambit (E-96): betroffene Felder und Vorhersage je Ziel. */
  felder?: string[]
  vorschau?: Array<{ id: string; name: string; hit: number; schaden: number | null; zustand: string | null; art?: string; chance?: number }>
  /** Erwarteter Nutzen für die Gegner-KI (E-98). */
  wert?: number
}

/** Gewicht eines Zustands für die Gegner-KI (in „HP Schaden“). */
export const STATUS_VALUE: Record<string, number> = { erstarrung: 10, festgesetzt: 6, handlungsunfaehig: 15, beschwert: 5, zurueckstossen: 2, markiert: 6 }

interface Handler {
  /** 'selbst' = keine Zielwahl. */
  ziele: (c: Content, gameState: GameState, e: UnitState) => AbilityTarget[] | 'selbst'
  wirkung: (c: Content, gameState: GameState, e: UnitState, target: UnitState | null, rng: Rng) => Omit<EffectEvent, 'typ' | 'von' | 'faehigkeit'>
}

const allies = (gameState: GameState, e: UnitState) => Object.values(gameState.einheiten).filter((u) => u.aktiv && u.seite === e.seite && u.id !== e.id)
const enemy = (gameState: GameState, e: UnitState) => Object.values(gameState.einheiten).filter((u) => u.aktiv && u.seite !== e.seite && !u.amBoden)
const inRangeOf = (e: UnitState, u: UnitState, min: number, max: number) => manhattan(e, u) >= min && manhattan(e, u) <= max
const hp = (u: UnitState) => `${u.hp}/${u.maxHp}`

/** Effekte eines bestimmten Typs aus den Fähigkeiten der Einheit. */
const effects = <T extends string>(c: Content, gameState: GameState, id: string, type: T) =>
  (combatUnit(c, gameState, id).effects ?? []).filter((x): x is Extract<typeof x, { typ: T }> => x.typ === type)

/** Heilt eine Einheit (nicht über max HP); mit Fürsorge heilt der Heiler sich um `selbstProzent` mit. */
function heal(c: Content, gameState: GameState, e: UnitState, target: UnitState, amount: number): Change[] {
  const isNew = Math.min(target.maxHp, target.hp + amount)
  const out: Change[] = [{ id: target.id, hp: isNew }]
  const self = effects(c, gameState, e.id, 'heilung').reduce((s, fx) => Math.max(s, fx.selbstProzent ?? 0), 0)
  if (self && target.id !== e.id && isNew > target.hp) {
    const plus = Math.floor(((isNew - target.hp) * self) / 100)
    if (plus > 0 && e.hp < e.maxHp) out.push({ id: e.id, hp: Math.min(e.maxHp, e.hp + plus) })
  }
  return out
}

const HANDLER: Record<string, Handler> = {
  /** Singen (Lied): Nachbar, der schon gehandelt hat, darf noch einmal; Zusätze aus Mamas Lied und Erstem Lied. */
  lied: {
    ziele: (c, gameState, e) =>
      allies(gameState, e)
        .filter((u) => manhattan(e, u) === 1 && u.hatGehandelt && canAct(u) && !hasAction(c, gameState, u.id, 'lied'))
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})` })),
    wirkung: (c, gameState, e, z) => {
      const extra = effects(c, gameState, e.id, 'lied')
      const minus = extra.reduce((s, fx) => s + (fx.erstarrungMinus ?? 0), 0)
      const strengths = extra.some((fx) => fx.staerken)
      const a: Change = { id: z!.id, hatBewegt: false, hatGehandelt: false, bewegt: 0, rest: 0 }
      const parts = [`${z!.name} darf noch einmal handeln`]
      if (minus && z!.erstarrung > 0) {
        a.erstarrung = Math.max(0, z!.erstarrung - minus)
        parts.push(`Erstarrung ${a.erstarrung}`)
      }
      if (strengths) {
        a.zustaende = withStatus(z!.zustaende, { art: 'gestaerkt', bis: thisPhaseEnd(gameState), quelle: e.name })
        parts.push('gestärkt')
      }
      return { ziel: z!.id, aenderungen: [a], text: parts.join(', ') }
    },
  },
  /** Heilende Hand: Nachbar heilt 10 + ⌊Mag/3⌋, ohne Stab. */
  heilende_hand: {
    ziele: (_c, gameState, e) =>
      allies(gameState, e)
        .filter((u) => manhattan(e, u) === 1 && !u.amBoden && u.hp < u.maxHp)
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})` })),
    wirkung: (c, gameState, e, z) => {
      const amount = 10 + Math.floor(combatUnit(c, gameState, e.id).stats.mag / 3)
      const changes = heal(c, gameState, e, z!, amount)
      return { ziel: z!.id, aenderungen: changes, text: `${z!.name} heilt um ${changes[0]!.hp! - z!.hp} HP` }
    },
  },
  /** Wort der Ruhe: wie ein Zustandsstab, Reichweite 1–6, Erstarrung +1 (Basis 70). */
  wort_der_ruhe: {
    ziele: (c, gameState, e) =>
      enemy(gameState, e)
        .filter((u) => inRangeOf(e, u, 1, 6) && u.erstarrung < 4)
        .map((u) => {
          const chance = statusChanceOf(c, gameState, e.id, u.id, 'erstarrung', 70) ?? 0
          return { id: u.id, text: `${u.name} – Erstarrung +1: ${chance} %`, wert: (chance / 100) * STATUS_VALUE.erstarrung! }
        }),
    wirkung: (c, gameState, e, z, rng) => {
      const chance = statusChanceOf(c, gameState, e.id, z!.id, 'erstarrung', 70) ?? 0
      const roll = rollD100(rng)
      const success = roll <= chance
      return {
        ziel: z!.id,
        aenderungen: success ? [{ id: z!.id, erstarrung: Math.min(4, z!.erstarrung + 1) }] : [],
        wurf: { wurf: roll, chance, erfolg: success },
        text: success ? `${z!.name}: Erstarrung ${Math.min(4, z!.erstarrung + 1)}` : `${z!.name} widersteht`,
      }
    },
  },
  /** Tröstende Hand: ein Geschriebener in 1–3 Feldern heilt 15 HP (nicht der Gewissheitswächter). */
  troestende_hand: {
    ziele: (c, gameState, e) =>
      allies(gameState, e)
        .filter((u) => {
          if (!inRangeOf(e, u, 1, 3) || u.hp >= u.maxHp || u.quelle.kind !== 'gegner') return false
          return c.gegner.get(u.quelle.vorlage)?.familie === 'geschriebene' && u.quelle.vorlage !== 'gewissheitswaechter'
        })
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})`, wert: Math.min(15, u.maxHp - u.hp) })),
    wirkung: (c, gameState, e, z) => {
      const changes = heal(c, gameState, e, z!, 15)
      return { ziel: z!.id, aenderungen: changes, text: `${z!.name} heilt um ${changes[0]!.hp! - z!.hp} HP` }
    },
  },
  /** Vorbestimmter Schlag: markiert ein Ziel in 1–6 Feldern bis zum Ende seiner nächsten Phase. */
  vorbestimmter_schlag: {
    ziele: (_c, gameState, e) =>
      enemy(gameState, e)
        .filter((u) => inRangeOf(e, u, 1, 6) && !hasStatus(u, 'markiert'))
        .map((u) => ({ id: u.id, text: `${u.name} (${hp(u)})`, wert: Math.floor(u.maxHp * 0.15) + STATUS_VALUE.markiert! / 2 })),
    wirkung: (_c, gameState, e, z) => ({
      ziel: z!.id,
      aenderungen: [{ id: z!.id, zustaende: withStatus(z!.zustaende, { art: 'markiert', bis: nextPhaseEnd(gameState, z!.seite), quelle: e.name }) }],
      text: `${z!.name} ist markiert – wer stehen bleibt, den trifft es`,
    }),
  },
}

/** Hat die Einheit eine Fähigkeit mit dieser Aktion? */
function hasAction(c: Content, gameState: GameState, id: string, action: string): boolean {
  return effects(c, gameState, id, 'aktion').some((fx) => fx.aktion === action)
}

/** Aktionen, die nicht in den Kampf gehören oder schon anders eingebaut sind. */
const NOT_IN_COMBAT = new Set(['herdfeuer', 'schloss_oeffnen'])

/** Gambit-Effekt einer Fähigkeit (E-96). */
export function gambitOf(c: Content, ability: string): GambitEffect | undefined {
  return c.faehigkeiten.get(ability)?.effekte.find((x) => x.typ === 'gambit') as GambitEffect | undefined
}

/** Hat eine Fähigkeit eine echte Wirkung in der Engine (eigene Wirkung oder Gambit)? */
export function hasEffect(c: Content, ability: string): boolean {
  const action = actionOf(c, ability)
  return (!!action && action in HANDLER) || !!gambitOf(c, ability)
}

/** Optionen eines Gambits mit Vorschau (nur solche mit Zielen; Wolken auch ohne). */
function gambitList(c: Content, gameState: GameState, e: UnitState, g: GambitEffect): AbilityTarget[] {
  const map = gameState.karte ? c.karten.get(gameState.karte) : undefined
  if (!map) return []
  const width = map.zeilen[0]!.length
  const height = map.zeilen.length
  const a = combatUnit(c, gameState, e.id)
  const out: AbilityTarget[] = []
  for (const option of gambitOptions(gameState, e, g)) {
    const tiles = gambitTiles(g, e, option, width, height)
    const targets = gambitTargets(gameState, e, g, tiles)
    if (targets.length === 0 && !g.wolke) continue
    const preview = (g.mt !== undefined || g.zustand ? targets : []).map((z) => {
      const v = gambitForecast(a, combatUnit(c, gameState, z.id), g)
      return {
        id: z.id,
        name: z.name,
        hit: v.hit,
        schaden: v.damage,
        zustand: v.status ? `${hitStatus(v.status)} ${v.status.chance} %` : null,
        ...(v.status ? { art: v.status.zustand, chance: v.status.chance } : {}),
      }
    })
    const value = g.wolke
      ? targets.filter((z) => z.seite !== e.seite).length * 8
      : preview.reduce((s, v) => s + (v.hit / 100) * ((v.schaden ?? 0) + ((v.chance ?? 0) / 100) * (STATUS_VALUE[v.art ?? ''] ?? 0)), 0)
    const where =
      option in DIRECTION_NAME
        ? `Richtung ${DIRECTION_NAME[option as keyof typeof DIRECTION_NAME]}`
        : option === 'hier'
          ? 'um sich'
          : `um ${Object.values(gameState.einheiten).find((u) => u.aktiv && `${u.x},${u.y}` === option)?.name ?? option}`
    out.push({ id: option, text: `${where}: ${targets.length} ${targets.length === 1 ? 'Ziel' : 'Ziele'}`, felder: tiles, vorschau: preview, wert: value })
  }
  return out
}

/** Gambit ausführen: je Ziel ein Treffer-Wurf, Schaden, dann ggf. ein Zustands-Wurf (E-96). */
function gambitEffect(
  c: Content,
  gameState: GameState,
  e: UnitState,
  g: GambitEffect,
  option: string,
  rng: Rng,
): Omit<EffectEvent, 'typ' | 'von' | 'faehigkeit'> {
  const map = c.karten.get(gameState.karte!)!
  const tiles = gambitTiles(g, e, option, map.zeilen[0]!.length, map.zeilen.length)
  const a = combatUnit(c, gameState, e.id)
  const changes: Change[] = []
  const hits: NonNullable<EffectEvent['treffer']> = []
  const actsInstantly = g.mt !== undefined || !!g.zustand
  for (const z of actsInstantly ? gambitTargets(gameState, e, g, tiles) : []) {
    const v = gambitForecast(a, combatUnit(c, gameState, z.id), g)
    const roll = rollD100(rng)
    const hit = roll <= v.hit
    const damage = hit ? (v.damage ?? 0) : 0
    const hpNew = Math.max(0, z.hp - damage)
    const change: Change = { id: z.id }
    if (damage > 0) change.hp = hpNew
    if (hpNew === 0 && damage > 0) {
      if (z.seite === 'gegner') Object.assign(change, { aktiv: false, status: 'gefallen' })
      else change.amBoden = z.amBoden ?? downed(false)
    }
    let status: string | undefined
    if (hit && hpNew > 0 && v.status && rollD100(rng) <= v.status.chance) {
      status = hitStatus(v.status)
      if (v.status.zustand === 'erstarrung') change.erstarrung = Math.min(4, z.erstarrung + v.status.stufen)
      else change.zustaende = withStatus(z.zustaende, { art: v.status.zustand as 'festgesetzt', bis: nextPhaseEnd(gameState, z.seite), quelle: e.name })
    }
    if (Object.keys(change).length > 1) changes.push(change)
    hits.push({ id: z.id, wurf: roll, chance: v.hit, getroffen: hit, schaden: damage, ...(status ? { zustand: status } : {}) })
  }
  const hitUnits = hits.filter((t) => t.getroffen).length
  const cloud = g.wolke
    ? { id: `w${gameState.seq}`, felder: tiles, bisRunde: gameState.runde + g.wolke.runden - 1, basis: g.wolke.basis, quelleMag: a.stats.mag, quelle: e.name }
    : undefined
  return {
    aenderungen: changes,
    felder: tiles,
    treffer: hits,
    ...(cloud ? { wolke: cloud } : {}),
    text: cloud ? `eine Kristallwolke liegt auf ${tiles.length} Feldern (bis Ende Runde ${cloud.bisRunde})` : `${hitUnits} von ${hits.length} getroffen`,
  }
}

/** Optionen eines Gambits zum Ankündigen (E-124): wie beim Einsetzen, mit Feldern. */
export function gambitAnnounceable(c: Content, gameState: GameState, e: UnitState, ability: string): AbilityTarget[] {
  const g = gambitOf(c, ability)
  return g ? gambitList(c, gameState, e, g) : []
}

/**
 * Angekündigtes Gambit ausführen (E-124): auf den angekündigten Feldern, auch wenn das Ziel inzwischen weggezogen ist.
 * Nutzung und Abklingzeit zählen wie beim Einsetzen.
 */
export function resolveAnnounced(c: Content, gameState: GameState, e: UnitState, ability: string, option: string, rng: Rng): EffectEvent | string {
  const g = gambitOf(c, ability)
  if (!g) return 'Nur Gambits lassen sich ankündigen.'
  return { typ: 'aktion/wirkung', von: e.id, faehigkeit: ability, ...gambitEffect(c, gameState, e, g, option, rng) }
}

/** Aktion (Schlüssel) einer Fähigkeit. */
export function actionOf(c: Content, ability: string): string | undefined {
  const fx = c.faehigkeiten.get(ability)?.effekte.find((x) => x.typ === 'aktion')
  return fx && fx.typ === 'aktion' ? fx.aktion : undefined
}

/** Nutzungen und Abklingzeit (E-97): null = frei, sonst der Grund. */
export function abilityAvailable(c: Content, gameState: GameState, e: UnitState, ability: string): string | null {
  const f = c.faehigkeiten.get(ability)
  if (!f?.nutzung) return null
  const n = e.nutzungen?.[ability]
  if (!n) return null
  if (f.nutzung.proBegegnung && n.anzahl >= f.nutzung.proBegegnung) return 'in dieser Begegnung verbraucht'
  if (f.nutzung.abklingen && gameState.runde < n.runde + f.nutzung.abklingen) return `wieder ab Runde ${n.runde + f.nutzung.abklingen}`
  return null
}

export interface ActiveAbility {
  id: string
  name: string
  aktion: string
  /** Hat eine automatische Wirkung (sonst: ansagen, die SL handhabt sie). */
  automatisch: boolean
  /** null = frei, sonst Grund (verbraucht, Abklingzeit). */
  gesperrt: string | null
  ziele: AbilityTarget[] | 'selbst'
}

/** Aktive Fähigkeiten der Einheit für Befehlsmenü und Seitenleiste. */
export function activeAbilities(c: Content, gameState: GameState, id: string): ActiveAbility[] {
  const e = gameState.einheiten[id]
  if (!e) return []
  const own = new Set(effects(c, gameState, id, 'aktion').map((fx) => fx.aktion))
  const out: ActiveAbility[] = []
  for (const f of c.faehigkeiten.values()) {
    const action = actionOf(c, f.id)
    if (!action || !own.has(action) || NOT_IN_COMBAT.has(action)) continue
    const h = HANDLER[action]
    const g = gambitOf(c, f.id)
    out.push({
      id: f.id,
      name: f.name,
      aktion: action,
      automatisch: !!h || !!g,
      gesperrt: abilityAvailable(c, gameState, e, f.id),
      ziele: h ? h.ziele(c, gameState, e) : g ? gambitList(c, gameState, e, g) : [],
    })
  }
  return out
}

/** Führt eine Fähigkeit mit Wirkung aus (Prüfungen auf Steuern/Handeln macht der Aufrufer). */
export function useAbility(c: Content, gameState: GameState, e: UnitState, ability: string, targetId: string | undefined, rng: Rng): EffectEvent | string {
  const action = actionOf(c, ability)
  const h = action ? HANDLER[action] : undefined
  const g = gambitOf(c, ability)
  if (!h && !g) return 'Diese Fähigkeit hat keine automatische Wirkung.'
  const locked = abilityAvailable(c, gameState, e, ability)
  if (locked) return `${c.faehigkeiten.get(ability)!.name}: ${locked}.`
  if (g) {
    if (!targetId) return 'Bitte Richtung oder Ziel wählen.'
    if (!gambitList(c, gameState, e, g).some((o) => o.id === targetId)) return 'Diese Richtung bzw. dieses Ziel ist nicht möglich.'
    return { typ: 'aktion/wirkung', von: e.id, faehigkeit: ability, ...gambitEffect(c, gameState, e, g, targetId, rng) }
  }
  if (!h) return 'Diese Fähigkeit hat keine automatische Wirkung.'
  const targets = h.ziele(c, gameState, e)
  let target: UnitState | null = null
  if (targets !== 'selbst') {
    if (!targetId) return 'Bitte ein Ziel wählen.'
    if (!targets.some((z) => z.id === targetId)) return 'Dieses Ziel ist nicht möglich (Reichweite, Zustand oder schon voll).'
    target = gameState.einheiten[targetId]!
  }
  return { typ: 'aktion/wirkung', von: e.id, faehigkeit: ability, ...h.wirkung(c, gameState, e, target, rng) }
}
