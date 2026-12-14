/**
 * Werkstatt › Plugins (step 6 of the platform): switch plugins on and off, write own ones. An own plugin has a
 * description, content (JSON, as rule packs had), a rule script (JavaScript, runs sandboxed on the server) and an
 * interface (HTML, runs in a sandboxed frame beside the map). Built-in plugins can be read and copied.
 */
import { lazy, Suspense, useEffect, useState } from 'react'
import { BUILT_IN_PLUGINS, OWN_PLUGIN_PREFIX, PLUGIN_SLOTS, parsePlugin, type Plugin, type PluginSlot } from '@faden/content'
import { api } from '../../../lib/api.ts'
import { content } from '../../../lib/content.ts'
import { Icon } from '../../../components/Icon.tsx'
import { EmptyState } from '../../../components/EmptyState.tsx'
import { Help } from '../../../components/Help.tsx'
import { NoticeView, errorNotice, type Notice } from '../Notice.tsx'
import { followTerms } from './followTerms.ts'

const CodeEditor = lazy(() => import('./CodeEditor.tsx'))

type Area = 'about' | 'content' | 'rules' | 'ui'
const AREAS: Array<[Area, string]> = [
  ['about', 'Beschreibung'],
  ['content', 'Inhalte'],
  ['rules', 'Regeln'],
  ['ui', 'Oberfläche'],
]
const SLOT_LABEL: Record<PluginSlot, string> = { game: 'Reiter neben der Karte, für alle', gm: 'Reiter neben der Karte, nur für die SL' }

/** What the editor holds: the plugin, with its content as JSON text (so half-typed JSON is not lost). */
interface Draft {
  id: string
  name: string
  version: string
  description: string
  slots: PluginSlot[]
  data: string
  rules: string
  ui: string
}

const RULES_EXAMPLE = `// Regeln laufen auf dem Server, abgeschirmt. Mehr in docs/plugins.md.
// faden.on('phaseStart', (ctx) => [faden.message('Runde ' + ctx.round)])
`
const UI_EXAMPLE = `<!-- Oberfläche: läuft in einem abgeschirmten Rahmen neben der Karte. -->
<p id="info"></p>
<script>
  faden.onUpdate((state, viewer) => {
    document.getElementById('info').textContent = viewer.name + ', Runde ' + state.round
  })
</script>
`

const toDraft = (p: Plugin): Draft => ({
  id: p.id,
  name: p.name,
  version: p.version,
  description: p.description,
  slots: p.slots ?? ['game'],
  data: JSON.stringify(
    { content: p.content, ...(p.patches ? { patches: p.patches } : {}), ...(p.remove ? { remove: p.remove } : {}), ...(p.terms ? { terms: p.terms } : {}) },
    null,
    2,
  ),
  rules: p.rules ?? '',
  ui: p.ui ?? '',
})

/** The plugin as the server takes it; or where the content JSON is broken. */
function fromDraft(d: Draft): { plugin: Record<string, unknown> } | { problem: string } {
  let data: Record<string, unknown>
  try {
    data = JSON.parse(d.data || '{}') as Record<string, unknown>
  } catch (err) {
    const at = /position (\d+)/.exec((err as Error).message)
    const line = at ? d.data.slice(0, Number(at[1])).split('\n').length : null
    return { problem: `Inhalte: kein gültiges JSON${line ? ` (Zeile ${line})` : ''}.` }
  }
  return {
    plugin: {
      id: d.id,
      name: d.name.trim(),
      version: d.version.trim() || '1',
      description: d.description,
      content: data.content ?? {},
      ...(data.patches ? { patches: data.patches } : {}),
      ...(data.remove ? { remove: data.remove } : {}),
      ...(data.terms ? { terms: data.terms } : {}),
      ...(d.rules.trim() ? { rules: d.rules } : {}),
      ...(d.ui.trim() ? { ui: d.ui, slots: d.slots } : {}),
    },
  }
}

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'plugin'

