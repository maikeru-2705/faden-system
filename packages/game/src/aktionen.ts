/**
 * Aktionen aus 01 §3.2 (2c-3a, E-85 bis E-87): Gegenstand benutzen, Tauschen (frei), Retten/Absetzen,
 * Interagieren (Tür, Truhe, Hebel) und Fähigkeiten mit Typ „Aktion“ als allgemeiner Knopf.
 */
import { manhattan } from '@faden/rules'
import { movementGrid, type Content } from '@faden/content'
import { anwenden, type Ereignis, type Unterstuetzung } from './events.ts'
import { geschlosseneTueren, kampfEinheit, restNachAktion } from './einheiten.ts'
import { wolkeAuf, wolkenWurf } from './flaeche.ts'
import type { Rng } from '@faden/shared'
import { faehigkeitFrei, faehigkeitWirken, hatWirkung } from './faehigkeiten.ts'
import { kannHandeln, type EinheitState, type Spielstand } from './state.ts'
import { MAX_INVENTAR } from './figurBefehle.ts'

type Akteur = { rolle: 'sl'; name: string } | { rolle: 'spieler'; id: string; name: string }
type Ergebnis = { ok: true; ereignisse: Ereignis[] } | { ok: false; fehler: string }
const ok = (...ereignisse: Ereignis[]): Ergebnis => ({ ok: true, ereignisse })
const fehler = (f: string): Ergebnis => ({ ok: false, fehler: f })

export type AktionsBefehl =
  | { typ: 'gegenstand_benutzen'; id: string; gegenstand: string; ziel?: string }
  | { typ: 'tauschen'; id: string; mit: string; gib?: number; nimm?: number }
  | { typ: 'retten'; id: string; ziel: string }
  | { typ: 'absetzen'; id: string; x: number; y: number }
  | { typ: 'interagieren'; id: string; x: number; y: number }
  | { typ: 'faehigkeit_einsetzen'; id: string; faehigkeit: string; ziel?: string; verbraucht?: boolean }
  | { typ: 'einheit_gegenstand'; id: string; gegenstand: string }
  | { typ: 'unterstuetzen'; id: string; ziel: string; art: Unterstuetzung }

export const AKTIONS_BEFEHLE: ReadonlySet<string> = new Set([
  'gegenstand_benutzen',
  'tauschen',
  'retten',
  'absetzen',
  'interagieren',
  'faehigkeit_einsetzen',
  'einheit_gegenstand',
  'unterstuetzen',
])

export const UNTERSTUETZUNG_NAMEN: Record<Unterstuetzung, string> = {
  stossen: 'Stoßen',
  umstellen: 'Umstellen',
  platztausch: 'Platztausch',
  zurueckziehen: 'Zurückziehen',
}

export const UNTERSTUETZUNG_TEXTE: Record<Unterstuetzung, string> = {
  stossen: 'Schiebt einen benachbarten Verbündeten ein Feld weiter.',
  umstellen: 'Setzt einen benachbarten Verbündeten auf die andere Seite.',
  platztausch: 'Tauscht den Platz mit einem benachbarten Verbündeten.',
  zurueckziehen: 'Weicht ein Feld zurück und zieht den Verbündeten mit.',
}

/**
 * Unterstützende Befehle (E-110): Was `e` mit dem benachbarten Verbündeten `z` tun kann und
 * wohin dann wer kommt. Ziel müssen freie, für die jeweilige Einheit betretbare Felder sein (keine Abgründe).
 */
