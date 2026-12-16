/** Form for a character or enemy category: name, color and order. */
import type { Category } from '@faden/content'
import { Select } from '../../../components/Select.tsx'
import { ConfirmButton } from '../../../components/ConfirmButton.tsx'
import { useState } from 'react'
import { api } from '../../../lib/api.ts'
import { idFromName } from '../maps/mapTools.ts'
import { errorNotice, type Notice } from '../Notice.tsx'

/** Create or change a category: name, kind (only while empty), color, order, delete (only when empty). */
export function CategoryForm({
  k,
  count,
  all,
  done,
  report,
}: {
  k: Category | null
  count: number
  all: Category[]
  done: () => void
  report: (m: Notice) => void
}) {
  const [name, setName] = useState(k?.name ?? '')
  const [kind, setKind] = useState<Category['kind']>(k?.kind ?? 'template')
  const [color, setColor] = useState(k?.color ?? '#8a8f98')
  const error = (err: unknown) => report(errorNotice(err))
  const data = (x: Category, order = x.order) => ({ name: x.name, kind: x.kind, color: x.color, order })
  const save = async () => {
    if (!name.trim()) return report({ text: 'Bitte einen Namen für die Kategorie eingeben.' })
    const id =
      k?.id ??
      idFromName(
        name,
        all.map((x) => x.id),
      )
    const order = k?.order ?? Math.max(0, ...all.map((x) => x.order)) + 1
    try {
      await api.saveContent([{ kind: 'categories', id, data: { name: name.trim(), kind, color, order } }])
      report({ text: k ? `Kategorie „${name.trim()}“ gespeichert.` : `Kategorie „${name.trim()}“ angelegt.`, good: true })
      done()
    } catch (err) {
      error(err)
    }
  }
  const shift = async (d: -1 | 1) => {
    if (!k) return
    const i = all.findIndex((x) => x.id === k.id)
    const j = i + d
    if (j < 0 || j >= all.length) return
    const isNew = [...all]
    ;[isNew[i], isNew[j]] = [isNew[j]!, isNew[i]!]
    try {
      await api.saveContent(isNew.map((x, n) => ({ kind: 'categories' as const, id: x.id, data: data(x, n) })))
    } catch (err) {
      error(err)
    }
  }
  const remove = async () => {
    if (!k) return
    try {
      await api.saveContent([{ kind: 'categories', id: k.id, data: null }])
      report({ text: `Kategorie „${k.name}“ gelöscht.`, good: true })
      done()
    } catch (err) {
      error(err)
    }
  }
  const i = k ? all.findIndex((x) => x.id === k.id) : -1
  return (
    <div className="category-form">
      <label>
        Name
        <input
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void save()}
          placeholder="z. B. Banditen, NSCs Ostmark"
        />
      </label>
      <div className="category-form-line-row">
        <label>
          Art
          <Select
            value={kind}
            disabled={!!k && count > 0}
            title={k && count > 0 ? 'Erst leeren, dann die Art ändern' : undefined}
            onChange={(e) => setKind(e.target.value as Category['kind'])}
          >
            <option value="template">Gegnervorlagen</option>
            <option value="character">Figuren</option>
          </Select>
        </label>
        <label>
          Farbe
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        </label>
      </div>
      <div className="button-row">
        <button className="primary" onClick={save}>
          {k ? 'Speichern' : 'Anlegen'}
        </button>
        <button className="quiet" onClick={done}>
          Abbrechen
        </button>
        {k && (
          <>
            <button className="quiet symbol" aria-label="Nach oben" title="Nach oben" disabled={i <= 0} onClick={() => shift(-1)}>
              ↑
            </button>
            <button className="quiet symbol" aria-label="Nach unten" title="Nach unten" disabled={i === all.length - 1} onClick={() => shift(1)}>
              ↓
            </button>
            <ConfirmButton
              className="danger"
              disabled={count > 0}
              title={count > 0 ? 'Nur leere Kategorien lassen sich löschen' : undefined}
              onConfirm={() => void remove()}
            >
              Löschen
            </ConfirmButton>
          </>
        )}
      </div>
    </div>
  )
}
