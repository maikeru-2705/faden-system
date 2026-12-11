/** Werkstatt: Bilder für die Kampfszene zuordnen (E-81). */
import { useState } from 'react'
import { CritImageManager } from '../Ausschnitt.tsx'
import type { Command, GameState } from '@faden/game'
import { api } from '../api.ts'
import { content } from '../inhalt.ts'

interface Entry {
  schluessel: string
  name: string
  kuerzel: string
}

export function ImagesEditor({
  stand: gameState,
  bilder: images,
  befehl: command,
}: {
  stand: GameState
  bilder: Record<string, number>
  befehl: (b: Command) => Promise<string | null>
}) {
  const [message, setMessage] = useState<string | null>(null)
  const pcs = new Set(Object.keys(gameState.figuren))
  const groups: Array<[string, Entry[]]> = [
    [
      'Erben und vorgefertigte Figuren',
      [...content.figuren.values()].filter((f) => !pcs.has(f.id)).map((f) => ({ schluessel: `figur_${f.id}`, name: f.name, kuerzel: f.name[0]! })),
    ],
    [
      'Spielerfiguren',
      Object.values(gameState.figuren)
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
        {message && <p className="warn">{message}</p>}
      </section>
      {groups
        .filter(([, list]) => list.length > 0)
        .map(([trackTitle, list]) => (
          <section className="panel" key={trackTitle}>
            <h2>{trackTitle}</h2>
            <div className="bilder-raster">
              {list.map((e) => {
                const v = images[e.schluessel]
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
                            const file = ev.target.files?.[0]
                            ev.target.value = ''
                            if (!file) return
                            try {
                              await api.bildHochladen(e.schluessel, file)
                              setMessage(null)
                            } catch (err) {
                              setMessage(`${e.name}: ${(err as Error).message}`)
                            }
                          }}
                        />
                      </label>
                      {v && (
                        <button className="leise" onClick={() => api.bildLoeschen(e.schluessel).catch((err) => setMessage((err as Error).message))}>
                          Entfernen
                        </button>
                      )}
                    </div>
                    {(e.schluessel.startsWith('figur_') || e.schluessel.startsWith('gegner_')) && (
                      <CritImageManager basis={e.schluessel} bilder={images} stand={gameState} befehl={command} meldung={setMessage} />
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
