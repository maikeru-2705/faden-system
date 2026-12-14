/** A new campaign in three steps: name and description → how to start → check and create. */
import { useState } from 'react'
import { platform, type CampaignEntry, type Preset } from '../../lib/api.ts'
import { Icon } from '../../components/Icon.tsx'

type Step = 'basics' | 'preset' | 'check'
const STEPS: Array<[Step, string]> = [
  ['basics', 'Name'],
  ['preset', 'Vorlage'],
  ['check', 'Anlegen'],
]

export function CampaignWizard({
  starter,
  leading,
  cancel,
  created,
}: {
  /** The server offers the fantasy starter. */
  starter: boolean
  /** Campaigns one leads (can be copied). */
  leading: CampaignEntry[]
  cancel: () => void
  created: (id: string) => void
}) {
  const [step, setStep] = useState<Step>('basics')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [preset, setPreset] = useState<Preset>(starter ? { preset: 'starter' } : { preset: 'empty' })
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const nameOk = name.trim().length >= 2

  const presetText = (p: Preset) =>
    p.preset === 'empty' ? 'Leer' : p.preset === 'starter' ? 'Fantasy-Starter' : `Kopie von „${leading.find((c) => c.id === p.from)?.name ?? '?'}“`

  return (
    <section className="wizard card-box" aria-label="Neue Kampagne">
      <header className="wizard-head">
        <h2>Neue Kampagne</h2>
        <ol className="wizard-steps">
          {STEPS.map(([s, label], i) => (
            <li key={s} aria-current={s === step ? 'step' : undefined}>
              <span className="wizard-step-number">{i + 1}</span> {label}
            </li>
          ))}
        </ol>
      </header>

      {step === 'basics' && (
        <form
          className="wizard-body"
          onSubmit={(e) => {
            e.preventDefault()
            if (nameOk) setStep('preset')
          }}
        >
          <label>
            Name der Kampagne
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoFocus placeholder="z. B. Die Erben von Asch" />
          </label>
          <label>
            Beschreibung <span className="muted">(optional, sehen alle Mitspielenden)</span>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={3} />
          </label>
          <div className="wizard-actions">
            <button type="button" className="quiet" onClick={cancel}>
              Abbrechen
            </button>
            <button type="submit" className="primary" disabled={!nameOk}>
              Weiter
            </button>
          </div>
        </form>
      )}

      {step === 'preset' && (
        <div className="wizard-body">
          <div className="preset-grid" role="radiogroup" aria-label="Vorlage">
            {starter && (
              <PresetCard
                selected={preset.preset === 'starter'}
                choose={() => setPreset({ preset: 'starter' })}
                icon="map"
                title="Fantasy-Starter"
                text="Zwei Karten, eine Begegnung, acht Gegnertypen und zwei Begleiter – sofort spielbar, alles frei anpassbar."
              />
            )}
            <PresetCard
              selected={preset.preset === 'empty'}
              choose={() => setPreset({ preset: 'empty' })}
              icon="brush"
              title="Leer"
              text="Ohne Karten und Gegner. Du baust alles selbst in der Werkstatt."
            />
            {leading.length > 0 && (
              <PresetCard
                selected={preset.preset === 'copy'}
                choose={() => setPreset({ preset: 'copy', from: preset.preset === 'copy' ? preset.from : leading[0]!.id })}
                icon="book"
                title="Kopie einer Kampagne"
                text="Übernimmt Inhalte, Bilder, Klänge und Krit-Animationen. Spielstand, Spieler und Musik bleiben zurück."
              >
                {preset.preset === 'copy' && (
                  <select value={preset.from} onChange={(e) => setPreset({ preset: 'copy', from: e.target.value })} aria-label="Kampagne zum Kopieren">
                    {leading.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </PresetCard>
            )}
          </div>
          <div className="wizard-actions">
            <button className="quiet" onClick={() => setStep('basics')}>
              Zurück
            </button>
            <button className="primary" onClick={() => setStep('check')}>
              Weiter
            </button>
          </div>
        </div>
      )}

      {step === 'check' && (
        <div className="wizard-body">
          <dl className="wizard-summary">
            <dt>Name</dt>
            <dd>{name.trim()}</dd>
            {description.trim() && (
              <>
                <dt>Beschreibung</dt>
                <dd>{description.trim()}</dd>
              </>
            )}
            <dt>Vorlage</dt>
            <dd>{presetText(preset)}</dd>
          </dl>
          <p className="muted">Du leitest die neue Kampagne. Spieler lädst du danach im Spiel unter „Spieler“ ein.</p>
          {error && (
            <p className="warn" role="alert">
              {error}
            </p>
          )}
          <div className="wizard-actions">
            <button className="quiet" onClick={() => setStep('preset')} disabled={running}>
              Zurück
            </button>
            <button
              className="primary"
              disabled={running}
              onClick={async () => {
                setRunning(true)
                setError(null)
                try {
                  const { id } = await platform.createCampaign({ name: name.trim(), description: description.trim(), ...preset })
                  created(id)
                } catch (err) {
                  setError((err as Error).message)
                  setRunning(false)
                }
              }}
            >
              Kampagne anlegen
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

function PresetCard({
  selected,
  choose,
  icon,
  title,
  text,
  children,
}: {
  selected: boolean
  choose: () => void
  icon: 'map' | 'brush' | 'book'
  title: string
  text: string
  children?: React.ReactNode
}) {
  return (
    <div className={`preset-card${selected ? ' selected' : ''}`}>
      <button role="radio" aria-checked={selected} className="preset-choose" onClick={choose}>
        <Icon name={icon} size={22} />
        <strong>{title}</strong>
        <span className="muted">{text}</span>
      </button>
      {children}
    </div>
  )
}
