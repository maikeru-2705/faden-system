/** Background image of a map: upload, replace, remove and scale. */
import { VaultImageButton } from '../../vault/VaultPicker.tsx'
import type { GameMap } from '@faden/content'
import { api } from '../../../lib/api.ts'
import { useImages } from '../../../lib/gameContext.tsx'
import { widthOf, heightOf } from './mapTools.ts'
import { Help } from '../../../components/Help.tsx'

/** Painted map image (E-105): sits below the grid in the game; the terrain colors are toned down above it. */
export function MapImage({
  map,
  isNew,
  change,
  setMessage,
}: {
  map: GameMap
  isNew: boolean
  change: (f: (k: GameMap) => GameMap) => void
  setMessage: (t: string | null) => void
}) {
  const images = useImages()
  const key = `karte_${map.id}`
  const here = !!images[key]
  return (
    <details className="panel fold" open={!!map.image || undefined}>
      <summary>
        Kartenbild{map.image && here ? ' (an)' : ''}{' '}
        <Help>
          Ein gemaltes Bild der Karte (PNG, JPEG, WebP), z. B. aus einem Kartenprogramm. Es wird auf {widthOf(map)} × {heightOf(map)} Felder gestreckt, am
          besten hat es dasselbe Seitenverhältnis. Alle sehen es im Spiel; die Felder und ihre Regeln bleiben die aus dem Raster.
        </Help>
      </summary>
      {isNew ? (
        <p className="hint">Erst speichern, dann ein Bild hochladen.</p>
      ) : (
        <div className="line-row">
          <label className="button-file">
            {here ? 'Bild ersetzen' : 'Bild hochladen'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={async (ev) => {
                const file = ev.target.files?.[0]
                ev.target.value = ''
                if (!file) return
                try {
                  await api.uploadImage(key, file)
                  if (!map.image) change((k) => ({ ...k, image: { terrain: 0.25 } }))
                  setMessage(null)
                } catch (err) {
                  setMessage((err as Error).message)
                }
              }}
            />
          </label>
          <VaultImageButton
            accept="image/png,image/jpeg,image/webp"
            onFile={async (file) => {
              try {
                await api.uploadImage(key, file)
                if (!map.image) change((k) => ({ ...k, image: { terrain: 0.25 } }))
                setMessage(null)
              } catch (err) {
                setMessage((err as Error).message)
              }
            }}
          />
          {here && (
            <button
              className="quiet"
              onClick={() =>
                api
                  .deleteImage(key)
                  .then(() =>
                    change((k) => {
                      const { image: _b, ...rest } = k
                      return rest as GameMap
                    }),
                  )
                  .catch((err: Error) => setMessage(err.message))
              }
            >
              Entfernen
            </button>
          )}
        </div>
      )}
      {map.image && (
        <label>
          Geländefarben darüber: {Math.round((map.image.terrain ?? 0.25) * 100)} %
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={map.image.terrain ?? 0.25}
            onChange={(e) => change((k) => ({ ...k, image: { terrain: Number(e.target.value) } }))}
          />
        </label>
      )}
      {map.image && !here && <p className="warn">Das Bild fehlt auf dem Server – bitte neu hochladen.</p>}
    </details>
  )
}
