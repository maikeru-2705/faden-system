/**
 * Befehle: Wer darf was, und was folgt daraus? Ergebnis sind Ereignisse (mit allen Würfen) oder ein Fehler.
 * Der Server ruft das auf; der Browser darf es für Vorschauen nutzen, verbindlich ist der Server.
 */
import { rollD100, type Rng } from '@faden/shared'
import {
  chanceVon,
  downed,
  forecast,
  healAmount,
  healingBonus,
  manhattan,
  probeChance,
  resolveCombat,
  rollProbe,
  tickCountdown,
  type Difficulty,
  type DownedState,
  type Forecast,
  type SkillEffect,
  type Strike,
} from '@faden/rules'
import { enemyUnit, figurEinheit, figurWaffen, movementGrid, standardWaffe, terrainAt, toArt, toWeapon, type Content } from '@faden/content'
import { anwenden, type Ereignis, type KampfFolge } from './events.ts'
import {
  bewegungsbereich,
  geschlosseneTueren,
  kampfDistanz,
  restNachAktion,
  kampfEinheit,
  KEIN_GEGENANGRIFF,
  kuensteVon,
  ohneGegenangriff,
  reichweite,
  waffenVon,
} from './einheiten.ts'
import { angekuendigtWirken, gambitAnkuendbar } from './faehigkeiten.ts'
import { hatZustand, mitZustand, naechstesPhasenende, type ZustandArt } from './zustaende.ts'
import { aurenWuerfe, phasenBeginn, wolkeAuf, wolkenWurf } from './flaeche.ts'
import { erkundetFrei, kannHandeln, type Ausschnitt, type EinheitState, type Seite, type Spielstand } from './state.ts'
import { angeforderteProbe } from './proben.ts'
import { ausgangPruefen } from './sieg.ts'
import { FIGUR_BEFEHLE, figurBefehl, heilFortschritt, kampfFortschritt, nichtEingesetztFortschritt, type FigurBefehl } from './figurBefehle.ts'
import { maxHpMitWunden, mitFiguren, WUNDEN_GRENZE } from './figuren.ts'
import { gegnerVorschlag, offeneGegner } from './gegnerKi.ts'
import { AKTIONS_BEFEHLE, aktionsBefehl, getrageneFallenLassen, type AktionsBefehl } from './aktionen.ts'
import { ERKUNDUNGS_BEFEHLE, erkundungsBefehl, IN_ERKUNDUNG_ERLAUBT, lagerHp, type ErkundungsBefehl } from './erkundung.ts'

export type Akteur = { rolle: 'sl'; name: string } | { rolle: 'spieler'; id: string; name: string }

export type Befehl =
  /** beginnt: 'gegner' = Hinterhalt (E-132), die Gegnerphase kommt zuerst. */
  | { typ: 'begegnung_starten'; begegnung: string; startzone?: string; teilnehmer?: string[]; aufstellung?: boolean; beginnt?: 'spieler' | 'gegner' }
  | { typ: 'aufstellen'; id: string; x: number; y: number }
  | { typ: 'kampf_beginnen' }
  /** Zielansage schließen (E-125): SL oder ein Spieler; startet die Musik der Begegnung. */
  | { typ: 'ziel_ansage_schliessen' }
  /** Barriere (E-124): Siegel lösen (die Wende) bzw. einen Kreis brechen (ein gesprochener Satz). */
  | { typ: 'barriere_oeffnen'; id: string }
  | { typ: 'kreis_brechen'; id: string; grund?: string }
  /** Gambit ankündigen, angekündigtes ausführen oder verwerfen (E-124). */
  | { typ: 'ankuendigen'; id: string; faehigkeit: string; option: string }
  | { typ: 'angekuendigtes_ausfuehren'; ankuendigung: string }
  | { typ: 'ankuendigung_verwerfen'; ankuendigung: string }
  | { typ: 'bild_ausschnitt'; schluessel: string; ausschnitt: Ausschnitt | null }
  | { typ: 'probe_anfordern'; figur: string; wert: string; schwierigkeit: Difficulty; fertigkeit?: string; bonus?: number; notiz?: string }
  | { typ: 'probe_abbrechen'; id: string }
  /** Abschließen bzw. abbrechen: steht ein Ausgang fest, schließt das die Begegnung damit ab; sonst Abbruch ohne Sieg/Niederlage (E-138). */
  | { typ: 'begegnung_beenden' }
  /** SL: Sieg oder Niederlage ausrufen; null = zurücknehmen und weiterkämpfen (E-138). */
  | { typ: 'begegnung_ausgang'; art: 'sieg' | 'niederlage' | null; grund?: string }
  | { typ: 'lager_aufschlagen' }
  | { typ: 'szene_zeigen'; szene: string; an?: string[] }
  | { typ: 'szene_beenden' }
  | { typ: 'zuteilen'; figur: string; spieler: string | null; spielerName?: string }
  | { typ: 'bewegen'; id: string; x: number; y: number }
  /** Zug zurücknehmen, solange noch nicht gehandelt wurde (E-109). */
  | { typ: 'zug_zuruecknehmen'; id: string }
  | { typ: 'waffe_wechseln'; id: string; waffe: string }
  | { typ: 'angreifen'; id: string; ziel: string; waffe?: string; kunst?: string }
  | { typ: 'heilen'; id: string; ziel: string; stab: string }
  | { typ: 'wachruetteln'; id: string; ziel: string }
  | { typ: 'warten'; id: string }
  | { typ: 'phase_beenden' }
  | { typ: 'sl_einheit'; id: string; patch: Extract<Ereignis, { typ: 'sl/einheit' }>['patch'] }
  | {
      typ: 'probe'
      wer: string
      wert: string
      zahl: number
      schwierigkeit: Difficulty
      fertigkeit?: number
      helfer?: number
      bonus?: number
      notiz?: string
      anfrage?: string
    }
  | { typ: 'chat'; text: string; nurSl?: boolean; an?: string[]; anNamen?: string[] }
  | { typ: 'gegner_zug'; id?: string }
  | FigurBefehl
  | AktionsBefehl
  | ErkundungsBefehl

export type Ergebnis = { ok: true; ereignisse: Ereignis[] } | { ok: false; fehler: string }

const ok = (...ereignisse: Ereignis[]): Ergebnis => ({ ok: true, ereignisse })
const fehler = (f: string): Ergebnis => ({ ok: false, fehler: f })

const KUERZEL: Record<string, string> = {
  geschriebener_soldat: 'GS',
  geschriebener_brecher: 'GB',
  vollstrecker: 'GV',
  gewissheitswaechter: 'GW',
  herold_der_stille: 'HS',
}
/** Kürzel einer Gegnervorlage für die Marke auf der Karte. */
export const kuerzelVon = (vorlage: string) => KUERZEL[vorlage] ?? vorlage.slice(0, 2).toUpperCase()

// ── Begegnung aufbauen ───────────────────────────────────────────────────────
/**
 * Wer kämpft mit (E-74)? Ohne Angabe: alle freigegebenen Spielerfiguren; gibt es keine, die vorgefertigten Figuren (Erben).
 * Begleiter (Lio, Jorin) nimmt die SL von Hand dazu (E-129).
 */
export function standardTeilnehmer(c: Content, stand: Spielstand): string[] {
  const pcs = Object.values(stand.figuren)
    .filter((f) => f.status === 'freigegeben' && (f.kapitel?.wunden ?? 0) < WUNDEN_GRENZE)
    .map((f) => f.id)
  if (pcs.length) return pcs
  return [...c.figuren.values()].filter((f) => !stand.figuren[f.id] && !f.begleiter).map((f) => f.id)
}

