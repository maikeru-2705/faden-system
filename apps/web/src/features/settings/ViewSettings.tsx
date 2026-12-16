/** Settings › Ansicht: how the map looks. Stored in this browser. */
import { setTileIcons, useTileIcons } from '../../lib/viewSettings.ts'

export function ViewSettings() {
  const on = useTileIcons()
  return (
    <label className="setting-row">
      <span className="setting-label">Bilder auf Kartenfeldern</span>
      <input type="checkbox" checked={on} onChange={(e) => setTileIcons(e.target.checked)} aria-label="Bilder auf Kartenfeldern zeigen" />
      <span className="muted">Ein kleines Bild je Gelände (Baum im Wald, Burg auf der Festung …).</span>
    </label>
  )
}
