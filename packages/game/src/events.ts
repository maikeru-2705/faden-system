/**
 * Ereignisse und Reducer. Ereignisse sind Fakten mit allen Würfelergebnissen;
 * der Reducer ist rein und deterministisch, damit Server und Browser denselben Stand haben.
 */
import type { DownedState, MovementRankType, Stats, Strike, WeaponType } from '@faden/rules'
import type { Creation, CharacterState, Slots, SlotChoice } from './figuren.ts'
import { SLOTS } from '@faden/content'
import type { Announcement, Crop, UnitState, CheckRequest, Side, GameState } from './state.ts'
import { type Outcome, exploredFree, emptyState, SPONTANEOUS } from './state.ts'
import { afterPhaseEnd, type StatusEntry } from './zustaende.ts'
import type { Cloud } from './flaeche.ts'

export interface CombatSequence {
  id: string
  hp: number
  /** Auf 0 HP gefallen: Spielerseite → am Boden, Gegner → gefallen. */
  amBoden: DownedState | null
  gefallen: boolean
  /** Neue Erstarrung durch Treffer (E-95). */
  erstarrung?: number
  /** Neue Zustände durch Treffer (E-95). */
  zustaende?: StatusEntry[]
  /** Zurückgestoßen auf dieses Feld. */
  x?: number
  y?: number
}