/** Grundgerüst einer Einheit. */
function basisEinheit(
  id: string,
  name: string,
  kuerzel: string,
  seite: Seite,
  x: number,
  y: number,
  hp: number,
  waffe: string,
  quelle: EinheitState['quelle'],
): EinheitState {
  return {
    id,
    name,
    kuerzel,
    quelle,
    seite,
    aktiv: true,
    x,
    y,
    hp,
    maxHp: hp,
    waffe,
    haltbarkeit: {},
    erstarrung: 0,
    amBoden: null,
    aufgestandenGenutzt: false,
    hatBewegt: false,
    hatGehandelt: false,
    bewegt: 0,
    aktionen: [],
    spielerId: null,
    status: 'kampfbereit',
  }
}

/** Heldeneinheiten auf die Felder (Begegnung oder Erkundung, E-132); Kapitel (E-100) und Wunden zählen. */
export function heldenEinheiten(c: Content, stand: Spielstand, ids: string[], felder: Array<[number, number]>): EinheitState[] | string {
  if (ids.length === 0) return 'Niemand kämpft mit: erst eine Figur freigeben oder Teilnehmer wählen.'
  if (ids.length > felder.length) return `Die Startzone hat nur ${felder.length} Felder für ${ids.length} Figuren.`
  const figuren = ids.map((id) => c.figuren.get(id))
  if (figuren.some((f) => !f)) return 'Unbekannte Figur unter den Teilnehmern.'
  const verwundet = ids.find((id) => (stand.figuren[id]?.kapitel?.wunden ?? 0) >= WUNDEN_GRENZE)
  if (verwundet) return `${c.figuren.get(verwundet)!.name} hat ${WUNDEN_GRENZE} Wunden und kann bis zum Lager nicht kämpfen.`
  return (figuren as NonNullable<(typeof figuren)[number]>[]).map((f, i) => {
    const feld = felder[i]!
    const u = figurEinheit(c, f.id)
    const ersteWaffe = standardWaffe(c, f) ?? f.inventar[0]!
    const e = basisEinheit(`figur:${f.id}`, f.name.split(' ')[0]!, f.name[0]!, 'spieler', feld[0], feld[1], u.stats.hp, ersteWaffe, { kind: 'figur', id: f.id })
    // Waffen im Inventar und gelernte Zauber (Nutzungen je Begegnung, E-121)
    for (const wid of figurWaffen(c, f)) e.haltbarkeit[wid] = c.waffen.get(wid)?.hb ?? 0
    // Inventar und Ladungen leben während der Begegnung an der Einheit (Tauschen, Verbrauch)
    e.inventar = [...f.inventar]
    const pc = stand.figuren[f.id]
    // Kapitel (E-100): HP und Haltbarkeit seit dem letzten Lager (Erstarrung endet mit dem Kampf, E-128); Wunden senken max HP
    if (pc?.kapitel) {
      e.maxHp = maxHpMitWunden(e.maxHp, pc.kapitel.wunden)
      e.hp = Math.max(1, Math.min(e.maxHp, pc.kapitel.hp))
      e.erstarrung = pc.kapitel.erstarrung
      for (const [wid, rest] of Object.entries(pc.kapitel.haltbarkeit)) if (wid in e.haltbarkeit && !c.waffen.get(wid)?.zauber) e.haltbarkeit[wid] = rest
    }
    e.ladungen = {}
    for (const id of f.inventar) {
      const g = c.gegenstaende.get(id)
      if (g) e.ladungen[id] = pc?.ladungen?.[id] ?? g.ladungen
    }
    e.traegt = null
    e.getragenVon = null
    e.spielerId = stand.zuteilung[f.id] ?? null
    return e
  })
}

/** Gegnereinheit aus einer Vorlage (Begegnung, Marke auf der Erkundungskarte). */
export function gegnerEinheit(c: Content, id: string, vorlage: string, stufe: number, x: number, y: number, name: string): EinheitState {
  const g = c.gegner.get(vorlage)!
  const step = [...g.linie].reverse().find((l) => l.abStufe <= stufe) ?? g.linie[0]!
  const hp = enemyUnit(c, vorlage, stufe).stats.hp
  const e = basisEinheit(id, name, kuerzelVon(vorlage), 'gegner', x, y, hp, step.waffe, { kind: 'gegner', vorlage, stufe })
  for (const wid of new Set(g.linie.map((l) => l.waffe))) e.haltbarkeit[wid] = c.waffen.get(wid)?.hb ?? 0
  if (g.barriere) e.barriere = { kreise: g.barriere.kreise, punkte: g.barriere.punkte, max: g.barriere.punkte, versiegelt: g.barriere.versiegelt }
  if (g.ueberall) e.ueberall = true
  return e
}

/** Nächste freie Gegner-ID und Namensnummern, wenn schon Einheiten auf der Karte stehen (E-132). */
function gegnerZaehler(stand: Spielstand) {
  let idx = 1
  const zaehler: Record<string, number> = {}
  for (const e of Object.values(stand.einheiten)) {
    const m = /^g(\d+)$/.exec(e.id)
    if (m) idx = Math.max(idx, Number(m[1]) + 1)
    if (e.quelle.kind === 'gegner') zaehler[e.quelle.vorlage] = (zaehler[e.quelle.vorlage] ?? 0) + 1
  }
  return { idx, zaehler }
}

/** Die Gegner einer Begegnung (samt Verstärkung). Mit stand: IDs und Nummern nach den schon vorhandenen (E-132). */
export function begegnungsGegner(c: Content, begegnungId: string, stand?: Spielstand): EinheitState[] {
  const b = c.begegnungen.get(begegnungId)!
  const karte = c.karten.get(b.karte)!
  const z = stand ? gegnerZaehler(stand) : { idx: 1, zaehler: {} as Record<string, number> }
  let idx = z.idx
  const neu = (vorlage: string, stufe: number, x: number, y: number, name?: string) => {
    z.zaehler[vorlage] = (z.zaehler[vorlage] ?? 0) + 1
    return gegnerEinheit(c, `g${idx++}`, vorlage, stufe, x, y, name ?? `${c.gegner.get(vorlage)!.name} ${z.zaehler[vorlage]}`)
  }
  const einheiten: EinheitState[] = []
  for (const [nr, g] of b.gegner.entries()) {
    const e = neu(g.vorlage, g.stufe, g.feld[0], g.feld[1], g.name)
    if (g.gespraeche?.length) e.gegnerNr = nr
    e.verhalten = g.verhalten
    e.start = [g.feld[0], g.feld[1]]
    const zuege = c.gegner.get(g.vorlage)?.aktionenProPhase ?? 1
    if (zuege > 1) {
      e.zuegeProPhase = zuege
      e.zuegeUebrig = zuege - 1
    }
    einheiten.push(e)
  }
  for (const v of b.verstaerkung) {
    for (let n = 0; n < v.anzahl; n++) {
      const feld = v.felder[n] ?? v.felder[0] ?? karte.zonen.find((zz) => zz.id === v.zone)?.felder[n] ?? [0, 0]
      const e = neu(v.vorlage, v.stufe, feld[0], feld[1])
      e.aktiv = false
      e.status = 'wartet_auf_einsatz'
      e.start = [feld[0], feld[1]]
      e.einsatz = { runde: v.runde, ...(v.bedingung ? { bedingung: v.bedingung } : {}) }
      einheiten.push(e)
    }
  }
  return einheiten
}

/** Neue Marke aus einer Gegnervorlage (E-132), mit fortlaufender ID und Nummer. */
export function neueMarke(c: Content, stand: Spielstand, vorlage: string, stufe: number, x: number, y: number, name?: string): EinheitState {
  const z = gegnerZaehler(stand)
  return gegnerEinheit(c, `g${z.idx}`, vorlage, stufe, x, y, name ?? `${c.gegner.get(vorlage)!.name} ${(z.zaehler[vorlage] ?? 0) + 1}`)
}