export function unterstuetzungFelder(
  c: Content,
  stand: Spielstand,
  e: EinheitState,
  z: EinheitState,
  art: Unterstuetzung,
): Array<{ id: string; x: number; y: number }> | string {
  if (!stand.karte) return 'Keine Karte.'
  if (z.id === e.id || !z.aktiv || z.seite !== e.seite || manhattan(e, z) !== 1) return 'Nur mit einem benachbarten Verbündeten.'
  const grid = movementGrid(c, stand.karte)
  const tueren = geschlosseneTueren(c, stand)
  const frei = (u: EinheitState, x: number, y: number, ausser: string[]) =>
    x >= 0 &&
    y >= 0 &&
    x < grid.width &&
    y < grid.height &&
    !tueren.has(`${x},${y}`) &&
    grid.costAt(x, y, kampfEinheit(c, stand, u.id).movement) !== null &&
    !Object.values(stand.einheiten).some((o) => o.aktiv && !ausser.includes(o.id) && o.x === x && o.y === y)
  const dx = z.x - e.x
  const dy = z.y - e.y
  const ziel = (u: EinheitState, x: number, y: number, ausser: string[], grund: string) => (frei(u, x, y, ausser) ? null : grund)
  let felder: Array<{ id: string; x: number; y: number }>
  let nein: string | null
  switch (art) {
    case 'stossen':
      felder = [{ id: z.id, x: z.x + dx, y: z.y + dy }]
      nein = ziel(z, z.x + dx, z.y + dy, [z.id], `Hinter ${z.name} ist kein freies Feld.`)
      break
    case 'umstellen':
      felder = [{ id: z.id, x: e.x - dx, y: e.y - dy }]
      nein = ziel(z, e.x - dx, e.y - dy, [z.id], `Hinter ${e.name} ist kein freies Feld.`)
      break
    case 'platztausch':
      felder = [
        { id: e.id, x: z.x, y: z.y },
        { id: z.id, x: e.x, y: e.y },
      ]
      nein = ziel(e, z.x, z.y, [e.id, z.id], `${e.name} kann dort nicht stehen.`) ?? ziel(z, e.x, e.y, [e.id, z.id], `${z.name} kann dort nicht stehen.`)
      break
    case 'zurueckziehen':
      felder = [
        { id: e.id, x: e.x - dx, y: e.y - dy },
        { id: z.id, x: e.x, y: e.y },
      ]
      nein =
        ziel(e, e.x - dx, e.y - dy, [e.id], `Hinter ${e.name} ist kein freies Feld.`) ?? ziel(z, e.x, e.y, [e.id, z.id], `${z.name} kann dort nicht stehen.`)
      break
  }
  return nein ?? felder
}

/** Alle unterstützenden Befehle, die `e` gerade ausführen kann (für das Befehlsmenü). */
export function moeglicheUnterstuetzungen(
  c: Content,
  stand: Spielstand,
  e: EinheitState,
): Array<{ art: Unterstuetzung; ziel: EinheitState; felder: Array<{ id: string; x: number; y: number }> }> {
  const out: Array<{ art: Unterstuetzung; ziel: EinheitState; felder: Array<{ id: string; x: number; y: number }> }> = []
  if (e.traegt) return out
  for (const z of Object.values(stand.einheiten)) {
    if (!z.aktiv || z.id === e.id || z.seite !== e.seite || manhattan(e, z) !== 1) continue
    for (const art of Object.keys(UNTERSTUETZUNG_NAMEN) as Unterstuetzung[]) {
      const f = unterstuetzungFelder(c, stand, e, z, art)
      if (typeof f !== 'string') out.push({ art, ziel: z, felder: f })
    }
  }
  return out
}

// ── Helfer ───────────────────────────────────────────────────────────────────

/** Inventar der Einheit (während der Begegnung an der Einheit, sonst aus den Daten). */
export function inventarVon(c: Content, e: EinheitState): string[] {
  if (e.inventar) return e.inventar
  return e.quelle.kind === 'figur' ? [...(c.figuren.get(e.quelle.id)?.inventar ?? [])] : []
}

/** Fähigkeiten mit Typ „Aktion“, die die Einheit hat (für den allgemeinen Knopf). */
export function aktionsFaehigkeiten(c: Content, stand: Spielstand, id: string): string[] {
  const u = kampfEinheit(c, stand, id)
  const ids: string[] = []
  for (const f of c.faehigkeiten.values()) {
    if (!f.effekte.some((x) => x.typ === 'aktion')) continue
    const aktionen = f.effekte.filter((x) => x.typ === 'aktion').map((x) => (x as { aktion: string }).aktion)
    if ((u.effects ?? []).some((x) => x.typ === 'aktion' && aktionen.includes(x.aktion))) ids.push(f.id)
  }
  return ids
}

