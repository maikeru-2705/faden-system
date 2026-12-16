/** Kampagne › Titelbild: the picture on the campaign's card in the overview. */
import { useState } from 'react'
import { CAMPAIGN_COVER_KEY } from '@faden/shared'
import { api, inCampaign } from '../../lib/api.ts'
import { useImages } from '../../lib/gameContext.tsx'
import { VaultImageButton } from '../vault/VaultPicker.tsx'

const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif'

export function CampaignCover() {
  const version = useImages()[CAMPAIGN_COVER_KEY]
  const [message, setMessage] = useState<string | null>(null)
  const upload = async (file: File) => {
    try {
      await api.uploadImage(CAMPAIGN_COVER_KEY, file)
      setMessage(null)
    } catch (err) {
      setMessage((err as Error).message)
    }
  }
  return (
    <section className="panel">
      <h2>Titelbild</h2>
      <p className="hint">Erscheint auf der Karte der Kampagne in der Übersicht. Ohne Bild gibt es einen Farbverlauf.</p>
      {message && <p className="warn">{message}</p>}
      <div className="campaign-cover-preview">
        {version ? (
          <img src={inCampaign(`/images/${CAMPAIGN_COVER_KEY}?v=${version}`)} alt="Titelbild der Kampagne" />
        ) : (
          <span className="muted">Kein Bild</span>
        )}
      </div>
      <div className="line-row">
        <label className="button-file">
          {version ? 'Bild ändern' : 'Bild wählen'}
          <input
            type="file"
            accept={ACCEPT}
            aria-label="Titelbild wählen"
            onChange={(ev) => {
              const file = ev.target.files?.[0]
              ev.target.value = ''
              if (file) void upload(file)
            }}
          />
        </label>
        <VaultImageButton accept={ACCEPT} onFile={upload} />
        {version && (
          <button className="quiet" onClick={() => api.deleteImage(CAMPAIGN_COVER_KEY).catch((err) => setMessage((err as Error).message))}>
            Entfernen
          </button>
        )}
      </div>
    </section>
  )
}