export function begegnungEinheiten(c: Content, stand: Spielstand, begegnungId: string, startzone?: string, teilnehmer?: string[]): EinheitState[] | string {
  const b = c.begegnungen.get(begegnungId)
  if (!b) return `Begegnung ${begegnungId} gibt es nicht.`
  const karte = c.karten.get(b.karte)!
  const zoneId = startzone ?? b.startzonen[0]!
  const zone = karte.zonen.find((z) => z.id === zoneId)
  if (!zone || !b.startzonen.includes(zoneId)) return `Startzone ${zoneId} passt nicht zu dieser Begegnung.`
  // Teilnehmer in die Startzone
  const helden = heldenEinheiten(c, stand, teilnehmer ?? standardTeilnehmer(c, stand), zone.felder)
  if (typeof helden === 'string') return helden
  return [...helden, ...begegnungsGegner(c, begegnungId)]
}

// ── Prüfungen ────────────────────────────────────────────────────────────────
function darfSteuern(stand: Spielstand, akteur: Akteur, e: EinheitState): string | null {
  if (akteur.rolle === 'sl') return null
  if (e.seite !== 'spieler' || e.spielerId !== akteur.id) return `${e.name} wird nicht von dir gesteuert.`
  if (stand.phase !== 'spieler') return 'Es ist Gegnerphase.'
  return null
}

function handelnPruefen(stand: Spielstand, akteur: Akteur, id: string): EinheitState | string {
  const e = stand.einheiten[id]
  if (!e) return 'Diese Einheit gibt es nicht.'
  if (stand.aufstellung) return 'Erst aufstellen – die SL beginnt den Kampf.'
  const d = darfSteuern(stand, akteur, e)
  if (d) return d
  if (!kannHandeln(e)) return `${e.name} kann nicht handeln.`
  if (e.hatGehandelt) return `${e.name} hat in dieser Phase schon gehandelt.`
  return e
}

// ── Befehl ausführen ─────────────────────────────────────────────────────────
/** Was geht, wenn der Ausgang feststeht (E-138): nur noch abschließen, zurücknehmen und was nichts auf der Karte ändert. */
const NACH_AUSGANG = new Set<Befehl['typ']>([
  'begegnung_beenden',
  'begegnung_ausgang',
  'bild_ausschnitt',
  'szene_zeigen',
  'szene_beenden',
  'zuteilen',
  'chat',
  'probe_anfordern',
  'probe_abbrechen',
  'probe',
])

export function befehlAusfuehren(inhalt: Content, stand: Spielstand, akteur: Akteur, b: Befehl, rng: Rng): Ergebnis {
  if (stand.ausgang && !NACH_AUSGANG.has(b.typ))
    return fehler(
      stand.ausgang.art === 'sieg'
        ? 'Die Begegnung ist gewonnen – die Spielleitung schließt sie ab.'
        : 'Die Begegnung ist verloren – die Spielleitung schließt sie ab.',
    )
  const r = befehlRoh(inhalt, stand, akteur, b, rng)
  if (!r.ok || b.typ === 'begegnung_ausgang') return r
  // Sieg oder Niederlage von selbst erkennen (E-138)
  let neu = stand
  for (const ev of r.ereignisse) neu = anwenden(neu, ev)
  const a = ausgangPruefen(mitFiguren(inhalt, neu.figuren, neu.erbenSlots), neu)
  return a ? ok(...r.ereignisse, { typ: 'begegnung/ausgang', ausgang: a }) : r
}

