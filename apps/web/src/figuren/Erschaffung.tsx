/** Geführte Figurenerschaffung (02 §2, E-69 bis E-72). */
import { useState } from 'react'
import { CREATION, SKILLS, BASE_CLASSES, ORIGINS, BACKGROUNDS, personalLine } from '@faden/content'
import { MENTAL_KEYS, STAT_KEYS, WEAPON_TYPES, type Stats, type WeaponType } from '@faden/rules'
import {
  aptitudesWithOrigin,
  skillsOf,
  emptyCreation,
  checkCreation,
  startWeaponOf,
  startValues,
  type Command,
  type Creation as CreationT,
  type CharacterState,
} from '@faden/game'
import { content } from '../inhalt.ts'
import { Symbol } from '../Symbol.tsx'
import { expected, WEAPON_TYPE_NAME, STAT_LABEL } from './bogen.ts'

const STEPS = ['Herkunft', 'Klasse', 'Werte', 'Wachstum', 'Anlagen', 'Fähigkeit', 'Übersicht'] as const
const APTITUDE_NAME: Record<(typeof MENTAL_KEYS)[number], string> = { knowledge: 'Wissen', wisdom: 'Weisheit', will: 'Wille', wish: 'Wunsch' }
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)

/** Persönliche Fähigkeiten, die nicht schon einer vorgefertigten Figur gehören. */
const personalChoice = () => {
  const assigned = new Set([...content.characters.values()].map((f) => f.personal))
  return [...content.abilities.values()].filter((f) => f.source === 'personal' && !f.level && !f.notSelectable && f.id !== 'eigene' && !assigned.has(f.id))
}

