/** Toolbar buttons shared by the map and encounter editors: undo/redo and zoom. */
import { Icon } from '../../components/Icon.tsx'
import type { useHistory } from './useHistory.ts'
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
