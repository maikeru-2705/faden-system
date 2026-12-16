/** Toolbar buttons shared by the editors: save/discard, undo/redo and zoom. */
import type { ReactNode } from 'react'
import { Icon } from '../../components/Icon.tsx'
import { inFormField, useKeyLayer } from '../../hooks/useKeyLayer.ts'
import { historyKey, type useHistory } from './useHistory.ts'
import type { useMapView } from '../game/map/useMapView.ts'

export function HistoryButtons({ history }: { history: Pick<ReturnType<typeof useHistory>, 'undo' | 'repeat' | 'canUndo' | 'canRedo'> }) {
  return (
    <>
      <button className="symbol" onClick={history.undo} disabled={!history.canUndo} title="Rückgängig (Strg+Z)" aria-label="Rückgängig">
        <Icon name="undo" />
      </button>
      <button className="symbol" onClick={history.repeat} disabled={!history.canRedo} title="Wiederholen (Strg+Y)" aria-label="Wiederholen">
        <Icon name="redo" />
      </button>
    </>
  )
}

/** `keys`: the editor also zooms with +, − and 0 (the map editor does). */
export function ZoomButtons({ view, keys = false }: { view: Pick<ReturnType<typeof useMapView>, 'zoomIn' | 'zoomOut' | 'fit' | 'zoomed'>; keys?: boolean }) {
  return (
    <>
      <button className="symbol" onClick={view.zoomIn} title={`Hineinzoomen (${keys ? '+, ' : ''}Mausrad)`} aria-label="Hineinzoomen">
        <Icon name="plus" />
      </button>
      <button className="symbol" onClick={view.zoomOut} title={`Herauszoomen (${keys ? '−, ' : ''}Mausrad)`} aria-label="Herauszoomen">
        <Icon name="minus" />
      </button>
      <button
        className="symbol"
        onClick={view.fit}
        disabled={!view.zoomed}
        title={`Ganze Karte${keys ? ' (0)' : ''}; mittlere Maustaste verschiebt`}
        aria-label="Ganze Karte zeigen"
      >
        <Icon name="fit" />
      </button>
    </>
  )
}

/**
 * Save and discard for one open entry, with the "ungespeichert" badge; Strg+S saves. Extra buttons go in as children.
 * The unsaved-changes guard itself is lib/dirty.ts (the editors register through their drafts).
 */
export function SaveBar({
  changed,
  save,
  discard,
  history,
  children,
}: {
  changed: boolean
  save: () => void
  discard: () => void
  /** Shows undo and redo, and Strg+Z / Strg+Y outside text fields (there the field's own undo applies). */
  history?: Pick<ReturnType<typeof useHistory>, 'undo' | 'repeat' | 'canUndo' | 'canRedo'>
  children?: ReactNode
}) {
  useKeyLayer(
    (ev) => {
      if (history && !inFormField(ev) && historyKey(ev, history)) return true
      if (!(ev.ctrlKey || ev.metaKey) || ev.key.toLowerCase() !== 's' || !changed) return false
      save()
      return true
    },
    { level: 'screen' },
  )
  return (
    <div className="button-row">
      <button className="primary" onClick={save} disabled={!changed} title="Strg+S">
        Speichern
      </button>
      <button onClick={discard} disabled={!changed}>
        Verwerfen
      </button>
      {changed && <span className="badge gold">ungespeichert</span>}
      {history && <HistoryButtons history={history} />}
      {children}
    </div>
  )
}