const kannSchloesserOeffnen = (c: Content, stand: Spielstand, id: string) =>
  (kampfEinheit(c, stand, id).effects ?? []).some((x) => x.typ === 'aktion' && x.aktion === 'schloss_oeffnen')

/** Freie, für die Einheit betretbare Felder um (x, y), nächste zuerst (bis Abstand `max`). */
export function freieFelderNahe(c: Content, stand: Spielstand, e: EinheitState, x: number, y: number, max = 1): Array<[number, number]> {
  if (!stand.karte) return []
  const grid = movementGrid(c, stand.karte)
  const art = kampfEinheit(c, stand, e.id).movement
  const belegt = new Set(
    Object.values(stand.einheiten)
      .filter((u) => u.aktiv && u.id !== e.id)
      .map((u) => `${u.x},${u.y}`),
  )
  const out: Array<[number, number]> = []
  for (let r = 1; r <= max; r++) {
    for (let dx = -r; dx <= r; dx++) {
      const dy = r - Math.abs(dx)
      for (const [fx, fy] of dy === 0
        ? [[x + dx, y]]
        : [
            [x + dx, y + dy],
            [x + dx, y - dy],
          ]) {
        if (fx! < 0 || fy! < 0 || fx! >= grid.width || fy! >= grid.height) continue
        if (belegt.has(`${fx},${fy}`) || grid.costAt(fx!, fy!, art) === null) continue
        out.push([fx!, fy!])
      }
    }
  }
  return out
}

/**
 * Fällt eine tragende Einheit (am Boden oder besiegt), landet die getragene auf dem nächsten freien Feld
 * (keine Aktion). Aufruf nach einem Kampf mit dem Stand danach.
 */
export function getrageneFallenLassen(c: Content, stand: Spielstand, ids: string[]): Ereignis[] {
  const out: Ereignis[] = []
  for (const id of ids) {
    const t = stand.einheiten[id]
    if (!t?.traegt || (t.aktiv && !t.amBoden)) continue
    const g = stand.einheiten[t.traegt]
    if (!g) continue
    const feld = freieFelderNahe(c, stand, g, t.x, t.y, 4)[0]
    if (feld) out.push({ typ: 'einheit/abgesetzt', von: t.id, ziel: g.id, x: feld[0], y: feld[1], aktion: false })
  }
  return out
}

// ── Befehle ──────────────────────────────────────────────────────────────────

