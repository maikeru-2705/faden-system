import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Readable } from 'node:stream'
import { MAX_KRIT_BILD_BYTES, pruefeKritAnimationen, type KritAnimationen, type KritAnimationenAntwort, type KritAnimationsBild } from '@faden/shared'

const FORMATE = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' } as const
type Endung = keyof typeof FORMATE
const BILD_ID = /^[a-z0-9_-]{1,60}$/
const DATEI = /^([a-z0-9_-]{1,60})\.(png|jpg|webp|gif)$/

export function erkenneKritBild(daten: Buffer): Endung | null {
  if (daten.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (daten[0] === 0xff && daten[1] === 0xd8 && daten[2] === 0xff) return 'jpg'
  if (daten.subarray(0, 4).toString('latin1') === 'RIFF' && daten.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp'
  if (daten.subarray(0, 4).toString('latin1') === 'GIF8') return 'gif'
  return null
}

export class KritAnimationenDienst {
  private animationen: KritAnimationen = { typen: {}, waffen: {} }

  constructor(
    readonly ordner: string,
    private geaendert: () => void = () => {},
  ) {
    mkdirSync(ordner, { recursive: true })
    const pfad = join(ordner, 'presets.json')
    if (!existsSync(pfad)) return
    try {
      const pruefung = pruefeKritAnimationen(JSON.parse(readFileSync(pfad, 'utf8')))
      if ('fehler' in pruefung) throw new Error(pruefung.fehler)
      this.animationen = pruefung.animationen
    } catch (err) {
      throw new Error(`Kritische Animationen konnten nicht geladen werden: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  antwort(): KritAnimationenAntwort {
    return { ...this.animationen, bilder: this.bilderListe() }
  }

  bilderListe(): KritAnimationsBild[] {
    return readdirSync(this.ordner)
      .map((datei) => ({ datei, treffer: DATEI.exec(datei) }))
      .filter((x): x is { datei: string; treffer: RegExpExecArray } => !!x.treffer)
      .map(({ datei, treffer }) => ({
        id: treffer[1]!,
        v: Math.round(statSync(join(this.ordner, datei)).mtimeMs),
        mime: FORMATE[treffer[2] as Endung],
      }))
      .sort((a, b) => a.id.localeCompare(b.id))
  }

  datei(id: string): { pfad: string; mime: string; groesse: number } | undefined {
    if (!BILD_ID.test(id)) return undefined
    for (const [endung, mime] of Object.entries(FORMATE) as Array<[Endung, string]>) {
      const pfad = join(this.ordner, `${id}.${endung}`)
      if (existsSync(pfad)) return { pfad, mime, groesse: statSync(pfad).size }
    }
    return undefined
  }

  strom(pfad: string) {
    return createReadStream(pfad)
  }

  async bildSpeichern(id: string, strom: Readable): Promise<string | null> {
    if (!BILD_ID.test(id)) return 'Ungültige Bild-ID.'
    const teile: Buffer[] = []
    let groesse = 0
    for await (const teil of strom) {
      const puffer = Buffer.isBuffer(teil) ? teil : Buffer.from(teil)
      groesse += puffer.length
      if (groesse > MAX_KRIT_BILD_BYTES) return `Das Bild ist größer als ${MAX_KRIT_BILD_BYTES / 1024 / 1024} MB.`
      teile.push(puffer)
    }
    if (groesse === 0) return 'Das Bild ist leer.'
    const daten = Buffer.concat(teile)
    const endung = erkenneKritBild(daten)
    if (!endung) return 'Unterstützt werden PNG, JPEG, WebP und GIF.'
    const ziel = join(this.ordner, `${id}.${endung}`)
    const temp = `${ziel}.upload`
    try {
      await new Promise<void>((resolve, reject) => {
        const aus = createWriteStream(temp)
        aus.on('error', reject)
        aus.on('finish', resolve)
        aus.end(daten)
      })
      this.bildLoeschenOhneMeldung(id)
      renameSync(temp, ziel)
      this.geaendert()
      return null
    } finally {
      if (existsSync(temp)) unlinkSync(temp)
    }
  }

  bildLoeschen(id: string): string | null {
    if (!BILD_ID.test(id)) return 'Ungültige Bild-ID.'
    if ([...Object.values(this.animationen.typen), ...Object.values(this.animationen.waffen)].some((preset) => preset?.bildId === id)) {
      return 'Das Bild wird noch in einer Animation verwendet. Entferne zuerst das Element oder ändere die Animation.'
    }
    if (!this.datei(id)) return 'Bild nicht gefunden.'
    this.bildLoeschenOhneMeldung(id)
    this.geaendert()
    return null
  }

  async speichern(wert: unknown): Promise<string | null> {
    const pruefung = pruefeKritAnimationen(wert)
    if ('fehler' in pruefung) return pruefung.fehler
    for (const preset of [...Object.values(pruefung.animationen.typen), ...Object.values(pruefung.animationen.waffen)]) {
      if (preset?.bildId && !this.datei(preset.bildId)) return `Das Bild „${preset.bildId}“ ist nicht verfügbar.`
    }
    const pfad = join(this.ordner, 'presets.json')
    const temp = `${pfad}.upload`
    try {
      await writeFile(temp, JSON.stringify(pruefung.animationen, null, 2), 'utf8')
      renameSync(temp, pfad)
    } finally {
      if (existsSync(temp)) unlinkSync(temp)
    }
    this.animationen = pruefung.animationen
    this.geaendert()
    return null
  }

  private bildLoeschenOhneMeldung(id: string) {
    for (const endung of Object.keys(FORMATE) as Endung[]) {
      const pfad = join(this.ordner, `${id}.${endung}`)
      if (existsSync(pfad)) unlinkSync(pfad)
    }
  }
}