export type GameEvent =
  | {
      typ: 'begegnung/gestartet'
      begegnung: string
      karte: string
      einheiten: UnitState[]
      keinRueckzug: boolean
      aufstellung?: string[]
      /** Hinterhalt (E-132): Der Kampf beginnt mit der Gegnerphase (Runde 0, danach Runde 1 mit der Spielerphase). */
      beginnt?: 'gegner'
      /** Auf der Erkundungskarte begonnen (E-132): Diese Bereiche werden dabei aufgedeckt. */
      aufdecken?: string[]
    }
  /** Kampfgespräch vor dem ersten Kampf eines Helden mit einem Gegner (E-133). */
  | { typ: 'gespraech/gezeigt'; gegner: string; held: string; schluessel: string; zeilen: Array<{ sprecher: 'gegner' | 'held'; text: string }> }
  /** Erkundung (E-132): beginnen, frei ziehen, Bereiche aufdecken, Bewegung sperren, Marken setzen, beenden. */
  | { typ: 'erkundung/gestartet'; karte: string; einheiten: UnitState[] }
  | { typ: 'einheit/gezogen'; id: string; x: number; y: number }
  | { typ: 'bereich/aufgedeckt'; bereich: string; aufgedeckt: boolean }
  | { typ: 'erkundung/gesperrt'; gesperrt: boolean }
  | { typ: 'marke/gesetzt'; einheit: UnitState }
  | { typ: 'marke/entfernt'; id: string }
  | { typ: 'erkundung/beendet' }
  /** Aufstellung (E-104): eine Einheit auf ein Startfeld, ggf. Tausch mit einer anderen; Kampfbeginn. */
  | { typ: 'einheit/aufgestellt'; id: string; x: number; y: number; tausch?: { id: string; x: number; y: number } }
  | { typ: 'kampf/begonnen' }
  /** Zielansage geschlossen (E-125): danach startet die Musik der Begegnung. */
  | { typ: 'ziel/ansage_weg' }
  /** Bildausschnitt für die Krit-Einblendung (E-107); null = entfernen. */
  | { typ: 'bild/ausschnitt'; schluessel: string; ausschnitt: Crop | null }
  /** Angeforderte Probe (E-103) und ihr Abbruch. */
  | { typ: 'probe/angefordert'; anfrage: CheckRequest }
  | { typ: 'probe/abgebrochen'; id: string }
  /** Ausgang festgestellt bzw. zurückgenommen (E-138): ausgang null = weiterkämpfen. */
  | { typ: 'begegnung/ausgang'; ausgang: Outcome | null }
  /** ausgang: so ging sie aus (E-138); fehlt = von der SL abgebrochen. */
  | { typ: 'begegnung/beendet'; ausgang?: Outcome['art'] }
  /** Lager (E-33, E-100): alle Spielerfiguren wieder voll, Wunden und Erstarrung weg. hp: volle HP der Einheiten auf der Erkundungskarte (E-132). */
  | { typ: 'lager/aufgeschlagen'; hp?: Record<string, number> }
  /** Szene/Handout zeigen und beenden (E-102). */
  | { typ: 'szene/gezeigt'; szene: string; an: string[] | null }
  | { typ: 'szene/beendet' }
  | { typ: 'zuteilung/gesetzt'; figur: string; spieler: string | null; spielerName?: string }
  /** endgueltig: der Zug hat etwas ausgelöst (Wolke …) und lässt sich nicht zurücknehmen. */
  | { typ: 'einheit/bewegt'; id: string; x: number; y: number; kosten: number; endgueltig?: boolean }
  /** Zug zurückgenommen (E-109): zurück aufs alte Feld, die Einheit darf wieder ziehen. */
  | { typ: 'einheit/zurueckgenommen'; id: string; x: number; y: number }
  /** Unterstützende Befehle (E-110): Stoßen, Umstellen, Platztausch, Zurückziehen. */
  | { typ: 'einheit/versetzt'; von: string; ziel: string; art: Support; felder: Array<{ id: string; x: number; y: number }> }
  | { typ: 'einheit/waffe'; id: string; waffe: string }
  | {
      typ: 'kampf'
      angreifer: string
      verteidiger: string
      distanz: number
      kunst: string | null
      waffe: string
      schlaege: Strike[]
      folgen: CombatSequence[]
      /** Haltbarkeitsverbrauch durch die Kampfkunst. */
      haltbarkeit: number
    }
  | {
      typ: 'heilung'
      von: string
      ziel: string
      stab: string
      menge: number
      hpDanach: number
      stehtAuf: boolean
      selbstHpDanach?: number
      /** Nutzungen des Heilzaubers (E-121). */
      verbrauch?: number
      /** Ausgelöste Heil-Fähigkeiten (E-123), z. B. „Gnadenlicht (12 gegen 38 %)“. */
      ausgeloest?: string[]
    }
  | { typ: 'wachgeruettelt'; von: string; ziel: string; erstarrungDanach: number }
  | { typ: 'gewartet'; id: string }
  | {
      typ: 'phase/gewechselt'
      phase: Side
      runde: number
      /** Countdown-Ergebnisse zu Beginn der neuen Phase (01 §5.1). */
      amBoden: Array<{ id: string; zustand: DownedState | null; erstarrung: number; aktiv: boolean; status: UnitState['status'] }>
    }
  | {
      typ: 'sl/einheit'
      id: string
      patch: Partial<Pick<UnitState, 'x' | 'y' | 'hp' | 'erstarrung' | 'aktiv' | 'hatGehandelt' | 'hatBewegt' | 'amBoden' | 'status' | 'waffe' | 'zustaende'>>
    }
  /** Restbewegung nach der Aktion (Canto, E-99). */
  | { typ: 'einheit/rest'; id: string; rest: number }
  /** Zustände und Erstarrung einer Einheit ändern sich (Fähigkeiten, Phasen-Wirkungen). */
  | { typ: 'einheit/zustand'; id: string; zustaende: StatusEntry[]; erstarrung?: number; grund?: string }
  | {
      typ: 'probe'
      von: string
      wer: string
      wert: string
      chance: number
      wurf: number
      erfolg: boolean
      gross: boolean
      patzer: boolean
      notiz?: string
      anfrage?: string
    }
  /** Chat: nurSl = nur an die SL; an = Flüstern an Spieler (E-103); vonId = Absender (null = SL). */
  | { typ: 'chat'; von: string; text: string; nurSl?: boolean; an?: string[]; anNamen?: string[]; vonId?: string | null }
  /** Barriere (E-124): Treffer oder ein gebrochener Kreis (`grund`, z. B. ein gesprochener Satz); `geoeffnet`: das Siegel fällt. */
  | { typ: 'barriere/getroffen'; id: string; schaden: number; kreise: number; punkte: number; gebrochen: number; versiegelt: boolean; grund?: string }
  | { typ: 'barriere/geoeffnet'; id: string }
  /** Angekündigte Gambits (E-124). */
  | { typ: 'gambit/angekuendigt'; ankuendigung: Announcement }
  | { typ: 'gambit/ankuendigung_weg'; id: string }
  /** Auren mit Chance zu Beginn der eigenen Phase (E-123): je Einheit Wurf und Ergebnis. */
  | { typ: 'aura/gewuerfelt'; wuerfe: Array<{ id: string; faehigkeit: string; wurf: number; chance: number; aktiv: boolean }> }
  | { typ: 'phase/effekte'; aenderungen: Array<{ id: string; hp: number; erstarrung: number; grund: string; amBoden?: DownedState; gefallen?: boolean }> }
  /** Aktive Fähigkeit mit Wirkung (E-98): alle Änderungen und ggf. der Wurf. */
  | {
      typ: 'aktion/wirkung'
      von: string
      faehigkeit: string
      ziel?: string
      aenderungen: Array<{
        id: string
        hp?: number
        erstarrung?: number
        zustaende?: StatusEntry[]
        hatBewegt?: boolean
        hatGehandelt?: boolean
        bewegt?: number
        rest?: number
        amBoden?: DownedState
        aktiv?: boolean
        status?: UnitState['status']
      }>
      wurf?: { wurf: number; chance: number; erfolg: boolean }
      text: string
      /** Gambit (E-96): getroffene Felder und je Ziel Wurf, Treffer, Schaden, Zustand. */
      felder?: string[]
      treffer?: Array<{ id: string; wurf: number; chance: number; getroffen: boolean; schaden: number; zustand?: string }>
      /** Neue Kristallwolke. */
      wolke?: Cloud
    }
  /** Herbeigerufene Einheit (Ruf der Leere, E-98). */
  | { typ: 'einheit/erschienen'; einheit: UnitState; quelle: string }
  | { typ: 'verstaerkung/eingetroffen'; einheiten: Array<{ id: string; x: number; y: number }> }
  // ── Aktionen (2c-3a) ──
  | { typ: 'gegenstand/benutzt'; von: string; ziel: string; gegenstand: string; rest: number; hpDanach: number; erstarrungDanach: number; stehtAuf: boolean }
  | {
      typ: 'einheit/getauscht'
      a: string
      b: string
      inventarA: string[]
      inventarB: string[]
      ladungenA: Record<string, number>
      ladungenB: Record<string, number>
      waffeA: string
      waffeB: string
    }
  | { typ: 'einheit/gerettet'; von: string; ziel: string }
  | { typ: 'einheit/abgesetzt'; von: string; ziel: string; x: number; y: number; aktion: boolean }
  | {
      typ: 'objekt/geoeffnet'
      von: string
      x: number
      y: number
      art: string
      gegenstand?: string
      ins?: 'inventar' | 'konvoi'
      verbraucht?: { gegenstand: string; rest: number }
    }
  | { typ: 'aktion/eingesetzt'; von: string; faehigkeit: string; ziel?: string; verbraucht: boolean }
  | { typ: 'einheit/gegenstand'; id: string; gegenstand: string; ladungen: number }
  // ── Spielerfiguren (Meilenstein 2b) ──
  | { typ: 'figur/eingereicht'; figur: string; besitzer: string | null; besitzerName: string; erschaffung: Creation }
  | { typ: 'figur/zurueckgegeben'; figur: string; kommentar: string }
  | {
      typ: 'figur/freigegeben'
      figur: string
      erschaffung: Creation
      start: Pick<CharacterState, 'stufe' | 'ep' | 'werte' | 'klasse' | 'rangEp' | 'klassenEp' | 'inventar' | 'storyFrei'>
    }
  | { typ: 'figur/geloescht'; figur: string }
  | { typ: 'figur/fortschritt'; figur: string; ep: number; rangEp: Partial<Record<WeaponType | MovementRankType, number>>; klassenEp: number; grund: string }
  | { typ: 'figur/aufstieg'; figur: string; stufe: number; gewinne: Stats; versuche: number }
  | { typ: 'figur/klasse'; figur: string; klasse: string; werte: Stats }
  | { typ: 'figur/storyfrei'; figur: string; klasse: string }
  | { typ: 'figur/inventar'; figur: string; inventar: string[]; konvoi: string[] }
  /** Neu gelernt (E-112); legt das Neue in freie Slots, wenn die Figur schon eine Wahl getroffen hat. */
  | { typ: 'figur/gelernt'; figur: string; faehigkeiten: string[]; kuenste: string[]; grund: string; kunstSlots?: number }
  /** Slots neu belegt (E-111). */
  | { typ: 'figur/ausgeruestet'; figur: string; faehigkeiten: string[]; kuenste: string[] }
  /** Die SL verleiht oder entzieht eine Fähigkeit bzw. Kampfkunst (E-111). */
  | { typ: 'figur/verliehen'; figur: string; art: 'faehigkeit' | 'kunst'; id: string; entziehen: boolean }