/** A free ID for a new own plugin. */
function freeId(name: string): string {
  const taken = new Set([...content.ownPlugins.map((p) => p.id), ...BUILT_IN_PLUGINS.keys()])
  const base = `${OWN_PLUGIN_PREFIX}${slug(name)}`
  let id = base
  for (let n = 2; taken.has(id); n++) id = `${base}_${n}`
  return id
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

export function PluginsEditor(_: { contentVersion: number }) {
  // The content object is replaced as a whole when new content arrives (the contentVersion prop re-renders us)
  const current = content
  const own = current.ownPlugins
  const [selected, setSelected] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saved, setSaved] = useState<Draft | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [area, setArea] = useState<Area>('about')
  const [notice, setNotice] = useState<Notice>(null)
  const [scriptError, setScriptError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)

  const builtIn = selected ? BUILT_IN_PLUGINS.get(selected) : undefined
  const changed = !!draft && (isNew || JSON.stringify(draft) !== JSON.stringify(saved))

  // A saved plugin follows the server (e.g. after saving: the stored version)
  useEffect(() => {
    if (!selected || isNew || changed) return
    const p = own.find((x) => x.id === selected)
    if (p) {
      const d = toDraft(p)
      setDraft(d)
      setSaved(d)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current])

  const open = (id: string) => {
    const p = own.find((x) => x.id === id) ?? BUILT_IN_PLUGINS.get(id)
    setSelected(id)
    setIsNew(false)
    setNotice(null)
    setScriptError(null)
    setSure(false)
    setArea('about')
    const d = p && !BUILT_IN_PLUGINS.has(id) ? toDraft(p) : null
    setDraft(d)
    setSaved(d)
  }
  const start = (d: Draft, text: string) => {
    setSelected(d.id)
    setIsNew(true)
    setDraft(d)
    setSaved(null)
    setArea('about')
    setScriptError(null)
    setSure(false)
    setNotice({ text, good: true })
  }
  const create = () => {
    const id = freeId('Neues Plugin')
    start(
      {
        id,
        name: 'Neues Plugin',
        version: '1',
        description: '',
        slots: ['game'],
        data: JSON.stringify({ content: {} }, null, 2),
        rules: RULES_EXAMPLE,
        ui: '',
      },
      'Neu – noch nicht gespeichert.',
    )
  }
  const copy = (p: Plugin) => {
    const d = toDraft(p)
    start(
      { ...d, id: freeId(`${p.name} Kopie`), name: `${p.name} (Kopie)` },
      'Kopie – noch nicht gespeichert. Schalte das Original aus, bevor du die Kopie einschaltest.',
    )
  }

  const send = async (check: boolean) => {
    if (!draft) return
    const built = fromDraft(draft)
    if ('problem' in built) {
      setArea('content')
      setNotice({ text: built.problem })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      const r = await api.savePlugin(draft.id, built.plugin, check)
      setScriptError(r.scriptError ?? null)
      if (r.scriptError) setArea('rules')
      const actions = r.actions?.length ? ` Aktionen: ${r.actions.map((a) => a.name).join(', ')}.` : ''
      setNotice(
        r.scriptError
          ? { text: `${check ? 'Inhalte passen' : 'Gespeichert'}, aber das Regel-Skript lädt nicht: ${r.scriptError}` }
          : { text: `${check ? 'Alles in Ordnung.' : 'Gespeichert.'}${actions}`, good: true },
      )
      if (!check) {
        setIsNew(false)
        setSaved(draft)
      }
    } catch (err) {
      setNotice(errorNotice(err))
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!draft) return
    if (!sure) return setSure(true)
    try {
      await api.deletePlugin(draft.id)
      setSelected(null)
      setDraft(null)
      setNotice({ text: 'Gelöscht.', good: true })
    } catch (err) {
      setNotice(errorNotice(err))
    } finally {
      setSure(false)
    }
  }
  const toggle = async (id: string, on: boolean) => {
    const packs = on ? [...current.packs, id] : current.packs.filter((p) => p !== id)
    setNotice(null)
    try {
      await api.saveRules(packs, followTerms(current.terms, current.packs, packs, own))
      setNotice({ text: on ? 'Eingeschaltet.' : 'Ausgeschaltet.', good: true })
    } catch (err) {
      setNotice(errorNotice(err))
    }
  }
  const importFile = async (file: File) => {
    try {
      const r = parsePlugin(JSON.parse(await file.text()))
      if (!r.plugin) return setNotice({ text: 'Das ist kein Plugin.', problems: r.problems })
      const clash = own.some((p) => p.id === r.plugin!.id) || BUILT_IN_PLUGINS.has(r.plugin.id)
      start({ ...toDraft(r.plugin), ...(clash ? { id: freeId(r.plugin.name) } : {}) }, 'Eingelesen – noch nicht gespeichert.')
    } catch {
      setNotice({ text: 'Die Datei ist kein gültiges JSON.' })
    }
  }

  const set = <K extends keyof Draft>(key: K, v: Draft[K]) => draft && setDraft({ ...draft, [key]: v })
  const entry = (p: Plugin, kind: 'built-in' | 'own') => {
    const on = current.packs.includes(p.id)
    return (
      <li key={p.id} className="plugin-entry">
        <label className="check" title={on ? 'Ausschalten' : 'Einschalten'}>
          <input type="checkbox" checked={on} disabled={changed} onChange={(e) => void toggle(p.id, e.target.checked)} aria-label={`${p.name} eingeschaltet`} />
        </label>
        <button className={`ability-entry ${p.id === selected ? 'selected' : ''}`} disabled={changed && p.id !== selected} onClick={() => open(p.id)}>
          <span className="ability-entry-header">
            <strong>{p.name}</strong>
            <span className="muted small">v{p.version}</span>
            {kind === 'own' ? <span className="badge gold">eigen</span> : <span className="badge">eingebaut</span>}
            {p.rules?.trim() && <span className="badge">Regeln</span>}
            {p.ui?.trim() && <span className="badge">Oberfläche</span>}
          </span>
          <span className="ability-entry-text">{p.description || 'Ohne Beschreibung'}</span>
        </button>
      </li>
    )
  }

  return (
    <main className="stage abilities-workshop plugins-workshop">
      <section className="panel abilities-list">
        <div className="ability-search">
          <button className="primary" disabled={changed} onClick={create}>
            <Icon name="plus" /> Neues Plugin
          </button>
          <label className="button quiet" aria-disabled={changed}>
            Einlesen …
            <input
              type="file"
              accept="application/json,.json"
              hidden
              disabled={changed}
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void importFile(f)
              }}
            />
          </label>
        </div>
        <div className="ability-groups">
          <section className="ability-group">
            <h3>
              Eingebaut <span className="ability-counter">{BUILT_IN_PLUGINS.size}</span>
            </h3>
            <ul className="ability-entries">{[...BUILT_IN_PLUGINS.values()].map((p) => entry(p, 'built-in'))}</ul>
          </section>
          <section className="ability-group">
            <h3>
              Eigene <span className="ability-counter">{own.length}</span>
            </h3>
            {own.length === 0 && <p className="hint">Noch keine. „Neues Plugin“ oder ein eingebautes kopieren.</p>}
            <ul className="ability-entries">{own.map((p) => entry(p, 'own'))}</ul>
          </section>
        </div>
        <NoticeView notice={draft ? null : notice} />
      </section>

      <aside className="side workshop-side">
        {builtIn ? (
          <section className="panel">
            <header className="ability-editor-header">
              <span className="muted small">Plugin · eingebaut · v{builtIn.version}</span>
              <h2>{builtIn.name}</h2>
            </header>
            <p>{builtIn.description}</p>
            <p className="hint">Eingebaute Plugins kommen mit der Plattform und lassen sich nicht ändern. Als Kopie kannst du sie als eigenes weiterführen.</p>
            <button className="primary" onClick={() => copy(builtIn)}>
              Als eigenes kopieren
            </button>
          </section>
        ) : !draft ? (
          <EmptyState icon="book">
            Links ein Plugin wählen oder ein neues anlegen.{' '}
            <Help>
              Ein Plugin bringt Inhalte (Klassen, Fähigkeiten, Zähler, Namen), Regeln (JavaScript, läuft abgeschirmt auf dem Server) und eine Oberfläche (HTML,
              läuft abgeschirmt neben der Karte). Wirksam ist es erst, wenn es eingeschaltet ist.
            </Help>
          </EmptyState>
        ) : (
          <section className="panel plugin-editor">
            <header className="ability-editor-header">
              <span className="muted small">
                Plugin · {isNew ? 'neu' : 'eigen'} · <code>{draft.id}</code>
              </span>
              <h2>{draft.name || 'Ohne Namen'}</h2>
              <div className="section-actions">
                {changed && <span className="badge">ungespeichert</span>}
                <button className="quiet" disabled={busy} onClick={() => void send(true)}>
                  Prüfen
                </button>
                <button className="primary" disabled={busy || !changed} onClick={() => void send(false)}>
                  Speichern
                </button>
              </div>
            </header>
            <NoticeView notice={notice} />
            <div role="tablist" className="tab">
              {AREAS.map(([a, label]) => (
                <button key={a} role="tab" aria-selected={area === a} onClick={() => setArea(a)}>
                  {label}
                </button>
              ))}
            </div>
            {area === 'about' ? (
              <div className="plugin-about">
                <label>
                  Name
                  <input value={draft.name} maxLength={80} onChange={(e) => set('name', e.target.value)} />
                </label>
                <label>
                  Version
                  <input value={draft.version} maxLength={20} onChange={(e) => set('version', e.target.value)} />
                </label>
                <label>
                  Beschreibung
                  <textarea value={draft.description} maxLength={2000} rows={4} onChange={(e) => set('description', e.target.value)} />
                </label>
                <fieldset>
                  <legend>Oberfläche zeigen als</legend>
                  {PLUGIN_SLOTS.map((s) => (
                    <label key={s} className="check">
                      <input
                        type="checkbox"
                        checked={draft.slots.includes(s)}
                        onChange={(e) => set('slots', e.target.checked ? [...draft.slots, s] : draft.slots.filter((x) => x !== s))}
                      />
                      {SLOT_LABEL[s]}
                    </label>
                  ))}
                </fieldset>
                <div className="button-row">
                  <button
                    className="quiet"
                    onClick={() => {
                      const built = fromDraft(draft)
                      if ('plugin' in built) download(`${draft.id}.json`, JSON.stringify(built.plugin, null, 2))
                      else setNotice({ text: built.problem })
                    }}
                  >
                    Als Datei speichern
                  </button>
                  {!isNew && (
                    <button className="quiet danger" onClick={() => void remove()}>
                      {sure ? 'Wirklich löschen? Das lässt sich nicht zurücknehmen.' : 'Löschen'}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <Suspense fallback={<p className="hint">Editor lädt …</p>}>
                {area === 'content' && (
                  <>
                    <p className="hint">
                      JSON mit <code>content</code> (neue Einträge je Art, z. B. <code>counters</code>, <code>abilities</code>), optional <code>patches</code>,{' '}
                      <code>remove</code> und <code>terms</code>.
                    </p>
                    <CodeEditor
                      label="Inhalte (JSON)"
                      language="json"
                      value={draft.data}
                      onChange={(v) => set('data', v)}
                      problem={notice?.text.startsWith('Inhalte') ? notice.text : null}
                    />
                  </>
                )}
                {area === 'rules' && (
                  <CodeEditor label="Regeln (JavaScript)" language="javascript" value={draft.rules} onChange={(v) => set('rules', v)} problem={scriptError} />
                )}
                {area === 'ui' && (
                  <>
                    {!draft.ui.trim() && (
                      <button className="quiet" onClick={() => set('ui', UI_EXAMPLE)}>
                        Beispiel einsetzen
                      </button>
                    )}
                    <CodeEditor label="Oberfläche (HTML)" language="html" value={draft.ui} onChange={(v) => set('ui', v)} />
                  </>
                )}
              </Suspense>
            )}
          </section>
        )}
      </aside>
    </main>
  )
}
