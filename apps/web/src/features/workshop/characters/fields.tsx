/** Form building blocks shared by the character, enemy and category forms. */
import { useState, type ReactNode } from 'react'
import { Select } from '../../../components/Select.tsx'
import { Icon } from '../../../components/Icon.tsx'
import { STAT_KEYS } from '@faden/rules'
import { STAT_EXPLANATION } from '../../../lib/explanations.ts'
import { STAT_LABEL } from '../../characters/sheetData.ts'
import type { Category } from '@faden/content'
import { categoriesSorted } from './model.ts'

export const num = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? 0 : Math.trunc(Number(v)))
export const list = (v: string) =>
  v
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
export function Tile({ title: trackTitle, children, wide, help: helpText }: { title: string; children: ReactNode; wide?: boolean; help?: string }) {
  return (
    <label className={wide ? 'wide' : ''}>
      {trackTitle}
      {children}
      {helpText && <span className="muted small">{helpText}</span>}
    </label>
  )
}
export function Card({ title: trackTitle, children, hint }: { title: string; children: ReactNode; hint?: string }) {
  return (
    <fieldset className="workshop-card">
      <legend>{trackTitle}</legend>
      {hint && <p className="hint small">{hint}</p>}
      {children}
    </fieldset>
  )
}
export type Option = { id: string; name: string; text?: string; marker?: string }
/**
 * Selection of several IDs as small cards: chosen ones are at the top (with ×), below them a search field
 * that shows matching entries to add (Enter takes the first). Replaces the long checkbox lists.
 */
export function ChipSelect({
  options,
  selected,
  set,
  max,
  empty,
  placeholder,
}: {
  options: Option[]
  selected: readonly string[]
  set: (ids: string[]) => void
  max?: number
  empty?: string
  placeholder?: string
}) {
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const byId = new Map(options.map((o) => [o.id, o]))
  const full = max !== undefined && selected.length >= max
  const q = search.trim().toLowerCase()
  const hits = options.filter((o) => !selected.includes(o.id) && (!q || `${o.name} ${o.text ?? ''} ${o.marker ?? ''}`.toLowerCase().includes(q)))
  const add = (oid: string) => {
    set([...selected, oid])
    setSearch('')
  }
  return (
    <div className="chip-choice">
      <div className="chip-header">
        {max !== undefined && (
          <span className={`badge ${full ? 'gold' : ''}`}>
            {selected.length}/{max} belegt
          </span>
        )}
      </div>
      {selected.length > 0 ? (
        <ul className="chips">
          {selected.map((gid) => {
            const o = byId.get(gid)
            return (
              <li key={gid} className={`chip ${o ? '' : 'unknown'}`} title={o?.text}>
                <span className="chip-name">
                  <strong>{o?.name ?? gid}</strong>
                  {o?.marker && <span className="badge">{o.marker}</span>}
                </span>
                {o?.text ? <span className="chip-text">{o.text}</span> : !o && <span className="chip-text warn">nicht (mehr) verfügbar</span>}
                <button className="quiet symbol" aria-label={`${o?.name ?? gid} entfernen`} onClick={() => set(selected.filter((x) => x !== gid))}>
                  <Icon name="close" />
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="hint small">Noch nichts gewählt.</p>
      )}
      {!options.length ? (
        <p className="hint small">{empty ?? 'Nichts zur Auswahl.'}</p>
      ) : full ? (
        <p className="hint small">Alle Plätze belegt. Zum Tauschen erst eins entfernen.</p>
      ) : (
        <div className="chip-search">
          <Icon name="plus" />
          <input
            type="search"
            placeholder={placeholder ?? 'Hinzufügen: Name oder Wirkung suchen …'}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && hits[0]) {
                e.preventDefault()
                add(hits[0].id)
              } else if (e.key === 'Escape') setOpen(false)
            }}
            aria-label={placeholder ?? 'Hinzufügen'}
          />
          {open && (
            <ul className="chip-hit" role="listbox">
              {hits.slice(0, 60).map((o) => (
                <li key={o.id} role="option" aria-selected={false}>
                  <button onMouseDown={(e) => e.preventDefault()} onClick={() => add(o.id)}>
                    <span className="chip-name">
                      <strong>{o.name}</strong>
                      {o.marker && <span className="badge">{o.marker}</span>}
                    </span>
                    {o.text && <span className="chip-text">{o.text}</span>}
                  </button>
                </li>
              ))}
              {hits.length === 0 && <li className="hint small">Kein Treffer.</li>}
              {hits.length > 60 && <li className="hint small">… weiter eingrenzen ({hits.length} Treffer)</li>}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
/** The nine stats as cards: the result on the level (with a bar to the class cap), and base and growth to edit. */
export function StatsTable({
  base,
  growthRates,
  setBase,
  setGrowthRates,
  result,
  limit,
}: {
  base: Record<string, number>
  growthRates: Record<string, number>
  setBase: (k: string, v: number) => void
  setGrowthRates: (k: string, v: number) => void
  result?: Record<string, number>
  limit?: Record<string, number>
}) {
  return (
    <div className="stat-cards">
      {STAT_KEYS.map((s) => {
        const value = result?.[s]
        const cap = limit?.[s]
        const full = value !== undefined && cap !== undefined && value >= cap
        return (
          <div key={s} className={`stat-card stat-${s}`}>
            <div className="stat-card-head" title={STAT_EXPLANATION[s]}>
              <span className="stat-name">{STAT_LABEL[s]}</span>
              {value !== undefined && (
                <span className={`stat-value${full ? ' at-limit' : ''}`}>
                  {value}
                  {cap !== undefined && <small>/{cap}</small>}
                </span>
              )}
            </div>
            {value !== undefined && cap !== undefined && (
              <div className="stat-bar" aria-hidden="true">
                <span style={{ width: `${Math.min(100, (value / Math.max(1, cap)) * 100)}%` }} />
              </div>
            )}
            <div className="stat-inputs">
              <label>
                <span>Basis</span>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={base[s] ?? 0}
                  onChange={(e) => setBase(s, num(e.target.value))}
                  aria-label={`Basis ${STAT_LABEL[s]}`}
                />
              </label>
              <label>
                <span>Wachstum</span>
                <span className="unit-input">
                  <input
                    type="number"
                    min={0}
                    max={300}
                    step={5}
                    value={growthRates[s] ?? 0}
                    onChange={(e) => setGrowthRates(s, num(e.target.value))}
                    aria-label={`Wachstum ${STAT_LABEL[s]} in Prozent`}
                  />
                </span>
              </label>
            </div>
          </div>
        )
      })}
    </div>
  )
}
// ── Building blocks ────────────────────────────────────────────────────────────────
/** Choose the category of a character or template (only categories of the same kind). */
export function CategorySelect({ kind, value, set }: { kind: Category['kind']; value: string; set: (k: string) => void }) {
  const fitting = categoriesSorted().filter((k) => k.kind === kind)
  return (
    <Select value={value} onChange={(e) => set(e.target.value)}>
      {!fitting.some((k) => k.id === value) && <option value={value}>{value || '– wählen –'}</option>}
      {fitting.map((k) => (
        <option key={k.id} value={k.id}>
          {k.name}
        </option>
      ))}
    </Select>
  )
}
