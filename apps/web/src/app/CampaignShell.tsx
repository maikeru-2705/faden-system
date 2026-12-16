/**
 * The frame of an open campaign: header with the view switch, music bar, connection dot and user menu, the message
 * bar, the settings dialog, and the routed views (the view is part of the address, lib/router.ts). The tactical
 * board itself is features/game/Game.tsx.
 */
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { HelpDialog } from '../features/help/HelpDialog.tsx'
import { WithBadge, waitingForApproval } from '../components/WithBadge.tsx'
import { CampaignHome } from '../features/home/CampaignHome.tsx'
import { exploredFree } from '@faden/game'
import { GameProvider } from '../lib/gameContext.tsx'
import { currentCampaign } from '../lib/api.ts'
import { useContentVersion } from '../lib/content.ts'
import { content } from '../lib/content.ts'
import { buildCampaignPath, navigate, useCampaignRoute, type View } from '../lib/router.ts'
import type { Game as GameStatus } from '../lib/useGame.ts'
import { Icon, type IconName } from '../components/Icon.tsx'
import { Game } from '../features/game/Game.tsx'
import { ConnectionBanner } from '../features/game/ConnectionBanner.tsx'
import { UserMenu } from '../features/game/UserMenu.tsx'
import { Workshop } from '../features/workshop/Workshop.tsx'
import { Characters } from '../features/characters/Characters.tsx'
import { MusicBar } from '../features/audio/MusicBar.tsx'
import { SettingsDialog } from '../features/settings/SettingsDialog.tsx'

// The notes (with the Markdown reader) load only when someone opens them
const NotesView = lazy(() => import('../features/vault/NotesView.tsx').then((m) => ({ default: m.NotesView })))

export function CampaignShell({ game }: { game: GameStatus }) {
  const { state: gameState, me, command } = game
  // New content from the server re-renders the whole frame (the content module is read everywhere)
  useContentVersion()
  const [message, setMessage] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const closeSettings = useCallback(() => setSettingsOpen(false), [])
  const isGm = me?.role === 'gm'
  // The view lives in the address (/c/<id>/spiel, /figuren, /notizen, /werkstatt/...), so Back and reload keep it.
  // Only the GM has a Werkstatt: for everybody else that address shows the game.
  const route = useCampaignRoute()
  const campaignId = currentCampaign().id
  const view: View = route?.view === 'workshop' && !isGm ? 'game' : (route?.view ?? 'game')
  const setView = useCallback((v: View) => navigate(buildCampaignPath(campaignId, v)), [campaignId])
  // A bare campaign address opens the home, unless something is running: then straight into the game
  const running = !!gameState.encounter || !!gameState.exploration
  const bare = route?.view === 'home' && !location.pathname.includes('/start')
  useEffect(() => {
    if (bare && running) navigate(buildCampaignPath(campaignId, 'game'), { replace: true })
  }, [bare, running, campaignId])
  useEffect(() => {
    if (route?.view === 'workshop' && !isGm) navigate(buildCampaignPath(campaignId, 'game'), { replace: true })
  }, [route?.view, isGm, campaignId])

  const encounter = gameState.encounter ? content.encounters.get(gameState.encounter) : undefined
  const explorationMap = gameState.exploration ? content.maps.get(gameState.exploration.map) : undefined
  const trackTitle = encounter ? encounter.name : gameState.encounter ? 'Kampf' : explorationMap ? explorationMap.name : 'Faden-System'
  const free = exploredFree(gameState)

  const views: Array<[View, string, IconName]> = [
    ['home', 'Start', 'door'],
    ['game', 'Spiel', 'map'],
    ['characters', 'Figuren', 'characters'],
    ['notes', 'Notizen', 'book'],
    ...(isGm ? ([['workshop', 'Werkstatt', 'workshop']] as Array<[View, string, IconName]>) : []),
  ]
  const names = () => Object.fromEntries(game.presence.player.map((p) => [p.id, p.name]))

  return (
    <GameProvider game={game} notify={setMessage}>
      <div className="game">
        <ConnectionBanner connected={game.connected} />
        <header className="header">
          <div className="title">
            <strong className="title-name">
              {view === 'home' ? 'Start' : view === 'workshop' ? 'Werkstatt' : view === 'characters' ? 'Figuren' : view === 'notes' ? 'Notizen' : trackTitle}
            </strong>
            {view === 'game' && gameState.encounter && (
              <span className={`phase ${gameState.phase}`}>
                {gameState.round === 0 ? 'Hinterhalt' : `Runde ${gameState.round}`} · {gameState.phase === 'player' ? 'Spielerphase' : 'Gegnerphase'}
              </span>
            )}
            {view === 'game' && free && <span className="phase exploration">Erkundung</span>}
          </div>
          <nav className="toggle" aria-label="Ansicht">
            {views.map(([a, text, symbol]) => (
              <button key={a} aria-pressed={view === a} onClick={() => setView(a)}>
                <Icon name={symbol} />
                <span>{a === 'characters' && isGm ? <WithBadge count={waitingForApproval(gameState)}>{text}</WithBadge> : text}</span>
              </button>
            ))}
          </nav>
          <div className="header-rightside">
            <MusicBar music={game.music} clockOffset={game.clockOffset} isGm={isGm} musicCommand={game.musicCommand} />
            <span
              className={`connection-dot ${game.connected ? 'on' : 'off'}`}
              title={game.connected ? 'verbunden' : 'verbinde …'}
              aria-label={game.connected ? 'verbunden' : 'Verbindung wird aufgebaut'}
              role="status"
            />
            <UserMenu name={me?.name ?? ''} role={isGm ? 'Spielleitung' : 'Spieler'} settings={() => setSettingsOpen(true)} help={() => setHelpOpen(true)} />
          </div>
        </header>

        {(message || game.error) && (
          <div className="message" role="alert">
            <Icon name="warning" />
            <span className="grow">{message ?? game.error}</span>
            <button
              className="quiet symbol"
              onClick={() => {
                setMessage(null)
                game.clearError()
              }}
              aria-label="Meldung schließen"
            >
              <Icon name="close" />
            </button>
          </div>
        )}

        <Game
          game={game}
          view={view}
          setView={setView}
          notify={setMessage}
          renderView={(startInGame) =>
            view === 'home' && me ? (
              <CampaignHome state={gameState} me={me} presence={game.presence} />
            ) : view === 'characters' && me ? (
              <Characters state={gameState} me={me} command={command} images={game.images} playerNames={names()} />
            ) : view === 'notes' ? (
              <Suspense fallback={null}>
                <NotesView />
              </Suspense>
            ) : view === 'workshop' && isGm ? (
              <Workshop state={gameState} music={game.music} startInGame={startInGame} />
            ) : null
          }
        />
        {helpOpen && <HelpDialog isGm={isGm} close={() => setHelpOpen(false)} />}
        <SettingsDialog open={settingsOpen} close={closeSettings} name={me?.name ?? ''} role={isGm ? 'Spielleitung' : 'Spieler'} />
      </div>
    </GameProvider>
  )
}