/** Ereignis mit Laufnummer und Zeitpunkt, wie es gespeichert und verschickt wird. */
export interface StoredEvent {
  seq: number
  zeit: string
  von: string
  ereignis: GameEvent
}

const withUnit = (s: GameState, id: string, f: (e: UnitState) => UnitState): GameState => {
  const e = s.einheiten[id]
  if (!e) return s
  return { ...s, einheiten: { ...s.einheiten, [id]: f(e) } }
}

const rememberAction = (e: UnitState, key: string): string[] => [...e.aktionen, key].slice(-2)

/** Unterstützende Befehle (E-110). */
export type Support = 'stossen' | 'umstellen' | 'platztausch' | 'zurueckziehen'

export function apply(gameState: GameState, ev: GameEvent): GameState {
  const out = moreTurns(gameState, applyRaw(gameState, ev))
  return exploredFree(out) ? withoutTurns(out) : out
}

/** Erkundung (E-132): keine Züge – wer etwas getan hat (Tür geöffnet, gezogen), darf gleich weiter. */
function withoutTurns(s: GameState): GameState {
  let changed = false
  const units: Record<string, UnitState> = {}
  for (const [id, e] of Object.entries(s.einheiten)) {
    if (e.hatBewegt || e.hatGehandelt || e.bewegt || e.vorher) {
      changed = true
      units[id] = { ...e, hatBewegt: false, hatGehandelt: false, bewegt: 0, vorher: null }
    } else units[id] = e
  }
  return changed ? { ...s, einheiten: units } : s
}

/** Einheit für die Erkundung (E-132): alles, was nur im Kampf gilt, zurückgesetzt; HP bleiben. */
function freshUnit(e: UnitState): UnitState {
  return {
    ...e,
    aktiv: true,
    status: 'kampfbereit',
    amBoden: null,
    hp: e.amBoden || e.hp <= 0 || e.status === 'zurueckgezogen' ? 1 : e.hp,
    erstarrung: 0,
    zustaende: [],
    aktionen: [],
    hatBewegt: false,
    hatGehandelt: false,
    bewegt: 0,
    rest: 0,
    vorher: null,
    traegt: null,
    getragenVon: null,
    aufgestandenGenutzt: false,
    auraAktiv: false,
  }
}

/** Kapitel (E-100) aus den Spielereinheiten: HP, Haltbarkeit, Inventar; Rückzug = 1 Wunde. Erstarrung endet mit dem Kampf (E-128). */
function chapterFromUnits(s: GameState): GameState['figuren'] {
  const characters = { ...s.figuren }
  for (const e of Object.values(s.einheiten)) {
    if (e.quelle.kind !== 'figur' || !e.inventar) continue
    const f = characters[e.quelle.id]
    if (!f || f.status !== 'freigegeben') continue
    const back = e.status === 'zurueckgezogen'
    const wounds = (f.kapitel?.wunden ?? 0) + (back ? 1 : 0)
    const hp = back || e.amBoden || e.hp <= 0 ? 1 : e.hp
    characters[f.id] = {
      ...f,
      inventar: e.inventar.length ? e.inventar : f.inventar,
      ladungen: { ...(e.ladungen ?? {}) },
      kapitel: { hp, haltbarkeit: { ...e.haltbarkeit }, erstarrung: 0, wunden: wounds },
    }
  }
  return characters
}

