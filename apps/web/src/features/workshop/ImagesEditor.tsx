/** Workshop: assign images for the combat scene (E-81). */
import { VaultImageButton } from '../vault/VaultPicker.tsx'
import { useImages } from '../../lib/gameContext.tsx'
import { useState } from 'react'
import { CritImageManager } from '../../components/Crop.tsx'
import { EmptyState } from '../../components/EmptyState.tsx'
import { Help } from '../../components/Help.tsx'
import type { GameState } from '@faden/game'
import { api, inCampaign } from '../../lib/api.ts'
import { content } from '../../lib/content.ts'
import { characterImageKey, enemyImageKey, isUnitImageKey } from '@faden/shared'

interface Entry {
  key: string
  name: string
  abbreviation: string
}

export function ImagesEditor({ state: gameState }: { state: GameState }) {
  const images = useImages()
  const [message, setMessage] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const pcs = new Set(Object.keys(gameState.characters))
  const groups: Array<[string, Entry[]]> = [
    [
      'Vorgefertigte Figuren',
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
  const all = groups.flatMap(([, list]) => list)
  const chosen = all.find((e) => e.key === selected) ?? null
  return (
    <main className="images-workshop">
      <div className="characters-content">
        <section className="panel">
          <div className="section-head">
            <h1>Bilder für die Kampfszene</h1>
            <Help>
              Je Figur oder Gegnervorlage ein Bild (PNG, JPEG, WebP oder GIF, bis 10 MB). Die Bilder liegen auf dem Server und gehen nur an angemeldete Spieler.
              Ohne Bild zeigt die Szene eine Silhouette mit Kürzel.
            </Help>
          </div>
          {message && <p className="warn">{message}</p>}
        </section>
        {groups
          .filter(([, list]) => list.length > 0)
          .map(([groupTitle, list]) => (
            <section className="panel" key={groupTitle}>
              <h2>{groupTitle}</h2>
              <div className="images-raster">
                {list.map((e) => {
                  const v = images[e.key]
                  return (
                    <button
                      key={e.key}
                      className={`image-tile${e.key === selected ? ' selected' : ''}`}
                      aria-pressed={e.key === selected}
                      onClick={() => setSelected(e.key)}
                    >
                      <span className="image-preview">{v ? <img src={inCampaign(`/images/${e.key}?v=${v}`)} alt="" /> : e.abbreviation}</span>
                      <span className="image-tile-name">{e.name}</span>
                    </button>
                  )
                })}
              </div>
            </section>
          ))}
      </div>
      <aside className="side workshop-side">
        {chosen ? (
          <ImageDetail key={chosen.key} entry={chosen} version={images[chosen.key]} state={gameState} setMessage={setMessage} />
        ) : (
          <EmptyState icon="person">Links eine Figur oder Gegnervorlage wählen.</EmptyState>
        )}
      </aside>
    </main>
  )
}

function ImageDetail({
  entry: e,
  version: v,
  state: gameState,
  setMessage,
}: {
  entry: Entry
  version: number | undefined
  state: GameState
  setMessage: (m: string | null) => void
}) {
  return (
    <section className="panel image-detail">
      <h2>{e.name}</h2>
      <div className="image-preview large">{v ? <img src={inCampaign(`/images/${e.key}?v=${v}`)} alt={e.name} /> : e.abbreviation}</div>
      <div className="line-row">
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
        <VaultImageButton
          accept="image/png,image/jpeg,image/webp,image/gif"
          onFile={async (file) => {
            try {
              await api.uploadImage(e.key, file)
              setMessage(null)
            } catch (err) {
              setMessage(`${e.name}: ${(err as Error).message}`)
            }
          }}
        />
        {v && (
          <button className="quiet" onClick={() => api.deleteImage(e.key).catch((err) => setMessage((err as Error).message))}>
            Entfernen
          </button>
        )}
      </div>
      {isUnitImageKey(e.key) && <CritImageManager base={e.key} state={gameState} message={setMessage} />}
    </section>
  )
}
