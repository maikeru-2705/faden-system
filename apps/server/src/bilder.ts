/**
 * Bilder für die Kampfszene (E-81): je Figur bzw. Gegnervorlage ein Bild in daten/bilder/.
 * Schlüssel: „figur_<id>“, „gegner_<vorlage>“, „karte_<id>“ (Kartenbild, E-105) oder „szene_<id>“ (E-102)
 * – zugleich Dateiname, daher nur a–z, 0–9, _.
 */
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import type { Readable } from 'node:stream'

export const MAX_BILD_BYTES = 10 * 1024 * 1024
export const BILD_SCHLUESSEL = /^(krit_figur|krit_gegner|figur|gegner|karte|szene)_[a-z0-9_]{1,60}$/

const FORMATE = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' } as const
type Endung = keyof typeof FORMATE

/** Format am Dateianfang (SVG bewusst nicht: könnte Skripte enthalten). */
export function erkenneBild(k: Buffer): Endung | null {
  if (k.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (k[0] === 0xff && k[1] === 0xd8 && k[2] === 0xff) return 'jpg'
  if (k.subarray(0, 4).toString('latin1') === 'RIFF' && k.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp'
  if (k.subarray(0, 4).toString('latin1') === 'GIF8') return 'gif'
  return null
}

export class BilderDienst {
  constructor(
    readonly ordner: string,
    private geaendert: () => void,
  ) {
    mkdirSync(ordner, { recursive: true })
  }

  /** Schlüssel → Version (Änderungszeit), damit Browser ein neues Bild neu laden. */
  liste(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const f of readdirSync(this.ordner)) {
      const m = /^(.+)\.(png|jpg|webp|gif)$/.exec(f)
      if (m && BILD_SCHLUESSEL.test(m[1]!)) out[m[1]!] = Math.round(statSync(join(this.ordner, f)).mtimeMs)
    }
    return out
  }

  datei(schluessel: string): { pfad: string; mime: string; groesse: number } | undefined {
    if (!BILD_SCHLUESSEL.test(schluessel)) return undefined
    for (const e of Object.keys(FORMATE) as Endung[]) {
      const pfad = join(this.ordner, `${schluessel}.${e}`)
      if (existsSync(pfad)) return { pfad, mime: FORMATE[e], groesse: statSync(pfad).size }
    }
    return undefined
  }

  async speichern(schluessel: string, strom: Readable): Promise<string | null> {
    if (!BILD_SCHLUESSEL.test(schluessel)) return 'Ungültiger Schlüssel.'
    const tmp = join(this.ordner, `${schluessel}.upload`)
    let groesse = 0
    let zuGross = false
    await new Promise<void>((resolve, reject) => {
      const ziel = createWriteStream(tmp)
      strom.on('data', (chunk: Buffer) => {
        groesse += chunk.length
        if (groesse > MAX_BILD_BYTES && !zuGross) {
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
    if (zuGross) return weg(), `Das Bild ist größer als ${MAX_BILD_BYTES / 1024 / 1024} MB.`
    const fh = await open(tmp, 'r')
    const kopf = Buffer.alloc(16)
    await fh.read(kopf, 0, 16, 0)
    await fh.close()
    const endung = erkenneBild(kopf)
    if (!endung) return weg(), 'Das ist kein unterstütztes Bild (PNG, JPEG, WebP, GIF).'
    this.loeschenOhneMeldung(schluessel)
    renameSync(tmp, join(this.ordner, `${schluessel}.${endung}`))
    this.geaendert()
    return null
  }

  private loeschenOhneMeldung(schluessel: string) {
    for (const e of Object.keys(FORMATE)) {
      const p = join(this.ordner, `${schluessel}.${e}`)
      if (existsSync(p)) unlinkSync(p)
    }
  }

  loeschen(schluessel: string): boolean {
    if (!this.datei(schluessel)) return false
    this.loeschenOhneMeldung(schluessel)
    this.geaendert()
    return true
  }

  strom(pfad: string) {
    return createReadStream(pfad)
  }
}
