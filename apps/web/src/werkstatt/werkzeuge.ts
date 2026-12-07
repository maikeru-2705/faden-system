/**
 * Werkzeuge der Werkstatt als reine Funktionen (E-67): malen, Rechteck, Füllen, Größe ändern,
 * Zonen, Objekte. Sie ändern nichts, sondern geben eine neue Karte zurück (gut für Rückgängig).
 */
import { STANDARD_LEGENDE, type Begegnung, type Karte } from '@faden/content'

export type Feld = [number, number]
export type Zone = Karte['zonen'][number]
export type Objekt = Karte['objekte'][number]

export const breiteVon = (k: Karte) => k.zeilen[0]?.length ?? 0
export const hoeheVon = (k: Karte) => k.zeilen.length
export const imFeld = (k: Karte, [x, y]: Feld) => x >= 0 && y >= 0 && x < breiteVon(k) && y < hoeheVon(k)

/** Reserve-Zeichen, falls eine Geländeart nicht in der Standardlegende steht. */
const RESERVE = 'ABCDEGHIJKLMNOPQUVXYZabcdefghijklmopqtuvyz0123456789+*=%&$!?<>^'

/** Liefert das Zeichen für eine Geländeart und ergänzt die Legende, falls nötig. */
export function zeichenFuer(k: Karte, gelaende: string): { karte: Karte; zeichen: string } {
  const vorhanden = Object.entries(k.legende).find(([, g]) => g === gelaende)?.[0]
  if (vorhanden) return { karte: k, zeichen: vorhanden }
  const standard = Object.entries(STANDARD_LEGENDE).find(([, g]) => g === gelaende)?.[0]
  const zeichen = standard && !(standard in k.legende) ? standard : [...RESERVE].find((c) => !(c in k.legende))
  if (!zeichen) throw new Error('Die Legende ist voll.')
  return { karte: { ...k, legende: { ...k.legende, [zeichen]: gelaende } }, zeichen }
}

export const gelaendeAuf = (k: Karte, [x, y]: Feld): string | undefined => {
  const ch = k.zeilen[y]?.[x]
  return ch === undefined ? undefined : k.legende[ch]
}

/** Setzt die Felder auf ein Gelände. Felder außerhalb werden ignoriert. */
export function malen(k: Karte, felder: Feld[], gelaende: string): Karte {
  const { karte, zeichen } = zeichenFuer(k, gelaende)
  const zeilen = karte.zeilen.map((z) => [...z])
  let geaendert = false
  for (const f of felder) {
    if (!imFeld(karte, f)) continue
    const [x, y] = f
    if (zeilen[y]![x] !== zeichen) {
      zeilen[y]![x] = zeichen
      geaendert = true
    }
  }
  if (!geaendert && karte === k) return k
  return { ...karte, zeilen: zeilen.map((z) => z.join('')) }
}

export function rechteckFelder([x1, y1]: Feld, [x2, y2]: Feld): Feld[] {
  const out: Feld[] = []
  for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) out.push([x, y])
  return out
}

/** Alle zusammenhängenden Felder (4er-Nachbarschaft) mit demselben Gelände wie das Startfeld. */
export function fuellFelder(k: Karte, start: Feld): Feld[] {
  if (!imFeld(k, start)) return []
  const ziel = k.zeilen[start[1]]![start[0]]
  const gesehen = new Set<string>()
  const out: Feld[] = []
  const stapel: Feld[] = [start]
  while (stapel.length) {
    const [x, y] = stapel.pop()!
    const key = `${x},${y}`
    if (gesehen.has(key) || !imFeld(k, [x, y]) || k.zeilen[y]![x] !== ziel) continue
    gesehen.add(key)
    out.push([x, y])
    stapel.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
  }
  return out
}

/** Ränder ändern: positive Zahl = so viele Reihen/Spalten anfügen, negative = abschneiden. */
export interface Raender {
  oben: number
  unten: number
  links: number
  rechts: number
}

