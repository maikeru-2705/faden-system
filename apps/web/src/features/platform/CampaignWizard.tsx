/** A new campaign in four steps: name and description → how to start → names → check and create. A copy keeps its names. */
import { useState } from 'react'
import { Select } from '../../components/Select.tsx'
import { GameIcon } from '../../components/GameIcon.tsx'
import type { GameIconName } from '../../lib/gameIconNames.ts'
import { BUILT_IN_PLUGINS, pluginTerms, resolveTerms, type Terms } from '@faden/content'
import { platform, type CampaignEntry, type CampaignPreset } from '../../lib/api.ts'

type Step = 'basics' | 'preset' | 'names' | 'check'
const STEPS: Array<[Step, string]> = [
  ['basics', 'Name'],
  ['preset', 'Vorlage'],
  ['names', 'Namen'],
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
  const [preset, setPreset] = useState<CampaignPreset>(starter ? { preset: 'starter' } : { preset: 'empty' })
  const [packs, setPacks] = useState<string[]>([])
  const [terms, setTerms] = useState<Terms>(() => resolveTerms())
  const [error, setError] = useState<string | null>(null)
  const isCopy = preset.preset === 'copy'
  const togglePack = (id: string, on: boolean) => {
    const next = on ? [...packs, id] : packs.filter((p) => p !== id)
    setPacks(next)
    // The pack's names replace the defaults (the GM changes them below)
    setTerms(resolveTerms(...pluginTerms(next)))
  }
  const word = (key: 'heir' | 'companion', part: 'one' | 'many', label: string) => (
    <label>
      {label}
      <input value={terms[key][part]} maxLength={40} onChange={(e) => setTerms({ ...terms, [key]: { ...terms[key], [part]: e.target.value } })} />
    </label>
  )
  const magic = (kind: 'white_magic' | 'black_magic', label: string) => (
    <label>
      {label}
      <input
        value={terms.weaponTypes[kind]}
        maxLength={40}
        onChange={(e) => setTerms({ ...terms, weaponTypes: { ...terms.weaponTypes, [kind]: e.target.value } })}
      />
    </label>
  )
  const [running, setRunning] = useState(false)
  const nameOk = name.trim().length >= 2

  const presetText = (p: CampaignPreset) =>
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
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoFocus placeholder="z. B. Die Schatten von Asch" />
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
                icon="castle"
                title="Fantasy-Starter"
                text="Zwei Karten, eine Begegnung, acht Gegnertypen und zwei Begleiter – sofort spielbar, alles frei anpassbar."
              />
            )}
            <PresetCard
              selected={preset.preset === 'empty'}
              choose={() => setPreset({ preset: 'empty' })}
              icon="scroll-unfurled"
              title="Leer"
              text="Ohne Karten und Gegner. Du baust alles selbst in der Werkstatt."
            />
            {leading.length > 0 && (
              <PresetCard
                selected={preset.preset === 'copy'}
                choose={() => setPreset({ preset: 'copy', from: preset.preset === 'copy' ? preset.from : leading[0]!.id })}
                icon="book-cover"
                title="Kopie einer Kampagne"
                text="Übernimmt Inhalte, Bilder, Klänge und Krit-Animationen. Spielstand, Spieler und Musik bleiben zurück."
              >
                {preset.preset === 'copy' && (
                  <Select value={preset.from} onChange={(e) => setPreset({ preset: 'copy', from: e.target.value })} aria-label="Kampagne zum Kopieren">
                    {leading.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                )}
              </PresetCard>
            )}
          </div>
          <div className="wizard-actions">
            <button className="quiet" onClick={() => setStep('basics')}>
              Zurück
            </button>
            <button className="primary" onClick={() => setStep(isCopy ? 'check' : 'names')}>
              Weiter
            </button>
          </div>
        </div>
      )}

      {step === 'names' && (
        <div className="wizard-body">
          <p className="muted">Wie heißen die Dinge in deiner Welt? Alles lässt sich später in der Werkstatt unter „Kampagne“ ändern.</p>
          <fieldset className="wizard-fieldset">
            <legend>Plugins</legend>
            {[...BUILT_IN_PLUGINS.values()].map((p) => (
              <label key={p.id} className="check">
                <input type="checkbox" checked={packs.includes(p.id)} onChange={(e) => togglePack(p.id, e.target.checked)} />
                <span>
                  <strong>{p.name}</strong> <span className="muted">– {p.description}</span>
                </span>
              </label>
            ))}
            {packs.length === 0 && <p className="muted small">Ohne Plugin gelten die Grundregeln.</p>}
          </fieldset>
          <div className="wizard-names">
            <fieldset className="wizard-fieldset">
              <legend>Vorgefertigte Figuren für Spieler</legend>
              {word('heir', 'one', 'Einzahl')}
              {word('heir', 'many', 'Mehrzahl')}
            </fieldset>
            <fieldset className="wizard-fieldset">
              <legend>Mitkämpfende ohne Spieler</legend>
              {word('companion', 'one', 'Einzahl')}
              {word('companion', 'many', 'Mehrzahl')}
            </fieldset>
            <fieldset className="wizard-fieldset">
              <legend>Magie</legend>
              {magic('white_magic', 'Heilende, lichte Magie')}
              {magic('black_magic', 'Feuer und Zerstörung')}
            </fieldset>
          </div>
          <div className="wizard-actions">
            <button className="quiet" onClick={() => setStep('preset')}>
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
            {!isCopy && (
              <>
                <dt>Plugins</dt>
                <dd>{packs.length ? packs.map((p) => BUILT_IN_PLUGINS.get(p)?.name ?? p).join(', ') : 'Grundregeln'}</dd>
                <dt>Namen</dt>
                <dd>
                  {terms.heir.many}, {terms.companion.many}, {terms.weaponTypes.white_magic}, {terms.weaponTypes.black_magic}
                </dd>
              </>
            )}
          </dl>
          <p className="muted">Du leitest die neue Kampagne. Spieler lädst du danach im Spiel unter „Spieler“ ein.</p>
          {error && (
            <p className="warn" role="alert">
              {error}
            </p>
          )}
          <div className="wizard-actions">
            <button className="quiet" onClick={() => setStep(isCopy ? 'preset' : 'names')} disabled={running}>
              Zurück
            </button>
            <button
              className="primary"
              disabled={running}
              onClick={async () => {
                setRunning(true)
                setError(null)
                try {
                  const { id } = await platform.createCampaign({
                    name: name.trim(),
                    description: description.trim(),
                    ...preset,
                    ...(isCopy ? {} : { packs, terms }),
                  })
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
  icon: GameIconName
  title: string
  text: string
  children?: React.ReactNode
}) {
  return (
    <div className={`preset-card${selected ? ' selected' : ''}`}>
      <button role="radio" aria-checked={selected} className="preset-choose" onClick={choose}>
        <GameIcon name={icon} size={36} />
        <strong>{title}</strong>
        <span className="muted">{text}</span>
      </button>
      {children}
    </div>
  )
}
