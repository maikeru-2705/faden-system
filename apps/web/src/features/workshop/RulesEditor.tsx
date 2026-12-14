/**
 * Workshop: the campaign's rule packs and its own names (step 3 of the platform roadmap). Names start with the
 * core's, a rule pack brings its own (Faden: Wunschmagie, Erbe …), the GM can change every one of them.
 */
import { useState } from 'react'
import { DEFAULT_TERMS, RULE_PACKS, coreData, packTerms, resolveTerms, type Terms } from '@faden/content'
import { MENTAL_KEYS, WEAPON_TYPES, expToNext } from '@faden/rules'
import { api, ApiError } from '../../lib/api.ts'
import { content } from '../../lib/content.ts'
import { Section } from '../../components/Section.tsx'

const WORDS = [
  ['heir', 'Vorgefertigte Figuren, die Spieler übernehmen'],
  ['companion', 'Figuren, die ohne Spieler mitkämpfen'],
] as const

export function RulesEditor(_: { contentVersion: number }) {
  // The content object is replaced as a whole when new content arrives (the contentVersion prop re-renders us)
  const current = content
  const [packs, setPacks] = useState<string[]>([...current.packs])
  const [terms, setTerms] = useState<Terms>(() => structuredClone(current.terms))
  const [message, setMessage] = useState<{ text: string; problems?: string[]; good: boolean } | null>(null)
  const [saving, setSaving] = useState(false)
  const [newFamily, setNewFamily] = useState('')
  /** Families enemy templates use: they cannot be taken away. */
  const usedFamilies = new Set([...current.enemies.values()].map((g) => g.family))
  const familyId = (name: string) =>
    name
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .replace(/^(?=[0-9])/, 'f_')
      .slice(0, 40)
  const addFamily = () => {
    const id = familyId(newFamily)
    if (!id || terms.families[id]) return
    setTerms({ ...terms, families: { ...terms.families, [id]: newFamily.trim() } })
    setNewFamily('')
  }
  /** The names without the GM's own: what an empty field falls back to. */
  const base = resolveTerms(...packTerms(packs))
  const changed = packs.join() !== current.packs.join() || JSON.stringify(terms) !== JSON.stringify(current.terms)

  const togglePack = (id: string, on: boolean) => {
    const next = on ? [...packs, id] : packs.filter((p) => p !== id)
    // Names the GM did not change follow the packs
    const before = resolveTerms(...packTerms(packs))
    const after = resolveTerms(...packTerms(next))
    setTerms((t) => ({
      weaponTypes: Object.fromEntries(
        WEAPON_TYPES.map((k) => [k, t.weaponTypes[k] === before.weaponTypes[k] ? after.weaponTypes[k] : t.weaponTypes[k]]),
      ) as Terms['weaponTypes'],
      mental: Object.fromEntries(MENTAL_KEYS.map((k) => [k, t.mental[k] === before.mental[k] ? after.mental[k] : t.mental[k]])) as Terms['mental'],
      heir: t.heir.one === before.heir.one && t.heir.many === before.heir.many ? after.heir : t.heir,
      companion: t.companion.one === before.companion.one && t.companion.many === before.companion.many ? after.companion : t.companion,
      classes: t.classes,
      // Families of the new packs, plus those the GM named or added
      families: { ...after.families, ...Object.fromEntries(Object.entries(t.families).filter(([id, n]) => before.families[id] !== n)) },
      expCurve: t.expCurve.base === before.expCurve.base && t.expCurve.step === before.expCurve.step ? after.expCurve : t.expCurve,
    }))
    setPacks(next)
  }
  const save = async () => {
    setSaving(true)
    setMessage(null)
    try {
      await api.saveRules(packs, terms)
      setMessage({ text: 'Gespeichert.', good: true })
    } catch (err) {
      const problems = err instanceof ApiError ? err.problemList : []
      setMessage({ text: (err as Error).message, good: false, ...(problems.length ? { problems } : {}) })
    } finally {
      setSaving(false)
    }
  }
  const reset = () => {
    setPacks([...current.packs])
    setTerms(structuredClone(current.terms))
    setMessage(null)
  }
  const field = (value: string, fallback: string, set: (v: string) => void, label: string) => (
    <label>
      {label}
      <input value={value} placeholder={fallback} maxLength={40} onChange={(e) => set(e.target.value)} onBlur={() => !value.trim() && set(fallback)} />
    </label>
  )
  const playable = [...current.classes.values()].filter((k) => k.playable !== false)
  /** Class names before the GM's renaming (with the packs' names). */
  const originalName = new Map((coreData(packs).classes as Array<{ id: string; name: string }>).map((k) => [k.id, k.name]))

  return (
    <main className="characters-content rules-editor">
      <section className="panel">
        <div className="section-head">
          <h1>Kampagne</h1>
          <div className="section-actions">
            {changed && <span className="badge">ungespeichert</span>}
            {changed && (
              <button className="quiet" onClick={reset}>
                Verwerfen
              </button>
            )}
            <button className="primary" disabled={!changed || saving} onClick={() => void save()}>
              Speichern
            </button>
          </div>
        </div>
        {message && (
          <div className={message.good ? 'message-setting' : 'message-setting error'}>
            {message.text}
            {message.problems && (
              <ul>
                {message.problems.slice(0, 20).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <Section
        title="Regelwerke"
        help="Ein Regelwerk bringt Klassen, Gegner, Fähigkeiten und Namen zu den Grundregeln hinzu. Inhalte, die eines brauchen, lassen es nicht abschalten."
      >
        {[...RULE_PACKS.values()].map((p) => (
          <label key={p.id} className="check">
            <input type="checkbox" checked={packs.includes(p.id)} onChange={(e) => togglePack(p.id, e.target.checked)} />
            <span>
              <strong>{p.name}</strong> <span className="muted">– {p.description}</span>
            </span>
          </label>
        ))}
      </Section>

      <Section title="Figuren" help="Wie die Kampagne Figuren nennt, überall in der Oberfläche.">
        <div className="rules-grid">
          {WORDS.map(([key, hint]) => (
            <fieldset key={key}>
              <legend>{hint}</legend>
              {field(terms[key].one, base[key].one, (v) => setTerms({ ...terms, [key]: { ...terms[key], one: v } }), 'Einzahl')}
              {field(terms[key].many, base[key].many, (v) => setTerms({ ...terms, [key]: { ...terms[key], many: v } }), 'Mehrzahl')}
            </fieldset>
          ))}
        </div>
      </Section>

      <Section title="Waffen und Magie">
        <div className="rules-grid">
          {WEAPON_TYPES.map((k) =>
            field(
              terms.weaponTypes[k],
              base.weaponTypes[k],
              (v) => setTerms({ ...terms, weaponTypes: { ...terms.weaponTypes, [k]: v } }),
              DEFAULT_TERMS.weaponTypes[k],
            ),
          )}
        </div>
      </Section>

      <Section title="Mentale Werte" help="Für Proben, Anlagen bei der Erschaffung und auf dem Bogen.">
        <div className="rules-grid">
          {MENTAL_KEYS.map((k) =>
            field(terms.mental[k], base.mental[k], (v) => setTerms({ ...terms, mental: { ...terms.mental, [k]: v } }), DEFAULT_TERMS.mental[k]),
          )}
        </div>
      </Section>

      <Section
        title="Gegnerfamilien"
        help="Jede Gegnervorlage gehört zu einer Familie. Eigene Familien kommen hier dazu; eine Familie, die Vorlagen nutzen, bleibt."
      >
        <div className="rules-grid">
          {Object.entries(terms.families).map(([id, name]) => (
            <label key={id}>
              <span className="rules-family-head">
                {base.families[id] ?? 'Eigene Familie'}
                {!(id in base.families) && !usedFamilies.has(id) && (
                  <button
                    type="button"
                    className="quiet small"
                    aria-label={`Familie ${name} entfernen`}
                    onClick={() => {
                      const families = { ...terms.families }
                      delete families[id]
                      setTerms({ ...terms, families })
                    }}
                  >
                    ×
                  </button>
                )}
              </span>
              <input
                value={name}
                placeholder={base.families[id] ?? id}
                maxLength={40}
                onChange={(e) => setTerms({ ...terms, families: { ...terms.families, [id]: e.target.value } })}
                onBlur={() => !name.trim() && setTerms({ ...terms, families: { ...terms.families, [id]: base.families[id] ?? id } })}
              />
            </label>
          ))}
          <form
            className="rules-family-add"
            onSubmit={(e) => {
              e.preventDefault()
              addFamily()
            }}
          >
            <label>
              Neue Familie
              <input value={newFamily} maxLength={40} placeholder="z. B. Drachen" onChange={(e) => setNewFamily(e.target.value)} />
            </label>
            <button type="submit" className="quiet" disabled={!familyId(newFamily) || !!terms.families[familyId(newFamily)]}>
              Hinzufügen
            </button>
          </form>
        </div>
      </Section>

      <Section
        title="Erfahrung"
        help="Wie viel EP eine Stufe braucht: Stufe 1 braucht den Grundwert, jede weitere Stufe den Zuwachs mehr. Was ein Kampf gibt, hängt vom Stufenabstand ab."
      >
        <div className="rules-grid">
          {(
            [
              ['base', 'EP für Stufe 1 → 2', 10, 1000],
              ['step', 'Zuwachs je Stufe', 0, 200],
            ] as const
          ).map(([key, label, min, max]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                min={min}
                max={max}
                value={terms.expCurve[key]}
                onChange={(e) => setTerms({ ...terms, expCurve: { ...terms.expCurve, [key]: Math.min(max, Math.max(min, Number(e.target.value) || 0)) } })}
              />
            </label>
          ))}
          <p className="muted small">
            Stufe 10: {expToNext(10, terms.expCurve)} EP · Stufe 20: {expToNext(20, terms.expCurve)} EP · Stufe 40: {expToNext(40, terms.expCurve)} EP
          </p>
        </div>
      </Section>

      <Section title="Klassen" help="Leer lassen behält den Namen der Klasse.">
        <div className="rules-grid">
          {playable.map((k) => {
            const own = terms.classes[k.id] ?? ''
            const original = base.classes[k.id] ?? originalName.get(k.id) ?? k.name
            return (
              <label key={k.id}>
                {original}
                <input
                  value={own}
                  placeholder={original}
                  maxLength={40}
                  onChange={(e) => {
                    const classes = { ...terms.classes }
                    if (e.target.value) classes[k.id] = e.target.value
                    else delete classes[k.id]
                    setTerms({ ...terms, classes })
                  }}
                />
              </label>
            )
          })}
        </div>
      </Section>
    </main>
  )
}
