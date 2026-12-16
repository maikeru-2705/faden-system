/** Guided character creation (02 §2, E-69 to E-72). */
import { useCommand } from '../../lib/gameContext.tsx'
import { GameIcon } from '../../components/GameIcon.tsx'
import { classIcon, WEAPON_TYPE_ICON } from '../../lib/gameIcons.ts'
import { useState } from 'react'
import { CREATION, BASE_CLASSES, MENTAL_LABEL, personalLine, WEAPON_TYPE_LABEL } from '@faden/content'
import { MENTAL_KEYS, STAT_KEYS, WEAPON_TYPES, type Stats, type WeaponType } from '@faden/rules'
import {
  aptitudesWithOrigin,
  skillsOf,
  emptyCreation,
  checkCreation,
  startWeaponOf,
  startValues,
  ARCHETYPES,
  type Archetype,
  type Creation as CreationT,
  type CharacterState,
} from '@faden/game'
import { content } from '../../lib/content.ts'
import { Icon } from '../../components/Icon.tsx'
import { expected, STAT_LABEL } from './sheetData.ts'

const STEPS = ['Herkunft', 'Klasse', 'Werte', 'Wachstum', 'Anlagen', 'Fähigkeit', 'Übersicht'] as const
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)

/** Personal abilities that do not already belong to a premade character. */
const personalChoice = () => {
  const assigned = new Set([...content.characters.values()].map((f) => f.personal))
  return [...content.abilities.values()].filter((f) => f.source === 'personal' && !f.level && !f.notSelectable && f.id !== 'eigene' && !assigned.has(f.id))
}