/**
 * Bosse mit mehreren Handlungen je Phase (E-99): Wer gerade gehandelt hat und noch einen Zug übrig hat,
 * darf noch einmal handeln (Bewegung zählt für alle Züge zusammen).
 */
function moreTurns(before: GameState, laterOn: GameState): GameState {
  let out = laterOn
  for (const e of Object.values(laterOn.einheiten)) {
    const old = before.einheiten[e.id]
    if (!old || old.hatGehandelt || !e.hatGehandelt || !e.zuegeUebrig || !e.aktiv) continue
    out = { ...out, einheiten: { ...out.einheiten, [e.id]: { ...e, hatGehandelt: false, zuegeUebrig: e.zuegeUebrig - 1 } } }
  }
  return out
}

function applyRaw(gameState: GameState, ev: GameEvent): GameState {
  const s = { ...gameState, seq: gameState.seq + 1 }
  switch (ev.typ) {
    case 'begegnung/gestartet':
      return {
        ...s,
        ausgang: null,
        ausgangAus: false,
        begegnung: ev.begegnung,
        karte: ev.karte,
        runde: ev.beginnt === 'gegner' ? 0 : 1,
        phase: ev.beginnt === 'gegner' ? 'gegner' : 'spieler',
        einheiten: Object.fromEntries(ev.einheiten.map((e) => [e.id, e])),
        regeln: { keinRueckzug: ev.keinRueckzug },
        begegnungEp: {},
        gespraecheGefuehrt: [],
        // Auf der Erkundungskarte bleiben geöffnete Türen offen (E-132)
        geoeffnet: s.erkundung ? s.geoeffnet : [],
        ...(s.erkundung && ev.aufdecken?.length
          ? { erkundung: { ...s.erkundung, aufgedeckt: [...new Set([...s.erkundung.aufgedeckt, ...ev.aufdecken])] } }
          : {}),
        wolken: [],
        aufstellung: ev.aufstellung ?? null,
        // Ohne Aufstellung beginnt der Kampf sofort: dann gleich die Zielansage (E-125)
        // Spontaner Kampf auf der Erkundungskarte (E-132): kein Ziel anzusagen, es geht sofort los
        zielAnsage: !ev.aufstellung && ev.begegnung !== SPONTANEOUS,
      }
    case 'begegnung/ausgang':
      return { ...s, ausgang: ev.ausgang, ...(ev.ausgang ? {} : { ausgangAus: true }) }
    case 'begegnung/beendet': {
      // Kapitel (E-100): Inventar, Ladungen, HP, Haltbarkeit bleiben; Rückzug = 1 Wunde und 1 HP; am Boden = 1 HP
      const characters = chapterFromUnits(s)
      const end = {
        ...s,
        figuren: characters,
        begegnung: null,
        runde: 0,
        phase: 'spieler' as const,
        wolken: [],
        aufstellung: null,
        zielAnsage: false,
        ankuendigungen: [],
        ausgang: null,
        ausgangAus: false,
      }
      if (s.erkundung) {
        // Zurück in die Erkundung auf derselben Karte (E-132): Helden bleiben stehen, wer noch steht, auch
        const units: Record<string, UnitState> = {}
        for (const e of Object.values(s.einheiten)) {
          const remains = e.seite === 'spieler' ? e.status !== 'wartet_auf_einsatz' : e.aktiv && e.status === 'kampfbereit' && e.erstarrung < 4
          if (remains) units[e.id] = freshUnit(e)
        }
        return { ...end, einheiten: units }
      }
      return { ...end, karte: null, einheiten: {}, geoeffnet: [] }
    }
    case 'gespraech/gezeigt':
      return { ...s, gespraecheGefuehrt: [...(s.gespraecheGefuehrt ?? []), ev.schluessel] }
    case 'erkundung/gestartet':
      return {
        ...s,
        begegnung: null,
        karte: ev.karte,
        runde: 0,
        phase: 'spieler',
        einheiten: Object.fromEntries(ev.einheiten.map((e) => [e.id, e])),
        geoeffnet: [],
        wolken: [],
        aufstellung: null,
        zielAnsage: false,
        erkundung: { karte: ev.karte, aufgedeckt: [], gesperrt: false },
      }
    case 'einheit/gezogen':
      return withUnit(s, ev.id, (e) => ({ ...e, x: ev.x, y: ev.y }))
    case 'bereich/aufgedeckt': {
      if (!s.erkundung) return s
      const rest = s.erkundung.aufgedeckt.filter((b) => b !== ev.bereich)
      return { ...s, erkundung: { ...s.erkundung, aufgedeckt: ev.aufgedeckt ? [...rest, ev.bereich] : rest } }
    }
    case 'erkundung/gesperrt':
      return s.erkundung ? { ...s, erkundung: { ...s.erkundung, gesperrt: ev.gesperrt } } : s
    case 'marke/gesetzt':
      return { ...s, einheiten: { ...s.einheiten, [ev.einheit.id]: ev.einheit } }
    case 'marke/entfernt': {
      const { [ev.id]: _gone, ...units } = s.einheiten
      return { ...s, einheiten: units }
    }
    case 'erkundung/beendet':
      return { ...s, figuren: chapterFromUnits(s), begegnung: null, karte: null, runde: 0, einheiten: {}, geoeffnet: [], wolken: [], erkundung: null }
    case 'einheit/aufgestellt': {
      const next = withUnit(s, ev.id, (e) => ({ ...e, x: ev.x, y: ev.y }))
      return ev.tausch ? withUnit(next, ev.tausch.id, (e) => ({ ...e, x: ev.tausch!.x, y: ev.tausch!.y })) : next
    }
    case 'bild/ausschnitt': {
      const crops = { ...s.ausschnitte }
      if (ev.ausschnitt) crops[ev.schluessel] = ev.ausschnitt
      else delete crops[ev.schluessel]
      return { ...s, ausschnitte: crops }
    }
    case 'kampf/begonnen':
      return { ...s, aufstellung: null, zielAnsage: true }
    case 'ziel/ansage_weg':
      return { ...s, zielAnsage: false }
    case 'probe/angefordert':
      return { ...s, probenAnfragen: [...(s.probenAnfragen ?? []), ev.anfrage] }
    case 'probe/abgebrochen':
      return { ...s, probenAnfragen: (s.probenAnfragen ?? []).filter((a) => a.id !== ev.id) }
    case 'szene/gezeigt':
      return { ...s, szene: { id: ev.szene, an: ev.an } }
    case 'szene/beendet':
      return { ...s, szene: null }
    case 'lager/aufgeschlagen': {
      const characters: typeof s.figuren = {}
      for (const [id, f] of Object.entries(s.figuren)) {
        const { kapitel: _gone, ...rest } = f
        characters[id] = rest
      }
      // Auf der Erkundungskarte (E-132): Die Helden dort sind wieder voll
      const units = { ...s.einheiten }
      for (const [id, hp] of Object.entries(ev.hp ?? {})) if (units[id]) units[id] = { ...units[id]!, hp, maxHp: hp, erstarrung: 0 }
      return { ...s, figuren: characters, einheiten: units }
    }
    case 'zuteilung/gesetzt': {
      const units = { ...s.einheiten }
      const id = `figur:${ev.figur}`
      if (units[id]) units[id] = { ...units[id]!, spielerId: ev.spieler }
      return { ...s, zuteilung: { ...s.zuteilung, [ev.figur]: ev.spieler }, einheiten: units }
    }
    case 'einheit/bewegt':
      // Nach der Aktion: Restbewegung (Canto) verbraucht
      return withUnit(s, ev.id, (e) => ({
        ...e,
        x: ev.x,
        y: ev.y,
        hatBewegt: true,
        bewegt: e.bewegt + ev.kosten,
        vorher: !e.hatBewegt && !e.hatGehandelt && !ev.endgueltig ? [e.x, e.y] : null,
        ...(e.hatGehandelt ? { rest: 0 } : {}),
      }))
    case 'einheit/zurueckgenommen':
      return withUnit(s, ev.id, (e) => ({ ...e, x: ev.x, y: ev.y, hatBewegt: false, bewegt: 0, vorher: null }))
    case 'einheit/versetzt': {
      let next = withUnit(s, ev.von, (e) => ({ ...e, hatGehandelt: true, aktionen: rememberAction(e, 'keine'), vorher: null }))
      for (const f of ev.felder) next = withUnit(next, f.id, (e) => ({ ...e, x: f.x, y: f.y, vorher: null }))
      return next
    }
    case 'einheit/rest':
      return withUnit(s, ev.id, (e) => ({ ...e, rest: ev.rest }))
    case 'einheit/zustand':
      return withUnit(s, ev.id, (e) => ({ ...e, zustaende: ev.zustaende, ...(ev.erstarrung !== undefined ? { erstarrung: ev.erstarrung } : {}) }))
    case 'einheit/waffe':
      return withUnit(s, ev.id, (e) => ({ ...e, waffe: ev.waffe }))
    case 'kampf': {
      let next = withUnit(s, ev.angreifer, (e) => ({
        ...e,
        hatGehandelt: true,
        aktionen: rememberAction(e, ev.kunst ? `kunst:${ev.kunst}` : `waffe:${ev.waffe}`),
        haltbarkeit: ev.haltbarkeit ? { ...e.haltbarkeit, [ev.waffe]: Math.max(0, (e.haltbarkeit[ev.waffe] ?? 0) - ev.haltbarkeit) } : e.haltbarkeit,
      }))
      for (const f of ev.folgen) {
        next = withUnit(next, f.id, (e) => ({
          ...e,
          hp: f.hp,
          amBoden: f.amBoden ?? e.amBoden,
          ...(f.gefallen ? { aktiv: false, status: 'gefallen' as const } : {}),
          ...(f.erstarrung !== undefined ? { erstarrung: f.erstarrung } : {}),
          ...(f.zustaende ? { zustaende: f.zustaende } : {}),
          ...(f.x !== undefined && f.y !== undefined ? { x: f.x, y: f.y } : {}),
        }))
      }
      // Siege zählen (E-123): wer im Kampf auf 0 HP fällt, zählt für die andere Seite des Kampfs
      for (const f of ev.folgen) {
        const before = s.einheiten[f.id]
        if (!before || before.hp <= 0 || f.hp > 0) continue
        const winner = f.id === ev.angreifer ? ev.verteidiger : f.id === ev.verteidiger ? ev.angreifer : null
        if (winner) next = withUnit(next, winner, (e) => ({ ...e, siege: (e.siege ?? 0) + 1 }))
      }
      return next
    }
    case 'heilung': {
      const next = withUnit(s, ev.von, (e) => ({
        ...e,
        hatGehandelt: true,
        aktionen: rememberAction(e, 'keine'),
        ...(ev.selbstHpDanach !== undefined ? { hp: ev.selbstHpDanach } : {}),
        ...(ev.verbrauch ? { haltbarkeit: { ...e.haltbarkeit, [ev.stab]: Math.max(0, (e.haltbarkeit[ev.stab] ?? 0) - ev.verbrauch) } } : {}),
      }))
      return withUnit(next, ev.ziel, (e) => ({
        ...e,
        hp: ev.hpDanach,
        ...(ev.stehtAuf ? { amBoden: null, aufgestandenGenutzt: true, hatGehandelt: true } : {}),
      }))
    }
    case 'wachgeruettelt': {
      const next = withUnit(s, ev.von, (e) => ({ ...e, hatGehandelt: true, aktionen: rememberAction(e, 'keine') }))
      return withUnit(next, ev.ziel, (e) => ({ ...e, erstarrung: ev.erstarrungDanach }))
    }
    case 'gewartet':
      return withUnit(s, ev.id, (e) => ({ ...e, hatGehandelt: true, aktionen: rememberAction(e, 'keine') }))
    case 'phase/gewechselt': {
      const units: Record<string, UnitState> = {}
      for (const e of Object.values(s.einheiten)) {
        // Zustände, die mit der endenden Phase auslaufen, fallen weg; Restbewegung verfällt
        const statuses = afterPhaseEnd(e.zustaende, s.runde, s.phase)
        const base = { ...e, ...(statuses !== e.zustaende ? { zustaende: statuses } : {}), ...(e.rest ? { rest: 0 } : {}) }
        units[e.id] =
          e.seite === ev.phase
            ? { ...base, hatBewegt: false, hatGehandelt: false, bewegt: 0, ...(e.zuegeProPhase ? { zuegeUebrig: e.zuegeProPhase - 1 } : {}) }
            : base
      }
      for (const b of ev.amBoden) {
        const e = units[b.id]
        if (e) units[b.id] = { ...e, amBoden: b.zustand, erstarrung: b.erstarrung, aktiv: b.aktiv, status: b.status }
      }
      // Kristallwolken lösen sich nach ihrer letzten Runde auf
      const clouds = s.wolken?.filter((w) => w.bisRunde >= ev.runde)
      return { ...s, phase: ev.phase, runde: ev.runde, einheiten: units, ...(s.wolken ? { wolken: clouds } : {}) }
    }
    case 'einheit/erschienen': {
      return { ...s, einheiten: { ...s.einheiten, [ev.einheit.id]: ev.einheit } }
    }
    case 'sl/einheit':
      return withUnit(s, ev.id, (e) => ({ ...e, ...ev.patch, ...(ev.patch.x !== undefined || ev.patch.y !== undefined ? { vorher: null } : {}) }))
    case 'barriere/getroffen':
      return withUnit(s, ev.id, (e) => (e.barriere ? { ...e, barriere: { ...e.barriere, kreise: ev.kreise, punkte: ev.punkte } } : e))
    case 'barriere/geoeffnet':
      return withUnit(s, ev.id, (e) => (e.barriere ? { ...e, barriere: { ...e.barriere, versiegelt: false } } : e))
    case 'gambit/angekuendigt':
      return { ...s, ankuendigungen: [...(s.ankuendigungen ?? []), ev.ankuendigung] }
    case 'gambit/ankuendigung_weg':
      return { ...s, ankuendigungen: (s.ankuendigungen ?? []).filter((a) => a.id !== ev.id) }
    case 'aura/gewuerfelt': {
      let next = s
      for (const w of ev.wuerfe) next = withUnit(next, w.id, (e) => ({ ...e, auraAktiv: w.aktiv }))
      return next
    }
    case 'phase/effekte': {
      let next = s
      for (const a of ev.aenderungen)
        next = withUnit(next, a.id, (e) => ({
          ...e,
          hp: a.hp,
          erstarrung: a.erstarrung,
          ...(a.amBoden ? { amBoden: a.amBoden } : {}),
          ...(a.gefallen ? { aktiv: false, status: 'gefallen' as const } : {}),
        }))
      return next
    }
    case 'aktion/wirkung': {
      // Wer wirkt, hat gehandelt; Nutzung zählen (E-97). Danach die Änderungen (auch an sich selbst).
      let next = withUnit(s, ev.von, (e) => ({
        ...e,
        hatGehandelt: true,
        aktionen: rememberAction(e, 'keine'),
        nutzungen: { ...e.nutzungen, [ev.faehigkeit]: { anzahl: (e.nutzungen?.[ev.faehigkeit]?.anzahl ?? 0) + 1, runde: s.runde } },
      }))
      for (const a of ev.aenderungen) {
        const { id, ...rest } = a
        next = withUnit(next, id, (e) => ({ ...e, ...rest }))
      }
      return ev.wolke ? { ...next, wolken: [...(next.wolken ?? []), ev.wolke] } : next
    }
    case 'verstaerkung/eingetroffen': {
      let next = s
      for (const a of ev.einheiten)
        next = withUnit(next, a.id, (e) => ({ ...e, aktiv: true, status: 'kampfbereit', x: a.x, y: a.y, hatBewegt: false, hatGehandelt: false, bewegt: 0 }))
      return next
    }
    case 'gegenstand/benutzt': {
      let next = withUnit(s, ev.von, (e) => {
        const charges = { ...(e.ladungen ?? {}), [ev.gegenstand]: ev.rest }
        let inventory = e.inventar ?? []
        if (ev.rest <= 0) {
          const i = inventory.indexOf(ev.gegenstand)
          inventory = inventory.filter((_, j) => j !== i)
          delete charges[ev.gegenstand]
        }
        return { ...e, inventar: inventory, ladungen: charges, hatGehandelt: true, aktionen: rememberAction(e, 'keine') }
      })
      next = withUnit(next, ev.ziel, (e) => ({
        ...e,
        hp: ev.hpDanach,
        erstarrung: ev.erstarrungDanach,
        ...(ev.stehtAuf ? { amBoden: null, aufgestandenGenutzt: true, hatGehandelt: true } : {}),
      }))
      return next
    }
    case 'einheit/getauscht': {
      // Nach dem Tauschen lässt sich der Zug nicht mehr zurücknehmen
      const next = withUnit(s, ev.a, (e) => ({ ...e, inventar: ev.inventarA, ladungen: ev.ladungenA, waffe: ev.waffeA, vorher: null }))
      return withUnit(next, ev.b, (e) => ({ ...e, inventar: ev.inventarB, ladungen: ev.ladungenB, waffe: ev.waffeB, vorher: null }))
    }
    case 'einheit/gerettet': {
      const next = withUnit(s, ev.von, (e) => ({ ...e, traegt: ev.ziel, hatGehandelt: true, aktionen: rememberAction(e, 'keine') }))
      return withUnit(next, ev.ziel, (e) => ({ ...e, aktiv: false, getragenVon: ev.von }))
    }
    case 'einheit/abgesetzt': {
      const next = withUnit(s, ev.von, (e) => ({ ...e, traegt: null, ...(ev.aktion ? { hatGehandelt: true, aktionen: rememberAction(e, 'keine') } : {}) }))
      return withUnit(next, ev.ziel, (e) => ({ ...e, aktiv: true, getragenVon: null, x: ev.x, y: ev.y }))
    }
    case 'objekt/geoeffnet': {
      let next: GameState = { ...s, geoeffnet: [...s.geoeffnet, `${ev.x},${ev.y}`] }
      next = withUnit(next, ev.von, (e) => {
        let inventory = e.inventar ?? []
        const charges = { ...(e.ladungen ?? {}) }
        if (ev.verbraucht) {
          charges[ev.verbraucht.gegenstand] = ev.verbraucht.rest
          if (ev.verbraucht.rest <= 0) {
            const i = inventory.indexOf(ev.verbraucht.gegenstand)
            inventory = inventory.filter((_, j) => j !== i)
            delete charges[ev.verbraucht.gegenstand]
          }
        }
        if (ev.gegenstand && ev.ins === 'inventar') inventory = [...inventory, ev.gegenstand]
        return { ...e, inventar: inventory, ladungen: charges, hatGehandelt: true, aktionen: rememberAction(e, 'keine') }
      })
      if (ev.gegenstand && ev.ins === 'konvoi') next = { ...next, konvoi: [...next.konvoi, ev.gegenstand] }
      return next
    }
    case 'einheit/gegenstand':
      return withUnit(s, ev.id, (e) => ({
        ...e,
        inventar: [...(e.inventar ?? []), ev.gegenstand],
        ladungen: ev.ladungen ? { ...(e.ladungen ?? {}), [ev.gegenstand]: ev.ladungen } : e.ladungen,
        haltbarkeit: ev.ladungen ? e.haltbarkeit : { ...e.haltbarkeit, [ev.gegenstand]: e.haltbarkeit[ev.gegenstand] ?? 0 },
      }))
    case 'aktion/eingesetzt':
      // Nutzung zählen (E-97); verbraucht = es war die Aktion der Einheit
      return withUnit(s, ev.von, (e) => ({
        ...e,
        ...(ev.verbraucht ? { hatGehandelt: true, aktionen: rememberAction(e, `aktion:${ev.faehigkeit}`) } : {}),
        nutzungen: { ...e.nutzungen, [ev.faehigkeit]: { anzahl: (e.nutzungen?.[ev.faehigkeit]?.anzahl ?? 0) + 1, runde: s.runde } },
      }))
    case 'probe':
      return ev.anfrage ? { ...s, probenAnfragen: (s.probenAnfragen ?? []).filter((a) => a.id !== ev.anfrage) } : s
    case 'chat':
      return s
    case 'figur/eingereicht': {
      const old = s.figuren[ev.figur]
      const base: CharacterState = old ?? {
        id: ev.figur,
        besitzer: ev.besitzer,
        besitzerName: ev.besitzerName,
        status: 'eingereicht',
        erschaffung: ev.erschaffung,
        stufe: 1,
        ep: 0,
        werte: { hp: 0, str: 0, mag: 0, spd: 0, dex: 0, def: 0, res: 0, lck: 0, cha: 0 },
        klasse: ev.erschaffung.grundklasse,
        rangEp: {},
        klassenEp: {},
        inventar: [],
        storyFrei: [],
      }
      const { kommentar: _k, ...without } = base
      return withCharacter(s, ev.figur, () => ({ ...without, erschaffung: ev.erschaffung, status: 'eingereicht' }), true)
    }
    case 'figur/zurueckgegeben':
      return withCharacter(s, ev.figur, (f) => ({ ...f, status: 'zurueck', kommentar: ev.kommentar }))
    case 'figur/freigegeben':
      return withCharacter(s, ev.figur, (f) => {
        const { kommentar: _k, ...without } = f
        return { ...without, status: 'freigegeben', erschaffung: ev.erschaffung, ...ev.start }
      })
    case 'figur/geloescht': {
      const { [ev.figur]: _gone, ...rest } = s.figuren
      const { [ev.figur]: _z, ...assignment } = s.zuteilung
      return { ...s, figuren: rest, zuteilung: assignment }
    }
    case 'figur/fortschritt': {
      const next = withCharacter(s, ev.figur, (f) => {
        const rankExp = { ...f.rangEp }
        for (const [kind, n] of Object.entries(ev.rangEp) as [WeaponType | MovementRankType, number][]) rankExp[kind] = (rankExp[kind] ?? 0) + n
        return { ...f, ep: f.ep + ev.ep, rangEp: rankExp, klassenEp: { ...f.klassenEp, [f.klasse]: (f.klassenEp[f.klasse] ?? 0) + ev.klassenEp } }
      })
      return next.begegnung ? { ...next, begegnungEp: { ...next.begegnungEp, [ev.figur]: (next.begegnungEp[ev.figur] ?? 0) + ev.ep } } : next
    }
    case 'figur/aufstieg': {
      let next = withCharacter(s, ev.figur, (f) => {
        const stats = { ...f.werte }
        for (const k of Object.keys(stats) as (keyof Stats)[]) stats[k] += ev.gewinne[k]
        return { ...f, stufe: ev.stufe, ep: Math.max(0, f.ep - 100), werte: stats }
      })
      // Mitten im Kampf: max. HP steigen sofort mit
      next = withUnit(next, `figur:${ev.figur}`, (e) => ({ ...e, maxHp: e.maxHp + ev.gewinne.hp, hp: e.amBoden ? e.hp : e.hp + ev.gewinne.hp }))
      return next
    }
    case 'figur/klasse':
      return withCharacter(s, ev.figur, (f) => ({ ...f, klasse: ev.klasse, werte: ev.werte }))
    case 'figur/storyfrei':
      return withCharacter(s, ev.figur, (f) => ({ ...f, storyFrei: [...new Set([...f.storyFrei, ev.klasse])] }))
    case 'figur/inventar': {
      const next = withCharacter(s, ev.figur, (f) => ({ ...f, inventar: ev.inventar }))
      return { ...next, konvoi: ev.konvoi }
    }
    case 'figur/gelernt':
      return withSlots(s, ev.figur, (f) => {
        if (!f.ausgeruestet) return f
        const abl = [...f.ausgeruestet.faehigkeiten]
        const art = [...f.ausgeruestet.kuenste]
        for (const id of ev.faehigkeiten) if (abl.length < SLOTS.faehigkeiten && !abl.includes(id)) abl.push(id)
        for (const id of ev.kuenste) if (art.length < (ev.kunstSlots ?? SLOTS.kuenste) && !art.includes(id)) art.push(id)
        return { ...f, ausgeruestet: { faehigkeiten: abl, kuenste: art } }
      })
    case 'figur/ausgeruestet':
      return withSlots(s, ev.figur, (f) => ({ ...f, ausgeruestet: { faehigkeiten: ev.faehigkeiten, kuenste: ev.kuenste } }))
    case 'figur/verliehen':
      return withSlots(s, ev.figur, (f) => {
        const tile = ev.art === 'kunst' ? 'kuenste' : 'faehigkeiten'
        const empty = (): Slots => ({ faehigkeiten: [], kuenste: [] })
        const without = (gm: Slots | undefined): Slots => ({ ...(gm ?? empty()), [tile]: (gm?.[tile] ?? []).filter((x) => x !== ev.id) })
        const withValue = (gm: Slots | undefined): Slots => ({ ...(gm ?? empty()), [tile]: [...(gm?.[tile] ?? []).filter((x) => x !== ev.id), ev.id] })
        return ev.entziehen
          ? { ...f, verliehen: without(f.verliehen), entzogen: withValue(f.entzogen), ...(f.ausgeruestet ? { ausgeruestet: without(f.ausgeruestet) } : {}) }
          : { ...f, verliehen: withValue(f.verliehen), entzogen: without(f.entzogen) }
      })
    default: {
      // Exhaustive: a new event type without a case here is a compile error.
      // At runtime, an unknown type (e.g. from an older or newer log) changes nothing but the count.
      const unknown: never = ev
      void unknown
      return s
    }
  }
}

