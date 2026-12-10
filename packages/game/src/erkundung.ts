/**
 * Erkundung (E-132): Die Gruppe zieht frei über eine Erkundungskarte, ohne Züge. Die SL deckt Bereiche auf,
 * setzt Marken und beginnt den Kampf dort, wo alle gerade stehen; danach geht die Erkundung weiter.
 */
import { reachableCells, type MovementType } from '@faden/rules'
import { figurEinheit, movementGrid, terrainAt, type Content, type Karte } from '@faden/content'
import type { Rng } from '@faden/shared'
import { anwenden, type Ereignis } from './events.ts'
import { geschlosseneTueren, kampfEinheit, verdeckteFelderKarte } from './einheiten.ts'
import { aurenWuerfe } from './flaeche.ts'
import { erkundetFrei, SPONTAN, type EinheitState, type Spielstand } from './state.ts'

type Akteur = { rolle: 'sl'; name: string } | { rolle: 'spieler'; id: string; name: string }
type Ergebnis = { ok: true; ereignisse: Ereignis[] } | { ok: false; fehler: string }
const ok = (...ereignisse: Ereignis[]): Ergebnis => ({ ok: true, ereignisse })
const fehler = (f: string): Ergebnis => ({ ok: false, fehler: f })

export type ErkundungsBefehl =
  | { typ: 'erkundung_starten'; karte: string; startzone?: string; teilnehmer?: string[] }
  | { typ: 'erkunden_ziehen'; id: string; x: number; y: number }
  | { typ: 'bereich_aufdecken'; bereich: string; aufgedeckt: boolean }
  | { typ: 'erkundung_sperren'; an: boolean }
  | { typ: 'marke_setzen'; vorlage: string; stufe: number; x: number; y: number; name?: string }
  | { typ: 'marke_setzen'; figur: string; x: number; y: number }
  | { typ: 'marke_entfernen'; id: string }
  | { typ: 'kampf_hier'; begegnung?: string; beginnt: 'spieler' | 'gegner' }
  | { typ: 'erkundung_beenden' }

export const ERKUNDUNGS_BEFEHLE: ReadonlySet<string> = new Set([
  'erkundung_starten',
  'erkunden_ziehen',
  'bereich_aufdecken',
  'erkundung_sperren',
  'marke_setzen',
  'marke_entfernen',
  'kampf_hier',
  'erkundung_beenden',
])

/** Was Einheiten während der freien Erkundung tun dürfen (alles andere ist Kampf). */
export const IN_ERKUNDUNG_ERLAUBT: ReadonlySet<string> = new Set(['interagieren', 'gegenstand_benutzen', 'tauschen', 'einheit_gegenstand', 'waffe_wechseln'])

const k = (x: number, y: number) => `${x},${y}`

/** Felder der noch verdeckten Bereiche der laufenden Erkundung ("x,y"). */
export function verdeckteFelder(c: Content, stand: Spielstand): Set<string> {
  const karte = stand.erkundung ? c.karten.get(stand.erkundung.karte) : undefined
  return karte && stand.erkundung ? verdeckteFelderKarte(karte, stand.erkundung.aufgedeckt) : new Set()
}

/**
 * Erkundungskarte, wie Spieler sie sehen (E-132): verdeckte Felder als „unbekannt“, ohne Objekte darauf;
 * verdeckte Bereiche heißen nur „Verdeckt“, andere Zonen zeigen nur sichtbare Felder.
 * `gebraucht`: Zonen, auf die Begegnungen verweisen (bleiben in jedem Fall).
 */
