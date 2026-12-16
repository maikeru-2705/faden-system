/** Workshop of the GM: maps, encounters, scenes, abilities, images, exchange (milestone 2a, E-114, E-141). The GM maintains characters and enemies in “Figuren” (E-136). */
import { currentCampaign } from '../../lib/api.ts'
import { ItemsEditor } from './gear/ItemsEditor.tsx'
import { WeaponsEditor } from './gear/WeaponsEditor.tsx'
import { buildCampaignPath, navigate, useCampaignRoute, workshopAreaOf, workshopPath, type WorkshopArea } from '../../lib/router.ts'
import { EncounterEditor } from './encounters/EncounterEditor.tsx'
import { MapEditor } from './maps/MapEditor.tsx'
import { ImagesEditor } from './ImagesEditor.tsx'
import { ScenesEditor } from './ScenesEditor.tsx'
import { AbilitiesEditor } from './abilities/AbilitiesEditor.tsx'
import { ClassesEditor } from './ClassesEditor.tsx'
import { ExchangeEditor } from './ExchangeEditor.tsx'
import { EffectsEditor } from './EffectsEditor.tsx'
import { RulesEditor } from './RulesEditor.tsx'
import { PluginsEditor } from './plugins/PluginsEditor.tsx'
import type { MusicData } from '../../lib/useGame.ts'
import type { GameState } from '@faden/game'

/** The areas, grouped as the left rail shows them. Figures and enemies live in their own view (Figuren). */
const GROUPS: Array<{ title: string; areas: Array<[WorkshopArea, string]> }> = [
  {
    title: 'Welt',
    areas: [
      ['maps', 'Karten'],
      ['encounters', 'Begegnungen'],
      ['scenes', 'Szenen'],
    ],
  },
  {
    title: 'Regeln',
    areas: [
      ['classes', 'Klassen'],
      ['abilities', 'Fähigkeiten'],
      ['weapons', 'Waffen'],
      ['items', 'Gegenstände'],
    ],
  },
  {
    title: 'Medien',
    areas: [
      ['images', 'Bilder'],
      ['effects', 'Klang & Effekte'],
    ],
  },
  {
    title: 'Kampagne',
    areas: [
      ['rules', 'Begriffe & Titelbild'],
      ['plugins', 'Plugins'],
      ['exchange', 'Austausch'],
    ],
  },
]

export function Workshop({ startInGame, state: gameState, music }: { startInGame: (encounter: string) => void; state: GameState; music: MusicData | null }) {
  // The area is part of the address (/c/<id>/werkstatt/karten), so Back and reload keep it
  const area = workshopAreaOf(useCampaignRoute()?.sub ?? null)
  const setArea = (a: WorkshopArea) => navigate(workshopPath(currentCampaign().id, a))
  return (
    <div className="workshop">
      <nav className="workshop-rail" aria-label="Werkstatt">
        {GROUPS.map((g) => (
          <div key={g.title} className="workshop-group">
            <h2>{g.title}</h2>
            {g.areas.map(([id, label]) => (
              <button key={id} className="quiet" aria-current={id === area ? 'page' : undefined} onClick={() => setArea(id)}>
                {label}
              </button>
            ))}
          </div>
        ))}
        <div className="workshop-group">
          <h2>Figuren & Gegner</h2>
          <button className="quiet" onClick={() => navigate(buildCampaignPath(currentCampaign().id, 'characters'))}>
            Zu den Figuren
          </button>
        </div>
      </nav>
      <div className="workshop-body">
        {area === 'maps' ? (
          <MapEditor />
        ) : area === 'encounters' ? (
          <EncounterEditor startInGame={startInGame} music={music} state={gameState} />
        ) : area === 'scenes' ? (
          <ScenesEditor music={music} />
        ) : area === 'abilities' ? (
          <AbilitiesEditor />
        ) : area === 'weapons' ? (
          <WeaponsEditor />
        ) : area === 'items' ? (
          <ItemsEditor />
        ) : area === 'classes' ? (
          <ClassesEditor />
        ) : area === 'effects' ? (
          <EffectsEditor />
        ) : area === 'exchange' ? (
          <ExchangeEditor />
        ) : area === 'plugins' ? (
          <PluginsEditor />
        ) : area === 'rules' ? (
          <RulesEditor />
        ) : (
          <ImagesEditor state={gameState} />
        )}
      </div>
    </div>
  )
}