export function Creation({
  draft: draft,
  command: command,
  done: done,
}: {
  draft?: CharacterState
  command: (b: Command) => Promise<string | null>
  done: (id?: string, submitted?: boolean) => void
}) {
  const [e, setE] = useState<CreationT>(() => (draft ? structuredClone(draft.creation) : emptyCreation()))
  const [step, setStep] = useState(0)
  const [message, setMessage] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const problemList = checkCreation(content, e)
  const set = (patch: Partial<CreationT>) => setE((x) => ({ ...x, ...patch }))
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
    <div className="erschaffung">
      <header className="erschaffung-kopf">
        <h1>{draft ? `${draft.creation.name} überarbeiten` : 'Neue Figur'}</h1>
        {draft?.status === 'returned' && draft.comment && (
          <p className="kommentar">
            <strong>Anmerkung der SL:</strong> {draft.comment}
          </p>
        )}
        <ol className="schritte" aria-label="Schritte">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button
                className={`schritt-knopf ${i < step ? 'erledigt' : ''} ${i === step ? 'aktiv' : ''}`}
                aria-current={i === step ? 'step' : undefined}
                onClick={() => setStep(i)}
              >
                <span className="schritt-nr">{i < step ? <Symbol name="check" size={14} /> : i + 1}</span>
                <span className="schritt-name">{s}</span>
              </button>
            </li>
          ))}
        </ol>
      </header>

      <div className="erschaffung-inhalt">
        <section className="panel erschaffung-schritt">
          {step === 0 && (
            <>
              <label>
                Name
                <input value={e.name} maxLength={60} onChange={(x) => set({ name: x.target.value })} autoFocus />
              </label>
              <fieldset>
                <legend>Herkunft</legend>
                {ORIGINS.map((h) => (
                  <label key={h.id} className="check">
                    <input type="radio" name="herkunft" checked={e.origin === h.id} onChange={() => set({ origin: h.id })} />
                    {h.name}{' '}
                    <span className="hinweis">
                      (+1 {APTITUDE_NAME[h.aptitude]}, Fertigkeit {SKILLS.find((f) => f.id === h.skill)?.name})
                    </span>
                  </label>
                ))}
                <p className="hinweis">Kampagnenregel: In der Gruppe soll mindestens eine Figur von jeder Seite sein.</p>
              </fieldset>
              <fieldset>
                <legend>Hintergrund</legend>
                {BACKGROUNDS.map((h) => (
                  <label key={h.id} className="check">
                    <input type="radio" name="hintergrund" checked={e.background === h.id} onChange={() => set({ background: h.id })} />
                    <span>
                      <strong>{h.name}</strong> – {h.description}{' '}
                      <span className="hinweis">({h.skills.map((f) => SKILLS.find((x) => x.id === f)?.name).join(', ')})</span>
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
                      <input type="radio" name="grundklasse" checked={e.baseClass === id} onChange={() => set({ baseClass: id })} />
                      <span>
                        <strong>{k.name}</strong> – {k.description}{' '}
                        <span className="hinweis">({[...k.weapons.main, ...k.weapons.beside].map((a) => WEAPON_TYPE_NAME[a]).join(', ')})</span>
                      </span>
                    </label>
                  )
                })}
              </fieldset>
              <fieldset>
                <legend>Talente: zwei Waffenarten ({e.talents.length}/2)</legend>
                <p className="hinweis">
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
                      {WEAPON_TYPE_NAME[kind]}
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
              <table className="werte-tabelle">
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
                      <td className="zahl">{start[k]}</td>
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
              <table className="werte-tabelle">
                <tbody>
                  {MENTAL_KEYS.map((k) => (
                    <tr key={k}>
                      <th>{APTITUDE_NAME[k]}</th>
                      <td>
                        <NumberText
                          value={e.aptitudes[k]}
                          min={CREATION.aptitudeMin}
                          max={CREATION.aptitudeMax}
                          onChange={(fn) => setE((x) => ({ ...x, aptitudes: { ...x.aptitudes, [k]: fn(x.aptitudes[k]) } }))}
                          label={APTITUDE_NAME[k]}
                        />
                      </td>
                      <td className="zahl">mit Herkunft {aptitudesWithOrigin(e)[k]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {step === 5 && (
            <fieldset>
              <legend>Persönliche Fähigkeit</legend>
              <p className="hinweis">
                Eine, fest – sie prägt die Figur und gilt immer. Ab Stufe 20 und 35 lernt die Figur dazu je eine Stufenfähigkeit, die man ausrüstet. Oder selbst
                beschreiben; die SL macht bei der Freigabe eine Regel daraus.
              </p>
              {personalChoice().map((f) => (
                <label key={f.id} className="check">
                  <input type="radio" name="persoenlich" checked={e.personal === f.id} onChange={() => set({ personal: f.id })} />
                  <span>
                    <strong>{f.name}</strong> – {f.description}
                    {personalLine(content, f.id)
                      .slice(1)
                      .map((l) => (
                        <span key={l.id} className="hinweis klein linie-vorschau">
                          Stufe {l.startAt}: <strong>{content.abilities.get(l.id)!.name}</strong> – {content.abilities.get(l.id)!.description}
                        </span>
                      ))}
                  </span>
                </label>
              ))}
              <label className="check">
                <input type="radio" name="persoenlich" checked={e.personal === null} onChange={() => set({ personal: null })} />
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
                  <ul className="regeln">
                    {problemList.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="hinweis">Alles passt. Nach dem Einreichen prüft die SL die Figur und gibt sie frei.</p>
              )}
              {message && <p className="warn">{message}</p>}
              <div className="knopf-reihe">
                <button className="primaer" disabled={problemList.length > 0 || running} onClick={submit}>
                  {draft ? 'Erneut einreichen' : 'Einreichen'}
                </button>
                <button className="leise" onClick={() => done(draft?.id)}>
                  Abbrechen
                </button>
              </div>
            </>
          )}

          {step < 6 && (
            <div className="knopf-reihe">
              {step > 0 && <button onClick={() => setStep(step - 1)}>Zurück</button>}
              <button className="primaer" onClick={() => setStep(step + 1)}>
                Weiter
              </button>
              <button className="leise" onClick={() => done(draft?.id)}>
                Abbrechen
              </button>
            </div>
          )}
        </section>

        <aside className="panel erschaffung-vorschau" aria-label="Vorschau">
          <h2>Vorschau</h2>
          <p>
            <strong>{e.name || 'Ohne Namen'}</strong>
            <br />
            {classId.name} · {BACKGROUNDS.find((h) => h.id === e.background)?.name} · {ORIGINS.find((h) => h.id === e.origin)?.name}
          </p>
          <ExpectedTable e={e} />
          <p className="hinweis">
            Fertigkeiten:{' '}
            {skillsOf(e)
              .map((id) => SKILLS.find((f) => f.id === id)?.name)
              .join(', ')}
          </p>
          <p className="hinweis">{problemList.length === 0 ? '✓ bereit zum Einreichen' : `${problemList.length} Punkt(e) offen`}</p>
        </aside>
      </div>
    </div>
  )
}

function Rest({ value: value, unit: unit }: { value: number; unit: string }) {
  return (
    <p className={value === 0 ? 'rest ok' : 'rest'} role="status">
      {value === 0 ? 'Alles verteilt.' : value > 0 ? `Noch ${value} ${unit} zu verteilen.` : `${-value} ${unit} zu viel.`}
    </p>
  )
}

/** Zahlenfeld mit −/+. `onChange` bekommt eine Funktion „alter Wert → neuer Wert“, damit schnelle Klicks nicht verloren gehen. */
export function NumberText({
  value: value,
  min,
  max,
  step: step = 1,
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
    <span className="zahl-eingabe">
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
    <table className="werte-tabelle">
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
            <td className="zahl">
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
    <table className="werte-tabelle klein">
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
              <td key={st} className="zahl">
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
  const aptitudes = aptitudesWithOrigin(e)
  const personal = e.personal ? content.abilities.get(e.personal) : null
  return (
    <dl className="uebersicht">
      <dt>Name</dt>
      <dd>{e.name || '–'}</dd>
      <dt>Herkunft · Hintergrund</dt>
      <dd>
        {ORIGINS.find((h) => h.id === e.origin)?.name} · {BACKGROUNDS.find((h) => h.id === e.background)?.name}
      </dd>
      <dt>Grundklasse · Talente</dt>
      <dd>
        {content.classes.get(e.baseClass)?.name} · {e.talents.map((t: WeaponType) => WEAPON_TYPE_NAME[t]).join(', ') || '–'} · Startwaffe{' '}
        {content.weapons.get(startWeaponOf(content.classes.get(e.baseClass)!, e) ?? '')?.name ?? '–'}
      </dd>
      <dt>Werte auf Stufe 1</dt>
      <dd>{STAT_KEYS.map((s) => `${STAT_LABEL[s]} ${start[s]}`).join(' · ')}</dd>
      <dt>Wachstum</dt>
      <dd>{STAT_KEYS.map((s) => `${STAT_LABEL[s]} ${e.growthRates[s]} %`).join(' · ')}</dd>
      <dt>Anlagen (mit Herkunft)</dt>
      <dd>{MENTAL_KEYS.map((k) => `${APTITUDE_NAME[k]} ${aptitudes[k]}`).join(' · ')}</dd>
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
