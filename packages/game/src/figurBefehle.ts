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
import { anwenden, type Ereignis } from './events.ts'
import { SLOTS, kunstSlotsVon } from '@faden/content'
import { leererStand } from './state.ts'
import {
  aufstiegWuerfeln,
  epFaktor,
  erbeAusgeruestet,
  erbeGelernt,
  figurGelernt,
  istErbe,
  klasseFrei,
  mitKlassenboden,
  pruefeErschaffung,
  startFortschritt,
  type Erschaffung,
  type FigurState,
  type Slots,
} from './figuren.ts'
import type { Spielstand } from './state.ts'

type Akteur = { rolle: 'sl'; name: string } | { rolle: 'spieler'; id: string; name: string }
type Ergebnis = { ok: true; ereignisse: Ereignis[] } | { ok: false; fehler: string }
const ok = (...ereignisse: Ereignis[]): Ergebnis => ({ ok: true, ereignisse })
const fehler = (f: string): Ergebnis => ({ ok: false, fehler: f })

export const MAX_INVENTAR = 5

export type FigurBefehl =
  | { typ: 'figur_einreichen'; figur?: string; erschaffung: Erschaffung }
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
export const OFFENE_ENTWUERFE = 5

export const FIGUR_BEFEHLE: ReadonlySet<string> = new Set([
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
export function mitLernen(c: Content, f: FigurState, ereignisse: Ereignis[], grund: string): Ereignis[] {
  const vorher = figurGelernt(c, f)
  let s: Spielstand = { ...leererStand(), figuren: { [f.id]: f } }
  for (const ev of ereignisse) s = anwenden(s, ev)
  const nachher = figurGelernt(c, s.figuren[f.id]!)
  const faehigkeiten = nachher.faehigkeiten.filter((id) => !vorher.faehigkeiten.includes(id))
  const kuenste = nachher.kuenste.filter((id) => !vorher.kuenste.includes(id))
  if (!faehigkeiten.length && !kuenste.length) return ereignisse
  const kunstSlots = kunstSlotsVon(c.klassen.get(s.figuren[f.id]!.klasse))
  return [...ereignisse, { typ: 'figur/gelernt', figur: f.id, faehigkeiten, kuenste, grund, kunstSlots }]
}

/**
 * Verleihen bzw. Entziehen bei einem Erben (E-115). Haben die Slots noch keine eigene Wahl,
 * wird zuerst die aus den Daten festgehalten, damit Neues in freie Slots rücken kann.
 */
function erbeVerleihen(c: Content, stand: Spielstand, id: string, ev: Ereignis & { typ: 'figur/verliehen' }): Ereignis[] {
  const basis = c.figuren.get(id)!
  const w = stand.erbenSlots?.[id] ?? {}
  if (ev.entziehen) return [ev]
  const vorher = erbeGelernt(c, basis, w)
  const out: Ereignis[] = []
  if (!w.ausgeruestet) out.push({ typ: 'figur/ausgeruestet', figur: id, ...erbeAusgeruestet(c, basis, w, vorher) })
  out.push(ev)
  let s: Spielstand = { ...leererStand(), erbenSlots: { [id]: w } }
  for (const e of out) s = anwenden(s, e)
  const nachher = erbeGelernt(c, basis, s.erbenSlots?.[id])
  const faehigkeiten = nachher.faehigkeiten.filter((x) => !vorher.faehigkeiten.includes(x))
  const kuenste = nachher.kuenste.filter((x) => !vorher.kuenste.includes(x))
  if (faehigkeiten.length || kuenste.length)
    out.push({
      typ: 'figur/gelernt',
      figur: id,
      faehigkeiten,
      kuenste,
      grund: 'von der SL verliehen',
      kunstSlots: kunstSlotsVon(c.klassen.get(basis.pfad.at(-1)!)),
    })
  return out
}

/** Neue, lesbare ID aus dem Namen (sf_ = Spielerfigur). */
export function figurIdAus(name: string, vergeben: Iterable<string>): string {
  const basis =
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
  const set = new Set(vergeben)
  if (!set.has(basis)) return basis
  for (let i = 2; ; i++) if (!set.has(`${basis}_${i}`)) return `${basis}_${i}`
}

const darfFigur = (akteur: Akteur, f: FigurState) => akteur.rolle === 'sl' || f.besitzer === akteur.id

/**
 * EP, Rang-EP und Klassen-EP gutschreiben; danach so viele Stufenaufstiege würfeln, wie die EP hergeben.
 * Gibt die Ereignisse zurück (Fortschritt, dann Aufstiege).
 */
export function fortschritt(
  c: Content,
  f: FigurState,
  gewinn: { ep: number; rangEp?: Partial<Record<WeaponType | MovementRankType, number>>; klassenEp?: number },
  grund: string,
  rng: Rng,
): Ereignis[] {
  const ep = Math.max(0, Math.round(gewinn.ep))
  const out: Ereignis[] = [{ typ: 'figur/fortschritt', figur: f.id, ep, rangEp: gewinn.rangEp ?? {}, klassenEp: gewinn.klassenEp ?? 0, grund }]
  let akt: FigurState = { ...f, ep: f.ep + ep }
  while (akt.ep >= 100 && akt.stufe < 99) {
    const { gewinne, versuche } = aufstiegWuerfeln(c, akt, rng)
    const werte = { ...akt.werte }
    for (const k of Object.keys(werte) as (keyof Stats)[]) werte[k] += gewinne[k]
    akt = { ...akt, stufe: akt.stufe + 1, ep: akt.ep - 100, werte }
    out.push({ typ: 'figur/aufstieg', figur: f.id, stufe: akt.stufe, gewinne, versuche })
  }
  return mitLernen(c, f, out, grund)
}

/** Spielerfigur hinter einer Einheit (nur freigegebene). */
const figurDerEinheit = (stand: Spielstand, einheitId: string): FigurState | undefined => {
  const e = stand.einheiten[einheitId]
  if (!e || e.quelle.kind !== 'figur') return undefined
  const f = stand.figuren[e.quelle.id]
  return f?.status === 'freigegeben' ? f : undefined
}

/** Fortschritt nach einem Schlagabtausch (02 §6, §7): für jede beteiligte Spielerfigur, die Schaden gemacht hat. */
export function kampfFortschritt(c: Content, stand: Spielstand, kampf: Extract<Ereignis, { typ: 'kampf' }>, rng: Rng): Ereignis[] {
  const out: Ereignis[] = []
  for (const [rolle, eigeneId, gegnerId] of [
    ['attacker', kampf.angreifer, kampf.verteidiger],
    ['defender', kampf.verteidiger, kampf.angreifer],
  ] as const) {
    const f = figurDerEinheit(stand, eigeneId)
    if (!f) continue
    const schaden = kampf.schlaege.some((s) => s.by === rolle && s.hit && s.damage > 0)
    if (!schaden) continue
    const gegner = stand.einheiten[gegnerId]!
    const gegnerStufe =
      gegner.quelle.kind === 'gegner' ? gegner.quelle.stufe : (stand.figuren[gegner.quelle.id]?.stufe ?? c.figuren.get(gegner.quelle.id)?.stufe ?? f.stufe)
    const besiegt = kampf.folgen.some((x) => x.id === gegnerId && x.gefallen)
    const rolleGegner = gegner.quelle.kind === 'gegner' ? (c.gegner.get(gegner.quelle.vorlage)?.rolle ?? 'standard') : 'standard'
    let ep = besiegt ? expForDefeat(f.stufe, gegnerStufe, rolleGegner) : expForExchange(f.stufe, gegnerStufe)
    ep *= epFaktor(c, f)
    // Waffe der Figur in diesem Schlagabtausch
    const waffe = rolle === 'attacker' ? kampf.waffe : stand.einheiten[eigeneId]!.waffe
    const art = c.waffen.get(waffe)?.art
    const rangEp: Partial<Record<WeaponType | MovementRankType, number>> = {}
    if (art) {
      const k = c.klassen.get(f.klasse)
      rangEp[art] = 1 + (f.erschaffung.talente.includes(art) ? 2 : 0) + (k?.waffen.haupt.includes(art) ? 1 : 0)
    }
    const bewegungsart = c.klassen.get(f.klasse)?.bewegungsart
    if (bewegungsart && MOVEMENT_RANK_TYPES.includes(bewegungsart as MovementRankType)) rangEp[bewegungsart as MovementRankType] = 1
    const grund = besiegt ? `${gegner.name} besiegt` : `Schlagabtausch mit ${gegner.name}`
    out.push(...fortschritt(c, f, { ep, rangEp, klassenEp: 1 }, grund, rng))
  }
  return out
}

/** Fortschritt nach einer Heilung (02 §7: 15 EP, +5 ab 10 geheilten HP). */
export function heilFortschritt(c: Content, stand: Spielstand, heilung: Extract<Ereignis, { typ: 'heilung' }>, rng: Rng): Ereignis[] {
  const f = figurDerEinheit(stand, heilung.von)
  if (!f) return []
  const ziel = stand.einheiten[heilung.ziel]
  const rangEp = { stab: 1 + (f.erschaffung.talente.includes('stab') ? 2 : 0) + (c.klassen.get(f.klasse)?.waffen.haupt.includes('stab') ? 1 : 0) }
  return fortschritt(c, f, { ep: expForSupport(heilung.menge) * epFaktor(c, f), rangEp, klassenEp: 1 }, `heilt ${ziel?.name ?? ''}`.trim(), rng)
}

/** Nicht eingesetzte Figuren: die Hälfte der durchschnittlichen EP der Kämpfenden (02 §7). */
export function nichtEingesetztFortschritt(c: Content, stand: Spielstand, rng: Rng): Ereignis[] {
  const dabei = new Set(
    Object.values(stand.einheiten)
      .filter((e) => e.quelle.kind === 'figur')
      .map((e) => (e.quelle as { id: string }).id),
  )
  const werte = [...dabei].filter((id) => stand.figuren[id]?.status === 'freigegeben').map((id) => stand.begegnungEp[id] ?? 0)
  if (werte.length === 0) return []
  const schnitt = werte.reduce((a, b) => a + b, 0) / werte.length
  const halb = Math.round(schnitt / 2)
  if (halb <= 0) return []
  return Object.values(stand.figuren)
    .filter((f) => f.status === 'freigegeben' && !dabei.has(f.id))
    .flatMap((f) => fortschritt(c, f, { ep: halb }, 'nicht eingesetzt (halber Schnitt)', rng))
}

// ── Befehle ──────────────────────────────────────────────────────────────────

export function figurBefehl(c: Content, stand: Spielstand, akteur: Akteur, b: FigurBefehl, rng: Rng): Ergebnis {
  const sl = akteur.rolle === 'sl'
  const nurSl = () => (sl ? null : fehler('Das darf nur die Spielleitung.'))
  const imLager = () => (stand.begegnung ? fehler('Das geht nur im Lager (wenn keine Begegnung läuft).') : null)
  const figur = (id: string): FigurState | string => {
    const f = stand.figuren[id]
    if (!f) return 'Diese Figur gibt es nicht.'
    if (!darfFigur(akteur, f)) return 'Das ist nicht deine Figur.'
    return f
  }
  const freigegeben = (id: string): FigurState | string => {
    const f = figur(id)
    if (typeof f === 'string') return f
    if (f.status !== 'freigegeben') return `${f.erschaffung.name} ist noch nicht freigegeben.`
    return f
  }

  switch (b.typ) {
    case 'figur_einreichen': {
      const p = pruefeErschaffung(c, b.erschaffung)
      if (p.length) return fehler(p.join(' '))
      const e: Erschaffung = { ...b.erschaffung, name: b.erschaffung.name.trim(), beschreibung: (b.erschaffung.beschreibung ?? '').slice(0, 2000) }
      if (b.figur) {
        const f = figur(b.figur)
        if (typeof f === 'string') return fehler(f)
        if (f.status === 'freigegeben') return fehler('Freigegebene Figuren lassen sich nicht neu einreichen.')
        return ok({ typ: 'figur/eingereicht', figur: f.id, besitzer: f.besitzer, besitzerName: f.besitzerName, erschaffung: e })
      }
      if (!sl && Object.values(stand.figuren).filter((x) => x.besitzer === akteur.id && x.status !== 'freigegeben').length >= OFFENE_ENTWUERFE)
        return fehler(`Du hast schon ${OFFENE_ENTWUERFE} Figuren, die auf die Spielleitung warten. Überarbeite eine davon.`)
      const id = figurIdAus(e.name, [...Object.keys(stand.figuren), ...c.figuren.keys()])
      return ok({ typ: 'figur/eingereicht', figur: id, besitzer: sl ? null : akteur.id, besitzerName: akteur.name, erschaffung: e })
    }
    case 'figur_zurueckgeben': {
      const nein = nurSl()
      if (nein) return nein
      const f = stand.figuren[b.figur]
      if (!f || f.status !== 'eingereicht') return fehler('Nur eingereichte Figuren lassen sich zurückgeben.')
      return ok({ typ: 'figur/zurueckgegeben', figur: f.id, kommentar: b.kommentar.trim().slice(0, 1000) })
    }
    case 'figur_freigeben': {
      const nein = nurSl()
      if (nein) return nein
      const f = stand.figuren[b.figur]
      if (!f || f.status === 'freigegeben') return fehler('Diese Figur wartet nicht auf Freigabe.')
      const e: Erschaffung = b.persoenlich ? { ...f.erschaffung, persoenlich: b.persoenlich } : f.erschaffung
      const p = pruefeErschaffung(c, e)
      if (p.length) return fehler(p.join(' '))
      return ok(
        { typ: 'figur/freigegeben', figur: f.id, erschaffung: e, start: startFortschritt(c, e) },
        { typ: 'zuteilung/gesetzt', figur: f.id, spieler: f.besitzer, spielerName: f.besitzerName },
      )
    }
    case 'figur_loeschen': {
      const f = figur(b.figur)
      if (typeof f === 'string') return fehler(f)
      if (f.status === 'freigegeben' && !sl) return fehler('Freigegebene Figuren kann nur die SL löschen.')
      if (stand.einheiten[`figur:${f.id}`]) return fehler('Die Figur kämpft gerade.')
      return ok({ typ: 'figur/geloescht', figur: f.id })
    }
    case 'ep_vergeben': {
      const nein = nurSl()
      if (nein) return nein
      if (!Number.isFinite(b.menge) || b.menge <= 0 || b.menge > 1000) return fehler('EP: 1 bis 1000.')
      const out: Ereignis[] = []
      for (const id of b.figuren) {
        const f = stand.figuren[id]
        if (!f || f.status !== 'freigegeben') return fehler(`Figur ${id} ist nicht freigegeben.`)
        out.push(...fortschritt(c, f, { ep: b.menge }, b.grund?.trim() || 'Meilenstein', rng))
      }
      return out.length ? ok(...out) : fehler('Keine Figur gewählt.')
    }
    case 'training': {
      const nein = nurSl() ?? imLager()
      if (nein) return nein
      const f = stand.figuren[b.figur]
      if (!f || f.status !== 'freigegeben') return fehler('Diese Figur ist nicht freigegeben.')
      if (!WEAPON_TYPES.includes(b.art as WeaponType) && !MOVEMENT_RANK_TYPES.includes(b.art as MovementRankType))
        return fehler('Unbekannte Waffen- oder Bewegungsart.')
      if (!Number.isInteger(b.menge) || b.menge < 1 || b.menge > 20) return fehler('Training: 1 bis 20 Rang-EP (02 §6: üblich 5–10).')
      return ok(
        ...mitLernen(
          c,
          f,
          [{ typ: 'figur/fortschritt', figur: f.id, ep: 0, rangEp: { [b.art]: b.menge }, klassenEp: 0, grund: 'Training im Lager' }],
          'Training im Lager',
        ),
      )
    }
    case 'klasse_wechseln': {
      const nein = imLager()
      if (nein) return nein
      const f = freigegeben(b.figur)
      if (typeof f === 'string') return fehler(f)
      const k = c.klassen.get(b.klasse)
      if (!k) return fehler('Unbekannte Klasse.')
      if (k.id === f.klasse) return fehler(`${f.erschaffung.name} ist schon ${k.name}.`)
      const frei = klasseFrei(c, f, k.id)
      if (!frei.frei && !sl) return fehler(`${k.name} ist noch nicht freigeschaltet: ${frei.grund}.`)
      return ok(...mitLernen(c, f, [{ typ: 'figur/klasse', figur: f.id, klasse: k.id, werte: mitKlassenboden(f.werte, k) }], `wird ${k.name}`))
    }
    case 'story_freigeben': {
      const nein = nurSl()
      if (nein) return nein
      const f = stand.figuren[b.figur]
      const k = c.klassen.get(b.klasse)
      if (!f || !k) return fehler('Figur oder Klasse unbekannt.')
      return ok({ typ: 'figur/storyfrei', figur: f.id, klasse: k.id })
    }
    case 'inventar': {
      const nein = imLager()
      if (nein) return nein
      const f = freigegeben(b.figur)
      if (typeof f === 'string') return fehler(f)
      const inv = [...f.inventar]
      const konvoi = [...stand.konvoi]
      if (b.aktion === 'ausruesten') {
        const [x] = inv.splice(b.index, 1)
        if (!x) return fehler('Diesen Gegenstand gibt es nicht.')
        inv.unshift(x)
      } else if (b.aktion === 'ablegen') {
        if (inv.length <= 1) return fehler('Mindestens ein Gegenstand bleibt bei der Figur.')
        const [x] = inv.splice(b.index, 1)
        if (!x) return fehler('Diesen Gegenstand gibt es nicht.')
        konvoi.push(x)
      } else {
        if (inv.length >= MAX_INVENTAR) return fehler(`Höchstens ${MAX_INVENTAR} Gegenstände pro Figur.`)
        const [x] = konvoi.splice(b.index, 1)
        if (!x) return fehler('Diesen Gegenstand gibt es im Konvoi nicht.')
        inv.push(x)
      }
      return ok({ typ: 'figur/inventar', figur: f.id, inventar: inv, konvoi })
    }
    case 'gegenstand_geben': {
      const nein = nurSl()
      if (nein) return nein
      if (!c.waffen.has(b.gegenstand) && !c.gegenstaende.has(b.gegenstand)) return fehler('Unbekannter Gegenstand.')
      if (b.figur === null) {
        const f = Object.values(stand.figuren).find((x) => x.status === 'freigegeben')
        if (!f) return fehler('Der Konvoi gehört zur Gruppe; erst muss eine Figur freigegeben sein.')
        return ok({ typ: 'figur/inventar', figur: f.id, inventar: f.inventar, konvoi: [...stand.konvoi, b.gegenstand] })
      }
      const f = stand.figuren[b.figur]
      if (!f || f.status !== 'freigegeben') return fehler('Diese Figur ist nicht freigegeben.')
      if (f.inventar.length >= MAX_INVENTAR) return ok({ typ: 'figur/inventar', figur: f.id, inventar: f.inventar, konvoi: [...stand.konvoi, b.gegenstand] })
      return ok({ typ: 'figur/inventar', figur: f.id, inventar: [...f.inventar, b.gegenstand], konvoi: stand.konvoi })
    }
    case 'gegenstand_entfernen': {
      const nein = nurSl()
      if (nein) return nein
      if (b.figur === null) {
        const f = Object.values(stand.figuren).find((x) => x.status === 'freigegeben')
        if (!f || !stand.konvoi[b.index]) return fehler('Diesen Gegenstand gibt es im Konvoi nicht.')
        return ok({ typ: 'figur/inventar', figur: f.id, inventar: f.inventar, konvoi: stand.konvoi.filter((_, i) => i !== b.index) })
      }
      const f = stand.figuren[b.figur]
      if (!f || !f.inventar[b.index]) return fehler('Diesen Gegenstand gibt es nicht.')
      if (f.inventar.length <= 1) return fehler('Mindestens ein Gegenstand bleibt bei der Figur.')
      return ok({ typ: 'figur/inventar', figur: f.id, inventar: f.inventar.filter((_, i) => i !== b.index), konvoi: stand.konvoi })
    }
    case 'faehigkeiten_ausruesten': {
      const nein = sl ? null : imLager()
      if (nein) return nein
      let name: string
      let g: Slots
      if (istErbe(c, stand, b.figur)) {
        // Erben (E-115): die SL, oder wer den Erben spielt
        if (!sl && stand.zuteilung[b.figur] !== (akteur as { id: string }).id) return fehler('Das ist nicht deine Figur.')
        const basis = c.figuren.get(b.figur)!
        name = basis.name
        g = erbeGelernt(c, basis, stand.erbenSlots?.[b.figur])
      } else {
        const f = freigegeben(b.figur)
        if (typeof f === 'string') return fehler(f)
        name = f.erschaffung.name
        g = figurGelernt(c, f)
      }
      const fae = b.faehigkeiten ?? []
      const ku = b.kuenste ?? []
      if (new Set(fae).size !== fae.length || new Set(ku).size !== ku.length) return fehler('Nichts doppelt ausrüsten.')
      if (fae.length > SLOTS.faehigkeiten) return fehler(`Höchstens ${SLOTS.faehigkeiten} Fähigkeiten.`)
      const maxK = kunstSlotsVon(c.klassen.get(istErbe(c, stand, b.figur) ? c.figuren.get(b.figur)!.pfad.at(-1)! : stand.figuren[b.figur]!.klasse))
      if (ku.length > maxK) return fehler(`Höchstens ${maxK} Kampftechniken.`)
      const fremdF = fae.find((id) => !g.faehigkeiten.includes(id))
      if (fremdF) return fehler(`${c.faehigkeiten.get(fremdF)?.name ?? fremdF} hat ${name} nicht gelernt.`)
      const fremdK = ku.find((id) => !g.kuenste.includes(id))
      if (fremdK) return fehler(`${c.kampfkuenste.get(fremdK)?.name ?? fremdK} hat ${name} nicht gelernt.`)
      return ok({ typ: 'figur/ausgeruestet', figur: b.figur, faehigkeiten: fae, kuenste: ku })
    }
    case 'faehigkeit_verleihen': {
      const nein = nurSl()
      if (nein) return nein
      const erbe = istErbe(c, stand, b.figur)
      const f = stand.figuren[b.figur]
      if (!erbe && (!f || f.status !== 'freigegeben')) return fehler('Diese Figur ist nicht freigegeben.')
      const bekannt = b.art === 'kunst' ? c.kampfkuenste.get(b.id) : c.faehigkeiten.get(b.id)
      if (!bekannt) return fehler(b.art === 'kunst' ? 'Unbekannte Kampftechnik.' : 'Unbekannte Fähigkeit.')
      if (b.art === 'faehigkeit' && (bekannt as { quelle: string }).quelle === 'klasse') return fehler('Klassenfähigkeiten kommen mit der Klasse.')
      const ev: Ereignis = { typ: 'figur/verliehen', figur: b.figur, art: b.art, id: b.id, entziehen: !!b.entziehen }
      if (erbe) return ok(...erbeVerleihen(c, stand, b.figur, ev))
      return ok(...(b.entziehen ? [ev] : mitLernen(c, f!, [ev], 'von der SL verliehen')))
    }
  }
}
