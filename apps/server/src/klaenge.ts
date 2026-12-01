/**
 * Eigene Klangdateien (E-92): Dateien in `daten/klaenge/` ersetzen die synthetischen Klangeffekte.
 * Der Dateiname ist der Klangname, optional mit Variante: `treffer.ogg`, `treffer-2.ogg` (zufällig abwechselnd).
 * Kein Hochladen über die Oberfläche: Dateien einfach in den Ordner legen, Seite neu laden.
 */
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const MIME: Record<string, string> = { ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', flac: 'audio/flac', webm: 'audio/webm' }
const MUSTER = /^([a-z]+(?:_[a-z]+)*)(?:-(\d+))?\.(ogg|mp3|wav|m4a|flac|webm)$/

export interface KlangDatei {
  datei: string
  klang: string
  /** Änderungszeit, damit der Browser nach dem Austausch neu lädt. */
  v: number
}

export class KlaengeDienst {
  constructor(private ordner: string) {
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
}
