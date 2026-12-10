/**
 * Einmaliger Umzug (E-141): Inhalte aus Ordnern im alten Format (`<art>/<id>.json`, früher `inhalte/` im Repo)
 * in die Datenbank. Läuft nur, solange die Datenbank noch keine Inhalte hat und noch kein Umzug vermerkt ist.
 * Mehrere Quellen: spätere ersetzen frühere mit derselben ID. Passt etwas nicht, bleibt die Datenbank leer
 * und die Ordner unangetastet (die Probleme stehen im Log).
 */
import { existsSync } from 'node:fs'
import { ContentError, kernDaten, loadContent, mitEigenenInhalten } from '@faden/content'
import { hatInhalte, INHALT_ARTEN, ladeInhalte, leereInhalte } from '@faden/content/dateien'
import type { Datenbank } from './db.ts'

export type UmzugErgebnis =
  { art: 'keiner' } | { art: 'umgezogen'; anzahl: number; quellen: string[] } | { art: 'fehler'; probleme: string[]; quellen: string[] }

export function inhalteUmziehen(db: Datenbank, kandidaten: Array<string | undefined>): UmzugErgebnis {
  if (db.inhalteAnzahl() > 0 || db.konfig('inhalte_umgezogen')) return { art: 'keiner' }
  const quellen = kandidaten.filter((q): q is string => !!q && existsSync(q) && hatInhalte(q))
  if (quellen.length === 0) return { art: 'keiner' }
  const zusammen = leereInhalte()
  const leseFehler: string[] = []
  for (const q of quellen) {
    let inhalt
    try {
      inhalt = ladeInhalte(q)
    } catch (err) {
      // Broken JSON or a file name that does not match its id: report it, never crash the server start
      leseFehler.push(`${q}: ${err instanceof Error ? err.message : String(err)}`)
      continue
    }
    for (const art of INHALT_ARTEN) {
      const neu = inhalt[art] as Array<{ id: string }>
      const ids = new Set(neu.map((x) => x.id))
      zusammen[art] = [...(zusammen[art] as Array<{ id: string }>).filter((x) => !ids.has(x.id)), ...neu]
    }
  }
  if (leseFehler.length) return { art: 'fehler', probleme: leseFehler, quellen }
  try {
    const c = loadContent(mitEigenenInhalten(kernDaten(), zusammen))
    const aenderungen = INHALT_ARTEN.flatMap((art) =>
      (zusammen[art] as Array<{ id: string }>).map((x) => ({ art, id: x.id, daten: (c[art] as ReadonlyMap<string, unknown>).get(x.id) ?? x })),
    )
    db.inhalteSchreiben(aenderungen)
    db.setzeKonfig('inhalte_umgezogen', JSON.stringify({ zeit: new Date().toISOString(), quellen }))
    return { art: 'umgezogen', anzahl: aenderungen.length, quellen }
  } catch (err) {
    if (err instanceof ContentError) return { art: 'fehler', probleme: err.problems, quellen }
    throw err
  }
}
