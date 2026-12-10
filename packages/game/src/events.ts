/**
 * Ereignisse und Reducer. Ereignisse sind Fakten mit allen Würfelergebnissen;
 * der Reducer ist rein und deterministisch, damit Server und Browser denselben Stand haben.
 */
import type { DownedState, MovementRankType, Stats, Strike, WeaponType } from '@faden/rules'
import type { Erschaffung, FigurState, Slots, SlotWahl } from './figuren.ts'
import { SLOTS } from '@faden/content'
import type { Ankuendigung, Ausschnitt, EinheitState, ProbenAnfrage, Seite, Spielstand } from './state.ts'
import { type Ausgang, erkundetFrei, leererStand, SPONTAN } from './state.ts'
import { nachPhasenende, type ZustandEintrag } from './zustaende.ts'
import type { Wolke } from './flaeche.ts'

export interface KampfFolge {
  id: string
  hp: number
  /** Auf 0 HP gefallen: Spielerseite → am Boden, Gegner → gefallen. */
  amBoden: DownedState | null
  gefallen: boolean
  /** Neue Erstarrung durch Treffer (E-95). */
  erstarrung?: number
  /** Neue Zustände durch Treffer (E-95). */
  zustaende?: ZustandEintrag[]
  /** Zurückgestoßen auf dieses Feld. */
  x?: number
  y?: number
}