/** Slots einer Spielerfigur ändern – oder, wenn es keine ist, die eines Erben (E-115). */
function withSlots(s: GameState, id: string, f: <T extends SlotChoice>(old: T) => T): GameState {
  if (s.figuren[id]) return withCharacter(s, id, f)
  return { ...s, erbenSlots: { ...s.erbenSlots, [id]: f(s.erbenSlots?.[id] ?? {}) } }
}

function withCharacter(s: GameState, id: string, f: (old: CharacterState) => CharacterState, newAllowed = false): GameState {
  const old = s.figuren[id]
  if (!old && !newAllowed) return s
  return { ...s, figuren: { ...s.figuren, [id]: f(old as CharacterState) } }
}

/** Stand aus einer Ereignisfolge neu aufbauen (z. B. nach „Rückgängig“). */
export function build(events: readonly GameEvent[], start: GameState = emptyState()): GameState {
  return events.reduce(apply, start)
}

/**
 * Like `aufbauen`, but an event that throws is skipped and reported instead of stopping the replay,
 * so one bad entry in a stored log cannot keep the server from starting.
 */
export function replayTolerant(events: readonly GameEvent[], onError: (index: number, error: unknown) => void, start: GameState = emptyState()): GameState {
  let gameState = start
  events.forEach((ev, index) => {
    try {
      gameState = apply(gameState, ev)
    } catch (error) {
      onError(index, error)
    }
  })
  return gameState
}
