/**
 * Musik am Tisch (E-75 bis E-77): Dateien in daten/musik, Titelliste in der Datenbank,
 * gemeinsamer Abspielzustand mit automatischem nächstem Titel.
 */
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import type { Readable } from 'node:stream'
import { musikPosition, naechsterTitel, stilleMusik, type MusikAktion, type MusikTitel, type MusikZustand } from '@faden/game'
import type { Datenbank } from './db.ts'
import { kurzeId } from './sicherheit.ts'

export const MAX_MUSIK_BYTES = 60 * 1024 * 1024
const ID = /^[A-Za-z0-9_-]{6,40}$/

/** Format am Dateianfang erkennen (nicht an Endung oder Content-Type). */
export function erkenneFormat(k: Buffer): { mime: string; endung: string } | null {
  const s = (a: number, b: number) => k.subarray(a, b).toString('latin1')
  if (s(0, 3) === 'ID3' || (k[0] === 0xff && (k[1]! & 0xe0) === 0xe0)) return { mime: 'audio/mpeg', endung: 'mp3' }
  if (s(0, 4) === 'OggS') return { mime: 'audio/ogg', endung: 'ogg' }
  if (s(0, 4) === 'RIFF' && s(8, 12) === 'WAVE') return { mime: 'audio/wav', endung: 'wav' }
  if (s(4, 8) === 'ftyp') return { mime: 'audio/mp4', endung: 'm4a' }
  if (s(0, 4) === 'fLaC') return { mime: 'audio/flac', endung: 'flac' }
  return null
}

/** Musik vor einem Kampf auf der Erkundungskarte (E-132). */
interface VorKampf {
  titel: string
  position: number
  lief: boolean
  wiederholen: MusikZustand['wiederholen']
}

export class MusikDienst {
  zustand: MusikZustand
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    private db: Datenbank,
    readonly ordner: string,
    /** Wird nach jeder Änderung aufgerufen (an alle senden). */
    private geaendert: () => void,
    private jetzt: () => number = Date.now,
    private zufall: () => number = Math.random,
  ) {
    mkdirSync(ordner, { recursive: true })
    const gespeichert = db.konfig('musik_zustand')
    this.zustand = gespeichert ? { ...stilleMusik(), ...(JSON.parse(gespeichert) as MusikZustand) } : stilleMusik()
    if (this.zustand.titel && !this.titel().some((t) => t.id === this.zustand.titel)) this.zustand = { ...stilleMusik(), wiederholen: this.zustand.wiederholen, zufall: this.zustand.zufall }
    this.planen()
  }

  titel(): MusikTitel[] {
    return this.db.musikListe()
  }

  /** Datei eines Titels (oder undefined). */
  datei(id: string): { pfad: string; mime: string; groesse: number } | undefined {
    if (!ID.test(id)) return undefined
    const t = this.titel().find((x) => x.id === id)
    if (!t) return undefined
    const pfad = join(this.ordner, `${id}.${erkenneEndung(t.mime)}`)
    return existsSync(pfad) ? { pfad, mime: t.mime, groesse: statSync(pfad).size } : undefined
  }

  /** Hochladen: Strom in eine Hilfsdatei, Größe begrenzen, Format prüfen, dann übernehmen. */
  async hochladen(strom: Readable, meta: { name: string; liste: string; dauer: number }): Promise<MusikTitel | string> {
    const id = kurzeId() + kurzeId()
    const tmp = join(this.ordner, `${id}.upload`)
    let groesse = 0
    let zuGross = false
    await new Promise<void>((resolve, reject) => {
      const ziel = createWriteStream(tmp)
      strom.on('data', (chunk: Buffer) => {
        groesse += chunk.length
        if (groesse > MAX_MUSIK_BYTES && !zuGross) {
          zuGross = true
          strom.unpipe(ziel)
          strom.resume()
          ziel.end()
        }
      })
      strom.on('error', reject)
      strom.on('end', () => (zuGross ? resolve() : undefined))
      ziel.on('finish', resolve)
      ziel.on('error', reject)
      strom.pipe(ziel)
    })
    const weg = () => existsSync(tmp) && unlinkSync(tmp)
    if (zuGross) return weg(), `Die Datei ist größer als ${MAX_MUSIK_BYTES / 1024 / 1024} MB.`
    if (groesse === 0) return weg(), 'Die Datei ist leer.'
    const fh = await open(tmp, 'r')
    const kopf = Buffer.alloc(16)
    await fh.read(kopf, 0, 16, 0)
    await fh.close()
    const format = erkenneFormat(kopf)
    if (!format) return weg(), 'Das ist keine unterstützte Audiodatei (MP3, OGG/Opus, M4A, WAV, FLAC).'
    renameSync(tmp, join(this.ordner, `${id}.${format.endung}`))
    const liste = meta.liste.trim().slice(0, 40) || 'Allgemein'
    const pos = this.titel().filter((t) => t.liste === liste).length
    const t: MusikTitel = {
      id,
      name: meta.name.trim().slice(0, 80) || 'Ohne Titel',
      liste,
      dauer: Number.isFinite(meta.dauer) && meta.dauer > 0 && meta.dauer < 24 * 3600 ? meta.dauer : 0,
      pos,
      mime: format.mime,
      groesse,
    }
    this.db.musikAnlegen(t)
    this.geaendert()
    return t
  }

  aendern(id: string, p: { name?: unknown; liste?: unknown; pos?: unknown }): string | null {
    const patch: Partial<Pick<MusikTitel, 'name' | 'liste' | 'pos'>> = {}
    if (typeof p.name === 'string' && p.name.trim()) patch.name = p.name.trim().slice(0, 80)
    if (typeof p.liste === 'string' && p.liste.trim()) patch.liste = p.liste.trim().slice(0, 40)
    if (typeof p.pos === 'number' && Number.isInteger(p.pos)) patch.pos = p.pos
    if (!this.db.musikAendern(id, patch)) return 'Diesen Titel gibt es nicht.'
    this.geaendert()
    return null
  }

  loeschen(id: string): boolean {
    const d = this.datei(id)
    if (!this.db.musikLoeschen(id)) return false
    if (d) unlinkSync(d.pfad)
    if (this.zustand.titel === id) this.setzen({ ...this.zustand, titel: null, start: null, position: 0 })
    else this.geaendert()
    return true
  }

