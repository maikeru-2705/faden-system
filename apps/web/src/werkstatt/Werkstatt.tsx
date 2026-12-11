/** Werkstatt der SL: Karten, Begegnungen, Szenen, Fähigkeiten, Bilder, Austausch (Meilenstein 2a, E-114, E-141). Figuren und Gegner pflegt die SL in „Figuren“ (E-136). */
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
  inhaltVersion: contentVersion,
  imSpielStarten: startInGame,
  stand: gameState,
  bilder: images,
  musik: music,
  befehl: command,
}: {
  inhaltVersion: number
  imSpielStarten: (encounter: string) => void
  stand: GameState
  bilder: Record<string, number>
  musik: MusicData | null
  befehl: (b: Command) => Promise<string | null>
}) {
  const [area, setArea] = useState<'karten' | 'begegnungen' | 'szenen' | 'faehigkeiten' | 'bilder' | 'austausch'>('karten')
  return (
    <div className="werkstatt">
      <div role="tablist" className="reiter werkstatt-reiter">
        <button role="tab" aria-selected={area === 'karten'} onClick={() => setArea('karten')}>
          Karten
        </button>
        <button role="tab" aria-selected={area === 'begegnungen'} onClick={() => setArea('begegnungen')}>
          Begegnungen
        </button>
        <button role="tab" aria-selected={area === 'szenen'} onClick={() => setArea('szenen')}>
          Szenen
        </button>
        <button role="tab" aria-selected={area === 'faehigkeiten'} onClick={() => setArea('faehigkeiten')}>
          Fähigkeiten
        </button>
        <button role="tab" aria-selected={area === 'bilder'} onClick={() => setArea('bilder')}>
          Bilder
        </button>
        <button role="tab" aria-selected={area === 'austausch'} onClick={() => setArea('austausch')}>
          Austausch
        </button>
      </div>
      {area === 'karten' ? (
        <MapEditor inhaltVersion={contentVersion} bilder={images} />
      ) : area === 'begegnungen' ? (
        <EncounterEditor inhaltVersion={contentVersion} imSpielStarten={startInGame} bilder={images} musik={music} stand={gameState} />
      ) : area === 'szenen' ? (
        <ScenesEditor inhaltVersion={contentVersion} bilder={images} musik={music} />
      ) : area === 'faehigkeiten' ? (
        <AbilitiesEditor inhaltVersion={contentVersion} />
      ) : area === 'austausch' ? (
        <ExchangeEditor inhaltVersion={contentVersion} />
      ) : (
        <ImagesEditor stand={gameState} bilder={images} befehl={command} />
      )}
    </div>
  )
}
