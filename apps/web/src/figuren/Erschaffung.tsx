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
const APTITUDE_NAME: Record<(typeof MENTAL_KEYS)[number], string> = { wissen: 'Wissen', weisheit: 'Weisheit', wille: 'Wille', wunsch: 'Wunsch' }
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)

/** Persönliche Fähigkeiten, die nicht schon einer vorgefertigten Figur gehören. */
const personalChoice = () => {
  const assigned = new Set([...content.figuren.values()].map((f) => f.persoenlich))
  return [...content.faehigkeiten.values()].filter(
    (f) => f.quelle === 'persoenlich' && !f.stufe && !f.nichtWaehlbar && f.id !== 'eigene' && !assigned.has(f.id),
  )
}

export function Creation({
  entwurf: draft,
  befehl: command,
  fertig: done,
}: {
  entwurf?: CharacterState
  befehl: (b: Command) => Promise<string | null>
  fertig: (id?: string, submitted?: boolean) => void
}) {
  const [e, setE] = useState<CreationT>(() => (draft ? structuredClone(draft.erschaffung) : emptyCreation()))
  const [step, setStep] = useState(0)
  const [message, setMessage] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const problemList = checkCreation(content, e)
  const set = (patch: Partial<CreationT>) => setE((x) => ({ ...x, ...patch }))
  const classId = content.klassen.get(e.grundklasse)!
  const start = startValues(e)

  const submit = async () => {
    setRunning(true)
    const f = await command({ typ: 'figur_einreichen', ...(draft ? { figur: draft.id } : {}), erschaffung: e })
    setRunning(false)
    if (f) setMessage(f)
    else done(draft?.id, true)
  }

  return (
    <div className="erschaffung">
      <header className="erschaffung-kopf">
        <h1>{draft ? `${draft.erschaffung.name} überarbeiten` : 'Neue Figur'}</h1>
        {draft?.status === 'zurueck' && draft.kommentar && (
          <p className="kommentar">
            <strong>Anmerkung der SL:</strong> {draft.kommentar}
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
                <span className="schritt-nr">{i < step ? <Symbol name="haken" groesse={14} /> : i + 1}</span>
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
                    <input type="radio" name="herkunft" checked={e.herkunft === h.id} onChange={() => set({ herkunft: h.id })} />
                    {h.name}{' '}
                    <span className="hinweis">
                      (+1 {APTITUDE_NAME[h.anlage]}, Fertigkeit {SKILLS.find((f) => f.id === h.fertigkeit)?.name})
                    </span>
                  </label>
                ))}
                <p className="hinweis">Kampagnenregel: In der Gruppe soll mindestens eine Figur von jeder Seite sein.</p>
              </fieldset>
              <fieldset>
                <legend>Hintergrund</legend>
                {BACKGROUNDS.map((h) => (
                  <label key={h.id} className="check">
                    <input type="radio" name="hintergrund" checked={e.hintergrund === h.id} onChange={() => set({ hintergrund: h.id })} />
                    <span>
                      <strong>{h.name}</strong> – {h.beschreibung}{' '}
                      <span className="hinweis">({h.fertigkeiten.map((f) => SKILLS.find((x) => x.id === f)?.name).join(', ')})</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <label>
                Wer ist die Figur? (Aussehen, Geschichte, Ziele)
                <textarea rows={4} value={e.beschreibung} maxLength={2000} onChange={(x) => set({ beschreibung: x.target.value })} />
              </label>
            </>
          )}

          {step === 1 && (
            <>
              <fieldset>
                <legend>Grundklasse</legend>
                {BASE_CLASSES.map((id) => {
                  const k = content.klassen.get(id)!
                  return (
                    <label key={id} className="check">
                      <input type="radio" name="grundklasse" checked={e.grundklasse === id} onChange={() => set({ grundklasse: id })} />
                      <span>
                        <strong>{k.name}</strong> – {k.beschreibung}{' '}
                        <span className="hinweis">({[...k.waffen.haupt, ...k.waffen.neben].map((a) => WEAPON_TYPE_NAME[a]).join(', ')})</span>
                      </span>
                    </label>
                  )
                })}
              </fieldset>
              <fieldset>
                <legend>Talente: zwei Waffenarten ({e.talente.length}/2)</legend>
                <p className="hinweis">
                  Mit Talent sammelt eine Waffenart schneller Rang-EP (+2 je Schlagabtausch). Mindestens ein Talent muss zur Grundklasse passen; daraus ergibt
                  sich die Startwaffe.
                </p>
                <div className="raster-2">
                  {WEAPON_TYPES.map((kind) => (
                    <label key={kind} className="check">
                      <input
                        type="checkbox"
                        checked={e.talente.includes(kind)}
                        disabled={!e.talente.includes(kind) && e.talente.length >= 2}
                        onChange={(x) => set({ talente: x.target.checked ? [...e.talente, kind] : e.talente.filter((t) => t !== kind) })}
                      />
                      {WEAPON_TYPE_NAME[kind]}
                    </label>
                  ))}
                </div>
                <p>
                  Startwaffe: <strong>{content.waffen.get(startWeaponOf(classId, e) ?? '')?.name ?? '– (kein passendes Talent)'}</strong>
                </p>
              </fieldset>
            </>
          )}

          {step === 2 && (
            <>
              <p>
                Grundlinie HP {CREATION.grundlinie.hp}, alle anderen Werte {CREATION.grundlinie.sonst}. Verteile <strong>{CREATION.punkte} Punkte</strong>,
                höchstens {CREATION.maxProWert} pro Wert. Ein Punkt in HP gibt +{CREATION.hpPunktWert} HP.
              </p>
              <Rest wert={CREATION.punkte - sum(e.punkte)} einheit="Punkte" />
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
                          wert={e.punkte[k]}
                          min={0}
                          max={CREATION.maxProWert}
                          onChange={(fn) => setE((x) => ({ ...x, punkte: { ...x.punkte, [k]: fn(x.punkte[k]) } }))}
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
                Verteile <strong>{CREATION.wachstumSumme} %</strong> Wachstum, je {CREATION.wachstumMin}–{CREATION.wachstumMax} %. Bei jedem Stufenaufstieg
                steigt ein Wert mit dieser Wahrscheinlichkeit um 1 (plus der Wachstumsbonus der jeweiligen Klasse).
              </p>
              <Rest wert={CREATION.wachstumSumme - sum(e.wachstum)} einheit="%" />
              <GrowthTable e={e} setE={setE} />
            </>
          )}

          {step === 4 && (
            <>
              <p>
                Anlagen bestimmen die mentalen Werte (Proben außerhalb des Kampfs). Verteile <strong>{CREATION.anlagenSumme} Punkte</strong>, je{' '}
                {CREATION.anlageMin}–{CREATION.anlageMax}. Die Herkunft gibt danach +1.
              </p>
              <Rest wert={CREATION.anlagenSumme - sum(e.anlagen)} einheit="Punkte" />
              <table className="werte-tabelle">
                <tbody>
                  {MENTAL_KEYS.map((k) => (
                    <tr key={k}>
                      <th>{APTITUDE_NAME[k]}</th>
                      <td>
                        <NumberText
                          wert={e.anlagen[k]}
                          min={CREATION.anlageMin}
                          max={CREATION.anlageMax}
                          onChange={(fn) => setE((x) => ({ ...x, anlagen: { ...x.anlagen, [k]: fn(x.anlagen[k]) } }))}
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
                  <input type="radio" name="persoenlich" checked={e.persoenlich === f.id} onChange={() => set({ persoenlich: f.id })} />
                  <span>
                    <strong>{f.name}</strong> – {f.beschreibung}
                    {personalLine(content, f.id)
                      .slice(1)
                      .map((l) => (
                        <span key={l.id} className="hinweis klein linie-vorschau">
                          Stufe {l.ab}: <strong>{content.faehigkeiten.get(l.id)!.name}</strong> – {content.faehigkeiten.get(l.id)!.beschreibung}
                        </span>
                      ))}
                  </span>
                </label>
              ))}
              <label className="check">
                <input type="radio" name="persoenlich" checked={e.persoenlich === null} onChange={() => set({ persoenlich: null })} />
                <strong>Eigene Fähigkeit</strong>
              </label>
              {e.persoenlich === null && (
                <textarea
                  rows={3}
                  placeholder="Was kann die Figur, was sonst niemand kann?"
                  value={e.persoenlichText ?? ''}
                  maxLength={500}
                  onChange={(x) => set({ persoenlichText: x.target.value })}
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
            {classId.name} · {BACKGROUNDS.find((h) => h.id === e.hintergrund)?.name} · {ORIGINS.find((h) => h.id === e.herkunft)?.name}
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

function Rest({ wert: value, einheit: unit }: { wert: number; einheit: string }) {
  return (
    <p className={value === 0 ? 'rest ok' : 'rest'} role="status">
      {value === 0 ? 'Alles verteilt.' : value > 0 ? `Noch ${value} ${unit} zu verteilen.` : `${-value} ${unit} zu viel.`}
    </p>
  )
}

/** Zahlenfeld mit −/+. `onChange` bekommt eine Funktion „alter Wert → neuer Wert“, damit schnelle Klicks nicht verloren gehen. */
export function NumberText({
  wert: value,
  min,
  max,
  schritt: step = 1,
  onChange,
  label,
}: {
  wert: number
  min: number
  max: number
  schritt?: number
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
  const k = content.klassen.get(e.grundklasse)!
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
                wert={e.wachstum[s]}
                min={CREATION.wachstumMin}
                max={CREATION.wachstumMax}
                schritt={5}
                onChange={(fn) => setE((x) => ({ ...x, wachstum: { ...x.wachstum, [s]: fn(x.wachstum[s]) } }))}
                label={`Wachstum ${STAT_LABEL[s]}`}
              />
            </td>
            <td className="zahl">
              {(k.wachstum[s] ?? 0) >= 0 ? '+' : ''}
              {k.wachstum[s] ?? 0} %
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function ExpectedTable({ e }: { e: CreationT }) {
  const start = startValues(e)
  const k = content.klassen.get(e.grundklasse)!
  const w = {} as Stats
  for (const s of STAT_KEYS) w[s] = e.wachstum[s] + (k.wachstum[s] ?? 0)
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
  const personal = e.persoenlich ? content.faehigkeiten.get(e.persoenlich) : null
  return (
    <dl className="uebersicht">
      <dt>Name</dt>
      <dd>{e.name || '–'}</dd>
      <dt>Herkunft · Hintergrund</dt>
      <dd>
        {ORIGINS.find((h) => h.id === e.herkunft)?.name} · {BACKGROUNDS.find((h) => h.id === e.hintergrund)?.name}
      </dd>
      <dt>Grundklasse · Talente</dt>
      <dd>
        {content.klassen.get(e.grundklasse)?.name} · {e.talente.map((t: WeaponType) => WEAPON_TYPE_NAME[t]).join(', ') || '–'} · Startwaffe{' '}
        {content.waffen.get(startWeaponOf(content.klassen.get(e.grundklasse)!, e) ?? '')?.name ?? '–'}
      </dd>
      <dt>Werte auf Stufe 1</dt>
      <dd>{STAT_KEYS.map((s) => `${STAT_LABEL[s]} ${start[s]}`).join(' · ')}</dd>
      <dt>Wachstum</dt>
      <dd>{STAT_KEYS.map((s) => `${STAT_LABEL[s]} ${e.wachstum[s]} %`).join(' · ')}</dd>
      <dt>Anlagen (mit Herkunft)</dt>
      <dd>{MENTAL_KEYS.map((k) => `${APTITUDE_NAME[k]} ${aptitudes[k]}`).join(' · ')}</dd>
      <dt>Persönliche Fähigkeit</dt>
      <dd>{personal ? `${personal.name} – ${personal.beschreibung}` : `Eigene: ${e.persoenlichText || '–'}`}</dd>
      {e.beschreibung && (
        <>
          <dt>Beschreibung</dt>
          <dd>{e.beschreibung}</dd>
        </>
      )}
    </dl>
  )
}