function befehlRoh(inhalt: Content, stand: Spielstand, akteur: Akteur, b: Befehl, rng: Rng): Ergebnis {
  // Freigegebene Spielerfiguren gehören ab hier zu den Spieldaten (E-70)
  const c = mitFiguren(inhalt, stand.figuren, stand.erbenSlots)
  const nurSl = () => (akteur.rolle === 'sl' ? null : fehler('Das darf nur die Spielleitung.'))
  // Erkundung ohne Kampf (E-132): keine Züge, keine Angriffe – nur freie Handlungen
  if (
    erkundetFrei(stand) &&
    'id' in b &&
    !IN_ERKUNDUNG_ERLAUBT.has(b.typ) &&
    !ERKUNDUNGS_BEFEHLE.has(b.typ) &&
    !['sl_einheit', 'probe_abbrechen', 'bild_ausschnitt'].includes(b.typ)
  )
    return fehler('Das geht nur im Kampf.')
  if (erkundetFrei(stand) && ['phase_beenden', 'gegner_zug', 'kampf_beginnen', 'aufstellen'].includes(b.typ)) return fehler('Das geht nur im Kampf.')
  if (ERKUNDUNGS_BEFEHLE.has(b.typ))
    return erkundungsBefehl(c, stand, akteur, b as ErkundungsBefehl, rng, { standardTeilnehmer, heldenEinheiten, begegnungsGegner, neueMarke })
  switch (b.typ) {
    case 'begegnung_starten': {
      const nein = nurSl()
      if (nein) return nein
      if (stand.erkundung) return fehler('Während der Erkundung beginnt der Kampf auf der Karte („Kampf hier beginnen“).')
      const einheiten = begegnungEinheiten(c, stand, b.begegnung, b.startzone, b.teilnehmer)
      if (typeof einheiten === 'string') return fehler(einheiten)
      const beg = c.begegnungen.get(b.begegnung)!
      // Aufstellung (E-104): Startfelder der gewählten Zone; die Spieler stellen um, die SL beginnt den Kampf
      const zone = c.karten.get(beg.karte)!.zonen.find((z) => z.id === (b.startzone ?? beg.startzonen[0]))
      const aufstellung = b.aufstellung && zone ? zone.felder.map(([x, y]) => `${x},${y}`) : undefined
      const start: Ereignis = {
        typ: 'begegnung/gestartet',
        begegnung: b.begegnung,
        karte: beg.karte,
        einheiten,
        keinRueckzug: b.begegnung.startsWith('oneshot'),
        ...(aufstellung ? { aufstellung } : {}),
        ...(b.beginnt === 'gegner' ? { beginnt: 'gegner' as const } : {}),
      }
      // Ohne Aufstellung beginnt der Kampf sofort: Auren mit Chance für die erste Phase (E-123)
      const auren = aufstellung ? null : aurenWuerfe(c, anwenden(stand, start), b.beginnt ?? 'spieler', rng)
      return ok(start, ...(auren ? [auren] : []))
    }
    case 'aufstellen': {
      if (!stand.aufstellung) return fehler('Der Kampf läuft schon – aufstellen geht nur davor.')
      const e = stand.einheiten[b.id]
      if (!e || !e.aktiv || e.seite !== 'spieler') return fehler('Nur eigene Einheiten lassen sich aufstellen.')
      if (akteur.rolle !== 'sl' && e.spielerId !== akteur.id) return fehler(`${e.name} wird nicht von dir gesteuert.`)
      if (!stand.aufstellung.includes(`${b.x},${b.y}`)) return fehler('Nur auf die Startfelder.')
      const da = Object.values(stand.einheiten).find((u) => u.aktiv && u.id !== e.id && u.x === b.x && u.y === b.y)
      if (da && da.seite !== 'spieler') return fehler('Dort steht ein Gegner.')
      return ok({ typ: 'einheit/aufgestellt', id: e.id, x: b.x, y: b.y, ...(da ? { tausch: { id: da.id, x: e.x, y: e.y } } : {}) })
    }
    case 'bild_ausschnitt': {
      // SL: jedes Bild; Spieler: nur Porträt/Nahaufnahme der eigenen Figur (wie beim Hochladen, E-94)
      const m = /^(?:krit_|gespraech_)?(figur|gegner)_([a-z0-9_]{1,60})$/.exec(b.schluessel)
      if (!m) return fehler('Ausschnitte gibt es nur für Figuren- und Gegnerbilder.')
      if (akteur.rolle !== 'sl' && (m[1] !== 'figur' || stand.figuren[m[2]!]?.besitzer !== akteur.id)) return fehler('Nur das Bild deiner eigenen Figur.')
      const a = b.ausschnitt
      if (a) {
        const gueltig =
          [a.x, a.y, a.w, a.h].every((v) => typeof v === 'number' && v >= 0 && v <= 1) && a.w > 0.02 && a.h > 0.02 && a.x + a.w <= 1.0001 && a.y + a.h <= 1.0001
        if (!gueltig || (a.form !== 'kreis' && a.form !== 'quadrat')) return fehler('Ungültiger Ausschnitt.')
      }
      return ok({ typ: 'bild/ausschnitt', schluessel: b.schluessel, ausschnitt: a ? { x: a.x, y: a.y, w: a.w, h: a.h, form: a.form } : null })
    }
    case 'barriere_oeffnen': {
      const nein = nurSl()
      if (nein) return nein
      const e = stand.einheiten[b.id]
      if (!e?.barriere) return fehler('Diese Einheit hat keine Barriere.')
      if (!e.barriere.versiegelt) return fehler('Die Barriere ist schon offen.')
      return ok({ typ: 'barriere/geoeffnet', id: e.id })
    }
    case 'kreis_brechen': {
      const nein = nurSl()
      if (nein) return nein
      const e = stand.einheiten[b.id]
      if (!e?.barriere) return fehler('Diese Einheit hat keine Barriere.')
      if (e.barriere.kreise <= 0) return fehler('Alle Kreise sind schon gebrochen.')
      return ok({
        typ: 'barriere/getroffen',
        id: e.id,
        schaden: 0,
        kreise: e.barriere.kreise - 1,
        punkte: e.barriere.max,
        gebrochen: 1,
        versiegelt: e.barriere.versiegelt,
        ...(b.grund ? { grund: b.grund } : {}),
      })
    }
    case 'ankuendigen': {
      const nein = nurSl()
      if (nein) return nein
      const e = stand.einheiten[b.id]
      if (!e || !e.aktiv) return fehler('Einheit nicht auf der Karte.')
      const o = gambitAnkuendbar(c, stand, e, b.faehigkeit).find((x) => x.id === b.option)
      if (!o) return fehler('Diese Richtung bzw. dieses Ziel ist nicht möglich.')
      return ok({
        typ: 'gambit/angekuendigt',
        ankuendigung: { id: `a${stand.seq}`, von: e.id, faehigkeit: b.faehigkeit, option: b.option, felder: o.felder ?? [], runde: stand.runde },
      })
    }
    case 'angekuendigtes_ausfuehren': {
      const nein = nurSl()
      if (nein) return nein
      const a = stand.ankuendigungen?.find((x) => x.id === b.ankuendigung)
      if (!a) return fehler('Diese Ankündigung gibt es nicht mehr.')
      const e = handelnPruefen(stand, akteur, a.von)
      if (typeof e === 'string') return fehler(e)
      const w = angekuendigtWirken(c, stand, e, a.faehigkeit, a.option, rng)
      if (typeof w === 'string') return fehler(w)
      return ok({ typ: 'gambit/ankuendigung_weg', id: a.id }, w)
    }
    case 'ankuendigung_verwerfen': {
      const nein = nurSl()
      if (nein) return nein
      if (!stand.ankuendigungen?.some((x) => x.id === b.ankuendigung)) return fehler('Diese Ankündigung gibt es nicht mehr.')
      return ok({ typ: 'gambit/ankuendigung_weg', id: b.ankuendigung })
    }
    case 'ziel_ansage_schliessen':
      if (!stand.begegnung || !stand.zielAnsage) return fehler('Gerade gibt es keine Zielansage.')
      return ok({ typ: 'ziel/ansage_weg' })
    case 'kampf_beginnen': {
      const nein = nurSl()
      if (nein) return nein
      if (!stand.aufstellung) return fehler('Der Kampf läuft schon.')
      const auren = aurenWuerfe(c, stand, stand.phase, rng)
      return ok({ typ: 'kampf/begonnen' }, ...(auren ? [auren] : []))
    }
    case 'probe_anfordern': {
      const nein = nurSl()
      if (nein) return nein
      const f = c.figuren.get(b.figur)
      if (!f) return fehler('Diese Figur gibt es nicht.')
      const spieler = stand.zuteilung[b.figur] ?? stand.figuren[b.figur]?.besitzer ?? null
      return ok({
        typ: 'probe/angefordert',
        anfrage: {
          id: `pa${stand.seq}`,
          figur: b.figur,
          spieler,
          wert: b.wert,
          schwierigkeit: b.schwierigkeit,
          ...(b.fertigkeit ? { fertigkeit: b.fertigkeit } : {}),
          ...(b.bonus ? { bonus: b.bonus } : {}),
          ...(b.notiz ? { notiz: b.notiz } : {}),
        },
      })
    }
    case 'probe_abbrechen': {
      const nein = nurSl()
      if (nein) return nein
      if (!stand.probenAnfragen?.some((a) => a.id === b.id)) return fehler('Diese Anfrage gibt es nicht mehr.')
      return ok({ typ: 'probe/abgebrochen', id: b.id })
    }
    case 'szene_zeigen': {
      const nein = nurSl()
      if (nein) return nein
      if (!c.szenen.has(b.szene)) return fehler('Diese Szene gibt es nicht.')
      const an = b.an && b.an.length ? [...new Set(b.an)] : null
      return ok({ typ: 'szene/gezeigt', szene: b.szene, an })
    }
    case 'szene_beenden': {
      const nein = nurSl()
      if (nein) return nein
      if (!stand.szene) return fehler('Es wird gerade keine Szene gezeigt.')
      return ok({ typ: 'szene/beendet' })
    }
    case 'lager_aufschlagen': {
      const nein = nurSl()
      if (nein) return nein
      if (stand.begegnung) return fehler('Erst die Begegnung beenden, dann das Lager aufschlagen.')
      const hp = lagerHp(c, stand)
      return ok({ typ: 'lager/aufgeschlagen', ...(hp ? { hp } : {}) })
    }
    case 'begegnung_beenden':
      return nurSl() ?? ok(...nichtEingesetztFortschritt(c, stand, rng), { typ: 'begegnung/beendet', ...(stand.ausgang ? { ausgang: stand.ausgang.art } : {}) })
    case 'begegnung_ausgang': {
      const nein = nurSl()
      if (nein) return nein
      if (!stand.begegnung) return fehler('Es läuft keine Begegnung.')
      if (b.art === null) return stand.ausgang ? ok({ typ: 'begegnung/ausgang', ausgang: null }) : fehler('Es steht noch kein Ausgang fest.')
      const grund = b.grund?.trim().slice(0, 200)
      return ok({ typ: 'begegnung/ausgang', ausgang: { art: b.art, ...(grund ? { grund } : {}) } })
    }
    case 'zuteilen': {
      const nein = nurSl()
      if (nein) return nein
      if (!c.figuren.has(b.figur)) return fehler(`Figur ${b.figur} gibt es nicht.`)
      return ok({ typ: 'zuteilung/gesetzt', figur: b.figur, spieler: b.spieler, ...(b.spielerName ? { spielerName: b.spielerName } : {}) })
    }
    case 'bewegen': {
      const canto = stand.einheiten[b.id]
      const e = canto?.hatGehandelt && (canto.rest ?? 0) > 0 && kannHandeln(canto) ? canto : handelnPruefen(stand, akteur, b.id)
      if (typeof e === 'string') return fehler(e)
      if (e === canto && e.hatGehandelt) {
        const d = darfSteuern(stand, akteur, e)
        if (d) return fehler(d)
      } else if (e.hatBewegt) return fehler(`${e.name} hat sich schon bewegt.`)
      const kosten = bewegungsbereich(c, stand, e.id).get(`${b.x},${b.y}`)
      if (kosten === undefined) return fehler('Dieses Feld ist nicht erreichbar.')
      const wolke = wolkeAuf(stand, b.x, b.y)
      const betritt = wolke && wolkeAuf(stand, e.x, e.y)?.id !== wolke.id
      // Wer eine Wolke betritt, hat gewürfelt: dieser Zug lässt sich nicht zurücknehmen
      const bewegt: Ereignis = { typ: 'einheit/bewegt', id: e.id, x: b.x, y: b.y, kosten, ...(betritt ? { endgueltig: true } : {}) }
      return ok(bewegt, ...(betritt ? wolkenWurf(c, anwenden(stand, bewegt), wolke, { ...e, x: b.x, y: b.y }, rng, 'betreten') : []))
    }
    case 'zug_zuruecknehmen': {
      const e = handelnPruefen(stand, akteur, b.id)
      if (typeof e === 'string') return fehler(e)
      if (!e.hatBewegt) return fehler(`${e.name} hat sich noch nicht bewegt.`)
      if (!e.vorher) return fehler(`Der Zug von ${e.name} lässt sich nicht mehr zurücknehmen.`)
      const [x, y] = e.vorher
      if (Object.values(stand.einheiten).some((u) => u.aktiv && u.id !== e.id && u.x === x && u.y === y)) return fehler('Das alte Feld ist inzwischen besetzt.')
      return ok({ typ: 'einheit/zurueckgenommen', id: e.id, x, y })
    }
    case 'waffe_wechseln': {
      const e = stand.einheiten[b.id]
      if (!e) return fehler('Diese Einheit gibt es nicht.')
      const d = darfSteuern(stand, akteur, e)
      if (d) return fehler(d)
      if (!waffenVon(c, e).includes(b.waffe)) return fehler('Diese Waffe hat die Einheit nicht.')
      return ok({ typ: 'einheit/waffe', id: e.id, waffe: b.waffe })
    }
    case 'angreifen':
      return angreifen(c, stand, akteur, b, rng)
    case 'heilen': {
      const e = handelnPruefen(stand, akteur, b.id)
      if (typeof e === 'string') return fehler(e)
      const ziel = stand.einheiten[b.ziel]
      if (!ziel || ziel.seite !== e.seite || !ziel.aktiv) return fehler('Nur verbündete Einheiten auf der Karte können geheilt werden.')
      const stab = c.waffen.get(b.stab)
      if (!stab || stab.art !== 'stab' || !waffenVon(c, e).includes(stab.id))
        return fehler(stab?.zauber ? `${stab.name} ist für diese Begegnung aufgebraucht.` : 'Dafür braucht es einen Stab oder Heilzauber.')
      const [min, max] = reichweite(c, stand, e.id, stab.id)
      const d = manhattan(e, ziel)
      if (d < min || d > max) return fehler(`${ziel.name} ist außer Reichweite von ${stab.name} (${min}–${max}).`)
      if (ziel.amBoden && ziel.erstarrung >= 4) return fehler(`${ziel.name} ist ganz erstarrt. Erst Wachrütteln oder Benennen, dann heilen.`)
      if (ziel.amBoden && ziel.aufgestandenGenutzt) return fehler(`${ziel.name} ist in diesem Kampf schon einmal durch Heilen aufgestanden.`)
      if (!ziel.amBoden && ziel.hp >= ziel.maxHp) return fehler(`${ziel.name} hat volle HP.`)
      const heiler = kampfEinheit(c, stand, e.id, stab.id)
      // Heil-Fähigkeiten mit Chance (E-123): Bonus bzw. kostenloser Heilzauber
      const ausgeloest: string[] = []
      let zusatz = 0
      let kostenlos = false
      for (const fx of heiler.effects ?? []) {
        if (fx.typ !== 'heilung' || !fx.chance) continue
        if (fx.kostenlos && !stab.zauber) continue
        const chance = chanceVon(fx.chance, heiler.stats)
        const wurf = rollD100(rng)
        if (wurf > chance) continue
        zusatz += fx.plus
        if (fx.kostenlos) kostenlos = true
        ausgeloest.push(`${faehigkeitName(c, fx)} (${wurf} gegen ${chance} %)`)
      }
      const menge = healAmount(heiler, toWeapon(stab)) + healingBonus(heiler.effects ?? []) + zusatz
      const hpDanach = Math.min(ziel.maxHp, ziel.hp + menge)
      // Fürsorge: Wer heilt, heilt sich um einen Anteil mit
      const selbst = (heiler.effects ?? []).reduce((m, fx) => (fx.typ === 'heilung' ? Math.max(m, fx.selbstProzent ?? 0) : m), 0)
      const plus = selbst && ziel.id !== e.id ? Math.floor(((hpDanach - ziel.hp) * selbst) / 100) : 0
      const heilung: Extract<Ereignis, { typ: 'heilung' }> = {
        typ: 'heilung',
        von: e.id,
        ziel: ziel.id,
        stab: stab.id,
        menge: hpDanach - ziel.hp,
        hpDanach,
        stehtAuf: ziel.amBoden !== null,
        ...(stab.zauber && stab.hb > 0 && e.quelle.kind === 'figur' && !kostenlos ? { verbrauch: 1 } : {}),
        ...(ausgeloest.length ? { ausgeloest } : {}),
        ...(plus > 0 && e.hp < e.maxHp ? { selbstHpDanach: Math.min(e.maxHp, e.hp + plus) } : {}),
      }
      return ok(heilung, ...restNachAktion(c, e), ...heilFortschritt(c, stand, heilung, rng))
    }
    case 'wachruetteln': {
      const e = handelnPruefen(stand, akteur, b.id)
      if (typeof e === 'string') return fehler(e)
      const ziel = stand.einheiten[b.ziel]
      if (!ziel || ziel.seite !== e.seite || !ziel.aktiv) return fehler('Nur Verbündete lassen sich wachrütteln.')
      if (manhattan(e, ziel) !== 1) return fehler('Wachrütteln geht nur bei benachbarten Einheiten.')
      if (ziel.erstarrung <= 0) return fehler(`${ziel.name} ist nicht erstarrt.`)
      return ok({ typ: 'wachgeruettelt', von: e.id, ziel: ziel.id, erstarrungDanach: ziel.erstarrung - 1 })
    }
    case 'warten': {
      const e = handelnPruefen(stand, akteur, b.id)
      if (typeof e === 'string') return fehler(e)
      return ok({ typ: 'gewartet', id: e.id })
    }
    case 'phase_beenden': {
      if (!stand.begegnung) return fehler('Es läuft keine Begegnung.')
      if (akteur.rolle !== 'sl' && stand.phase !== 'spieler') return fehler('Die Gegnerphase beendet die Spielleitung.')
      if (stand.aufstellung) return fehler('Erst den Kampf beginnen.')
      return ok(...phaseWechseln(c, stand, rng))
    }
    case 'sl_einheit': {
      const nein = nurSl()
      if (nein) return nein
      if (!stand.einheiten[b.id]) return fehler('Diese Einheit gibt es nicht.')
      return ok({ typ: 'sl/einheit', id: b.id, patch: b.patch })
    }
    case 'probe': {
      if (b.anfrage) {
        const a = stand.probenAnfragen?.find((x) => x.id === b.anfrage)
        if (!a) return fehler('Diese Probe ist nicht mehr offen.')
        if (akteur.rolle !== 'sl' && a.spieler !== akteur.id) return fehler('Diese Probe ist für jemand anderen.')
        const p = angeforderteProbe(c, stand, a)
        const r = rollProbe(p.chance, rng)
        return ok({
          typ: 'probe',
          von: akteur.name,
          wer: p.wer,
          wert: p.wertName,
          chance: p.chance,
          wurf: r.roll,
          erfolg: r.success,
          gross: r.great,
          patzer: r.fumble,
          anfrage: a.id,
          ...(p.notiz ? { notiz: p.notiz } : {}),
        })
      }
      const chance = probeChance({
        value: b.zahl,
        difficulty: b.schwierigkeit,
        skill: b.fertigkeit ?? 0,
        helpers: b.helfer ?? 0,
        bonus: b.bonus ?? 0,
      })
      const r = rollProbe(chance, rng)
      return ok({
        typ: 'probe',
        von: akteur.name,
        wer: b.wer,
        wert: b.wert,
        chance,
        wurf: r.roll,
        erfolg: r.success,
        gross: r.great,
        patzer: r.fumble,
        ...(b.notiz ? { notiz: b.notiz } : {}),
      })
    }
    case 'chat': {
      const text = b.text.trim().slice(0, 1000)
      if (!text) return fehler('Leere Nachricht.')
      const an = b.an?.length ? [...new Set(b.an)] : undefined
      return ok({
        typ: 'chat',
        von: akteur.name,
        vonId: akteur.rolle === 'sl' ? null : akteur.id,
        text,
        ...(b.nurSl ? { nurSl: true } : {}),
        ...(an && !b.nurSl ? { an, ...(b.anNamen ? { anNamen: b.anNamen.slice(0, an.length) } : {}) } : {}),
      })
    }
    case 'gegner_zug': {
      const nein = nurSl()
      if (nein) return nein
      if (!stand.begegnung) return fehler('Es läuft keine Begegnung.')
      if (stand.phase !== 'gegner') return fehler('Gegner ziehen in der Gegnerphase.')
      const ids = b.id ? [b.id] : offeneGegner(stand).map((e) => e.id)
      let s = stand
      const out: Ereignis[] = []
      // Once the encounter is decided (e.g. the last hero falls), the remaining enemies stop; what happened so far stays
      gegner: for (const id of ids) {
        // Bosse mit mehreren Zügen (E-99): bei „Alle ausführen“ alle Züge, sonst einen
        const zuege = b.id ? 1 : (s.einheiten[id]?.zuegeProPhase ?? 1)
        for (let zug = 0; zug < zuege; zug++) {
          const v = gegnerVorschlag(c, s, id)
          if (!v) {
            if (b.id && zug === 0) return fehler('Dieser Gegner kann nicht mehr handeln.')
            break
          }
          const e = s.einheiten[id]!
          const schritte: Befehl[] = []
          if (v.feld[0] !== e.x || v.feld[1] !== e.y) schritte.push({ typ: 'bewegen', id, x: v.feld[0], y: v.feld[1] })
          schritte.push(
            v.faehigkeit
              ? { typ: 'faehigkeit_einsetzen', id, faehigkeit: v.faehigkeit.id, ...(v.faehigkeit.ziel ? { ziel: v.faehigkeit.ziel } : {}) }
              : v.angriff
                ? { typ: 'angreifen', id, ziel: v.angriff.ziel, waffe: v.angriff.waffe }
                : { typ: 'warten', id },
          )
          for (const schritt of schritte) {
            if (s.ausgang) break gegner
            const r = befehlAusfuehren(inhalt, s, akteur, schritt, rng)
            if (!r.ok) return fehler(`${e.name}: ${r.fehler}`)
            for (const ev of r.ereignisse) {
              s = anwenden(s, ev)
              out.push(ev)
            }
          }
          if (s.ausgang) break gegner
        }
      }
      return out.length ? ok(...out) : fehler('Kein Gegner kann in dieser Phase noch handeln.')
    }
    default:
      if (AKTIONS_BEFEHLE.has(b.typ)) return aktionsBefehl(c, stand, akteur, b as AktionsBefehl, rng)
      if (FIGUR_BEFEHLE.has(b.typ)) return figurBefehl(c, stand, akteur, b as FigurBefehl, rng)
      return fehler('Unbekannter Befehl.')
  }
}

