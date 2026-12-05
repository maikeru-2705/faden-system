/**
 * Eigene Klangdateien (E-92): Dateien in `daten/klaenge/` ersetzen die synthetischen Klangeffekte.
 * Der Dateiname ist der Klangname, optional mit Variante: `treffer.ogg`, `treffer-2.ogg` (zufällig abwechselnd).
 * Kein Hochladen über die Oberfläche: Dateien einfach in den Ordner legen, Seite neu laden.
 */
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const MIME: Record<string, string> = { ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', flac: 'audio/flac', webm: 'audio/webm' }
const MUSTER = /^([a-z]+(?:_[a-z]+)*)(?:-(\d+))?\.(ogg|mp3|wav|m4a|flac|webm)$/

const LIESMICH = `# Eigene Klangeffekte

Lege hier Klangdateien ab und lade die Seite neu (F5). Der Dateiname ist der Klangname:

  treffer.ogg          ersetzt den Treffer-Klang
  treffer-2.ogg        Variante, wird zufällig abgewechselt
  schlag.mp3           Schwung für alle Waffen ohne eigene Datei
  phase_gegner.wav     Beginn der Gegnerphase

Namen: kampf_start, zielansage, schlag, schlag_schwert, schlag_lanze, schlag_axt, schlag_bogen, schlag_faust,
schlag_wunschmagie, schlag_willensmagie, schlag_stab, treffer, krit, krit_ansage, krit_aufladen, verfehlt, faellt, phase_spieler,
phase_gegner, menue, waehlen, zurueck, schritt, heilen, tuer, verstaerkung, hinweis, aufstieg, sieg

Formate: ogg, mp3, wav, m4a, flac, webm. Was keine Datei hat, klingt synthetisch weiter.
Alles Weitere (Längen, Zeitpunkte, Quellen): docs/eigene-klaenge.md im Projekt.
`

export interface KlangDatei {
  datei: string
  klang: string
  /** Änderungszeit, damit der Browser nach dem Austausch neu lädt. */
  v: number
}

export class KlaengeDienst {
  constructor(private ordner: string) {
    mkdirSync(ordner, { recursive: true })
    // Kurze Anleitung direkt im Ordner (passt nicht zum Namensmuster, wird also nicht ausgeliefert)
    const liesmich = join(ordner, 'LIESMICH.md')
    if (!existsSync(liesmich)) writeFileSync(liesmich, LIESMICH)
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
