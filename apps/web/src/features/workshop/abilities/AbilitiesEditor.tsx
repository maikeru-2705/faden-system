/**
 * Workshop: custom abilities and combat arts (E-114). Stored in the database (E-141),
 * IDs with “eigen_”. Built-in ones can only be viewed and copied. The GM grants them on the character sheet.
 */
import { useEffect, useMemo, useState } from 'react'
import { OWN_PREFIX, type Ability, type CombatArtDef } from '@faden/content'
import { api, ApiError } from '../../../lib/api.ts'
import { content } from '../../../lib/content.ts'
import { idFromName } from '../maps/mapTools.ts'
import { Icon } from '../../../components/Icon.tsx'
import { Kind, emptyAbility, emptyArt, Notice, groupBy, artData, markers } from './model.ts'
import { ArtForm } from './ArtForm.tsx'
import { AbilityForm } from './AbilityForm.tsx'

export function AbilitiesEditor({ contentVersion }: { contentVersion: number }) {
  const [kind, setKind] = useState<Kind>('abilities')
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const [id, setId] = useState<string | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [f, setF] = useState<Ability>(emptyAbility())
  const [k, setK] = useState<CombatArtDef>(emptyArt())
  const [saved, setSaved] = useState('')
  const [message, setMessage] = useState<Notice>(null)

  // The content object is replaced as a whole when new content arrives (the contentVersion prop re-renders us)
  const baseContent = content
  const all = useMemo(
    () =>
      (kind === 'abilities' ? [...baseContent.abilities.values()].filter((x) => x.source !== 'class') : [...baseContent.combatArts.values()]) as Array<
        Ability | CombatArtDef
      >,
    [kind, baseContent],
  )
  const hits = all.filter((x) => !search || `${x.name} ${x.description}`.toLowerCase().includes(search.toLowerCase()))
  const allGroups = groupBy(hits)
  const groups = allGroups.filter((g) => group === null || g.key === group)
  const current = kind === 'abilities' ? f : k
  const own = isNew || current.id.startsWith(OWN_PREFIX)
  const changed = isNew || JSON.stringify(current) !== saved

  useEffect(() => {
    if (isNew) return
    if (kind === 'abilities') {
      const x = id ? content.abilities.get(id) : undefined
      const copy = x ? structuredClone(x) : emptyAbility()
      setF(copy)
      setSaved(JSON.stringify(copy))
    } else {
      const x = id ? content.combatArts.get(id) : undefined
      const copy = x ? structuredClone(x) : emptyArt()
      setK(copy)
      setSaved(JSON.stringify(copy))
    }
  }, [id, isNew, kind, contentVersion])

  const switchKind = (a: Kind) => {
    setKind(a)
    setGroup(null)
    setId(null)
    setIsNew(false)
    setMessage(null)
  }
  const create = (template?: Ability | CombatArtDef) => {
    setIsNew(true)
    setMessage(null)
    if (kind === 'abilities')
      setF(
        template
          ? {
              ...structuredClone(template as Ability),
              id: '',
              name: `${template.name} (eigen)`,
              source: (template as Ability).source === 'class' ? 'lore' : (template as Ability).source,
            }
          : emptyAbility(),
      )
    else setK(template ? { ...structuredClone(template as CombatArtDef), id: '', name: `${template.name} (eigen)` } : emptyArt())
  }

  const save = async () => {
    if (!current.name.trim()) return setMessage({ text: 'Bitte einen Namen eingeben.' })
    if (!current.description.trim()) return setMessage({ text: 'Bitte einen Regeltext (Beschreibung) eingeben.' })
    const assigned = [...content.abilities.keys(), ...content.combatArts.keys()].map((x) => x.slice(OWN_PREFIX.length))
    const nid = isNew ? OWN_PREFIX + idFromName(current.name, assigned) : current.id
    const data = kind === 'abilities' ? { ...f, id: nid, ...(f.source === 'weapon_rank' ? {} : { weaponRank: undefined }) } : artData({ ...k, id: nid })
    try {
      await api.saveContent([{ kind, id: nid, data }])
      setIsNew(false)
      setId(nid)
      setMessage({ text: `Gespeichert: „${nid}“`, good: true })
    } catch (err) {
      setMessage({ text: (err as Error).message, problems: err instanceof ApiError ? err.problemList : undefined })
    }
  }
  const remove = async () => {
    try {
      await api.saveContent([{ kind, id: current.id, data: null }])
      setId(null)
      setMessage({ text: 'Gelöscht. Wer sie hatte, verliert sie still.', good: true })
    } catch (err) {
      setMessage({ text: (err as Error).message, problems: err instanceof ApiError ? err.problemList : undefined })
    }
  }

  return (
    <main className="stage abilities-workshop">
      <section className="panel abilities-list">
        <div role="tablist" className="tab">
          <button role="tab" aria-selected={kind === 'abilities'} onClick={() => switchKind('abilities')}>
            Fähigkeiten
          </button>
          <button role="tab" aria-selected={kind === 'combatArts'} onClick={() => switchKind('combatArts')}>
            Kampftechniken
          </button>
        </div>
        <div className="ability-search">
          <input type="search" placeholder="Name oder Regeltext suchen …" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Suchen" />
          <button className="primary" disabled={changed && !isNew && !!id} onClick={() => create()}>
            <Icon name="plus" /> {kind === 'abilities' ? 'Neue Fähigkeit' : 'Neue Technik'}
          </button>
        </div>
        <div className="filter-chips" role="group" aria-label="Gruppe">
          <button className={group === null ? 'selected' : ''} onClick={() => setGroup(null)}>
            Alle <span>{hits.length}</span>
          </button>
          {allGroups.map((g) => (
            <button key={g.key} className={group === g.key ? 'selected' : ''} onClick={() => setGroup(group === g.key ? null : g.key)}>
              {g.title} <span>{g.entries.length}</span>
            </button>
          ))}
        </div>
        <div className="ability-groups">
          {groups.length === 0 && <p className="hint">Nichts gefunden.</p>}
          {groups.map((g) => (
            <section key={g.key} className="ability-group">
              <h3>
                {g.title} <span className="ability-counter">{g.entries.length}</span>
              </h3>
              {g.hint && <p className="hint small">{g.hint}</p>}
              <ul className="ability-entries">
                {g.entries.map((x) => (
                  <li key={x.id}>
                    <button
                      className={`ability-entry ${x.id === id && !isNew ? 'selected' : ''}`}
                      disabled={changed && !isNew && !!id && x.id !== id}
                      onClick={() => (setIsNew(false), setId(x.id), setMessage(null))}
                    >
                      <span className="ability-entry-header">
                        <strong>{x.name}</strong>
                        {markers(x).map((m) => (
                          <span key={m} className="badge">
                            {m}
                          </span>
                        ))}
                        {x.id.startsWith(OWN_PREFIX) && <span className="badge gold">eigen</span>}
                      </span>
                      <span className="ability-entry-text">{x.description}</span>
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
          <section className="panel">
            <p className="hint">
              Links etwas wählen oder neu anlegen. Eingebautes lässt sich ansehen und als eigene Vorlage kopieren. Verliehen wird auf dem Figurenbogen
              (Spielleitung → Verleihen).
            </p>
          </section>
        ) : (
          <section className="panel">
            <header className="ability-editor-header">
              <span className="hint small">
                {kind === 'abilities' ? 'Fähigkeit' : 'Kampftechnik'} · {isNew ? 'neu' : own ? 'eigen' : 'eingebaut'}
              </span>
              <h2>{current.name || 'Ohne Namen'}</h2>
              {current.description && <p>{current.description}</p>}
            </header>
            <div className="button-row">
              {own ? (
                <>
                  <button className="primary" onClick={save} disabled={!changed}>
                    Speichern
                  </button>
                  <button
                    onClick={() => (isNew ? setIsNew(false) : kind === 'abilities' ? setF(JSON.parse(saved)) : setK(JSON.parse(saved)), setMessage(null))}
                    disabled={!changed}
                  >
                    Verwerfen
                  </button>
                  {changed && <span className="badge gold">ungespeichert</span>}
                </>
              ) : (
                <>
                  <span className="badge">eingebaut, nur lesen</span>
                  <button onClick={() => create(current)}>Als eigene kopieren</button>
                </>
              )}
            </div>
            {message && (
              <div className={message.good ? 'hint' : 'warn'} role="status">
                {message.text}
                {message.problems?.length ? (
                  <ul className="rules">
                    {message.problems.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
            <fieldset disabled={!own} className="ability-form">
              {kind === 'abilities' ? <AbilityForm f={f} setF={setF} /> : <ArtForm k={k} setK={setK} />}
            </fieldset>
            {own && !isNew && (
              <button className="quiet danger" onClick={remove}>
                Löschen
              </button>
            )}
          </section>
        )}
      </aside>
    </main>
  )
}