/** Vorhersage für einen geplanten Angriff (für die Anzeige im Browser und die Prüfung im Server). */
export function angriffVorhersage(c: Content, stand: Spielstand, id: string, ziel: string, waffe?: string, kunst?: string): Forecast | string {
  const e = stand.einheiten[id]
  const z = stand.einheiten[ziel]
  if (!e || !z) return 'Einheit nicht gefunden.'
  if (!z.aktiv) return `${z.name} ist nicht auf der Karte.`
  if (z.seite === e.seite) return 'Verbündete kann man nicht angreifen.'
  if (z.amBoden && e.seite === 'gegner') return `${z.name} liegt am Boden; Gegner greifen niemanden am Boden an.`
  const wid = waffe ?? e.waffe
  if (!waffenVon(c, e).includes(wid)) return 'Diese Waffe hat die Einheit nicht.'
  const w = c.waffen.get(wid)!
  if (w.art === 'stab') return 'Mit einem Stab kann man nicht angreifen.'
  let art
  if (kunst) {
    if (!kuensteVon(c, e).includes(kunst)) return 'Diese Kampftechnik kennt die Einheit nicht.'
    const k = c.kampfkuenste.get(kunst)!
    if (k.art !== w.art) return `${k.name} braucht eine Waffe der Art ${k.art}.`
    if ((e.haltbarkeit[wid] ?? 0) <= 0) return `${w.name} ist abgenutzt (Haltbarkeit 0) – keine Kampftechniken.`
    art = toArt(k)
  }
  const a = kampfEinheit(c, stand, id, wid)
  const d = kampfEinheit(c, stand, ziel)
  const angreifer = ohneGegenangriff(z) ? { ...a, effects: [...(a.effects ?? []), KEIN_GEGENANGRIFF] } : a
  try {
    return forecast(angreifer, d, kampfDistanz(c, stand, e, z, wid), art ? { art } : {})
  } catch (err) {
    return (err as Error).message
  }
}

