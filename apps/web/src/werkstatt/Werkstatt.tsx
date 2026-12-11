/** Workshop of the GM: maps, encounters, scenes, abilities, images, exchange (milestone 2a, E-114, E-141). The GM maintains characters and enemies in “Figuren” (E-136). */
import { useState } from 'react'
import { EncounterEditor } from './BegegnungsEditor.tsx'
import { MapEditor } from './KartenEditor.tsx'
import { ImagesEditor } from './BilderEditor.tsx'
import { ScenesEditor } from './SzenenEditor.tsx'
import { AbilitiesEditor } from './FaehigkeitenEditor.tsx'
import { ExchangeEditor } from './AustauschEditor.tsx'
import type { MusicData } from '../verbindung.ts'
import type { Command, GameState } from '@faden/game'

export function Workshop({
  contentVersion: contentVersion,
  startInGame: startInGame,
  state: gameState,
  images: images,
  music: music,
  command: command,
}: {
  contentVersion: number
  startInGame: (encounter: string) => void
  state: GameState
  images: Record<string, number>
  music: MusicData | null
  command: (b: Command) => Promise<string | null>
}) {
  const [area, setArea] = useState<'maps' | 'encounters' | 'scenes' | 'abilities' | 'images' | 'austausch'>('maps')
  return (
    <div className="werkstatt">
      <div role="tablist" className="reiter werkstatt-reiter">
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
        <button role="tab" aria-selected={area === 'images'} onClick={() => setArea('images')}>
          Bilder
        </button>
        <button role="tab" aria-selected={area === 'austausch'} onClick={() => setArea('austausch')}>
          Austausch
        </button>
      </div>
      {area === 'maps' ? (
        <MapEditor contentVersion={contentVersion} images={images} />
      ) : area === 'encounters' ? (
        <EncounterEditor contentVersion={contentVersion} startInGame={startInGame} images={images} music={music} state={gameState} />
      ) : area === 'scenes' ? (
        <ScenesEditor contentVersion={contentVersion} images={images} music={music} />
      ) : area === 'abilities' ? (
        <AbilitiesEditor contentVersion={contentVersion} />
      ) : area === 'austausch' ? (
        <ExchangeEditor contentVersion={contentVersion} />
      ) : (
        <ImagesEditor state={gameState} images={images} command={command} />
      )}
    </div>
  )
}
