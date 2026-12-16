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

/** The areas in three groups, so no row of tabs holds more than four: what runs now, the story, the group. */
const GROUPS: Array<{ id: string; label: string; areas: Array<[Area, string]> }> = [
  {
    id: 'flow',
    label: 'Ablauf',
    areas: [
      ['round', 'Runde'],
      ['exploration', 'Erkundung'],
      ['intervene', 'Eingreifen'],
      ['encounter', 'Begegnung'],
    ],
  },
  {
    id: 'story',
    label: 'Erzählung',
    areas: [
      ['scene', 'Szene'],
      ['conversation', 'Gespräch'],
      ['chapters', 'Kapitel'],
      ['chronicle', 'Chronik'],
    ],
  },
  {
    id: 'group',
    label: 'Gruppe',
    areas: [
      ['bonds', 'Bindungen'],
      ['trade', 'Handel'],
      ['player', 'Spieler'],
    ],
  },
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
  // A dot marks what has something going on: a running fight or exploration, drafts waiting in the chronicle
  const live: Partial<Record<Area, boolean>> = {
    round: !!gameState.encounter,
    exploration: !!gameState.exploration,
    chronicle: (gameState.chronicleDrafts ?? []).length > 0,
  }
  const group = GROUPS.find((g) => g.areas.some(([k]) => k === area)) ?? GROUPS[0]!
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
      <nav className="gm-nav" aria-label="Bereiche der Spielleitung">
        <div className="gm-groups">
          {GROUPS.map((g) => (
            <button key={g.id} className="gm-group" aria-pressed={g.id === group.id} onClick={() => setArea(g.areas[0]![0])}>
              {g.label}
              {g.id !== group.id && g.areas.some(([k]) => live[k]) && <span className="gm-live" aria-label="aktiv" />}
            </button>
          ))}
        </div>
        <div className="gm-areas">
          {group.areas.map(([k, t]) => (
            <button key={k} className="gm-area" aria-pressed={area === k} onClick={() => setArea(k)}>
              {t}
              {live[k] && <span className="gm-live" aria-label="aktiv" />}
            </button>
          ))}
        </div>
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