function angreifen(c: Content, stand: Spielstand, akteur: Akteur, b: Extract<Befehl, { typ: 'angreifen' }>, rng: Rng): Ergebnis {
  const e = handelnPruefen(stand, akteur, b.id)
  if (typeof e === 'string') return fehler(e)
  const z = stand.einheiten[b.ziel]
  if (!z) return fehler('Ziel nicht gefunden.')
  const fc = angriffVorhersage(c, stand, b.id, b.ziel, b.waffe, b.kunst)
  if (typeof fc === 'string') return fehler(fc)
  const wid = b.waffe ?? e.waffe
  const art = b.kunst ? toArt(c.kampfkuenste.get(b.kunst)!) : undefined
  const a = kampfEinheit(c, stand, e.id, wid)
  const d = kampfEinheit(c, stand, z.id)
  const angreifer = ohneGegenangriff(z) ? { ...a, effects: [...(a.effects ?? []), KEIN_GEGENANGRIFF] } : a
  const distanz = kampfDistanz(c, stand, e, z, wid)
  const r = resolveCombat(angreifer, d, distanz, rng, art ? { art } : {})
  // Barriere (E-124): das Ziel verliert keine HP; der Schaden trifft den äußeren Kreis (versiegelt: gar nichts)
  const barriere = z.barriere
    ? barriereTreffer(
        z,
        r.strikes.filter((s) => s.by === 'attacker').reduce((n, s) => n + s.damage, 0),
      )
    : null
  if (barriere) {
    r.defenderHp = z.hp
    r.strikes = r.strikes.map((s) => (s.by === 'attacker' ? { ...s, targetHpAfter: z.hp } : s))
  }
  const folge = (u: EinheitState, hp: number): KampfFolge => {
    const basis: KampfFolge =
      hp > 0
        ? { id: u.id, hp, amBoden: null, gefallen: false }
        : u.seite === 'gegner'
          ? { id: u.id, hp: 0, amBoden: null, gefallen: true }
          : { id: u.id, hp: 0, amBoden: u.amBoden ?? downed(false), gefallen: false }
    const schlaege = r.strikes.filter((s) => (s.by === 'attacker') === (u.id === z.id))
    // Kampfkunst mit Zurückstoßen (Rammbock, Stoßfaust …): wirkt, wenn ein Schlag des Angreifers trifft
    const stoss = u.id === z.id && art?.zurueckstossen && schlaege.some((s) => s.hit) ? art.zurueckstossen : 0
    return hp > 0 ? { ...basis, ...trefferZustaende(c, stand, u, u.id === e.id ? z : e, schlaege, stoss) } : basis
  }
  const kampf: Extract<Ereignis, { typ: 'kampf' }> = {
    typ: 'kampf',
    angreifer: e.id,
    verteidiger: z.id,
    distanz,
    kunst: b.kunst ?? null,
    waffe: wid,
    schlaege: r.strikes,
    folgen: [folge(e, r.attackerHp), folge(z, r.defenderHp)],
    // Kampfkunst kostet Haltbarkeit; ein Zauber der Figur eine Nutzung (E-121)
    haltbarkeit: (art?.hb ?? 0) + (c.waffen.get(wid)?.zauber && e.quelle.kind === 'figur' && (c.waffen.get(wid)?.hb ?? 0) > 0 ? 1 : 0),
  }
  // Fällt jemand, der eine Einheit trägt, landet die getragene auf dem nächsten freien Feld
  const fallen = getrageneFallenLassen(c, anwenden(stand, kampf), [e.id, z.id])
  const rest = r.attackerHp > 0 ? restNachAktion(c, e) : []
  // Kampfgespräch (E-133): beim ersten Kampf dieses Paares, vor dem Kampf
  const gespraech = kampfGespraech(c, stand, e, z)
  return ok(...(gespraech ? [gespraech] : []), kampf, ...(barriere ? [barriere] : []), ...fallen, ...rest, ...kampfFortschritt(c, stand, kampf, rng))
}

