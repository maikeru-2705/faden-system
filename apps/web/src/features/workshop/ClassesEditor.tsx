/**
 * Workshop: classes (02 §2–§7). A built-in class can be changed: the change is stored under its ID and
 * "Zurücksetzen" brings the original back. New classes get IDs with "eigen_". Class abilities are always on
 * while a character is in the class; the mastery ability is learned with enough class EP and works in any class.
 */
import { useEffect, useMemo, useState } from 'react'
import { ConfirmButton } from '../../components/ConfirmButton.tsx'
import { CLASS_TIER_LABEL, CLASS_TIERS, MENTAL_LABEL, OWN_PREFIX, WEAPON_TYPE_LABEL, type CharClass } from '@faden/content'
import { MENTAL_KEYS, MOVEMENT_TYPES, STAT_KEYS, WEAPON_TYPES, type WeaponType } from '@faden/rules'
import { api } from '../../lib/api.ts'
import { content, useContentVersion } from '../../lib/content.ts'
import { idFromName } from './maps/mapTools.ts'
import { Icon } from '../../components/Icon.tsx'
import { EmptyState } from '../../components/EmptyState.tsx'
import { Help } from '../../components/Help.tsx'
import { errorNotice, NoticeView, type Notice } from './Notice.tsx'
import { MOVEMENT } from '../game/unitDetails/model.ts'

const STAT_NAME: Record<(typeof STAT_KEYS)[number], string> = {
  hp: 'HP',
  str: 'Str',
  mag: 'Mag',
  spd: 'Spd',
  dex: 'Dex',
  def: 'Def',
  res: 'Res',
  lck: 'Lck',
  cha: 'Cha',
}

const emptyClass = (): CharClass => ({
  id: '',
  name: '',
  level: 'beginner',
  role: '',
  movementType: 'infantry',
  mov: 5,
  weapons: { main: ['sword'], beside: [] },
  modifiers: {},
  bldBonus: 0,
  growthRates: {},
  caps: {},
  minBase: {},
  mentalBonus: {},
  from: [],
  abilities: [],
  artSlots: 0,
  tags: [],
  playable: true,
  description: '',
})

