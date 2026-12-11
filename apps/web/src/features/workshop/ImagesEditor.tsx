/** Workshop: assign images for the combat scene (E-81). */
import { useState } from 'react'
import { CritImageManager } from '../../components/Crop.tsx'
import type { Command, GameState } from '@faden/game'
import { api } from '../../lib/api.ts'
import { content } from '../../lib/content.ts'
import { characterImageKey, enemyImageKey, isUnitImageKey } from '@faden/shared'

interface Entry {
  key: string
  name: string
  abbreviation: string
}

export function ImagesEditor({
  state: gameState,
  images: images,
  command: command,
}: {
  state: GameState
  images: Record<string, number>
  command: (b: Command) => Promise<string | null>
}) {
  const [message, setMessage] = useState<string | null>(null)
  const pcs = new Set(Object.keys(gameState.characters))
  const groups: Array<[string, Entry[]]> = [
    [
      'Erben und vorgefertigte Figuren',
      [...content.characters.values()].filter((f) => !pcs.has(f.id)).map((f) => ({ key: characterImageKey(f.id), name: f.name, abbreviation: f.name[0]! })),
    ],
    [
      'Spielerfiguren',
      Object.values(gameState.characters)
        .filter((f) => f.status === 'released')
        .map((f) => ({ key: characterImageKey(f.id), name: f.creation.name, abbreviation: f.creation.name[0] ?? '?' })),
    ],
    ['Gegnervorlagen', [...content.enemies.values()].map((g) => ({ key: enemyImageKey(g.id), name: g.name, abbreviation: g.name.slice(0, 2).toUpperCase() }))],
  ]
  return (
    <main className="characters-content">
      <section className="panel">
        <h1>Bilder für die Kampfszene</h1>
        <p className="hint">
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
            <div className="images-raster">
              {list.map((e) => {
                const v = images[e.key]
                return (
                  <div key={e.key} className="image-card">
                    <div className="image-preview">{v ? <img src={`/api/images/${e.key}?v=${v}`} alt={e.name} /> : e.abbreviation}</div>
                    <strong>{e.name}</strong>
                    <div className="line-row image-card-buttons">
                      <label className="button-file">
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
                              await api.uploadImage(e.key, file)
                              setMessage(null)
                            } catch (err) {
                              setMessage(`${e.name}: ${(err as Error).message}`)
                            }
                          }}
                        />
                      </label>
                      {v && (
                        <button className="quiet" onClick={() => api.deleteImage(e.key).catch((err) => setMessage((err as Error).message))}>
                          Entfernen
                        </button>
                      )}
                    </div>
                    {isUnitImageKey(e.key) && <CritImageManager base={e.key} images={images} state={gameState} command={command} message={setMessage} />}
                  </div>
                )
              })}
            </div>
          </section>
        ))}
    </main>
  )
}