/** Schaden gegen eine Barriere (E-124): äußerer Kreis verliert Punkte, ein leerer zerbricht (Überschuss verfällt). */
/**
 * Kampfgespräch für dieses Paar (E-133): eines mit genau diesem Helden vor dem allgemeinen; die Begegnung ersetzt
 * die Vorlage mit gleichem `mit`. Nur beim ersten Kampf des Paares in dieser Begegnung.
 */
export function kampfGespraech(c: Content, stand: Spielstand, a: EinheitState, b: EinheitState): Extract<Ereignis, { typ: 'gespraech/gezeigt' }> | null {
  const held = [a, b].find((u) => u.seite === 'spieler' && u.quelle.kind === 'figur')
  const gegner = [a, b].find((u) => u.seite === 'gegner' && u.quelle.kind === 'gegner')
  if (!held || !gegner || held.quelle.kind !== 'figur' || gegner.quelle.kind !== 'gegner') return null
  const figur = held.quelle.id
  const schluessel = `${gegner.id}|${figur}`
  if (stand.gespraecheGefuehrt?.includes(schluessel)) return null
  const vorlage = c.gegner.get(gegner.quelle.vorlage)?.gespraeche ?? []
  const eigene = gegner.gegnerNr !== undefined && stand.begegnung ? (c.begegnungen.get(stand.begegnung)?.gegner[gegner.gegnerNr]?.gespraeche ?? []) : []
  const finde = (mit: string | undefined) => eigene.find((g) => g.mit === mit) ?? vorlage.find((g) => g.mit === mit)
  const g = finde(figur) ?? finde(undefined)
  const zeilen = (g?.zeilen ?? []).filter((z) => z.text.trim()).map((z) => ({ sprecher: z.sprecher, text: z.text.trim() }))
  if (!zeilen.length) return null
  return { typ: 'gespraech/gezeigt', gegner: gegner.id, held: held.id, schluessel, zeilen }
}

function barriereTreffer(z: EinheitState, schaden: number): Extract<Ereignis, { typ: 'barriere/getroffen' }> {
  const b = z.barriere!
  if (b.versiegelt || b.kreise <= 0)
    return { typ: 'barriere/getroffen', id: z.id, schaden: 0, kreise: b.kreise, punkte: b.punkte, gebrochen: 0, versiegelt: b.versiegelt }
  const rest = b.punkte - schaden
  return rest > 0
    ? { typ: 'barriere/getroffen', id: z.id, schaden, kreise: b.kreise, punkte: rest, gebrochen: 0, versiegelt: false }
    : { typ: 'barriere/getroffen', id: z.id, schaden, kreise: b.kreise - 1, punkte: b.max, gebrochen: 1, versiegelt: false }
}

/**
 * Was die Treffer eines Schlagabtauschs bei einem Ziel auslösen (E-95): Erstarrung, Zustände bis zum Ende seiner
 * nächsten Phase, Zurückstoßen (1 Feld vom Schlagenden weg, wenn frei und betretbar; Abgrund → Sturz, 04 §10).
 */
export function trefferZustaende(
  c: Content,
  stand: Spielstand,
  ziel: EinheitState,
  von: EinheitState,
  schlaege: Strike[],
  kunstStoss = 0,
): Partial<KampfFolge> {
  const out: Partial<KampfFolge> = {}
  let erstarrung = ziel.erstarrung
  let zustaende = ziel.zustaende
  // Kampfkunst-Stoß; „Unverrückbar“ hält stand (die Zustands-Stöße prüft schon der Regelkern)
  let gestossen = kunstStoss > 0 && !(kampfEinheit(c, stand, ziel.id).effects ?? []).some((fx) => fx.typ === 'regel' && fx.regel === 'unverrueckbar')
  for (const s of schlaege) {
    for (const z of s.status ?? []) {
      if (z.zustand === 'erstarrung') erstarrung = Math.min(4, erstarrung + z.stufen)
      else if (z.zustand === 'zurueckstossen') gestossen = true
      else zustaende = mitZustand(zustaende, { art: z.zustand as ZustandArt, bis: naechstesPhasenende(stand, ziel.seite), quelle: von.name })
    }
  }
  if (erstarrung !== ziel.erstarrung) out.erstarrung = erstarrung
  if (zustaende !== ziel.zustaende) out.zustaende = zustaende
  if (gestossen && stand.karte) {
    const dx = Math.sign(ziel.x - von.x)
    const dy = Math.sign(ziel.y - von.y)
    const [sx, sy] = Math.abs(ziel.x - von.x) >= Math.abs(ziel.y - von.y) ? [dx, 0] : [0, dy]
    const x = ziel.x + sx
    const y = ziel.y + sy
    const grid = movementGrid(c, stand.karte)
    const belegt =
      Object.values(stand.einheiten).some((u) => u.aktiv && u.id !== ziel.id && u.x === x && u.y === y) || geschlosseneTueren(c, stand).has(`${x},${y}`)
    const imFeld = x >= 0 && y >= 0 && x < grid.width && y < grid.height
    if (imFeld && !belegt) {
      const art = kampfEinheit(c, stand, ziel.id).movement
      if (grid.costAt(x, y, art) !== null) Object.assign(out, { x, y })
      else if (terrainAt(c, c.karten.get(stand.karte)!, x, y)?.id === 'abgrund') {
        // Sturz in den Abgrund: Spielerseite geht zu Boden, Gegner fallen
        Object.assign(out, { x, y, hp: 0, ...(ziel.seite === 'gegner' ? { gefallen: true } : { amBoden: ziel.amBoden ?? downed(false) }) })
      }
    }
  }
  return out
}

/**
 * Phasenwechsel: Spielerphase → Gegnerphase → (Runde + 1) Spielerphase.
 * Zu Beginn der neuen Phase läuft der Rettungs-Countdown der Einheiten dieser Seite (01 §5.1).
 */