export type Ereignis =
  | {
      typ: 'begegnung/gestartet'
      begegnung: string
      karte: string
      einheiten: EinheitState[]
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
  | { typ: 'erkundung/gestartet'; karte: string; einheiten: EinheitState[] }
  | { typ: 'einheit/gezogen'; id: string; x: number; y: number }
  | { typ: 'bereich/aufgedeckt'; bereich: string; aufgedeckt: boolean }
  | { typ: 'erkundung/gesperrt'; gesperrt: boolean }
  | { typ: 'marke/gesetzt'; einheit: EinheitState }
  | { typ: 'marke/entfernt'; id: string }
  | { typ: 'erkundung/beendet' }
  /** Aufstellung (E-104): eine Einheit auf ein Startfeld, ggf. Tausch mit einer anderen; Kampfbeginn. */
  | { typ: 'einheit/aufgestellt'; id: string; x: number; y: number; tausch?: { id: string; x: number; y: number } }
  | { typ: 'kampf/begonnen' }
  /** Zielansage geschlossen (E-125): danach startet die Musik der Begegnung. */
  | { typ: 'ziel/ansage_weg' }
  /** Bildausschnitt für die Krit-Einblendung (E-107); null = entfernen. */
  | { typ: 'bild/ausschnitt'; schluessel: string; ausschnitt: Ausschnitt | null }
  /** Angeforderte Probe (E-103) und ihr Abbruch. */
  | { typ: 'probe/angefordert'; anfrage: ProbenAnfrage }
  | { typ: 'probe/abgebrochen'; id: string }
  /** Ausgang festgestellt bzw. zurückgenommen (E-138): ausgang null = weiterkämpfen. */
  | { typ: 'begegnung/ausgang'; ausgang: Ausgang | null }
  /** ausgang: so ging sie aus (E-138); fehlt = von der SL abgebrochen. */
  | { typ: 'begegnung/beendet'; ausgang?: Ausgang['art'] }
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
  | { typ: 'einheit/versetzt'; von: string; ziel: string; art: Unterstuetzung; felder: Array<{ id: string; x: number; y: number }> }
  | { typ: 'einheit/waffe'; id: string; waffe: string }
  | {
      typ: 'kampf'
      angreifer: string
      verteidiger: string
      distanz: number
      kunst: string | null
      waffe: string
      schlaege: Strike[]
      folgen: KampfFolge[]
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
      phase: Seite
      runde: number
      /** Countdown-Ergebnisse zu Beginn der neuen Phase (01 §5.1). */
      amBoden: Array<{ id: string; zustand: DownedState | null; erstarrung: number; aktiv: boolean; status: EinheitState['status'] }>
    }
  | {
      typ: 'sl/einheit'
      id: string
      patch: Partial<
        Pick<EinheitState, 'x' | 'y' | 'hp' | 'erstarrung' | 'aktiv' | 'hatGehandelt' | 'hatBewegt' | 'amBoden' | 'status' | 'waffe' | 'zustaende'>
      >
    }
  /** Restbewegung nach der Aktion (Canto, E-99). */
  | { typ: 'einheit/rest'; id: string; rest: number }
  /** Zustände und Erstarrung einer Einheit ändern sich (Fähigkeiten, Phasen-Wirkungen). */
  | { typ: 'einheit/zustand'; id: string; zustaende: ZustandEintrag[]; erstarrung?: number; grund?: string }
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
  | { typ: 'gambit/angekuendigt'; ankuendigung: Ankuendigung }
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
        zustaende?: ZustandEintrag[]
        hatBewegt?: boolean
        hatGehandelt?: boolean
        bewegt?: number
        rest?: number
        amBoden?: DownedState
        aktiv?: boolean
        status?: EinheitState['status']
      }>
      wurf?: { wurf: number; chance: number; erfolg: boolean }
      text: string
      /** Gambit (E-96): getroffene Felder und je Ziel Wurf, Treffer, Schaden, Zustand. */
      felder?: string[]
      treffer?: Array<{ id: string; wurf: number; chance: number; getroffen: boolean; schaden: number; zustand?: string }>
      /** Neue Kristallwolke. */
      wolke?: Wolke
    }
  /** Herbeigerufene Einheit (Ruf der Leere, E-98). */
  | { typ: 'einheit/erschienen'; einheit: EinheitState; quelle: string }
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
  | { typ: 'figur/eingereicht'; figur: string; besitzer: string | null; besitzerName: string; erschaffung: Erschaffung }
  | { typ: 'figur/zurueckgegeben'; figur: string; kommentar: string }
  | {
      typ: 'figur/freigegeben'
      figur: string
      erschaffung: Erschaffung
      start: Pick<FigurState, 'stufe' | 'ep' | 'werte' | 'klasse' | 'rangEp' | 'klassenEp' | 'inventar' | 'storyFrei'>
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
export interface GespeichertesEreignis {
  seq: number
  zeit: string
  von: string
  ereignis: Ereignis
}

const mitEinheit = (s: Spielstand, id: string, f: (e: EinheitState) => EinheitState): Spielstand => {
  const e = s.einheiten[id]
  if (!e) return s
  return { ...s, einheiten: { ...s.einheiten, [id]: f(e) } }
}

const merkeAktion = (e: EinheitState, schluessel: string): string[] => [...e.aktionen, schluessel].slice(-2)

/** Unterstützende Befehle (E-110). */
export type Unterstuetzung = 'stossen' | 'umstellen' | 'platztausch' | 'zurueckziehen'

export function anwenden(stand: Spielstand, ev: Ereignis): Spielstand {
  const out = weitereZuege(stand, anwendenRoh(stand, ev))
  return erkundetFrei(out) ? ohneZuege(out) : out
}

/** Erkundung (E-132): keine Züge – wer etwas getan hat (Tür geöffnet, gezogen), darf gleich weiter. */
function ohneZuege(s: Spielstand): Spielstand {
  let geaendert = false
  const einheiten: Record<string, EinheitState> = {}
  for (const [id, e] of Object.entries(s.einheiten)) {
    if (e.hatBewegt || e.hatGehandelt || e.bewegt || e.vorher) {
      geaendert = true
      einheiten[id] = { ...e, hatBewegt: false, hatGehandelt: false, bewegt: 0, vorher: null }
    } else einheiten[id] = e
  }
  return geaendert ? { ...s, einheiten } : s
}

/** Einheit für die Erkundung (E-132): alles, was nur im Kampf gilt, zurückgesetzt; HP bleiben. */
function frischeEinheit(e: EinheitState): EinheitState {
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
function kapitelAusEinheiten(s: Spielstand): Spielstand['figuren'] {
  const figuren = { ...s.figuren }
  for (const e of Object.values(s.einheiten)) {
    if (e.quelle.kind !== 'figur' || !e.inventar) continue
    const f = figuren[e.quelle.id]
    if (!f || f.status !== 'freigegeben') continue
    const zurueck = e.status === 'zurueckgezogen'
    const wunden = (f.kapitel?.wunden ?? 0) + (zurueck ? 1 : 0)
    const hp = zurueck || e.amBoden || e.hp <= 0 ? 1 : e.hp
    figuren[f.id] = {
      ...f,
      inventar: e.inventar.length ? e.inventar : f.inventar,
      ladungen: { ...(e.ladungen ?? {}) },
      kapitel: { hp, haltbarkeit: { ...e.haltbarkeit }, erstarrung: 0, wunden },
    }
  }
  return figuren
}

/**
 * Bosse mit mehreren Handlungen je Phase (E-99): Wer gerade gehandelt hat und noch einen Zug übrig hat,
 * darf noch einmal handeln (Bewegung zählt für alle Züge zusammen).
 */
function weitereZuege(vorher: Spielstand, nachher: Spielstand): Spielstand {
  let out = nachher
  for (const e of Object.values(nachher.einheiten)) {
    const alt = vorher.einheiten[e.id]
    if (!alt || alt.hatGehandelt || !e.hatGehandelt || !e.zuegeUebrig || !e.aktiv) continue
    out = { ...out, einheiten: { ...out.einheiten, [e.id]: { ...e, hatGehandelt: false, zuegeUebrig: e.zuegeUebrig - 1 } } }
  }
  return out
}

function anwendenRoh(stand: Spielstand, ev: Ereignis): Spielstand {
  const s = { ...stand, seq: stand.seq + 1 }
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
        zielAnsage: !ev.aufstellung && ev.begegnung !== SPONTAN,
      }
    case 'begegnung/ausgang':
      return { ...s, ausgang: ev.ausgang, ...(ev.ausgang ? {} : { ausgangAus: true }) }
    case 'begegnung/beendet': {
      // Kapitel (E-100): Inventar, Ladungen, HP, Haltbarkeit bleiben; Rückzug = 1 Wunde und 1 HP; am Boden = 1 HP
      const figuren = kapitelAusEinheiten(s)
      const ende = {
        ...s,
        figuren,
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
        const einheiten: Record<string, EinheitState> = {}
        for (const e of Object.values(s.einheiten)) {
          const bleibt = e.seite === 'spieler' ? e.status !== 'wartet_auf_einsatz' : e.aktiv && e.status === 'kampfbereit' && e.erstarrung < 4
          if (bleibt) einheiten[e.id] = frischeEinheit(e)
        }
        return { ...ende, einheiten }
      }
      return { ...ende, karte: null, einheiten: {}, geoeffnet: [] }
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
      return mitEinheit(s, ev.id, (e) => ({ ...e, x: ev.x, y: ev.y }))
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
      const { [ev.id]: _weg, ...einheiten } = s.einheiten
      return { ...s, einheiten }
    }
    case 'erkundung/beendet':
      return { ...s, figuren: kapitelAusEinheiten(s), begegnung: null, karte: null, runde: 0, einheiten: {}, geoeffnet: [], wolken: [], erkundung: null }
    case 'einheit/aufgestellt': {
      const next = mitEinheit(s, ev.id, (e) => ({ ...e, x: ev.x, y: ev.y }))
      return ev.tausch ? mitEinheit(next, ev.tausch.id, (e) => ({ ...e, x: ev.tausch!.x, y: ev.tausch!.y })) : next
    }
    case 'bild/ausschnitt': {
      const ausschnitte = { ...s.ausschnitte }
      if (ev.ausschnitt) ausschnitte[ev.schluessel] = ev.ausschnitt
      else delete ausschnitte[ev.schluessel]
      return { ...s, ausschnitte }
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
      const figuren: typeof s.figuren = {}
      for (const [id, f] of Object.entries(s.figuren)) {
        const { kapitel: _weg, ...rest } = f
        figuren[id] = rest
      }
      // Auf der Erkundungskarte (E-132): Die Helden dort sind wieder voll
      const einheiten = { ...s.einheiten }
      for (const [id, hp] of Object.entries(ev.hp ?? {})) if (einheiten[id]) einheiten[id] = { ...einheiten[id]!, hp, maxHp: hp, erstarrung: 0 }
      return { ...s, figuren, einheiten }
    }
    case 'zuteilung/gesetzt': {
      const einheiten = { ...s.einheiten }
      const id = `figur:${ev.figur}`
      if (einheiten[id]) einheiten[id] = { ...einheiten[id]!, spielerId: ev.spieler }
      return { ...s, zuteilung: { ...s.zuteilung, [ev.figur]: ev.spieler }, einheiten }
    }
    case 'einheit/bewegt':
      // Nach der Aktion: Restbewegung (Canto) verbraucht
      return mitEinheit(s, ev.id, (e) => ({
        ...e,
        x: ev.x,
        y: ev.y,
        hatBewegt: true,
        bewegt: e.bewegt + ev.kosten,
        vorher: !e.hatBewegt && !e.hatGehandelt && !ev.endgueltig ? [e.x, e.y] : null,
        ...(e.hatGehandelt ? { rest: 0 } : {}),
      }))
    case 'einheit/zurueckgenommen':
      return mitEinheit(s, ev.id, (e) => ({ ...e, x: ev.x, y: ev.y, hatBewegt: false, bewegt: 0, vorher: null }))
    case 'einheit/versetzt': {
      let next = mitEinheit(s, ev.von, (e) => ({ ...e, hatGehandelt: true, aktionen: merkeAktion(e, 'keine'), vorher: null }))
      for (const f of ev.felder) next = mitEinheit(next, f.id, (e) => ({ ...e, x: f.x, y: f.y, vorher: null }))
      return next
    }
    case 'einheit/rest':
      return mitEinheit(s, ev.id, (e) => ({ ...e, rest: ev.rest }))
    case 'einheit/zustand':
      return mitEinheit(s, ev.id, (e) => ({ ...e, zustaende: ev.zustaende, ...(ev.erstarrung !== undefined ? { erstarrung: ev.erstarrung } : {}) }))
    case 'einheit/waffe':
      return mitEinheit(s, ev.id, (e) => ({ ...e, waffe: ev.waffe }))
    case 'kampf': {
      let next = mitEinheit(s, ev.angreifer, (e) => ({
        ...e,
        hatGehandelt: true,
        aktionen: merkeAktion(e, ev.kunst ? `kunst:${ev.kunst}` : `waffe:${ev.waffe}`),
        haltbarkeit: ev.haltbarkeit ? { ...e.haltbarkeit, [ev.waffe]: Math.max(0, (e.haltbarkeit[ev.waffe] ?? 0) - ev.haltbarkeit) } : e.haltbarkeit,
      }))
      for (const f of ev.folgen) {
        next = mitEinheit(next, f.id, (e) => ({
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
        const vorher = s.einheiten[f.id]
        if (!vorher || vorher.hp <= 0 || f.hp > 0) continue
        const sieger = f.id === ev.angreifer ? ev.verteidiger : f.id === ev.verteidiger ? ev.angreifer : null
        if (sieger) next = mitEinheit(next, sieger, (e) => ({ ...e, siege: (e.siege ?? 0) + 1 }))
      }
      return next
    }
    case 'heilung': {
      const next = mitEinheit(s, ev.von, (e) => ({
        ...e,
        hatGehandelt: true,
        aktionen: merkeAktion(e, 'keine'),
        ...(ev.selbstHpDanach !== undefined ? { hp: ev.selbstHpDanach } : {}),
        ...(ev.verbrauch ? { haltbarkeit: { ...e.haltbarkeit, [ev.stab]: Math.max(0, (e.haltbarkeit[ev.stab] ?? 0) - ev.verbrauch) } } : {}),
      }))
      return mitEinheit(next, ev.ziel, (e) => ({
        ...e,
        hp: ev.hpDanach,
        ...(ev.stehtAuf ? { amBoden: null, aufgestandenGenutzt: true, hatGehandelt: true } : {}),
      }))
    }
    case 'wachgeruettelt': {
      const next = mitEinheit(s, ev.von, (e) => ({ ...e, hatGehandelt: true, aktionen: merkeAktion(e, 'keine') }))
      return mitEinheit(next, ev.ziel, (e) => ({ ...e, erstarrung: ev.erstarrungDanach }))
    }
    case 'gewartet':
      return mitEinheit(s, ev.id, (e) => ({ ...e, hatGehandelt: true, aktionen: merkeAktion(e, 'keine') }))
    case 'phase/gewechselt': {
      const einheiten: Record<string, EinheitState> = {}
      for (const e of Object.values(s.einheiten)) {
        // Zustände, die mit der endenden Phase auslaufen, fallen weg; Restbewegung verfällt
        const zustaende = nachPhasenende(e.zustaende, s.runde, s.phase)
        const basis = { ...e, ...(zustaende !== e.zustaende ? { zustaende } : {}), ...(e.rest ? { rest: 0 } : {}) }
        einheiten[e.id] =
          e.seite === ev.phase
            ? { ...basis, hatBewegt: false, hatGehandelt: false, bewegt: 0, ...(e.zuegeProPhase ? { zuegeUebrig: e.zuegeProPhase - 1 } : {}) }
            : basis
      }
      for (const b of ev.amBoden) {
        const e = einheiten[b.id]
        if (e) einheiten[b.id] = { ...e, amBoden: b.zustand, erstarrung: b.erstarrung, aktiv: b.aktiv, status: b.status }
      }
      // Kristallwolken lösen sich nach ihrer letzten Runde auf
      const wolken = s.wolken?.filter((w) => w.bisRunde >= ev.runde)
      return { ...s, phase: ev.phase, runde: ev.runde, einheiten, ...(s.wolken ? { wolken } : {}) }
    }
    case 'einheit/erschienen': {
      return { ...s, einheiten: { ...s.einheiten, [ev.einheit.id]: ev.einheit } }
    }
    case 'sl/einheit':
      return mitEinheit(s, ev.id, (e) => ({ ...e, ...ev.patch, ...(ev.patch.x !== undefined || ev.patch.y !== undefined ? { vorher: null } : {}) }))
    case 'barriere/getroffen':
      return mitEinheit(s, ev.id, (e) => (e.barriere ? { ...e, barriere: { ...e.barriere, kreise: ev.kreise, punkte: ev.punkte } } : e))
    case 'barriere/geoeffnet':
      return mitEinheit(s, ev.id, (e) => (e.barriere ? { ...e, barriere: { ...e.barriere, versiegelt: false } } : e))
    case 'gambit/angekuendigt':
      return { ...s, ankuendigungen: [...(s.ankuendigungen ?? []), ev.ankuendigung] }
    case 'gambit/ankuendigung_weg':
      return { ...s, ankuendigungen: (s.ankuendigungen ?? []).filter((a) => a.id !== ev.id) }
    case 'aura/gewuerfelt': {
      let next = s
      for (const w of ev.wuerfe) next = mitEinheit(next, w.id, (e) => ({ ...e, auraAktiv: w.aktiv }))
      return next
    }
    case 'phase/effekte': {
      let next = s
      for (const a of ev.aenderungen)
        next = mitEinheit(next, a.id, (e) => ({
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
      let next = mitEinheit(s, ev.von, (e) => ({
        ...e,
        hatGehandelt: true,
        aktionen: merkeAktion(e, 'keine'),
        nutzungen: { ...e.nutzungen, [ev.faehigkeit]: { anzahl: (e.nutzungen?.[ev.faehigkeit]?.anzahl ?? 0) + 1, runde: s.runde } },
      }))
      for (const a of ev.aenderungen) {
        const { id, ...rest } = a
        next = mitEinheit(next, id, (e) => ({ ...e, ...rest }))
      }
      return ev.wolke ? { ...next, wolken: [...(next.wolken ?? []), ev.wolke] } : next
    }
    case 'verstaerkung/eingetroffen': {
      let next = s
      for (const a of ev.einheiten)
        next = mitEinheit(next, a.id, (e) => ({ ...e, aktiv: true, status: 'kampfbereit', x: a.x, y: a.y, hatBewegt: false, hatGehandelt: false, bewegt: 0 }))
      return next
    }
    case 'gegenstand/benutzt': {
      let next = mitEinheit(s, ev.von, (e) => {
        const ladungen = { ...(e.ladungen ?? {}), [ev.gegenstand]: ev.rest }
        let inventar = e.inventar ?? []
        if (ev.rest <= 0) {
          const i = inventar.indexOf(ev.gegenstand)
          inventar = inventar.filter((_, j) => j !== i)
          delete ladungen[ev.gegenstand]
        }
        return { ...e, inventar, ladungen, hatGehandelt: true, aktionen: merkeAktion(e, 'keine') }
      })
      next = mitEinheit(next, ev.ziel, (e) => ({
        ...e,
        hp: ev.hpDanach,
        erstarrung: ev.erstarrungDanach,
        ...(ev.stehtAuf ? { amBoden: null, aufgestandenGenutzt: true, hatGehandelt: true } : {}),
      }))
      return next
    }
    case 'einheit/getauscht': {
      // Nach dem Tauschen lässt sich der Zug nicht mehr zurücknehmen
      const next = mitEinheit(s, ev.a, (e) => ({ ...e, inventar: ev.inventarA, ladungen: ev.ladungenA, waffe: ev.waffeA, vorher: null }))
      return mitEinheit(next, ev.b, (e) => ({ ...e, inventar: ev.inventarB, ladungen: ev.ladungenB, waffe: ev.waffeB, vorher: null }))
    }
    case 'einheit/gerettet': {
      const next = mitEinheit(s, ev.von, (e) => ({ ...e, traegt: ev.ziel, hatGehandelt: true, aktionen: merkeAktion(e, 'keine') }))
      return mitEinheit(next, ev.ziel, (e) => ({ ...e, aktiv: false, getragenVon: ev.von }))
    }
    case 'einheit/abgesetzt': {
      const next = mitEinheit(s, ev.von, (e) => ({ ...e, traegt: null, ...(ev.aktion ? { hatGehandelt: true, aktionen: merkeAktion(e, 'keine') } : {}) }))
      return mitEinheit(next, ev.ziel, (e) => ({ ...e, aktiv: true, getragenVon: null, x: ev.x, y: ev.y }))
    }
    case 'objekt/geoeffnet': {
      let next: Spielstand = { ...s, geoeffnet: [...s.geoeffnet, `${ev.x},${ev.y}`] }
      next = mitEinheit(next, ev.von, (e) => {
        let inventar = e.inventar ?? []
        const ladungen = { ...(e.ladungen ?? {}) }
        if (ev.verbraucht) {
          ladungen[ev.verbraucht.gegenstand] = ev.verbraucht.rest
          if (ev.verbraucht.rest <= 0) {
            const i = inventar.indexOf(ev.verbraucht.gegenstand)
            inventar = inventar.filter((_, j) => j !== i)
            delete ladungen[ev.verbraucht.gegenstand]
          }
        }
        if (ev.gegenstand && ev.ins === 'inventar') inventar = [...inventar, ev.gegenstand]
        return { ...e, inventar, ladungen, hatGehandelt: true, aktionen: merkeAktion(e, 'keine') }
      })
      if (ev.gegenstand && ev.ins === 'konvoi') next = { ...next, konvoi: [...next.konvoi, ev.gegenstand] }
      return next
    }
    case 'einheit/gegenstand':
      return mitEinheit(s, ev.id, (e) => ({
        ...e,
        inventar: [...(e.inventar ?? []), ev.gegenstand],
        ladungen: ev.ladungen ? { ...(e.ladungen ?? {}), [ev.gegenstand]: ev.ladungen } : e.ladungen,
        haltbarkeit: ev.ladungen ? e.haltbarkeit : { ...e.haltbarkeit, [ev.gegenstand]: e.haltbarkeit[ev.gegenstand] ?? 0 },
      }))
    case 'aktion/eingesetzt':
      // Nutzung zählen (E-97); verbraucht = es war die Aktion der Einheit
      return mitEinheit(s, ev.von, (e) => ({
        ...e,
        ...(ev.verbraucht ? { hatGehandelt: true, aktionen: merkeAktion(e, `aktion:${ev.faehigkeit}`) } : {}),
        nutzungen: { ...e.nutzungen, [ev.faehigkeit]: { anzahl: (e.nutzungen?.[ev.faehigkeit]?.anzahl ?? 0) + 1, runde: s.runde } },
      }))
    case 'probe':
      return ev.anfrage ? { ...s, probenAnfragen: (s.probenAnfragen ?? []).filter((a) => a.id !== ev.anfrage) } : s
    case 'chat':
      return s
    case 'figur/eingereicht': {
      const alt = s.figuren[ev.figur]
      const basis: FigurState = alt ?? {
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
      const { kommentar: _k, ...ohne } = basis
      return mitFigur(s, ev.figur, () => ({ ...ohne, erschaffung: ev.erschaffung, status: 'eingereicht' }), true)
    }
    case 'figur/zurueckgegeben':
      return mitFigur(s, ev.figur, (f) => ({ ...f, status: 'zurueck', kommentar: ev.kommentar }))
    case 'figur/freigegeben':
      return mitFigur(s, ev.figur, (f) => {
        const { kommentar: _k, ...ohne } = f
        return { ...ohne, status: 'freigegeben', erschaffung: ev.erschaffung, ...ev.start }
      })
    case 'figur/geloescht': {
      const { [ev.figur]: _weg, ...rest } = s.figuren
      const { [ev.figur]: _z, ...zuteilung } = s.zuteilung
      return { ...s, figuren: rest, zuteilung }
    }
    case 'figur/fortschritt': {
      const next = mitFigur(s, ev.figur, (f) => {
        const rangEp = { ...f.rangEp }
        for (const [art, n] of Object.entries(ev.rangEp) as [WeaponType | MovementRankType, number][]) rangEp[art] = (rangEp[art] ?? 0) + n
        return { ...f, ep: f.ep + ev.ep, rangEp, klassenEp: { ...f.klassenEp, [f.klasse]: (f.klassenEp[f.klasse] ?? 0) + ev.klassenEp } }
      })
      return next.begegnung ? { ...next, begegnungEp: { ...next.begegnungEp, [ev.figur]: (next.begegnungEp[ev.figur] ?? 0) + ev.ep } } : next
    }
    case 'figur/aufstieg': {
      let next = mitFigur(s, ev.figur, (f) => {
        const werte = { ...f.werte }
        for (const k of Object.keys(werte) as (keyof Stats)[]) werte[k] += ev.gewinne[k]
        return { ...f, stufe: ev.stufe, ep: Math.max(0, f.ep - 100), werte }
      })
      // Mitten im Kampf: max. HP steigen sofort mit
      next = mitEinheit(next, `figur:${ev.figur}`, (e) => ({ ...e, maxHp: e.maxHp + ev.gewinne.hp, hp: e.amBoden ? e.hp : e.hp + ev.gewinne.hp }))
      return next
    }
    case 'figur/klasse':
      return mitFigur(s, ev.figur, (f) => ({ ...f, klasse: ev.klasse, werte: ev.werte }))
    case 'figur/storyfrei':
      return mitFigur(s, ev.figur, (f) => ({ ...f, storyFrei: [...new Set([...f.storyFrei, ev.klasse])] }))
    case 'figur/inventar': {
      const next = mitFigur(s, ev.figur, (f) => ({ ...f, inventar: ev.inventar }))
      return { ...next, konvoi: ev.konvoi }
    }
    case 'figur/gelernt':
      return mitSlots(s, ev.figur, (f) => {
        if (!f.ausgeruestet) return f
        const fae = [...f.ausgeruestet.faehigkeiten]
        const ku = [...f.ausgeruestet.kuenste]
        for (const id of ev.faehigkeiten) if (fae.length < SLOTS.faehigkeiten && !fae.includes(id)) fae.push(id)
        for (const id of ev.kuenste) if (ku.length < (ev.kunstSlots ?? SLOTS.kuenste) && !ku.includes(id)) ku.push(id)
        return { ...f, ausgeruestet: { faehigkeiten: fae, kuenste: ku } }
      })
    case 'figur/ausgeruestet':
      return mitSlots(s, ev.figur, (f) => ({ ...f, ausgeruestet: { faehigkeiten: ev.faehigkeiten, kuenste: ev.kuenste } }))
    case 'figur/verliehen':
      return mitSlots(s, ev.figur, (f) => {
        const feld = ev.art === 'kunst' ? 'kuenste' : 'faehigkeiten'
        const leer = (): Slots => ({ faehigkeiten: [], kuenste: [] })
        const ohne = (sl: Slots | undefined): Slots => ({ ...(sl ?? leer()), [feld]: (sl?.[feld] ?? []).filter((x) => x !== ev.id) })
        const mit = (sl: Slots | undefined): Slots => ({ ...(sl ?? leer()), [feld]: [...(sl?.[feld] ?? []).filter((x) => x !== ev.id), ev.id] })
        return ev.entziehen
          ? { ...f, verliehen: ohne(f.verliehen), entzogen: mit(f.entzogen), ...(f.ausgeruestet ? { ausgeruestet: ohne(f.ausgeruestet) } : {}) }
          : { ...f, verliehen: mit(f.verliehen), entzogen: ohne(f.entzogen) }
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
function mitSlots(s: Spielstand, id: string, f: <T extends SlotWahl>(alt: T) => T): Spielstand {
  if (s.figuren[id]) return mitFigur(s, id, f)
  return { ...s, erbenSlots: { ...s.erbenSlots, [id]: f(s.erbenSlots?.[id] ?? {}) } }
}

function mitFigur(s: Spielstand, id: string, f: (alt: FigurState) => FigurState, neuErlaubt = false): Spielstand {
  const alt = s.figuren[id]
  if (!alt && !neuErlaubt) return s
  return { ...s, figuren: { ...s.figuren, [id]: f(alt as FigurState) } }
}

/** Stand aus einer Ereignisfolge neu aufbauen (z. B. nach „Rückgängig“). */
export function aufbauen(ereignisse: readonly Ereignis[], start: Spielstand = leererStand()): Spielstand {
  return ereignisse.reduce(anwenden, start)
}

/**
 * Like `aufbauen`, but an event that throws is skipped and reported instead of stopping the replay,
 * so one bad entry in a stored log cannot keep the server from starting.
 */
export function replayTolerant(
  ereignisse: readonly Ereignis[],
  onError: (index: number, error: unknown) => void,
  start: Spielstand = leererStand(),
): Spielstand {
  let stand = start
  ereignisse.forEach((ev, index) => {
    try {
      stand = anwenden(stand, ev)
    } catch (error) {
      onError(index, error)
    }
  })
  return stand
}