export function ClassesEditor() {
  const contentVersion = useContentVersion()
  const [search, setSearch] = useState('')
  const [id, setId] = useState<string | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [k, setK] = useState<CharClass>(emptyClass())
  const [saved, setSaved] = useState('')
  const [message, setMessage] = useState<Notice>(null)

  // The content object is replaced as a whole when new content arrives (useContentVersion re-renders us)
  const current = content
  const hits = useMemo(
    () => [...current.classes.values()].filter((x) => !search || `${x.name} ${x.role} ${x.description}`.toLowerCase().includes(search.toLowerCase())),
    [current, search],
  )
  const groups = CLASS_TIERS.map((tier) => ({ tier, entries: hits.filter((x) => x.level === tier) })).filter((g) => g.entries.length > 0)
  const changed = isNew || JSON.stringify(k) !== saved
  const builtIn = !isNew && !k.id.startsWith(OWN_PREFIX)
  const overridden = !isNew && current.ownClasses.has(k.id)

  useEffect(() => {
    if (isNew) return
    const x = id ? current.classes.get(id) : undefined
    const copy = x ? structuredClone(x) : emptyClass()
    setK(copy)
    setSaved(JSON.stringify(copy))
  }, [id, isNew, contentVersion, current])

  const create = (template?: CharClass) => {
    setIsNew(true)
    setMessage(null)
    setK(template ? { ...structuredClone(template), id: '', name: `${template.name} (eigen)` } : emptyClass())
  }
  const select = (x: string) => {
    setIsNew(false)
    setId(x)
    setMessage(null)
  }

  const save = async () => {
    if (!k.name.trim()) return setMessage({ text: 'Bitte einen Namen eingeben.' })
    if (!k.description.trim()) return setMessage({ text: 'Bitte eine Beschreibung eingeben.' })
    const taken = [...current.classes.keys()].map((x) => x.slice(OWN_PREFIX.length))
    const nid = isNew ? OWN_PREFIX + idFromName(k.name, taken) : k.id
    try {
      await api.saveContent([{ kind: 'classes', id: nid, data: { ...k, id: nid } }])
      // A name from the Kampagne tab would cover the one saved here
      if (current.ownTerms.classes?.[nid]) {
        const { [nid]: _gone, ...classes } = current.terms.classes
        await api.saveRules([...current.packs], { ...current.terms, classes })
      }
      setIsNew(false)
      setId(nid)
      setMessage({ text: 'Gespeichert.', good: true })
    } catch (err) {
      setMessage(errorNotice(err))
    }
  }
  const remove = async () => {
    try {
      await api.saveContent([{ kind: 'classes', id: k.id, data: null }])
      if (builtIn) setMessage({ text: 'Zurückgesetzt: wieder wie eingebaut.', good: true })
      else {
        setId(null)
        setMessage({ text: 'Gelöscht.', good: true })
      }
    } catch (err) {
      setMessage(errorNotice(err))
    }
  }

  const set = <K extends keyof CharClass>(key: K, v: CharClass[K]) => setK({ ...k, [key]: v })
  const abilityOptions = [...current.abilities.values()].filter((a) => a.source !== 'enemy').sort((a, b) => a.name.localeCompare(b.name))
  const toggleWeapon = (part: 'main' | 'beside', w: WeaponType, on: boolean) => {
    const list = on ? [...k.weapons[part], w] : k.weapons[part].filter((x) => x !== w)
    set('weapons', { ...k.weapons, [part]: list })
  }
  const stats = (key: 'modifiers' | 'growthRates' | 'caps', title: string, hint: string) => (
    <fieldset className="class-stats">
      <legend>
        {title} <Help>{hint}</Help>
      </legend>
      {STAT_KEYS.map((s) => (
        <label key={s}>
          {STAT_NAME[s]}
          <input
            type="number"
            value={k[key][s] ?? ''}
            onChange={(e) => {
              const next = { ...k[key] }
              if (e.target.value === '') delete next[s]
              else next[s] = Math.round(Number(e.target.value))
              set(key, next)
            }}
          />
        </label>
      ))}
    </fieldset>
  )

  return (
    <main className="stage abilities-workshop">
      <section className="panel abilities-list">
        <div className="ability-search">
          <input
            type="search"
            placeholder="Name, Rolle oder Beschreibung suchen …"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Suchen"
          />
          <button className="primary" disabled={changed && !isNew && !!id} onClick={() => create()}>
            <Icon name="plus" /> Neue Klasse
          </button>
        </div>
        <div className="ability-groups">
          {groups.length === 0 && <EmptyState icon="book">Nichts gefunden.</EmptyState>}
          {groups.map((g) => (
            <section key={g.tier} className="ability-group">
              <h3>
                {CLASS_TIER_LABEL[g.tier]} <span className="ability-counter">{g.entries.length}</span>
              </h3>
              <ul className="ability-entries">
                {g.entries.map((x) => (
                  <li key={x.id}>
                    <button
                      className={`ability-entry ${x.id === id && !isNew ? 'selected' : ''}`}
                      disabled={changed && !isNew && !!id && x.id !== id}
                      onClick={() => select(x.id)}
                    >
                      <span className="ability-entry-header">
                        <strong>{x.name}</strong>
                        {!x.playable && <span className="badge">nur Gegner</span>}
                        {x.id.startsWith(OWN_PREFIX) ? (
                          <span className="badge gold">eigen</span>
                        ) : (
                          current.ownClasses.has(x.id) && <span className="badge gold">geändert</span>
                        )}
                      </span>
                      <span className="ability-entry-text">
                        {x.role} · {x.abilities.map((a) => current.abilities.get(a)?.name ?? a).join(', ') || 'ohne Klassenfähigkeit'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </section>
      <aside className="side workshop-side">
        {!isNew && !id ? (
          <EmptyState icon="book">
            Links eine Klasse wählen oder neu anlegen.{' '}
            <Help>
              Eingebaute Klassen lassen sich ändern; „Zurücksetzen“ holt das Original zurück. Klassenfähigkeiten gelten, solange man in der Klasse ist. Die
              Meisterung lernt man mit genug Klassen-EP; sie lässt sich dann in jeder Klasse ausrüsten.
            </Help>
          </EmptyState>
        ) : (
          <section className="panel">
            <header className="ability-editor-header">
              <span className="muted small">Klasse · {isNew ? 'neu' : builtIn ? (overridden ? 'eingebaut, geändert' : 'eingebaut') : 'eigen'}</span>
              <h2>{k.name || 'Ohne Namen'}</h2>
            </header>
            <div className="button-row">
              <button className="primary" onClick={save} disabled={!changed}>
                Speichern
              </button>
              <button onClick={() => (isNew ? setIsNew(false) : setK(JSON.parse(saved) as CharClass), setMessage(null))} disabled={!changed}>
                Verwerfen
              </button>
              {changed && <span className="badge gold">ungespeichert</span>}
              {!isNew && !changed && <button onClick={() => create(k)}>Als neue Klasse kopieren</button>}
            </div>
            <NoticeView notice={message} />
            <div className="ability-form class-form">
              <label>
                Name
                <input value={k.name} onChange={(e) => set('name', e.target.value)} />
              </label>
              <label>
                Beschreibung
                <textarea rows={2} value={k.description} onChange={(e) => set('description', e.target.value)} />
              </label>
              <div className="class-row">
                <label>
                  Rolle
                  <input value={k.role} onChange={(e) => set('role', e.target.value)} placeholder="z. B. Nahkampf" />
                </label>
                <label>
                  Stufe
                  <select value={k.level} onChange={(e) => set('level', e.target.value as CharClass['level'])}>
                    {CLASS_TIERS.map((t) => (
                      <option key={t} value={t}>
                        {CLASS_TIER_LABEL[t]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Bewegung
                  <select value={k.movementType} onChange={(e) => set('movementType', e.target.value as CharClass['movementType'])}>
                    {MOVEMENT_TYPES.map((m) => (
                      <option key={m} value={m}>
                        {MOVEMENT[m].name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Mov
                  <input type="number" min={0} max={12} value={k.mov} onChange={(e) => set('mov', Math.max(0, Math.round(Number(e.target.value))))} />
                </label>
              </div>
              <label className="check">
                <input type="checkbox" checked={k.playable} onChange={(e) => set('playable', e.target.checked)} />
                <span>Spielbar (sonst nur für Gegner)</span>
              </label>

              <fieldset className="class-weapons">
                <legend>
                  Waffen <Help>Hauptwaffen bestimmen die Ränge, die die Klasse verlangt, und geben Rang-EP +1. Nebenwaffen darf die Klasse auch führen.</Help>
                </legend>
                {WEAPON_TYPES.map((w) => (
                  <span key={w} className="class-weapon">
                    <strong>{WEAPON_TYPE_LABEL[w]}</strong>
                    <label className="check">
                      <input type="checkbox" checked={k.weapons.main.includes(w)} onChange={(e) => toggleWeapon('main', w, e.target.checked)} />
                      <span>Haupt</span>
                    </label>
                    <label className="check">
                      <input type="checkbox" checked={k.weapons.beside.includes(w)} onChange={(e) => toggleWeapon('beside', w, e.target.checked)} />
                      <span>Neben</span>
                    </label>
                  </span>
                ))}
              </fieldset>

              <fieldset>
                <legend>
                  Klassenfähigkeiten{' '}
                  <Help>Gelten immer, solange die Figur in dieser Klasse ist, ohne einen Slot zu belegen. Gegner der Klasse haben sie auch.</Help>
                </legend>
                {k.abilities.map((a) => (
                  <span key={a} className="class-ability">
                    {current.abilities.get(a)?.name ?? a}
                    <button
                      type="button"
                      className="quiet small"
                      aria-label={`${current.abilities.get(a)?.name ?? a} entfernen`}
                      onClick={() =>
                        set(
                          'abilities',
                          k.abilities.filter((x) => x !== a),
                        )
                      }
                    >
                      ×
                    </button>
                  </span>
                ))}
                <select
                  value=""
                  aria-label="Klassenfähigkeit hinzufügen"
                  onChange={(e) => e.target.value && set('abilities', [...k.abilities, e.target.value])}
                >
                  <option value="">Fähigkeit hinzufügen …</option>
                  {abilityOptions
                    .filter((a) => !k.abilities.includes(a.id))
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              </fieldset>

              <fieldset>
                <legend>
                  Meisterung <Help>Lernt man mit genug Klassen-EP. Danach lässt sie sich in jeder Klasse in einen der 5 Slots legen.</Help>
                </legend>
                <div className="class-row">
                  <label>
                    Meisterungsfähigkeit
                    <select value={k.mastery ?? ''} onChange={(e) => setK({ ...k, mastery: e.target.value || undefined })}>
                      <option value="">keine</option>
                      {abilityOptions.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Meisterungs-Technik
                    <select value={k.masterArt ?? ''} onChange={(e) => setK({ ...k, masterArt: e.target.value || undefined })}>
                      <option value="">keine</option>
                      {[...current.combatArts.values()].map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Kampftechniken +
                    <input
                      type="number"
                      min={0}
                      max={3}
                      value={k.artSlots}
                      onChange={(e) => set('artSlots', Math.min(3, Math.max(0, Math.round(Number(e.target.value)))))}
                    />
                  </label>
                </div>
              </fieldset>

              <fieldset>
                <legend>
                  Vorgänger <Help>Aus welchen Klassen man in diese wechseln kann (eine genügt). Leer bei Grundklassen.</Help>
                </legend>
                <div className="class-from">
                  {[...current.classes.values()]
                    .filter((x) => x.playable && x.id !== k.id)
                    .map((x) => (
                      <label key={x.id} className="check">
                        <input
                          type="checkbox"
                          checked={k.from.includes(x.id)}
                          onChange={(e) => set('from', e.target.checked ? [...k.from, x.id] : k.from.filter((y) => y !== x.id))}
                        />
                        <span>{x.name}</span>
                      </label>
                    ))}
                </div>
              </fieldset>

              {stats('modifiers', 'Klassenmodifikatoren', 'Fester Zuschlag auf die Werte, solange die Figur in der Klasse ist.')}
              {stats('growthRates', 'Wachstum in %', 'Zuschlag auf die Wachstumsraten beim Stufenaufstieg.')}
              {stats('caps', 'Obergrenzen', 'Abweichung von der Richtgrenze der Klassenstufe.')}
              <fieldset className="class-stats">
                <legend>
                  Mentalbonus <Help>0 bis 3 je mentalem Wert.</Help>
                </legend>
                {MENTAL_KEYS.map((m) => (
                  <label key={m}>
                    {MENTAL_LABEL[m]}
                    <input
                      type="number"
                      min={0}
                      max={3}
                      value={k.mentalBonus[m] ?? 0}
                      onChange={(e) => set('mentalBonus', { ...k.mentalBonus, [m]: Math.min(3, Math.max(0, Math.round(Number(e.target.value)))) })}
                    />
                  </label>
                ))}
              </fieldset>
            </div>
            {!isNew && (overridden || !builtIn) && (
              <ConfirmButton confirmLabel={builtIn ? 'Wirklich zurücksetzen?' : 'Wirklich löschen?'} onConfirm={() => void remove()}>
                {builtIn ? 'Zurücksetzen' : 'Löschen'}
              </ConfirmButton>
            )}
          </section>
        )}
      </aside>
    </main>
  )
}