export function groesseAendern(k: Karte, r: Raender, fuellGelaende: string): Karte {
  const { karte, zeichen } = zeichenFuer(k, fuellGelaende)
  const alteBreite = breiteVon(karte)
  const neueBreite = alteBreite + r.links + r.rechts
  const neueHoehe = hoeheVon(karte) + r.oben + r.unten
  if (neueBreite < 1 || neueHoehe < 1) throw new Error('Die Karte braucht mindestens ein Feld.')
  if (neueBreite > 80 || neueHoehe > 80) throw new Error('Höchstens 80 × 80 Felder.')
  const leer = zeichen.repeat(neueBreite)
  const zeilen: string[] = []
  for (let y = 0; y < neueHoehe; y++) {
    const alt = karte.zeilen[y - r.oben]
    if (alt === undefined) {
      zeilen.push(leer)
      continue
    }
    let z = alt
    z = r.links >= 0 ? zeichen.repeat(r.links) + z : z.slice(-r.links)
    z = r.rechts >= 0 ? z + zeichen.repeat(r.rechts) : z.slice(0, z.length + r.rechts)
    zeilen.push(z)
  }
  const verschiebe = ([x, y]: Feld): Feld => [x + r.links, y + r.oben]
  const neu: Karte = { ...karte, zeilen }
  const drin = (f: Feld) => imFeld(neu, f)
  return {
    ...neu,
    objekte: karte.objekte.map((o) => ({ ...o, feld: verschiebe(o.feld) })).filter((o) => drin(o.feld)),
    zonen: karte.zonen
      .map((z) => ({ ...z, felder: z.felder.map(verschiebe).filter(drin) }))
      .filter((z) => z.felder.length > 0),
    ...(karte.vorlageAusrichtung
      ? { vorlageAusrichtung: { ...karte.vorlageAusrichtung, x: karte.vorlageAusrichtung.x + r.links, y: karte.vorlageAusrichtung.y + r.oben } }
      : {}),
  }
}

/** Verschiebt die Gegner einer Begegnung mit der Karte. Was danach außerhalb liegt, fällt weg (und wird gemeldet). */
export function begegnungVerschieben(b: Begegnung, dx: number, dy: number, breite: number, hoehe: number): { begegnung: Begegnung; entfernt: string[] } {
  const drin = ([x, y]: Feld) => x >= 0 && y >= 0 && x < breite && y < hoehe
  const entfernt: string[] = []
  const gegner = b.gegner
    .map((g) => ({ ...g, feld: [g.feld[0] + dx, g.feld[1] + dy] as Feld }))
    .filter((g) => (drin(g.feld) ? true : (entfernt.push(g.name ?? g.vorlage), false)))
  const verstaerkung = b.verstaerkung.map((v) => ({ ...v, felder: v.felder.map(([x, y]) => [x + dx, y + dy] as Feld).filter(drin) }))
  return { begegnung: { ...b, gegner, verstaerkung }, entfernt }
}

/** Nimmt ein Feld in die Zone auf oder wieder heraus. */
export function zoneFeldUmschalten(k: Karte, zoneId: string, [x, y]: Feld): Karte {
  if (!imFeld(k, [x, y])) return k
  return {
    ...k,
    zonen: k.zonen.map((z) => {
      if (z.id !== zoneId) return z
      const hat = z.felder.some(([a, b]) => a === x && b === y)
      return { ...z, felder: hat ? z.felder.filter(([a, b]) => a !== x || b !== y) : [...z.felder, [x, y]] }
    }),
  }
}

/** Setzt ein Objekt auf das Feld oder entfernt das, das dort liegt. */
export function objektUmschalten(k: Karte, feld: Feld, neu: Omit<Objekt, 'feld'>): Karte {
  if (!imFeld(k, feld)) return k
  const da = k.objekte.findIndex((o) => o.feld[0] === feld[0] && o.feld[1] === feld[1])
  if (da >= 0) return { ...k, objekte: k.objekte.filter((_, i) => i !== da) }
  return { ...k, objekte: [...k.objekte, { ...neu, feld }] }
}

export function leereKarte(id: string, name: string, breite: number, hoehe: number, gelaende = 'ebene'): Karte {
  const leer: Karte = { id, name, art: 'kampf', feldMeter: 3, legende: { ...STANDARD_LEGENDE }, zeilen: ['.'], objekte: [], zonen: [], beschreibung: '' }
  const { karte, zeichen } = zeichenFuer(leer, gelaende)
  return { ...karte, zeilen: Array.from({ length: hoehe }, () => zeichen.repeat(breite)) }
}

/** ID aus einem Namen: klein, Umlaute ausgeschrieben, nur a–z, 0–9, _. Hängt _2, _3 … an, falls vergeben. */
export function idAusName(name: string, vergeben: Iterable<string>): string {
  const basis =
    name
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 50) || 'neu'
  const set = new Set(vergeben)
  if (!set.has(basis)) return basis
  for (let i = 2; ; i++) if (!set.has(`${basis}_${i}`)) return `${basis}_${i}`
}