export function Creation({ draft, done }: { draft?: CharacterState; done: (id?: string, submitted?: boolean) => void }) {
  const command = useCommand()
  const [e, setE] = useState<CreationT>(() => (draft ? structuredClone(draft.creation) : emptyCreation(content)))
  const [step, setStep] = useState(0)
  const [message, setMessage] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const problemList = checkCreation(content, e)
  const set = (patch: Partial<CreationT>) => setE((x) => ({ ...x, ...patch }))
  const [picked, setPicked] = useState<string | null>(null)
  const applyArchetype = (a: Archetype) => {
    setPicked(a.id)
    setE((x) => ({ ...x, ...structuredClone(a.build), personal: x.personal ?? personalChoice()[0]?.id ?? null }))
  }
  const classId = content.classes.get(e.baseClass)!
  const start = startValues(e)

  const submit = async () => {
    setRunning(true)
    const f = await command({ type: 'submit_character', ...(draft ? { character: draft.id } : {}), creation: e })
    setRunning(false)
    if (f) setMessage(f)
    else done(draft?.id, true)
  }

  return (
    <div className="creation">
      <header className="creation-header">
        <h1>{draft ? `${draft.creation.name} überarbeiten` : 'Neue Figur'}</h1>
        {draft?.status === 'returned' && draft.comment && (
          <p className="comment">
            <strong>Anmerkung der Spielleitung:</strong> {draft.comment}
          </p>
        )}
        <ol className="steps" aria-label="Schritte">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button
                className={`step-button ${i < step ? 'done' : ''} ${i === step ? 'active' : ''}`}
                aria-current={i === step ? 'step' : undefined}
                onClick={() => setStep(i)}
              >
                <span className="step-nr">{i < step ? <Icon name="check" size={14} /> : i + 1}</span>
                <span className="step-name">{s}</span>
              </button>
            </li>
          ))}
        </ol>
      </header>

      <div className="creation-content">
        <section className="panel creation-step">
          {step === 0 && (
            <>
              {!draft && (
                <fieldset className="archetypes">
                  <legend>Schnellstart: eine Vorlage nehmen</legend>
                  <p className="hint">
                    Eine Vorlage füllt Klasse, Talente, Werte, Wachstum und Anlagen aus. Du gibst nur noch Namen, Herkunft und Hintergrund an. Alles lässt sich
                    danach in den Schritten ändern.
                  </p>
                  <div className="archetype-list">
                    {ARCHETYPES.map((a) => (
                      <button
                        key={a.id}
                        className={`archetype${picked === a.id ? ' active' : ''}`}
                        aria-pressed={picked === a.id}
                        onClick={() => applyArchetype(a)}
                      >
                        <GameIcon name={classIcon(content.classes.get(a.build.baseClass)!)} size={22} />
                        <strong>{a.name}</strong>
                        <span className="muted small">{a.description}</span>
                      </button>
                    ))}
                  </div>
                  {picked && (
                    <button className="quiet" onClick={() => setStep(6)} disabled={!e.name.trim()}>
                      Direkt zur Übersicht{e.name.trim() ? '' : ' (erst einen Namen eintragen)'}
                    </button>
                  )}
                </fieldset>
              )}
              <label>
                Name
                <input value={e.name} maxLength={60} onChange={(x) => set({ name: x.target.value })} autoFocus />
              </label>
              <fieldset>
                <legend>Herkunft</legend>
                {[...content.origins.values()].map((h) => (
                  <label key={h.id} className="check">
                    <input type="radio" name="origin" checked={e.origin === h.id} onChange={() => set({ origin: h.id })} />
                    {h.name}{' '}
                    <span className="muted">
                      (+1 {MENTAL_LABEL[h.aptitude]}, Fertigkeit {content.skills.get(h.skill)?.name})
                    </span>
                  </label>
                ))}
                {content.packs.includes('faden') && <p className="hint">Kampagnenregel: In der Gruppe soll mindestens eine Figur von jeder Seite sein.</p>}
              </fieldset>
              <fieldset>
                <legend>Hintergrund</legend>
                {[...content.backgrounds.values()].map((h) => (
                  <label key={h.id} className="check">
                    <input type="radio" name="background" checked={e.background === h.id} onChange={() => set({ background: h.id })} />
                    <span>
                      <strong>{h.name}</strong> – {h.description} <span className="muted">({h.skills.map((f) => content.skills.get(f)?.name).join(', ')})</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <label>
                Wer ist die Figur? (Aussehen, Geschichte, Ziele)
                <textarea rows={4} value={e.description} maxLength={2000} onChange={(x) => set({ description: x.target.value })} />
              </label>
            </>
          )}

          {step === 1 && (
            <>
              <fieldset>
                <legend>Grundklasse</legend>
                {BASE_CLASSES.map((id) => {
                  const k = content.classes.get(id)!
                  return (
                    <label key={id} className="check">
                      <input type="radio" name="base-class" checked={e.baseClass === id} onChange={() => set({ baseClass: id })} />
                      <span>
                        <GameIcon name={classIcon(k)} size={22} /> <strong>{k.name}</strong> – {k.description}{' '}
                        <span className="muted">({[...k.weapons.main, ...k.weapons.beside].map((a) => WEAPON_TYPE_LABEL[a]).join(', ')})</span>
                      </span>
                    </label>
                  )
                })}
              </fieldset>
              <fieldset>
                <legend>Talente: zwei Waffenarten ({e.talents.length}/2)</legend>
                <p className="hint">
                  Mit Talent sammelt eine Waffenart schneller Rang-EP (+2 je Schlagabtausch). Mindestens ein Talent muss zur Grundklasse passen; daraus ergibt
                  sich die Startwaffe.
                </p>
                <div className="raster-2">
                  {WEAPON_TYPES.map((kind) => (
                    <label key={kind} className="check">
                      <input
                        type="checkbox"
                        checked={e.talents.includes(kind)}
                        disabled={!e.talents.includes(kind) && e.talents.length >= 2}
                        onChange={(x) => set({ talents: x.target.checked ? [...e.talents, kind] : e.talents.filter((t) => t !== kind) })}
                      />
                      <GameIcon name={WEAPON_TYPE_ICON[kind]} size={18} /> {WEAPON_TYPE_LABEL[kind]}
                    </label>
                  ))}
                </div>
                <p>
                  Startwaffe: <strong>{content.weapons.get(startWeaponOf(classId, e) ?? '')?.name ?? '– (kein passendes Talent)'}</strong>
                </p>
              </fieldset>
            </>
          )}

          {step === 2 && (
            <>
              <p>
                Grundlinie HP {CREATION.baseline.hp}, alle anderen Werte {CREATION.baseline.other}. Verteile <strong>{CREATION.points} Punkte</strong>,
                höchstens {CREATION.maxPerStat} pro Wert. Ein Punkt in HP gibt +{CREATION.hpPointValue} HP.
              </p>
              <Rest value={CREATION.points - sum(e.points)} unit="Punkte" />
              <table className="stats-table">
                <thead>
                  <tr>
                    <th>Wert</th>
                    <th>Punkte</th>
                    <th>Stufe 1</th>
                  </tr>
                </thead>
                <tbody>
                  {STAT_KEYS.map((k) => (
                    <tr key={k}>
                      <th>{STAT_LABEL[k]}</th>
                      <td>
                        <NumberText
                          value={e.points[k]}
                          min={0}
                          max={CREATION.maxPerStat}
                          onChange={(fn) => setE((x) => ({ ...x, points: { ...x.points, [k]: fn(x.points[k]) } }))}
                          label={`Punkte ${STAT_LABEL[k]}`}
                        />
                      </td>
                      <td className="number">{start[k]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {step === 3 && (
            <>
              <p>
                Verteile <strong>{CREATION.growthSum} %</strong> Wachstum, je {CREATION.growthMin}–{CREATION.growthMax} %. Bei jedem Stufenaufstieg steigt ein
                Wert mit dieser Wahrscheinlichkeit um 1 (plus der Wachstumsbonus der jeweiligen Klasse).
              </p>
              <Rest value={CREATION.growthSum - sum(e.growthRates)} unit="%" />
              <GrowthTable e={e} setE={setE} />
            </>
          )}

          {step === 4 && (
            <>
              <p>
                Anlagen bestimmen die mentalen Werte (Proben außerhalb des Kampfs). Verteile <strong>{CREATION.aptitudeSum} Punkte</strong>, je{' '}
                {CREATION.aptitudeMin}–{CREATION.aptitudeMax}. Die Herkunft gibt danach +1.
              </p>
              <Rest value={CREATION.aptitudeSum - sum(e.aptitudes)} unit="Punkte" />
              <table className="stats-table">
                <tbody>
                  {MENTAL_KEYS.map((k) => (
                    <tr key={k}>
                      <th>{MENTAL_LABEL[k]}</th>
                      <td>
                        <NumberText
                          value={e.aptitudes[k]}
                          min={CREATION.aptitudeMin}
                          max={CREATION.aptitudeMax}
                          onChange={(fn) => setE((x) => ({ ...x, aptitudes: { ...x.aptitudes, [k]: fn(x.aptitudes[k]) } }))}
                          label={MENTAL_LABEL[k]}
                        />
                      </td>
                      <td className="number">mit Herkunft {aptitudesWithOrigin(content, e)[k]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {step === 5 && (
            <fieldset>
              <legend>Persönliche Fähigkeit</legend>
              <p className="hint">
                Eine, fest – sie prägt die Figur und gilt immer. Ab Stufe 20 und 35 lernt die Figur dazu je eine Stufenfähigkeit, die man ausrüstet. Oder selbst
                beschreiben; die Spielleitung macht bei der Freigabe eine Regel daraus.
              </p>
              {personalChoice().map((f) => (
                <label key={f.id} className="check">
                  <input type="radio" name="personal" checked={e.personal === f.id} onChange={() => set({ personal: f.id })} />
                  <span>
                    <strong>{f.name}</strong> – {f.description}
                    {personalLine(content, f.id)
                      .slice(1)
                      .map((l) => (
                        <span key={l.id} className="hint small line-preview">
                          Stufe {l.startAt}: <strong>{content.abilities.get(l.id)!.name}</strong> – {content.abilities.get(l.id)!.description}
                        </span>
                      ))}
                  </span>
                </label>
              ))}
              <label className="check">
                <input type="radio" name="personal" checked={e.personal === null} onChange={() => set({ personal: null })} />
                <strong>Eigene Fähigkeit</strong>
              </label>
              {e.personal === null && (
                <textarea
                  rows={3}
                  placeholder="Was kann die Figur, was sonst niemand kann?"
                  value={e.personalText ?? ''}
                  maxLength={500}
                  onChange={(x) => set({ personalText: x.target.value })}
                />
              )}
            </fieldset>
          )}

          {step === 6 && (
            <>
              <Overview e={e} />
              {problemList.length > 0 ? (
                <div className="warn" role="status">
                  Noch offen:
                  <ul className="rules">
                    {problemList.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="hint">Alles passt. Nach dem Einreichen prüft die Spielleitung die Figur und gibt sie frei.</p>
              )}
              {message && <p className="warn">{message}</p>}
              <div className="button-row">
                <button className="primary" disabled={problemList.length > 0 || running} onClick={submit}>
                  {draft ? 'Erneut einreichen' : 'Einreichen'}
                </button>
                <button className="quiet" onClick={() => done(draft?.id)}>
                  Abbrechen
                </button>
              </div>
            </>
          )}

          {step < 6 && (
            <div className="button-row">
              {step > 0 && <button onClick={() => setStep(step - 1)}>Zurück</button>}
              <button className="primary" onClick={() => setStep(step + 1)}>
                Weiter
              </button>
              <button className="quiet" onClick={() => done(draft?.id)}>
                Abbrechen
              </button>
            </div>
          )}
        </section>

        <aside className="panel creation-preview" aria-label="Vorschau">
          <h2>Vorschau</h2>
          <p>
            <strong>{e.name || 'Ohne Namen'}</strong>
            <br />
            {classId.name} · {content.backgrounds.get(e.background)?.name} · {content.origins.get(e.origin)?.name}
          </p>
          <ExpectedTable e={e} />
          <p className="hint">
            Fertigkeiten:{' '}
            {skillsOf(content, e)
              .map((id) => content.skills.get(id)?.name ?? id)
              .join(', ')}
          </p>
          <p className="hint">{problemList.length === 0 ? '✓ bereit zum Einreichen' : `${problemList.length} Punkt(e) offen`}</p>
        </aside>
      </div>
    </div>
  )
}

function Rest({ value, unit }: { value: number; unit: string }) {
  return (
    <p className={value === 0 ? 'rest ok' : 'rest'} role="status">
      {value === 0 ? 'Alles verteilt.' : value > 0 ? `Noch ${value} ${unit} zu verteilen.` : `${-value} ${unit} zu viel.`}
    </p>
  )
}

/** Number field with −/+. `onChange` gets a function "old value → new value" so fast clicks are not lost. */
export function NumberText({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
}: {
  value: number
  min: number
  max: number
  step?: number
  onChange: (f: (old: number) => number) => void
  label: string
}) {
  const limit = (v: number) => Math.max(min, Math.min(max, v))
  return (
    <span className="number-input">
      <button type="button" aria-label={`${label} verringern`} disabled={value - step < min} onClick={() => onChange((old) => limit(old - step))}>
        −
      </button>
      <input
        type="number"
        aria-label={label}
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const v = limit(Number(e.target.value) || 0)
          onChange(() => v)
        }}
      />
      <button type="button" aria-label={`${label} erhöhen`} disabled={value + step > max} onClick={() => onChange((old) => limit(old + step))}>
        +
      </button>
    </span>
  )
}

function GrowthTable({ e, setE }: { e: CreationT; setE: (f: (x: CreationT) => CreationT) => void }) {
  const k = content.classes.get(e.baseClass)!
  return (
    <table className="stats-table">
      <thead>
        <tr>
          <th>Wert</th>
          <th>Persönlich</th>
          <th>{k.name}</th>
        </tr>
      </thead>
      <tbody>
        {STAT_KEYS.map((s) => (
          <tr key={s}>
            <th>{STAT_LABEL[s]}</th>
            <td>
              <NumberText
                value={e.growthRates[s]}
                min={CREATION.growthMin}
                max={CREATION.growthMax}
                step={5}
                onChange={(fn) => setE((x) => ({ ...x, growthRates: { ...x.growthRates, [s]: fn(x.growthRates[s]) } }))}
                label={`Wachstum ${STAT_LABEL[s]}`}
              />
            </td>
            <td className="number">
              {(k.growthRates[s] ?? 0) >= 0 ? '+' : ''}
              {k.growthRates[s] ?? 0} %
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function ExpectedTable({ e }: { e: CreationT }) {
  const start = startValues(e)
  const k = content.classes.get(e.baseClass)!
  const w = {} as Stats
  for (const s of STAT_KEYS) w[s] = e.growthRates[s] + (k.growthRates[s] ?? 0)
  const levels = [1, 20, 35, 45]
  return (
    <table className="stats-table small">
      <caption>Erwartete persönliche Werte (grob, ohne Klassenwechsel)</caption>
      <thead>
        <tr>
          <th>Stufe</th>
          {levels.map((s) => (
            <th key={s}>{s}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {STAT_KEYS.map((s) => (
          <tr key={s}>
            <th>{STAT_LABEL[s]}</th>
            {levels.map((st) => (
              <td key={st} className="number">
                {expected(start, w, st - 1)[s]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function Overview({ e }: { e: CreationT }) {
  const start = startValues(e)
  const aptitudes = aptitudesWithOrigin(content, e)
  const personal = e.personal ? content.abilities.get(e.personal) : null
  return (
    <dl className="overview">
      <dt>Name</dt>
      <dd>{e.name || '–'}</dd>
      <dt>Herkunft · Hintergrund</dt>
      <dd>
        {content.origins.get(e.origin)?.name} · {content.backgrounds.get(e.background)?.name}
      </dd>
      <dt>Grundklasse · Talente</dt>
      <dd>
        {content.classes.get(e.baseClass)?.name} · {e.talents.map((t: WeaponType) => WEAPON_TYPE_LABEL[t]).join(', ') || '–'} · Startwaffe{' '}
        {content.weapons.get(startWeaponOf(content.classes.get(e.baseClass)!, e) ?? '')?.name ?? '–'}
      </dd>
      <dt>Werte auf Stufe 1</dt>
      <dd>{STAT_KEYS.map((s) => `${STAT_LABEL[s]} ${start[s]}`).join(' · ')}</dd>
      <dt>Wachstum</dt>
      <dd>{STAT_KEYS.map((s) => `${STAT_LABEL[s]} ${e.growthRates[s]} %`).join(' · ')}</dd>
      <dt>Anlagen (mit Herkunft)</dt>
      <dd>{MENTAL_KEYS.map((k) => `${MENTAL_LABEL[k]} ${aptitudes[k]}`).join(' · ')}</dd>
      <dt>Persönliche Fähigkeit</dt>
      <dd>{personal ? `${personal.name} – ${personal.description}` : `Eigene: ${e.personalText || '–'}`}</dd>
      {e.description && (
        <>
          <dt>Beschreibung</dt>
          <dd>{e.description}</dd>
        </>
      )}
    </dl>
  )
}
