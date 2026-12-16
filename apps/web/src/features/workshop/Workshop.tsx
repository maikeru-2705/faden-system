/** Workshop of the GM: maps, encounters, scenes, abilities, images, exchange (milestone 2a, E-114, E-141). The GM maintains characters and enemies in “Figuren” (E-136). */
import { Tabs } from '../../components/Tabs.tsx'
import { currentCampaign } from '../../lib/api.ts'
import { navigate, useCampaignRoute, workshopAreaOf, workshopPath, type WorkshopArea } from '../../lib/router.ts'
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

const AREAS: Array<[WorkshopArea, string]> = [
  ['maps', 'Karten'],
  ['encounters', 'Begegnungen'],
  ['scenes', 'Szenen'],
  ['abilities', 'Fähigkeiten'],
  ['classes', 'Klassen'],
  ['images', 'Bilder'],
  ['effects', 'Klang & Effekte'],
  ['exchange', 'Austausch'],
  ['plugins', 'Plugins'],
  ['rules', 'Kampagne'],
]

export function Workshop({ startInGame, state: gameState, music }: { startInGame: (encounter: string) => void; state: GameState; music: MusicData | null }) {
  // The area is part of the address (/c/<id>/werkstatt/karten), so Back and reload keep it
  const area = workshopAreaOf(useCampaignRoute()?.sub ?? null)
  const setArea = (a: WorkshopArea) => navigate(workshopPath(currentCampaign().id, a))
  return (
    <div className="workshop">
      <Tabs className="workshop-tab" items={AREAS.map(([id, label]) => ({ id, label }))} value={area} onChange={setArea} />
      {area === 'maps' ? (
        <MapEditor />
      ) : area === 'encounters' ? (
        <EncounterEditor startInGame={startInGame} music={music} state={gameState} />
      ) : area === 'scenes' ? (
        <ScenesEditor music={music} />
      ) : area === 'abilities' ? (
        <AbilitiesEditor />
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
  )
}
