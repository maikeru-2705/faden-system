/** Game master tools: invitations, assignment, encounters, phases, interventions. */
import { useCommand, useNotify } from '../../../lib/gameContext.tsx'
import { useEffect, useRef, useState } from 'react'
import { defaultParticipants, type Command, type MusicAction, type UnitState, type GameState } from '@faden/game'
import type { Presence } from '../../../lib/useGame.ts'
import { ChaptersArea } from './ChaptersArea.tsx'
import { ChronicleArea } from './ChronicleArea.tsx'
import { TradeControls } from './TradeControls.tsx'
import { BondsArea } from './BondsArea.tsx'
import { ConversationControls } from './ConversationControls.tsx'
import { SceneControls } from './SceneControls.tsx'
import { ExplorationControls } from './ExplorationControls.tsx'
import { RoundArea } from './RoundArea.tsx'
import { PlayersArea } from './PlayersArea.tsx'
import { EncounterArea, firstEncounter, type EncounterChoice } from './EncounterArea.tsx'
import { InterveneArea } from './InterveneArea.tsx'
import { contentFor } from '../../../lib/content.ts'
import { currentCampaign } from '../../../lib/api.ts'
import { gmAreaOf, gmPath, navigate, useCampaignRoute, type GmArea as Area } from '../../../lib/router.ts'

const AREAS: Array<[Area, string]> = [
  ['round', 'Runde'],
  ['exploration', 'Erkundung'],
  ['intervene', 'Eingreifen'],
  ['encounter', 'Begegnung'],
  ['scene', 'Szene'],
  ['conversation', 'Gespräch'],
  ['bonds', 'Bindungen'],
  ['trade', 'Handel'],
  ['chapters', 'Kapitel'],
  ['chronicle', 'Chronik'],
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
  // The area is part of the address (/c/<id>/spiel/sl/<area>); without one the fitting area is shown and written there
  const fitting: Area = gameState.encounter ? 'round' : gameState.exploration ? 'exploration' : presence.player.length ? 'encounter' : 'player'
  const route = useCampaignRoute()
  const area = gmAreaOf(route?.entry ?? null) ?? fitting
  const goTo = (next: Area, replace = false) => navigate(gmPath(currentCampaign().id, next), { replace })
  const setArea = (next: Area) => goTo(next)
  const explorationRunning = !!gameState.exploration
  const encounterRunning = !!gameState.encounter
  const mounted = useRef(false)
  useEffect(() => {
    // A fight or exploration that starts or ends moves the panel to its area (not on the first render: the address wins)
    if (!mounted.current) {
      mounted.current = true
      return
    }
    if (encounterRunning) goTo('round', true)
    else if (explorationRunning) goTo('exploration', true)
  }, [encounterRunning, explorationRunning])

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
      {area === 'conversation' && <ConversationControls state={gameState} execute={execute} />}
      {area === 'chapters' && <ChaptersArea state={gameState} execute={execute} />}
      {area === 'chronicle' && <ChronicleArea state={gameState} execute={execute} />}
      {area === 'trade' && <TradeControls state={gameState} execute={execute} />}
      {area === 'bonds' && <BondsArea state={gameState} execute={execute} />}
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