export function karteImNebel(karte: Karte, aufgedeckt: readonly string[], gebraucht: ReadonlySet<string> = new Set()): Karte {
  if (karte.art !== 'erkundung') return karte
  const verdeckt = verdeckteFelderKarte(karte, aufgedeckt)
  if (verdeckt.size === 0) return karte
  const benutzt = new Set(karte.zeilen.join(''))
  const zeichen = ['?', '¿', '~', '§', '°'].find((z) => !benutzt.has(z) && !(z in karte.legende)) ?? '?'
  const zeilen = karte.zeilen.map((zeile, y) => [...zeile].map((ch, x) => (verdeckt.has(k(x, y)) ? zeichen : ch)).join(''))
  const auf = new Set(aufgedeckt)
  const zonen: Karte['zonen'] = []
  for (const z of karte.zonen) {
    if (z.art === 'bereich') {
      zonen.push(auf.has(z.id) ? z : { ...z, name: 'Verdeckt' })
      continue
    }
    const felder = z.felder.filter(([x, y]) => !verdeckt.has(k(x, y)))
    if (felder.length) zonen.push({ ...z, felder })
    else if (gebraucht.has(z.id)) zonen.push(z)
  }
  return {
    ...karte,
    legende: { ...karte.legende, [zeichen]: 'unbekannt' },
    zeilen,
    objekte: karte.objekte.filter((o) => !verdeckt.has(k(o.feld[0], o.feld[1]))),
    zonen,
  }
}

/**
 * Wohin kann die Einheit frei ziehen (E-132)? Wände, Abgründe, geschlossene Türen und die andere Seite sperren;
 * Spieler können nicht in verdeckte Bereiche (die SL schon).
 */
export function erkundungsbereich(c: Content, stand: Spielstand, id: string, alsSl = false): Map<string, number> {
  const e = stand.einheiten[id]
  if (!e || !stand.karte) return new Map()
  const gegner = new Set<string>()
  const freunde = new Set<string>()
  for (const u of Object.values(stand.einheiten)) {
    if (!u.aktiv || u.id === id) continue
    ;(u.seite === e.seite ? freunde : gegner).add(k(u.x, u.y))
  }
  const sperren = new Set([...gegner, ...geschlosseneTueren(c, stand), ...(alsSl ? [] : verdeckteFelder(c, stand))])
  const art = bewegungsart(c, stand, id)
  return reachableCells(movementGrid(c, stand.karte), { x: e.x, y: e.y }, 999, art, { enemies: sperren, allies: freunde })
}

function bewegungsart(c: Content, stand: Spielstand, id: string): MovementType {
  try {
    return kampfEinheit(c, stand, id).movement
  } catch {
    return 'infanterie'
  }
}

/** Ist das Feld frei und begehbar (zu Fuß oder fliegend)? */
function feldFrei(c: Content, stand: Spielstand, karteId: string, x: number, y: number): boolean {
  const karte = c.karten.get(karteId)
  if (!karte) return false
  const t = terrainAt(c, karte, x, y)
  if (!t || t.id === 'unbekannt' || Object.values(t.kosten).every((v) => v === null)) return false
  if (geschlosseneTueren(c, stand).has(k(x, y))) return false
  return !Object.values(stand.einheiten).some((u) => u.aktiv && u.x === x && u.y === y)
}

/** Nächstes freies Feld (Breitensuche), falls das gewünschte besetzt ist. */
function naechstesFreies(c: Content, stand: Spielstand, karteId: string, x: number, y: number, belegt: Set<string>): [number, number] | null {
  const karte = c.karten.get(karteId)!
  const h = karte.zeilen.length
  const w = karte.zeilen[0]!.length
  const gesehen = new Set([k(x, y)])
  const queue: Array<[number, number]> = [[x, y]]
  while (queue.length) {
    const [cx, cy] = queue.shift()!
    if (!belegt.has(k(cx, cy)) && feldFrei(c, stand, karteId, cx, cy)) return [cx, cy]
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = cx + dx
      const ny = cy + dy
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || gesehen.has(k(nx, ny))) continue
      gesehen.add(k(nx, ny))
      queue.push([nx, ny])
    }
  }
  return null
}

/** Bauteile aus befehle.ts (dort definiert; hier übergeben, um einen Ring-Import zu vermeiden). */
export interface Bauteile {
  standardTeilnehmer: (c: Content, stand: Spielstand) => string[]
  heldenEinheiten: (c: Content, stand: Spielstand, ids: string[], felder: Array<[number, number]>) => EinheitState[] | string
  begegnungsGegner: (c: Content, begegnungId: string, stand?: Spielstand) => EinheitState[]
  neueMarke: (c: Content, stand: Spielstand, vorlage: string, stufe: number, x: number, y: number, name?: string) => EinheitState
}