export function phaseWechseln(c: Content, stand: Spielstand, rng: Rng): Ereignis[] {
  // Vorbestimmter Schlag (E-98): Wer markiert ist und sich in dieser Phase höchstens 1 Feld bewegt hat, nimmt 30 % seiner max HP
  const getroffen = Object.values(stand.einheiten)
    .filter((e) => e.aktiv && e.seite === stand.phase && !e.amBoden && hatZustand(e, 'markiert') && e.bewegt <= 1)
    .map((e) => {
      const hp = Math.max(0, e.hp - Math.max(1, Math.floor((e.maxHp * 30) / 100)))
      return {
        id: e.id,
        hp,
        erstarrung: e.erstarrung,
        grund: `Vorbestimmter Schlag (${e.zustaende!.find((z) => z.art === 'markiert')!.quelle ?? 'markiert'})`,
        ...(hp === 0 ? (e.seite === 'gegner' ? { gefallen: true } : { amBoden: downed(false) }) : {}),
      }
    })
  const vorher: Ereignis[] = getroffen.length ? [{ typ: 'phase/effekte', aenderungen: getroffen }] : []
  const nach = vorher.length ? anwenden(stand, vorher[0]!) : stand
  const wechsel = phaseWechselnOhneMarke(c, nach)
  // Danach: Wolken, Phasen-Wirkungen mit Zustand, Beschwörungen (E-98)
  const danach = wechsel.reduce((s, ev) => anwenden(s, ev), nach)
  return [...vorher, ...wechsel, ...phasenBeginn(c, danach, danach.phase, rng)]
}

function phaseWechselnOhneMarke(c: Content, stand: Spielstand): Ereignis[] {
  const phase: Seite = stand.phase === 'spieler' ? 'gegner' : 'spieler'
  const runde = phase === 'spieler' ? stand.runde + 1 : stand.runde
  const amBoden: Extract<Ereignis, { typ: 'phase/gewechselt' }>['amBoden'] = []
  for (const e of Object.values(stand.einheiten)) {
    if (e.seite !== phase || !e.aktiv || !e.amBoden) continue
    let zustand: DownedState | null = e.amBoden
    let erstarrung = e.erstarrung
    let aktiv = true
    let status: EinheitState['status'] = e.status
    if (zustand.kind === 'countdown') {
      if (zustand.remaining <= 0) continue // liegt schon (One-Shot, Erstarrung 4)
      const t = tickCountdown(zustand)
      zustand = t.state
      if (t.outcome === 'retreat') {
        if (stand.regeln.keinRueckzug) {
          erstarrung = 4 // One-Shot: kein Rückzug, die Stille nimmt den Erben (04 §11)
        } else {
          aktiv = false
          status = 'zurueckgezogen'
        }
      }
    } else {
      // Todesproben (Todespunkt) würfelt im Meilenstein 1 die SL von Hand (Probe-Befehl) und setzt das Ergebnis.
      continue
    }
    amBoden.push({ id: e.id, zustand, erstarrung, aktiv, status })
  }
  const out: Ereignis[] = [{ typ: 'phase/gewechselt', phase, runde, amBoden }]
  const nachWechsel = anwenden(stand, out[0]!)
  const effekte = phasenEffekte(c, nachWechsel, phase)
  if (effekte.length) out.push({ typ: 'phase/effekte', aenderungen: effekte })
  if (phase === 'gegner') {
    const neu = effekte.length ? anwenden(nachWechsel, out[1]!) : nachWechsel
    const ankunft = verstaerkungAnkunft(c, neu, runde)
    if (ankunft.length) out.push({ typ: 'verstaerkung/eingetroffen', einheiten: ankunft })
  }
  return out
}

/**
 * Phasen-Effekte zu Beginn der Phase einer Seite (E-83): Heilen in % (ohne Radius: sich selbst; mit Radius:
 * Verbündete darin) und Erstarrung −1 für Verbündete im Radius. Einheiten am Boden wirken nicht und werden nicht geheilt.
 */
export function phasenEffekte(c: Content, stand: Spielstand, seite: Seite): Array<{ id: string; hp: number; erstarrung: number; grund: string }> {
  const hp = new Map<string, number>()
  const erst = new Map<string, number>()
  const grund = new Map<string, string[]>()
  const merke = (id: string, g: string) => grund.set(id, [...(grund.get(id) ?? []), g])
  const einheiten = Object.values(stand.einheiten).filter((e) => e.aktiv && e.seite === seite && !e.amBoden)
  for (const q of einheiten) {
    const u = kampfEinheit(c, stand, q.id)
    const quelle = (fx: { typ: string }) => [...c.faehigkeiten.values()].find((f) => f.effekte.some((x) => JSON.stringify(x) === JSON.stringify(fx)))?.name
    for (const fx of u.effects ?? []) {
      if (fx.typ !== 'phase') continue
      const ziele = fx.radius ? einheiten.filter((z) => z.id !== q.id && manhattan(z, q) <= fx.radius!) : [q]
      const name = quelle(fx) ?? 'Phasen-Effekt'
      for (const z of ziele) {
        if (fx.heilenProzent) {
          const alt = hp.get(z.id) ?? z.hp
          const neu = Math.min(z.maxHp, alt + Math.max(1, Math.floor((z.maxHp * fx.heilenProzent) / 100)))
          if (neu > alt) {
            hp.set(z.id, neu)
            merke(z.id, `${name} (${q.name})`)
          }
        }
        if (fx.erstarrungMinus) {
          const alt = erst.get(z.id) ?? z.erstarrung
          if (alt > 0) {
            erst.set(z.id, Math.max(0, alt - fx.erstarrungMinus))
            merke(z.id, `${name} (${q.name})`)
          }
        }
      }
    }
  }
  return [...grund.keys()].map((id) => ({
    id,
    hp: hp.get(id) ?? stand.einheiten[id]!.hp,
    erstarrung: erst.get(id) ?? stand.einheiten[id]!.erstarrung,
    grund: [...new Set(grund.get(id))].join(', '),
  }))
}

/**
 * Verstärkung ohne Bedingung erscheint zu Beginn der Gegnerphase ihrer Runde (E-80) – auf ihrem Feld,
 * sonst auf dem nächsten freien, für sie betretbaren Feld.
 */
export function verstaerkungAnkunft(c: Content, stand: Spielstand, runde: number): Array<{ id: string; x: number; y: number }> {
  if (!stand.karte) return []
  const grid = movementGrid(c, stand.karte)
  const belegt = new Set(
    Object.values(stand.einheiten)
      .filter((e) => e.aktiv)
      .map((e) => `${e.x},${e.y}`),
  )
  const out: Array<{ id: string; x: number; y: number }> = []
  for (const e of Object.values(stand.einheiten)) {
    if (e.aktiv || e.status !== 'wartet_auf_einsatz' || !e.einsatz || e.einsatz.bedingung || e.einsatz.runde > runde) continue
    const art = kampfEinheit(c, stand, e.id).movement
    const frei = (x: number, y: number) => x >= 0 && y >= 0 && x < grid.width && y < grid.height && !belegt.has(`${x},${y}`) && grid.costAt(x, y, art) !== null
    let ziel: [number, number] | null = frei(e.x, e.y) ? [e.x, e.y] : null
    for (let r = 1; !ziel && r <= 6; r++) {
      for (let dx = -r; dx <= r && !ziel; dx++) {
        const dy = r - Math.abs(dx)
        for (const [x, y] of [
          [e.x + dx, e.y + dy],
          [e.x + dx, e.y - dy],
        ] as const)
          if (!ziel && frei(x, y)) ziel = [x, y]
      }
    }
    if (!ziel) continue // kein Platz: bleibt bei der SL
    belegt.add(`${ziel[0]},${ziel[1]}`)
    out.push({ id: e.id, x: ziel[0], y: ziel[1] })
  }
  return out
}

/** Name der Fähigkeit, zu der ein Effekt gehört (für das Protokoll). */
const faehigkeitName = (c: Content, fx: SkillEffect): string =>
  [...c.faehigkeiten.values()].find((f) => f.effekte.some((x) => JSON.stringify(x) === JSON.stringify(fx)))?.name ?? 'Fähigkeit'
