/** Workshop of the GM: maps, encounters, scenes, abilities, images, exchange (milestone 2a, E-114, E-141). The GM maintains characters and enemies in “Figuren” (E-136). */
import { useState } from 'react'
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

export function Workshop({
  contentVersion,
  startInGame,
  state: gameState,
  music,
}: {
  contentVersion: number
  startInGame: (encounter: string) => void
  state: GameState
  music: MusicData | null
}) {
  const [area, setArea] = useState<'maps' | 'encounters' | 'scenes' | 'abilities' | 'classes' | 'images' | 'effects' | 'exchange' | 'plugins' | 'rules'>('maps')
  return (
    <div className="workshop">
      <div role="tablist" className="tab workshop-tab">
        <button role="tab" aria-selected={area === 'maps'} onClick={() => setArea('maps')}>
          Karten
        </button>
        <button role="tab" aria-selected={area === 'encounters'} onClick={() => setArea('encounters')}>
          Begegnungen
        </button>
        <button role="tab" aria-selected={area === 'scenes'} onClick={() => setArea('scenes')}>
          Szenen
        </button>
        <button role="tab" aria-selected={area === 'abilities'} onClick={() => setArea('abilities')}>
          Fähigkeiten
        </button>
        <button role="tab" aria-selected={area === 'classes'} onClick={() => setArea('classes')}>
          Klassen
        </button>
        <button role="tab" aria-selected={area === 'images'} onClick={() => setArea('images')}>
          Bilder
        </button>
        <button role="tab" aria-selected={area === 'effects'} onClick={() => setArea('effects')}>
          Klang & Effekte
        </button>
        <button role="tab" aria-selected={area === 'exchange'} onClick={() => setArea('exchange')}>
          Austausch
        </button>
        <button role="tab" aria-selected={area === 'plugins'} onClick={() => setArea('plugins')}>
          Plugins
        </button>
        <button role="tab" aria-selected={area === 'rules'} onClick={() => setArea('rules')}>
          Kampagne
        </button>
      </div>
      {area === 'maps' ? (
        <MapEditor contentVersion={contentVersion} />
      ) : area === 'encounters' ? (
        <EncounterEditor contentVersion={contentVersion} startInGame={startInGame} music={music} state={gameState} />
      ) : area === 'scenes' ? (
        <ScenesEditor contentVersion={contentVersion} music={music} />
      ) : area === 'abilities' ? (
        <AbilitiesEditor contentVersion={contentVersion} />
      ) : area === 'classes' ? (
        <ClassesEditor contentVersion={contentVersion} />
      ) : area === 'effects' ? (
        <EffectsEditor />
      ) : area === 'exchange' ? (
        <ExchangeEditor contentVersion={contentVersion} />
      ) : area === 'plugins' ? (
        <PluginsEditor contentVersion={contentVersion} />
      ) : area === 'rules' ? (
        <RulesEditor contentVersion={contentVersion} />
      ) : (
        <ImagesEditor state={gameState} />
      )}
    </div>
  )
}