/**
   * Musik einer Begegnung starten (E-125): fester Titel in Schleife, sonst die Liste
   * (erster Titel, bei Zufall ein beliebiger) mit Wiederholen der Liste. Fehlertext oder null.
   */
  begegnungStarten(m: { titel?: string | undefined; liste?: string | undefined }): string | null {
    const alle = this.titel()
    const jetzt = this.jetzt()
    if (m.titel && alle.some((t) => t.id === m.titel)) return this.setzen({ ...this.zustand, titel: m.titel, start: jetzt, position: 0, wiederholen: 'titel' })
    const liste = alle.filter((t) => t.liste === m.liste).sort((a, b) => a.pos - b.pos || a.name.localeCompare(b.name))
    if (!liste.length) return 'Die Musik dieser Begegnung gibt es nicht (mehr).'
    const t = this.zustand.zufall ? liste[Math.min(liste.length - 1, Math.floor(this.zufall() * liste.length))]! : liste[0]!
    return this.setzen({ ...this.zustand, titel: t.id, start: jetzt, position: 0, wiederholen: 'liste' })
  }

  /**
   * Erkundung (E-132): Was vor dem Kampf lief, merken (Titel, Position, lief es?), damit es nach dem Kampf
   * weitergeht. Übersteht einen Neustart (Konfiguration).
   */
  vorKampfMerken() {
    const z = this.zustand
    const v: VorKampf | null = z.titel ? { titel: z.titel, position: z.start === null ? z.position : musikPosition(z, this.jetzt()), lief: z.start !== null, wiederholen: z.wiederholen } : null
    this.db.setzeKonfig('musik_vor_kampf', JSON.stringify(v))
  }

  /** Nach dem Kampf in der Erkundung: die gemerkte Musik dort fortsetzen, wo sie war (ohne gemerkte Musik: Stille). */
  vorKampfFortsetzen(): string | null {
    const roh = this.db.konfig('musik_vor_kampf')
    this.db.setzeKonfig('musik_vor_kampf', 'null')
    const v = roh ? (JSON.parse(roh) as VorKampf | null) : null
    if (!v || !this.titel().some((t) => t.id === v.titel)) return this.aktion({ art: 'stopp' })
    const jetzt = this.jetzt()
    return this.setzen({ ...this.zustand, titel: v.titel, wiederholen: v.wiederholen, start: v.lief ? jetzt - v.position * 1000 : null, position: v.lief ? 0 : v.position })
  }

  /** Steuerung durch die SL. Gibt einen Fehlertext zurück oder null. */
  aktion(a: MusikAktion): string | null {
    const z = this.zustand
    const liste = this.titel()
    const jetzt = this.jetzt()
    switch (a?.art) {
      case 'spielen':
        if (!liste.some((t) => t.id === a.titel)) return 'Diesen Titel gibt es nicht.'
        return this.setzen({ ...z, titel: a.titel, start: jetzt, position: 0 })
      case 'pause':
        if (!z.titel || z.start === null) return null
        return this.setzen({ ...z, start: null, position: musikPosition(z, jetzt) })
      case 'fortsetzen':
        if (!z.titel) {
          const erster = liste[0]
          return erster ? this.setzen({ ...z, titel: erster.id, start: jetzt, position: 0 }) : 'Noch keine Musik hochgeladen.'
        }
        if (z.start !== null) return null
        return this.setzen({ ...z, start: jetzt - z.position * 1000 })
      case 'naechster': {
        const akt = liste.find((t) => t.id === z.titel)
        const n = akt ? naechsterTitel(liste, akt, z, this.zufall(), false) : liste[0]
        return n ? this.setzen({ ...z, titel: n.id, start: jetzt, position: 0 }) : 'Noch keine Musik hochgeladen.'
      }
      case 'stopp':
        return this.setzen({ ...z, titel: null, start: null, position: 0 })
      case 'springen': {
        if (!z.titel || !Number.isFinite(a.position) || a.position < 0) return 'Ungültige Position.'
        return this.setzen(z.start === null ? { ...z, position: a.position } : { ...z, start: jetzt - a.position * 1000 })
      }
      case 'wiederholen':
        if (!['liste', 'titel', 'aus'].includes(a.modus)) return 'Unbekannter Modus.'
        return this.setzen({ ...z, wiederholen: a.modus })
      case 'zufall':
        return this.setzen({ ...z, zufall: !!a.an })
      default:
        return 'Unbekannte Musik-Aktion.'
    }
  }

  /** Neuen Zustand übernehmen, speichern, an alle senden, nächsten Titel planen. */
  private setzen(z: MusikZustand): null {
    this.zustand = z
    this.db.setzeKonfig('musik_zustand', JSON.stringify(z))
    this.planen()
    this.geaendert()
    return null
  }

  /** Am Ende des Titels automatisch weiter (E-77). */
  private planen() {
    clearTimeout(this.timer)
    const z = this.zustand
    if (!z.titel || z.start === null) return
    const t = this.titel().find((x) => x.id === z.titel)
    if (!t || t.dauer <= 0) return
    const rest = z.start + t.dauer * 1000 - this.jetzt()
    this.timer = setTimeout(() => this.titelEnde(), Math.max(0, rest))
    this.timer.unref?.()
  }

  private titelEnde() {
    const z = this.zustand
    const liste = this.titel()
    const akt = liste.find((t) => t.id === z.titel)
    if (!akt) return
    const n = naechsterTitel(liste, akt, z, this.zufall(), true)
    this.setzen(n ? { ...z, titel: n.id, start: this.jetzt(), position: 0 } : { ...z, titel: null, start: null, position: 0 })
  }

  beenden() {
    clearTimeout(this.timer)
  }

  /** Datei (ganz oder Bereich) als Strom, für Range-Anfragen. */
  strom(pfad: string, bereich?: { start: number; end: number }) {
    return createReadStream(pfad, bereich)
  }
}

const erkenneEndung = (mime: string) => ({ 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/mp4': 'm4a', 'audio/flac': 'flac' })[mime] ?? 'bin'
