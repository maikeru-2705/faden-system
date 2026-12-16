/** Side panel of the active map tool: terrain palette, zone list or object settings. */
import type { GameMap } from '@faden/content'
import { GameIcon } from '../../../components/GameIcon.tsx'
import { terrainIcon } from '../../../lib/gameIcons.ts'
import { content, TERRAIN_STYLE } from '../../../lib/content.ts'
import { Icon } from '../../../components/Icon.tsx'
import { TOOLS, type Tool } from './model.ts'
import { ZoneList } from './ZoneList.tsx'
import { ObjectToolPanel, type ObjectTemplate } from './ObjectTool.tsx'

const PAINTS: Tool[] = ['brush', 'rectangle', 'fill', 'eyedropper']

export function ToolPanel(p: {
  tool: Tool
  map: GameMap
  terrain: string
  setTerrain: (id: string) => void
  activeZone: string | null
  setActiveZone: (id: string | null) => void
  objectTemplate: ObjectTemplate
  setObjectTemplate: (t: ObjectTemplate) => void
  change: (f: (k: GameMap) => GameMap) => void
}) {
  const [, name, , icon] = TOOLS.find(([w]) => w === p.tool)!
  return (
    <section className="panel">
      <h2 className="tool-title">
        <Icon name={icon} /> {name}
      </h2>
      {PAINTS.includes(p.tool) && (
        <div className="palette" role="radiogroup" aria-label="Gelände">
          {[...content.terrain.values()].map((g) => (
            <button
              key={g.id}
              role="radio"
              aria-checked={p.terrain === g.id}
              className={`swatch ${p.terrain === g.id ? 'selected' : ''}`}
              onClick={() => p.setTerrain(g.id)}
              title={g.name}
            >
              <span className="color-sample" style={{ background: TERRAIN_STYLE[g.id]?.fill }} />
              <GameIcon name={terrainIcon(g.id)} size={16} /> {g.name}
            </button>
          ))}
        </div>
      )}
      {p.tool === 'eraser' && <p className="hint">Der Radierer setzt Felder auf Ebene zurück.</p>}
      {p.tool === 'zone' && <ZoneList map={p.map} active={p.activeZone} setActive={p.setActiveZone} change={p.change} />}
      {p.tool === 'object' && <ObjectToolPanel map={p.map} template={p.objectTemplate} setTemplate={p.setObjectTemplate} />}
    </section>
  )
}
