/** Werkstatt: Bilder für die Kampfszene zuordnen (E-81). */
import { useState } from 'react'
import { KritBildVerwaltung } from '../Ausschnitt.tsx'
import type { Befehl, Spielstand } from '@faden/game'
import { api } from '../api.ts'
import { content } from '../inhalt.ts'

interface Eintrag {
  schluessel: string
  name: string
  kuerzel: string
}

export function BilderEditor({ stand, bilder, befehl }: { stand: Spielstand; bilder: Record<string, number>; befehl: (b: Befehl) => Promise<string | null> }) {
  const [meldung, setMeldung] = useState<string | null>(null)
  const pcs = new Set(Object.keys(stand.figuren))
  const gruppen: Array<[string, Eintrag[]]> = [
    [
      'Erben und vorgefertigte Figuren',
      [...content.figuren.values()].filter((f) => !pcs.has(f.id)).map((f) => ({ schluessel: `figur_${f.id}`, name: f.name, kuerzel: f.name[0]! })),
    ],
    [
      'Spielerfiguren',
      Object.values(stand.figuren)
        .filter((f) => f.status === 'freigegeben')
        .map((f) => ({ schluessel: `figur_${f.id}`, name: f.erschaffung.name, kuerzel: f.erschaffung.name[0] ?? '?' })),
    ],
    ['Gegnervorlagen', [...content.gegner.values()].map((g) => ({ schluessel: `gegner_${g.id}`, name: g.name, kuerzel: g.name.slice(0, 2).toUpperCase() }))],
  ]
  return (
    <main className="figuren-inhalt">
      <section className="panel">
        <h1>Bilder für die Kampfszene</h1>
        <p className="hinweis">
          Je Figur oder Gegnervorlage ein Bild (PNG, JPEG, WebP oder GIF, bis 10 MB), z. B. die Ganzkörper-Bilder aus dem Vault (Art/Erben, Art/NPCs). Die
          Bilder liegen in daten/bilder/ auf deinem PC und gehen nur an angemeldete Spieler. Ohne Bild zeigt die Szene eine Silhouette mit Kürzel.
        </p>
        {meldung && <p className="warn">{meldung}</p>}
      </section>
      {gruppen
        .filter(([, liste]) => liste.length > 0)
        .map(([titel, liste]) => (
          <section className="panel" key={titel}>
            <h2>{titel}</h2>
            <div className="bilder-raster">
              {liste.map((e) => {
                const v = bilder[e.schluessel]
                return (
                  <div key={e.schluessel} className="bild-karte">
                    <div className="bild-vorschau">{v ? <img src={`/api/bilder/${e.schluessel}?v=${v}`} alt={e.name} /> : e.kuerzel}</div>
                    <strong>{e.name}</strong>
                    <div className="zeile bild-karte-knoepfe">
                      <label className="knopf-datei">
                        {v ? 'Bild ändern' : 'Bild wählen'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          aria-label={`Bild für ${e.name} wählen`}
                          onChange={async (ev) => {
                            const datei = ev.target.files?.[0]
                            ev.target.value = ''
                            if (!datei) return
                            try {
                              await api.bildHochladen(e.schluessel, datei)
                              setMeldung(null)
                            } catch (err) {
                              setMeldung(`${e.name}: ${(err as Error).message}`)
                            }
                          }}
                        />
                      </label>
                      {v && (
                        <button className="leise" onClick={() => api.bildLoeschen(e.schluessel).catch((err) => setMeldung((err as Error).message))}>
                          Entfernen
                        </button>
                      )}
                    </div>
                    {(e.schluessel.startsWith('figur_') || e.schluessel.startsWith('gegner_')) && (
                      <KritBildVerwaltung basis={e.schluessel} bilder={bilder} stand={stand} befehl={befehl} meldung={setMeldung} />
                    )}
                  </div>
                )
              })}
            </div>
          </section>
        ))}
    </main>
  )
}
