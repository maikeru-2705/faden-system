/**
 * Eigene Klangdateien (E-92): Dateien in `daten/klaenge/` ersetzen die synthetischen Klangeffekte.
 * Die SL kann Klangdateien über Einstellungen hochladen; bestehende Dateien im Datenordner bleiben kompatibel.
 */
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import type { Readable } from 'node:stream'

const MIME: Record<string, string> = { ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', flac: 'audio/flac', webm: 'audio/webm' }
const MUSTER = /^([a-z]+(?:_[a-z]+)*)(?:-(\d+))?\.(ogg|mp3|wav|m4a|flac|webm)$/
export const MAX_KLANG_BYTES = 10 * 1024 * 1024
export const KLANG_NAMEN = [
  'kampf_start',
  'zielansage',
  'schlag',
  'schlag_schwert',
  'schlag_lanze',
  'schlag_axt',
  'schlag_bogen',
  'schlag_faust',
  'schlag_wunschmagie',
  'schlag_willensmagie',
  'schlag_stab',
  'treffer',
  'krit',
  'krit_ansage',
  'krit_aufladen',
  'verfehlt',
  'faellt',
  'phase_spieler',
  'phase_gegner',
  'menue',
  'waehlen',
  'zurueck',
  'schritt',
  'heilen',
  'tuer',
  'verstaerkung',
  'hinweis',
  'aufstieg',
  'sieg',
  'niederlage',
] as const
export type KlangName = (typeof KLANG_NAMEN)[number]

export interface KlangDatei {
  datei: string
  klang: string
  /** Änderungszeit, damit der Browser nach dem Austausch neu lädt. */
  v: number
}

export class KlaengeDienst {
  constructor(
    private ordner: string,
    private geaendert: () => void = () => {},
  ) {
    mkdirSync(ordner, { recursive: true })
  }

  liste(): KlangDatei[] {
    if (!existsSync(this.ordner)) return []
    return readdirSync(this.ordner)
      .map((datei) => ({ datei, m: MUSTER.exec(datei.toLowerCase()) }))
      .filter((x): x is { datei: string; m: RegExpExecArray } => !!x.m)
      .map(({ datei, m }) => ({ datei, klang: m[1]!, v: Math.round(statSync(join(this.ordner, datei)).mtimeMs) }))
      .sort((a, b) => a.datei.localeCompare(b.datei))
  }

  /** Nur Dateien aus der Liste (kein Pfad von außen). */
  datei(name: string): { pfad: string; mime: string; groesse: number } | undefined {
    const eintrag = this.liste().find((k) => k.datei === name)
    if (!eintrag) return undefined
    const pfad = join(this.ordner, eintrag.datei)
    return { pfad, mime: MIME[eintrag.datei.split('.').pop()!.toLowerCase()]!, groesse: statSync(pfad).size }
  }

  strom(pfad: string) {
    return createReadStream(pfad)
  }

  async speichern(klang: string, strom: Readable): Promise<string | null> {
    if (!(KLANG_NAMEN as readonly string[]).includes(klang)) return 'Unbekannter Klang.'
    const teile: Buffer[] = []
    let groesse = 0
    for await (const teil of strom) {
      const puffer = Buffer.isBuffer(teil) ? teil : Buffer.from(teil)
      groesse += puffer.length
      if (groesse > MAX_KLANG_BYTES) return `Die Datei ist größer als ${MAX_KLANG_BYTES / 1024 / 1024} MB.`
      teile.push(puffer)
    }
    if (!groesse) return 'Die Datei ist leer.'
    const daten = Buffer.concat(teile)
    const format = erkenneKlangFormat(daten)
    if (!format) return 'Das ist keine unterstützte Audiodatei (MP3, OGG, WAV, M4A, FLAC, WebM).'
    const ziel = join(this.ordner, `${klang}.${format.endung}`)
    const temp = `${ziel}.upload`
    try {
      await new Promise<void>((resolve, reject) => {
        const aus = createWriteStream(temp)
        aus.on('error', reject)
        aus.on('finish', resolve)
        aus.end(daten)
      })
      this.loeschenOhneMeldung(klang)
      renameSync(temp, ziel)
      this.geaendert()
      return null
    } finally {
      if (existsSync(temp)) unlinkSync(temp)
    }
  }

  loeschen(klang: string): boolean {
    if (!(KLANG_NAMEN as readonly string[]).includes(klang)) return false
    const vorhanden = this.liste().some((k) => k.klang === klang)
    if (!vorhanden) return false
    this.loeschenOhneMeldung(klang)
    this.geaendert()
    return true
  }

  private loeschenOhneMeldung(klang: string) {
    for (const { datei } of this.liste().filter((k) => k.klang === klang)) unlinkSync(join(this.ordner, datei))
  }
}

function erkenneKlangFormat(daten: Buffer): { mime: string; endung: string } | null {
  const s = (a: number, b: number) => daten.subarray(a, b).toString('latin1')
  if (s(0, 3) === 'ID3' || (daten[0] === 0xff && (daten[1]! & 0xe0) === 0xe0)) return { mime: 'audio/mpeg', endung: 'mp3' }
  if (s(0, 4) === 'OggS') return { mime: 'audio/ogg', endung: 'ogg' }
  if (s(0, 4) === 'RIFF' && s(8, 12) === 'WAVE') return { mime: 'audio/wav', endung: 'wav' }
  if (s(4, 8) === 'ftyp') return { mime: 'audio/mp4', endung: 'm4a' }
  if (s(0, 4) === 'fLaC') return { mime: 'audio/flac', endung: 'flac' }
  if (daten.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return { mime: 'audio/webm', endung: 'webm' }
  return null
}