export function erkundungsBefehl(c: Content, stand: Spielstand, akteur: Akteur, b: ErkundungsBefehl, rng: Rng, bau: Bauteile): Ergebnis {
  const sl = akteur.rolle === 'sl'
  if (!sl && b.typ !== 'erkunden_ziehen') return fehler('Das darf nur die Spielleitung.')
  switch (b.typ) {
    case 'erkundung_starten': {
      if (stand.begegnung) return fehler('Erst die Begegnung beenden.')
      if (stand.erkundung) return fehler('Es läuft schon eine Erkundung.')
      const karte = c.karten.get(b.karte)
      if (!karte) return fehler('Diese Karte gibt es nicht.')
      if (karte.art !== 'erkundung') return fehler(`${karte.name} ist eine Kampfkarte – Erkundung geht nur auf Erkundungskarten.`)
      const starts = karte.zonen.filter((z) => z.art === 'start')
      const zone = b.startzone ? starts.find((z) => z.id === b.startzone) : starts[0]
      if (!zone) return fehler(b.startzone ? 'Diese Startzone gibt es auf der Karte nicht.' : 'Die Karte braucht eine Startzone.')
      const helden = bau.heldenEinheiten(c, stand, b.teilnehmer ?? bau.standardTeilnehmer(c, stand), zone.felder)
      if (typeof helden === 'string') return fehler(helden)
      return ok({ typ: 'erkundung/gestartet', karte: karte.id, einheiten: helden })
    }
    case 'erkunden_ziehen': {
      if (!erkundetFrei(stand)) return fehler(stand.begegnung ? 'Im Kampf wird mit Zügen gezogen.' : 'Gerade wird nicht erkundet.')
      const e = stand.einheiten[b.id]
      if (!e || !e.aktiv) return fehler('Diese Einheit ist nicht auf der Karte.')
      if (!sl) {
        if (e.seite !== 'spieler' || e.spielerId !== akteur.id) return fehler(`${e.name} wird nicht von dir gesteuert.`)
        if (stand.erkundung!.gesperrt) return fehler('Die Spielleitung hat die Bewegung gerade angehalten.')
      }
      if (e.x === b.x && e.y === b.y) return fehler('Da steht die Figur schon.')
      if (!erkundungsbereich(c, stand, e.id, sl).has(k(b.x, b.y))) return fehler('Dorthin kommt die Figur nicht.')
      return ok({ typ: 'einheit/gezogen', id: e.id, x: b.x, y: b.y })
    }
    case 'bereich_aufdecken': {
      if (!stand.erkundung) return fehler('Gerade wird nicht erkundet.')
      const z = c.karten.get(stand.erkundung.karte)?.zonen.find((x) => x.id === b.bereich && x.art === 'bereich')
      if (!z) return fehler('Diesen Bereich gibt es nicht.')
      if (stand.erkundung.aufgedeckt.includes(z.id) === b.aufgedeckt)
        return fehler(b.aufgedeckt ? 'Der Bereich ist schon aufgedeckt.' : 'Der Bereich ist schon verdeckt.')
      return ok({ typ: 'bereich/aufgedeckt', bereich: z.id, aufgedeckt: b.aufgedeckt })
    }
    case 'erkundung_sperren':
      if (!stand.erkundung) return fehler('Gerade wird nicht erkundet.')
      return ok({ typ: 'erkundung/gesperrt', gesperrt: b.an })
    case 'marke_setzen': {
      if (!erkundetFrei(stand)) return fehler(stand.begegnung ? 'Im Kampf setzt die SL keine Marken.' : 'Gerade wird nicht erkundet.')
      if (!feldFrei(c, stand, stand.erkundung!.karte, b.x, b.y)) return fehler('Das Feld ist besetzt oder nicht begehbar.')
      if ('figur' in b) {
        if (stand.einheiten[`figur:${b.figur}`]) return fehler('Die Figur ist schon auf der Karte.')
        const e = bau.heldenEinheiten(c, stand, [b.figur], [[b.x, b.y]])
        if (typeof e === 'string') return fehler(e)
        return ok({ typ: 'marke/gesetzt', einheit: e[0]! })
      }
      const g = c.gegner.get(b.vorlage)
      if (!g) return fehler('Diese Gegnervorlage gibt es nicht.')
      const stufe = Math.max(1, Math.min(50, Math.round(b.stufe)))
      return ok({ typ: 'marke/gesetzt', einheit: bau.neueMarke(c, stand, b.vorlage, stufe, b.x, b.y, b.name?.trim() || undefined) })
    }
    case 'marke_entfernen': {
      if (!erkundetFrei(stand)) return fehler('Marken entfernt die SL nur außerhalb des Kampfs.')
      if (!stand.einheiten[b.id]) return fehler('Diese Marke gibt es nicht.')
      return ok({ typ: 'marke/entfernt', id: b.id })
    }
    case 'kampf_hier': {
      if (!erkundetFrei(stand)) return fehler(stand.begegnung ? 'Es wird schon gekämpft.' : 'Gerade wird nicht erkundet.')
      const karteId = stand.erkundung!.karte
      const einheiten = Object.values(stand.einheiten).map((e) => ({ ...e }))
      if (b.begegnung) {
        const beg = c.begegnungen.get(b.begegnung)
        if (!beg) return fehler('Diese Begegnung gibt es nicht.')
        if (beg.karte !== karteId) return fehler('Diese Begegnung gehört zu einer anderen Karte.')
        const belegt = new Set(einheiten.filter((e) => e.aktiv).map((e) => k(e.x, e.y)))
        for (const g of bau.begegnungsGegner(c, b.begegnung, stand)) {
          // Steht dort schon jemand, rückt der Gegner aufs nächste freie Feld
          if (g.aktiv) {
            const f = naechstesFreies(c, stand, karteId, g.x, g.y, belegt)
            if (!f) continue
            g.x = f[0]
            g.y = f[1]
            g.start = [f[0], f[1]]
            belegt.add(k(f[0], f[1]))
          }
          einheiten.push(g)
        }
      }
      if (!einheiten.some((e) => e.aktiv && e.seite === 'gegner')) return fehler('Keine Gegner auf der Karte: erst Marken setzen oder eine Begegnung wählen.')
      if (!einheiten.some((e) => e.aktiv && e.seite === 'spieler')) return fehler('Keine Helden auf der Karte.')
      // Bereiche, in denen gekämpft wird, deckt der Kampf auf
      const verdeckt = verdeckteFelder(c, stand)
      const karte = c.karten.get(karteId)!
      const aufdecken = karte.zonen
        .filter((z) => z.art === 'bereich' && !stand.erkundung!.aufgedeckt.includes(z.id))
        .filter((z) => z.felder.some(([x, y]) => verdeckt.has(k(x, y)) && einheiten.some((e) => e.aktiv && e.x === x && e.y === y)))
        .map((z) => z.id)
      const start: Ereignis = {
        typ: 'begegnung/gestartet',
        begegnung: b.begegnung ?? SPONTAN,
        karte: karteId,
        einheiten,
        keinRueckzug: false,
        ...(b.beginnt === 'gegner' ? { beginnt: 'gegner' as const } : {}),
        ...(aufdecken.length ? { aufdecken } : {}),
      }
      const auren = aurenWuerfe(c, anwenden(stand, start), b.beginnt, rng)
      return ok(start, ...(auren ? [auren] : []))
    }
    case 'erkundung_beenden':
      if (!stand.erkundung) return fehler('Gerade wird nicht erkundet.')
      if (stand.begegnung) return fehler('Erst den Kampf beenden.')
      return ok({ typ: 'erkundung/beendet' })
  }
}

/** Volle HP der Helden auf der Erkundungskarte nach dem Lager (E-132). */
export function lagerHp(c: Content, stand: Spielstand): Record<string, number> | undefined {
  if (!stand.erkundung) return undefined
  const hp: Record<string, number> = {}
  for (const e of Object.values(stand.einheiten)) if (e.quelle.kind === 'figur') hp[e.id] = figurEinheit(c, e.quelle.id).stats.hp
  return hp
}