export function aktionsBefehl(c: Content, stand: Spielstand, akteur: Akteur, b: AktionsBefehl, rng: Rng): Ergebnis {
  const steuern = (e: EinheitState): string | null => {
    if (akteur.rolle === 'sl') return null
    if (e.seite !== 'spieler' || e.spielerId !== akteur.id) return `${e.name} wird nicht von dir gesteuert.`
    if (stand.phase !== 'spieler') return 'Es ist Gegnerphase.'
    return null
  }
  const handeln = (id: string): EinheitState | string => {
    const e = stand.einheiten[id]
    if (!e) return 'Diese Einheit gibt es nicht.'
    const s = steuern(e)
    if (s) return s
    if (!kannHandeln(e)) return `${e.name} kann nicht handeln.`
    if (e.hatGehandelt) return `${e.name} hat in dieser Phase schon gehandelt.`
    return e
  }
  const nachbar = (e: EinheitState, z: EinheitState) => manhattan(e, z) === 1

  switch (b.typ) {
    case 'gegenstand_benutzen': {
      const e = handeln(b.id)
      if (typeof e === 'string') return fehler(e)
      const g = c.gegenstaende.get(b.gegenstand)
      if (!g || !inventarVon(c, e).includes(g.id)) return fehler(`${e.name} hat keinen ${g?.name ?? 'solchen Gegenstand'}.`)
      if (g.art !== 'verbrauch') return fehler(`${g.name} benutzt man beim Interagieren (Tür, Truhe).`)
      const rest = (e.ladungen?.[g.id] ?? g.ladungen) - 1
      if (rest < 0) return fehler(`${g.name} ist leer.`)
      const z = b.ziel ? stand.einheiten[b.ziel] : e
      if (!z || z.seite !== e.seite || !z.aktiv) return fehler('Nur für dich selbst oder einen benachbarten Verbündeten.')
      if (z.id !== e.id && !nachbar(e, z)) return fehler(`${z.name} steht nicht neben ${e.name}.`)
      const w = g.wirkung
      let hp = z.hp
      let erst = z.erstarrung
      let stehtAuf = false
      if (w.heilen !== undefined) {
        if (z.amBoden) {
          if (z.aufgestandenGenutzt) return fehler(`${z.name} ist in diesem Kampf schon einmal durch Heilen aufgestanden.`)
          if (z.erstarrung >= 4) return fehler(`${z.name} ist ganz erstarrt. Erst Wachrütteln, dann heilen.`)
          stehtAuf = true
          hp = Math.max(1, w.heilen === 'voll' ? z.maxHp : Math.min(z.maxHp, w.heilen))
        } else {
          if (z.hp >= z.maxHp && w.erstarrung === undefined) return fehler(`${z.name} hat volle HP.`)
          hp = w.heilen === 'voll' ? z.maxHp : Math.min(z.maxHp, z.hp + w.heilen)
        }
      }
      if (w.erstarrung !== undefined) {
        if (z.erstarrung <= 0 && w.heilen === undefined) return fehler(`${z.name} ist nicht erstarrt.`)
        erst = Math.max(0, z.erstarrung - w.erstarrung)
      }
      return ok({ typ: 'gegenstand/benutzt', von: e.id, ziel: z.id, gegenstand: g.id, rest, hpDanach: hp, erstarrungDanach: erst, stehtAuf })
    }

    case 'tauschen': {
      // Frei: vor der Aktion, beliebig oft (01 §3.2)
      const e = stand.einheiten[b.id]
      const z = stand.einheiten[b.mit]
      if (!e || !z) return fehler('Diese Einheit gibt es nicht.')
      const s = steuern(e)
      if (s) return fehler(s)
      if (e.hatGehandelt) return fehler(`${e.name} hat schon gehandelt.`)
      if (z.seite !== e.seite || !z.aktiv || !e.aktiv || z.amBoden || e.amBoden) return fehler('Tauschen geht nur mit einem stehenden Verbündeten.')
      if (!nachbar(e, z)) return fehler(`${z.name} steht nicht neben ${e.name}.`)
      const invA = [...inventarVon(c, e)]
      const invB = [...inventarVon(c, z)]
      const ladA = { ...(e.ladungen ?? {}) }
      const ladB = { ...(z.ladungen ?? {}) }
      const verschiebe = (von: string[], nach: string[], lv: Record<string, number>, ln: Record<string, number>, i: number) => {
        const [x] = von.splice(i, 1)
        if (!x) return false
        nach.push(x)
        if (x in lv) {
          ln[x] = lv[x]!
          delete lv[x]
        }
        return true
      }
      const ga = b.gib !== undefined ? invA[b.gib] : undefined
      const nb = b.nimm !== undefined ? invB[b.nimm] : undefined
      if (b.gib === undefined && b.nimm === undefined) return fehler('Nichts zu tauschen.')
      if ((b.gib !== undefined && !ga) || (b.nimm !== undefined && !nb)) return fehler('Diesen Gegenstand gibt es nicht.')
      if (ga && !nb && invB.length >= MAX_INVENTAR) return fehler(`${z.name} hat keinen Platz mehr.`)
      if (nb && !ga && invA.length >= MAX_INVENTAR) return fehler(`${e.name} hat keinen Platz mehr.`)
      // Erst nehmen, dann geben (Indizes beziehen sich auf den Stand vorher)
      if (nb) verschiebe(invB, invA, ladB, ladA, b.nimm!)
      if (ga) verschiebe(invA, invB, ladA, ladB, b.gib!)
      const waffeNach = (inv: string[], alt: string) => (inv.includes(alt) ? alt : (inv.find((x) => c.waffen.has(x)) ?? alt))
      return ok({
        typ: 'einheit/getauscht',
        a: e.id,
        b: z.id,
        inventarA: invA,
        inventarB: invB,
        ladungenA: ladA,
        ladungenB: ladB,
        waffeA: waffeNach(invA, e.waffe),
        waffeB: waffeNach(invB, z.waffe),
      })
    }

    case 'retten': {
      const e = handeln(b.id)
      if (typeof e === 'string') return fehler(e)
      const z = stand.einheiten[b.ziel]
      if (!z || z.seite !== e.seite || !z.aktiv) return fehler('Retten geht nur bei einem Verbündeten auf der Karte.')
      if (!nachbar(e, z)) return fehler(`${z.name} steht nicht neben ${e.name}.`)
      if (e.traegt) return fehler(`${e.name} trägt schon jemanden.`)
      if (z.traegt) return fehler(`${z.name} trägt selbst jemanden.`)
      return ok({ typ: 'einheit/gerettet', von: e.id, ziel: z.id })
    }

    case 'unterstuetzen': {
      const e = handeln(b.id)
      if (typeof e === 'string') return fehler(e)
      if (e.traegt) return fehler(`${e.name} trägt gerade jemanden.`)
      const z = stand.einheiten[b.ziel]
      if (!z) return fehler('Dieses Ziel gibt es nicht.')
      const felder = unterstuetzungFelder(c, stand, e, z, b.art)
      if (typeof felder === 'string') return fehler(`${UNTERSTUETZUNG_NAMEN[b.art]}: ${felder}`)
      const versetzt: Ereignis = { typ: 'einheit/versetzt', von: e.id, ziel: z.id, art: b.art, felder }
      // Wer dabei eine Wolke betritt, würfelt wie beim Ziehen
      let nach = anwenden(stand, versetzt)
      const wolken: Ereignis[] = []
      for (const f of felder) {
        const u = stand.einheiten[f.id]!
        const w = wolkeAuf(stand, f.x, f.y)
        if (!w || wolkeAuf(stand, u.x, u.y)?.id === w.id) continue
        const evs = wolkenWurf(c, nach, w, nach.einheiten[f.id]!, rng, 'betreten')
        for (const ev of evs) nach = anwenden(nach, ev)
        wolken.push(...evs)
      }
      return ok(versetzt, ...wolken, ...restNachAktion(c, e))
    }

    case 'absetzen': {
      const e = handeln(b.id)
      if (typeof e === 'string') return fehler(e)
      if (!e.traegt) return fehler(`${e.name} trägt niemanden.`)
      const g = stand.einheiten[e.traegt]!
      const frei = freieFelderNahe(c, stand, g, e.x, e.y, 1)
      if (!frei.some(([x, y]) => x === b.x && y === b.y)) return fehler('Dort kann niemand abgesetzt werden (frei, benachbart, betretbar).')
      return ok({ typ: 'einheit/abgesetzt', von: e.id, ziel: g.id, x: b.x, y: b.y, aktion: true })
    }

    case 'interagieren': {
      const e = handeln(b.id)
      if (typeof e === 'string') return fehler(e)
      const k = stand.karte ? c.karten.get(stand.karte) : undefined
      const o = k?.objekte.find((x) => x.feld[0] === b.x && x.feld[1] === b.y)
      if (!o || !['tuer', 'truhe', 'hebel'].includes(o.art)) return fehler('Hier gibt es nichts zu öffnen.')
      if (manhattan(e, { x: b.x, y: b.y }) > 1) return fehler(`${o.name} ist zu weit weg (benachbart oder darauf).`)
      if (stand.geoeffnet.includes(`${b.x},${b.y}`)) return fehler(`${o.name} ist schon ${o.art === 'hebel' ? 'umgelegt' : 'offen'}.`)
      if (o.art === 'tuer' && !o.geschlossen) return fehler(`${o.name} ist nicht geschlossen.`)
      let verbraucht: { gegenstand: string; rest: number } | undefined
      if (o.verschlossen && !kannSchloesserOeffnen(c, stand, e.id)) {
        const inv = inventarVon(c, e)
        const passend = (id: string) => {
          const g = c.gegenstaende.get(id)
          return g?.art === 'schluessel' && (g.schluessel === 'alle' || g.schluessel === o.art)
        }
        const mittel = inv.find(passend) ?? inv.find((id) => c.gegenstaende.get(id)?.art === 'dietrich')
        if (!mittel) return fehler(`${o.name} ist verschlossen: Schlüssel, Dietrich oder „Schlösser öffnen“ nötig.`)
        const g = c.gegenstaende.get(mittel)!
        verbraucht = { gegenstand: mittel, rest: (e.ladungen?.[mittel] ?? g.ladungen) - 1 }
      }
      const ev: Extract<Ereignis, { typ: 'objekt/geoeffnet' }> = {
        typ: 'objekt/geoeffnet',
        von: e.id,
        x: b.x,
        y: b.y,
        art: o.art,
        ...(verbraucht ? { verbraucht } : {}),
      }
      if (o.art === 'truhe' && o.inhalt) {
        const platz = inventarVon(c, e).length - (verbraucht && verbraucht.rest <= 0 ? 1 : 0) < MAX_INVENTAR
        ev.gegenstand = o.inhalt
        ev.ins = platz ? 'inventar' : 'konvoi'
      }
      return ok(ev)
    }

    case 'einheit_gegenstand': {
      if (akteur.rolle !== 'sl') return fehler('Das darf nur die Spielleitung.')
      const e = stand.einheiten[b.id]
      if (!e) return fehler('Diese Einheit gibt es nicht.')
      if (!c.gegenstaende.has(b.gegenstand) && !c.waffen.has(b.gegenstand)) return fehler('Unbekannter Gegenstand.')
      if (inventarVon(c, e).length >= MAX_INVENTAR) return fehler(`${e.name} hat keinen Platz mehr (höchstens ${MAX_INVENTAR}).`)
      return ok({ typ: 'einheit/gegenstand', id: e.id, gegenstand: b.gegenstand, ladungen: c.gegenstaende.get(b.gegenstand)?.ladungen ?? 0 })
    }
    case 'faehigkeit_einsetzen': {
      const verbraucht = b.verbraucht ?? true
      const e = verbraucht ? handeln(b.id) : stand.einheiten[b.id]
      if (!e) return fehler('Diese Einheit gibt es nicht.')
      if (typeof e === 'string') return fehler(e)
      if (!verbraucht) {
        const s = steuern(e)
        if (s) return fehler(s)
      }
      if (!aktionsFaehigkeiten(c, stand, e.id).includes(b.faehigkeit)) return fehler(`${e.name} hat diese Fähigkeit nicht.`)
      // Mit echter Wirkung (E-98): immer die Aktion der Einheit
      if (hatWirkung(c, b.faehigkeit)) {
        const h = handeln(b.id)
        if (typeof h === 'string') return fehler(h)
        const w = faehigkeitWirken(c, stand, h, b.faehigkeit, b.ziel, rng)
        if (typeof w === 'string') return fehler(w)
        return ok(w, ...restNachAktion(c, h))
      }
      const gesperrt = faehigkeitFrei(c, stand, e, b.faehigkeit)
      if (gesperrt) return fehler(`${c.faehigkeiten.get(b.faehigkeit)!.name}: ${gesperrt}.`)
      if (b.ziel && !stand.einheiten[b.ziel]) return fehler('Dieses Ziel gibt es nicht.')
      return ok({ typ: 'aktion/eingesetzt', von: e.id, faehigkeit: b.faehigkeit, ...(b.ziel ? { ziel: b.ziel } : {}), verbraucht })
    }
  }
}
