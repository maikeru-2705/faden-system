/** Game master tools: invitations, assignment, encounters, phases, interventions. */
import { useCommand, useNotify } from '../../../lib/gameContext.tsx'
import { useEffect, useState } from 'react'
import { defaultParticipants, type Command, type MusicAction, type UnitState, type GameState } from '@faden/game'
import type { Presence } from '../../../lib/useGame.ts'
import { SceneControls } from './SceneControls.tsx'
import { ExplorationControls } from './ExplorationControls.tsx'
import { RoundArea } from './RoundArea.tsx'
import { PlayersArea } from './PlayersArea.tsx'
import { EncounterArea, firstEncounter, type EncounterChoice } from './EncounterArea.tsx'
import { InterveneArea } from './InterveneArea.tsx'
import { contentFor } from '../../../lib/content.ts'

type Area = 'round' | 'exploration' | 'intervene' | 'encounter' | 'scene' | 'player'

const AREAS: Array<[Area, string]> = [
  ['round', 'Runde'],
  ['exploration', 'Erkundung'],
  ['intervene', 'Eingreifen'],
  ['encounter', 'Begegnung'],
  ['scene', 'Szene'],
  ['player', 'Spieler'],
]

interface Props {
  /** Start the scene music (E-102). */
  musicCommand?: (a: MusicAction) => Promise<string | null>
  state: GameState
  presence: Presence
  selection: UnitState | null
  undo: () => void
  relocate: boolean
  setRelocate: (v: boolean) => void
  /** Next click on a map tile places a marker (E-132); null = off. */
  placing: ((x: number, y: number) => void) | null
  setPlacing: (f: ((x: number, y: number) => void) | null) => void
}

export function GmPanel({ state: gameState, presence, selection, undo: undoStep, relocate, setRelocate, musicCommand, placing, setPlacing }: Props) {
  const command = useCommand()
  const message = useNotify()
  const c = contentFor(gameState)
  // Participants are shared by the encounter start and the exploration ("Kampf hier beginnen")
  const [participantChoice, setParticipants] = useState<string[] | null>(null)
  const [encounterChoice, setEncounterChoice] = useState<EncounterChoice>(firstEncounter)
  const [links, setLinks] = useState<Record<string, string>>({})
  const participants = (participantChoice ?? defaultParticipants(c, gameState)).filter((id) => c.characters.has(id))

  // Subtabs (E-88): during the round "Runde" first, otherwise "Begegnung" or "Spieler" as long as nobody is invited
  const [area, setArea] = useState<Area>(() =>
    gameState.encounter ? 'round' : gameState.exploration ? 'exploration' : presence.player.length ? 'encounter' : 'player',
  )
  const explorationRunning = !!gameState.exploration
  useEffect(() => {
    if (gameState.encounter) setArea('round')
    else if (explorationRunning) setArea('exploration')
  }, [gameState.encounter, explorationRunning])

  const execute = async (x: Command) => message(await command(x))

  return (
    <div className="gm-panel">
      <nav className="subtab" aria-label="Bereiche der Spielleitung">
        {AREAS.map(([k, t]) => (
          <button key={k} aria-pressed={area === k} onClick={() => setArea(k)}>
            {t}
          </button>
        ))}
      </nav>
      {area === 'round' && <RoundArea state={gameState} execute={execute} undo={undoStep} />}
      {area === 'exploration' && (
        <ExplorationControls
          state={gameState}
          execute={execute}
          participants={participants}
          setParticipants={setParticipants}
          placing={placing}
          setPlacing={setPlacing}
        />
      )}
      {area === 'scene' && <SceneControls state={gameState} presence={presence} execute={execute} musicCommand={musicCommand} />}
      {area === 'player' && <PlayersArea state={gameState} presence={presence} execute={execute} links={links} setLinks={setLinks} />}
      {area === 'encounter' && (
        <EncounterArea
          state={gameState}
          execute={execute}
          participantChoice={participantChoice}
          setParticipants={setParticipants}
          choice={encounterChoice}
          setChoice={setEncounterChoice}
        />
      )}
      {area === 'intervene' && <InterveneArea state={gameState} execute={execute} selection={selection} relocate={relocate} setRelocate={setRelocate} />}
    </div>
  )
}
