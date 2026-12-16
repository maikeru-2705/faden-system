/** The game screen: header, map with command menu, side panel (UI rework E-88 to E-90). */
import { GameProvider } from '../../lib/gameContext.tsx'
import { useCommand, useNotify } from '../../lib/gameContext.tsx'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { manhattan, type Strike } from '@faden/rules'
import {
  attackRange,
  threat,
  moveRange,
  exploredFree,
  explorationRange,
  staffRange,
  canAct,
  range,
  victoryState,
  type UnitState,
  type StoredEvent,
} from '@faden/game'
import { inCampaign, currentCampaign, platform } from '../../lib/api.ts'
import { buildCampaignPath, navigate, useCampaignRoute, type View } from '../../lib/router.ts'
import { Tabs } from '../../components/Tabs.tsx'
import { UnitPanel } from './UnitPanel.tsx'
import { UnitDetails } from './unitDetails/UnitDetails.tsx'
import { content, contentFor } from '../../lib/content.ts'
import { FADE_OUT_MS, GameMap, type Areas } from './map/GameMap.tsx'
import { LogPanel } from './LogPanel.tsx'
import { GmPanel } from './gm/GmPanel.tsx'
import type { Game as GameStatus } from '../../lib/useGame.ts'
import { Workshop } from '../workshop/Workshop.tsx'
import { Characters } from '../characters/Characters.tsx'
import { LevelUp } from '../characters/LevelUp.tsx'
import { MusicBar } from '../audio/MusicBar.tsx'
import { TargetAnnouncement } from './TargetAnnouncement.tsx'
import { CombatScene, readSceneSetting, ScenePrewarm } from '../combat/CombatScene.tsx'
import { CombatDialogue, useCombatDialogues } from '../combat/CombatDialogue.tsx'
import { OutcomeOverlay } from './OutcomeOverlay.tsx'
import { musicQuiet } from '../audio/useMusicPlayback.ts'
import { CommandMenu, attackable, type MenuMode } from './CommandMenu.tsx'
import { PhaseBanner, EdgeHints, useEventSounds } from './Feedback.tsx'
import { SceneDisplay } from './Scenes.tsx'
import { CheckRequests } from './CheckRequests.tsx'
import { PluginFrame, pluginsIn } from './PluginFrame.tsx'
import { loadSounds, sfx } from '../audio/sfx.ts'
import { Icon, type IconName } from '../../components/Icon.tsx'
import { EmptyState } from '../../components/EmptyState.tsx'
import { Help } from '../../components/Help.tsx'
import { SettingsDialog } from '../settings/SettingsDialog.tsx'
import { inFormField, useKeyLayer } from '../../hooks/useKeyLayer.ts'
import { isUnitImageKey } from '@faden/shared'
import { useVault, vault } from '../vault/vaultStore.ts'

// The notes (with the Markdown reader) load only when someone opens them
const NotesView = lazy(() => import('../vault/NotesView.tsx').then((m) => ({ default: m.NotesView })))

type Tab = 'unit' | 'log' | 'gm' | 'notes' | `plugin:${string}`

export function Game({ game }: { game: GameStatus }) {
  const { state: gameState, me, command } = game
  const [selection, setSelection] = useState<string | null>(null)
  /** Exploration: last dragged character, so the bar offers doors and chests next to it. */
  const [last, setLast] = useState<string | null>(null)
  const [target, setTarget] = useState<string | null>(null)
  const [showThreat, setShowThreat] = useState(false)
  const [relocate, setRelocate] = useState(false)
  // Place marker (E-132): the next click on a tile
  const [placing, setPlacingRaw] = useState<{ f: (x: number, y: number) => void } | null>(null)
  const setPlacing = useCallback((f: ((x: number, y: number) => void) | null) => setPlacingRaw(f ? { f } : null), [])
  const [message, setMessage] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('unit')
  const [menuOpen, setMenuOpen] = useState(false)
  const [mode, setMode] = useState<MenuMode>('menu')
  const [preview, setPreview] = useState<string[] | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const closeSettings = useCallback(() => setSettingsOpen(false), [])
  const targetAnnouncementBefore = useRef<boolean | undefined>(undefined)
  const isGm = me?.role === 'gm'
  // The view lives in the address (/c/<id>/spiel, /figuren, /notizen, /werkstatt/...), so Back and reload keep it.
  // Only the GM has a Werkstatt: for everybody else that address shows the game.
  const route = useCampaignRoute()
  const campaignId = currentCampaign().id
  const view: View = route?.view === 'workshop' && !isGm ? 'game' : (route?.view ?? 'game')
  const setView = useCallback((v: View) => navigate(buildCampaignPath(campaignId, v)), [campaignId])
  useEffect(() => {
    if (route?.view === 'workshop' && !isGm) navigate(buildCampaignPath(campaignId, 'game'), { replace: true })
  }, [route?.view, isGm, campaignId])
  // Plugin interfaces beside the map: for everyone, and those only the GM sees
  const frames = [
    ...pluginsIn(content.ownPlugins, content.packs, 'game').map((p) => ({ p, slot: 'game' as const })),
    ...(isGm ? pluginsIn(content.ownPlugins, content.packs, 'gm').filter((p) => !(p.slots ?? ['game']).includes('game')) : []).map((p) => ({
      p,
      slot: 'gm' as const,
    })),
  ]
  const frame = frames.find((f) => tab === `plugin:${f.p.id}`)
  const viewer = useMemo(() => (me ? { role: me.role, id: me.id, name: me.name } : null), [me])
  const controllable = useCallback((e: UnitState) => isGm || (e.side === 'player' && e.playerId === me?.id), [isGm, me?.id])
  const selected = selection ? (gameState.units[selection] ?? null) : null
  const barCharacter = [selected, last ? gameState.units[last] : undefined].find((e): e is UnitState => !!e && e.active && controllable(e)) ?? null
  // Status screen (E-116): players view allied units, the GM all
  const [details, setDetails] = useState<string | null>(null)
  const mayView = (u: UnitState) => isGm || u.side === 'player'
  const detailUnit = details ? gameState.units[details] : undefined
  const closeDetails = useCallback(() => setDetails(null), [])
  // Exploration (E-132): drag freely, no command menu
  const free = exploredFree(gameState)
  const canNow =
    !free &&
    !!selected &&
    !gameState.deployment &&
    controllable(selected) &&
    canAct(content, selected) &&
    !selected.hasActed &&
    (isGm || gameState.phase === 'player')

  // Close the menu when the unit is done or the selection changes
  useEffect(() => {
    if (!canNow) {
      setMenuOpen(false)
      setMode('menu')
    }
  }, [canNow])
  // After dragging, the menu opens by itself
  const movedBefore = useRef(false)
  useEffect(() => {
    if (selected?.hasMoved && !movedBefore.current && canNow) setMenuOpen(true)
    movedBefore.current = !!selected?.hasMoved
  }, [selected?.hasMoved, canNow])

  // Esc closes the menu or goes back one step
  // Only reached when no dialog or fight scene is open above the game (useKeyLayer)
  useKeyLayer(
    (e) => {
      if (inFormField(e)) return false
      // "R": status of the selected unit
      if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey && selected && mayView(selected)) {
        setDetails((d) => (d ? null : selected.id))
        return true
      }
      if (e.key !== 'Escape') return false
      if (details) setDetails(null)
      else if (target) setTarget(null)
      else if (mode !== 'menu') setMode('menu')
      else if (selected && canNow && selected.hasMoved && selected.before) {
        // "B": take back the turn (E-109)
        setMenuOpen(false)
        void command({ type: 'undo_turn', id: selected.id }).then(setMessage)
      } else if (menuOpen) setMenuOpen(false)
      else setSelection(null)
      return true
    },
    { level: 'screen' },
  )

  const baseContent = content
  const areas: Areas = useMemo(() => {
    const empty: Areas = { movement: new Set(), attack: new Set(), threat: new Set(), targets: new Set() }
    if (!gameState.map) return empty
    const c = contentFor(gameState, baseContent)
    if (showThreat) empty.threat = threat(c, gameState, gameState.phase === 'player' ? 'enemy' : 'player')
    if (!selected || !selected.active) return empty
    if (free) {
      if (controllable(selected) && (isGm || !gameState.exploration?.locked)) {
        empty.movement = new Set(explorationRange(c, gameState, selected.id, isGm).keys())
        empty.movement.delete(`${selected.x},${selected.y}`)
        empty.withoutColor = true
      }
      return empty
    }
    // Deployment (E-104): show starting tiles
    if (gameState.deployment) {
      if (controllable(selected) && selected.side === 'player')
        empty.movement = new Set(gameState.deployment.filter((k) => k !== `${selected.x},${selected.y}`))
      return empty
    }
    // Canto (E-99): remaining movement after the action
    if (controllable(selected) && selected.hasActed && (selected.rest ?? 0) > 0) {
      empty.movement = new Set(moveRange(c, gameState, selected.id).keys())
      empty.movement.delete(`${selected.x},${selected.y}`)
      return empty
    }
    if (controllable(selected) && !selected.hasActed && !selected.downed) {
      if (!selected.hasMoved && !menuOpen) {
        empty.movement = new Set(moveRange(c, gameState, selected.id).keys())
        empty.movement.delete(`${selected.x},${selected.y}`)
        empty.attack = attackRange(c, gameState, selected.id)
        empty.healing = staffRange(c, gameState, selected.id)
      }
      if (!menuOpen || mode === 'attack') {
        const [min, max] = range(c, gameState, selected.id)
        for (const u of Object.values(gameState.units)) {
          if (!u.active || u.side === selected.side) continue
          const d = manhattan(selected, u)
          if (d >= min && d <= max) empty.targets.add(`${u.x},${u.y}`)
        }
        if (mode === 'attack') for (const u of attackable(gameState, selected)) empty.targets.add(`${u.x},${u.y}`)
      }
    }
    return empty
  }, [gameState, selected, showThreat, baseContent, menuOpen, mode, free, isGm, controllable])

  const onUnit = (id: string) => {
    const u = gameState.units[id]
    if (!u) return
    // Deployment: clicking a second own unit = swap
    if (
      gameState.deployment &&
      selected &&
      selected.id !== id &&
      controllable(selected) &&
      u.side === 'player' &&
      gameState.deployment.includes(`${u.x},${u.y}`)
    ) {
      void command({ type: 'deploy', id: selected.id, x: u.x, y: u.y }).then(setMessage)
      setSelection(null)
      return
    }
    // Click an enemy while an own unit is selected: target → forecast
    if (selected && controllable(selected) && u.side !== selected.side) {
      if (canNow && attackable(gameState, selected).some((x) => x.id === id)) {
        setTarget(id)
        setMode('attack')
        setMenuOpen(true)
        return
      }
      if (!controllable(u)) {
        setSelection(id)
        setTarget(null)
        setMenuOpen(false)
        return
      }
    }
    // Exploration (E-134): clicking again clears the selection
    if (free && id === selection) {
      setSelection(null)
      return
    }
    // Click the selected own unit again: command menu in place
    if (id === selection && canNow) {
      setMenuOpen((o) => !o)
      setMode('menu')
      return
    }
    setSelection(id)
    setTarget(null)
    setRelocate(false)
    setMenuOpen(false)
    setMode('menu')
    setTab((r) => (r === 'gm' && isGm ? 'gm' : 'unit'))
  }

  const onTile = async (x: number, y: number) => {
    if (placing && isGm) {
      placing.f(x, y)
      return
    }
    if (relocate && selected && isGm) {
      setRelocate(false)
      setMessage(await command({ type: 'gm_unit', id: selected.id, patch: { x, y } }))
      return
    }
    const onto = Object.values(gameState.units).find((u) => u.active && u.x === x && u.y === y)
    if (onto) return onUnit(onto.id)
    if (gameState.deployment && selected && areas.movement.has(`${x},${y}`)) {
      setMessage(await command({ type: 'deploy', id: selected.id, x, y }))
      return
    }
    if (selected && areas.movement.has(`${x},${y}`)) {
      const m = await command(free ? { type: 'explore_move', id: selected.id, x, y } : { type: 'move', id: selected.id, x, y })
      setMessage(m)
      // Exploration (E-134): one click, one move; afterwards the character is deselected again (the bar keeps offering doors etc.)
      if (free && !m) {
        setLast(selected.id)
        setSelection(null)
      }
      return
    }
    if (menuOpen) {
      setMenuOpen(false)
      setMode('menu')
      setTarget(null)
      return
    }
    setSelection(null)
    setTarget(null)
  }

  const encounter = gameState.encounter ? content.encounters.get(gameState.encounter) : undefined
  const explorationMap = gameState.exploration ? content.maps.get(gameState.exploration.map) : undefined
  const trackTitle = encounter ? encounter.name : gameState.encounter ? 'Kampf' : explorationMap ? explorationMap.name : 'Faden-System'
  const own = Object.values(gameState.units).filter((e) => e.active && e.side === 'player' && e.playerId === me?.id)
  // Combat dialogues (E-133): before the combat scene
  const dialogue = useCombatDialogues(game.log, gameState, game.images)
  // The map shows damage, defeats etc. only once dialogue and combat scene are over (E-137)
  const [shownUntil, setShownUntil] = useState<number | null>(null)
  const mapStateBefore = useRef(gameState)
  const frozen =
    !!dialogue.current || (shownUntil !== null && game.log.some((e) => e.seq > shownUntil && (e.event.type === 'combat' || e.event.type === 'dialogue/shown')))
  if (!frozen) mapStateBefore.current = gameState
  const mapState = frozen ? mapStateBefore.current : gameState
  const hits = useHits(game.log, frozen ? null : shownUntil)
  // Victory/defeat (E-139): only once the map has caught up and the defeated unit has faded; then sound and overlay.
  // When loading an already decided encounter: immediately, without sound. Called by the GM: immediately.
  const mapOutcome = mapState.outcome ?? null
  const [showOutcome, setShowOutcome] = useState(!!mapOutcome)
  const outcomeBefore = useRef(mapOutcome)
  useEffect(() => {
    const before = outcomeBefore.current
    outcomeBefore.current = mapOutcome
    if (!mapOutcome) {
      setShowOutcome(false)
      // After closing: first wait for the stop or the pre-fight music from the server, then audible again (E-140)
      const t = setTimeout(() => musicQuiet(false), before ? 1000 : 0)
      return () => clearTimeout(t)
    }
    if (before) {
      // already decided (e.g. page reloaded): overlay immediately, music silent, no fanfare
      musicQuiet(true)
      return setShowOutcome(true)
    }
    const t = setTimeout(
      () => {
        // Music stops, fanfare and overlay arrive – all at the same moment (E-140)
        musicQuiet(true)
        setShowOutcome(true)
        sfx(mapOutcome.kind === 'victory' ? 'victory' : 'defeat')
      },
      mapOutcome.auto ? FADE_OUT_MS + 150 : 0,
    )
    return () => clearTimeout(t)
  }, [mapOutcome])
  // A portrait for warming up the combat scene (E-106)
  const portraitKey = Object.keys(game.images).find((k) => isUnitImageKey(k))
  const prewarmImage = portraitKey ? inCampaign(`/images/${portraitKey}?v=${game.images[portraitKey]}`) : null
  useEventSounds(game.log)
  useEffect(() => {
    if (gameState.targetAnnouncement && targetAnnouncementBefore.current !== true) sfx('objective')
    targetAnnouncementBefore.current = !!gameState.targetAnnouncement
  }, [gameState.targetAnnouncement])
  useEffect(() => void loadSounds(), [])
  // The vault: this browser's notes folder for the campaign; a note asked for elsewhere opens the notes view
  useEffect(() => void vault.init(), [])
  const { wanted } = useVault()
  useEffect(() => {
    // Unless the notes panel beside the map is open: it shows the note itself
    if (wanted && !(view === 'game' && tab === 'notes')) setView('notes')
  }, [wanted, view, tab, setView])

  const views: Array<[View, string, IconName]> = [
    ['game', 'Spiel', 'map'],
    ['characters', 'Figuren', 'characters'],
    ['notes', 'Notizen', 'book'],
    ...(isGm ? ([['workshop', 'Werkstatt', 'workshop']] as Array<[View, string, IconName]>) : []),
  ]

  return (
    <GameProvider game={game} notify={setMessage}>
      <div className="game">
        <header className="header">
          <div className="title">
            <strong className="title-name">
              {view === 'workshop' ? 'Werkstatt' : view === 'characters' ? 'Figuren' : view === 'notes' ? 'Notizen' : trackTitle}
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
                <span>{text}</span>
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
            <UserMenu name={me?.name ?? ''} role={isGm ? 'Spielleitung' : 'Spieler'} settings={() => setSettingsOpen(true)} />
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

        {view === 'game' && gameState.encounter && <TargetBar state={gameState} />}
        {view === 'game' && free && <ExplorationBar state={gameState} selected={barCharacter} isGm={isGm} />}
        {view === 'game' && gameState.deployment && (
          <div className="deployment-strip" role="status">
            <strong>Aufstellung</strong>
            <span className="grow">Eigene Einheit wählen, dann ein Startfeld oder eine andere eigene Einheit (tauschen). Die SL beginnt den Kampf.</span>
            {isGm && (
              <button className="primary" onClick={async () => setMessage(await command({ type: 'begin_combat' }))}>
                Kampf beginnen
              </button>
            )}
          </div>
        )}
        {me && <CheckRequests state={gameState} me={me} />}
        <LevelUp log={game.log} state={gameState} />
        {dialogue.current && <CombatDialogue key={dialogue.current.seq} dialogue={dialogue.current} done={dialogue.further} />}
        <CombatScene log={game.log} state={gameState} critAnimations={game.critAnimations} paused={!!dialogue.current} shownUntil={setShownUntil} />
        <ScenePrewarm image={prewarmImage} />
        {view === 'game' && <PhaseBanner state={gameState} />}
        {view === 'game' && gameState.encounter && gameState.targetAnnouncement && <TargetAnnouncement state={gameState} />}
        <EdgeHints log={game.log} state={gameState} myName={me?.name} />
        {view !== 'workshop' && <SceneDisplay state={gameState} isGm={isGm} names={Object.fromEntries(game.presence.player.map((p) => [p.id, p.name]))} />}
        <SettingsDialog open={settingsOpen} close={closeSettings} name={me?.name ?? ''} role={isGm ? 'Spielleitung' : 'Spieler'} />
        {view === 'characters' && me ? (
          <Characters
            state={gameState}
            me={me}
            command={command}
            images={game.images}
            contentVersion={game.contentVersion}
            playerNames={Object.fromEntries(game.presence.player.map((p) => [p.id, p.name]))}
          />
        ) : view === 'notes' ? (
          <Suspense fallback={null}>
            <NotesView />
          </Suspense>
        ) : view === 'workshop' && isGm ? (
          <Workshop
            contentVersion={game.contentVersion}
            state={gameState}
            music={game.music}
            startInGame={async (id) => {
              setView('game')
              setSelection(null)
              setTarget(null)
              setMessage(await command({ type: 'start_encounter', encounter: id }))
            }}
          />
        ) : (
          <main className="stage">
            <GameMap
              state={mapState}
              selection={selection}
              areas={areas}
              controllable={controllable}
              onTile={onTile}
              onUnit={onUnit}
              showThreat={showThreat}
              setShowThreat={setShowThreat}
              own={own}
              hits={hits}
              overlay={
                mapOutcome && showOutcome ? (
                  <OutcomeOverlay outcome={mapOutcome} isGm={!!isGm} finish={async () => setMessage(await command({ type: 'end_encounter' }))} />
                ) : null
              }
              preview={menuOpen ? preview : null}
              isGm={isGm}
              emptyText={
                isGm ? 'Noch keine Begegnung. Starte sie im Reiter „SL“ oder in der Werkstatt.' : 'Noch keine Begegnung. Die Spielleitung startet sie gleich.'
              }
              menu={
                menuOpen && selected && canNow && !gameState.outcome
                  ? {
                      x: selected.x,
                      y: selected.y,
                      content: (
                        <CommandMenu
                          state={gameState}
                          e={selected}
                          mode={mode}
                          setMode={setMode}
                          target={target}
                          setTarget={setTarget}
                          close={() => {
                            setMenuOpen(false)
                            setMode('menu')
                            setTarget(null)
                          }}
                          more={() => {
                            setMenuOpen(false)
                            setTab('unit')
                          }}
                          setPreview={setPreview}
                          details={() => setDetails(selected.id)}
                        />
                      ),
                    }
                  : null
              }
            />
            <aside className="side">
              <Tabs
                items={[
                  { id: 'unit', label: 'Einheit' },
                  { id: 'log', label: 'Protokoll' },
                  ...(isGm ? [{ id: 'gm' as const, label: 'SL' }] : []),
                  { id: 'notes', label: 'Notizen' },
                  ...frames.map(({ p }) => ({ id: `plugin:${p.id}` as const, label: p.name })),
                ]}
                value={tab}
                onChange={setTab}
              />
              {frame && viewer && <PluginFrame plugin={frame.p} slot={frame.slot} state={gameState} viewer={viewer} />}
              {tab === 'unit' &&
                (selected ? (
                  <UnitPanel
                    state={gameState}
                    unit={selected}
                    target={target}
                    setTarget={setTarget}
                    controllable={controllable(selected)}
                    {...(mayView(selected) ? { details: () => setDetails(selected.id) } : {})}
                  />
                ) : (
                  <EmptyState icon="map">
                    {free ? (
                      <>
                        Eigene Figur anklicken, dann ein Feld.{' '}
                        <Help>
                          Erkundung läuft ohne Züge. Nach dem Schritt ist die Figur abgewählt. Türen und Truhen öffnet ihr in der Leiste oben, wenn ihr daneben
                          steht.
                        </Help>
                      </>
                    ) : gameState.map ? (
                      <>
                        Eigene Einheit anklicken.{' '}
                        <Help>
                          Blau zeigt, wohin sie kann, Rot, wen sie erreicht. Nach dem Ziehen erscheinen die Befehle neben ihr; noch einmal anklicken öffnet sie
                          an Ort und Stelle.
                        </Help>
                      </>
                    ) : isGm ? (
                      'Im Reiter „SL“ Spieler einladen und eine Begegnung starten.'
                    ) : (
                      'Warte, bis die Spielleitung die Begegnung startet.'
                    )}
                  </EmptyState>
                ))}
              {tab === 'notes' && (
                <Suspense fallback={null}>
                  <NotesView compact />
                </Suspense>
              )}
              {tab === 'log' && me && <LogPanel state={gameState} log={game.log} me={me} presence={game.presence} />}
              {tab === 'gm' && isGm && (
                <GmPanel
                  state={gameState}
                  presence={game.presence}
                  selection={selected}
                  undo={game.undo}
                  relocate={relocate}
                  setRelocate={setRelocate}
                  musicCommand={game.musicCommand}
                  placing={placing?.f ?? null}
                  setPlacing={setPlacing}
                />
              )}
            </aside>
            {detailUnit && mayView(detailUnit) && <UnitDetails state={gameState} e={detailUnit} close={closeDetails} />}
          </main>
        )}
      </div>
    </GameProvider>
  )
}

/** User menu in the header: name, role, log out. */
function UserMenu({ name, role, settings }: { name: string; role: string; settings: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  return (
    <div className="user-menu" ref={ref}>
      <button className="quiet" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="person" />
        <span className="user-name">{name}</span>
      </button>
      {open && (
        <div className="collapsible" role="menu">
          <p className="collapsible-header">
            <strong>{name}</strong>
            <br />
            <span className="muted">
              {role} · {currentCampaign().name}
            </span>
          </p>
          <a role="menuitem" className="button quiet" href="/">
            <Icon name="left" /> Zur Übersicht
          </a>
          <button
            role="menuitem"
            className="quiet"
            onClick={() => {
              setOpen(false)
              settings()
            }}
          >
            <Icon name="gear" /> Einstellungen
          </button>
          <button role="menuitem" className="quiet" onClick={() => platform.logout().finally(() => (location.href = '/'))}>
            <Icon name="logout" /> Abmelden
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * Briefly show hits on the markers (flash and number, E-90). Fights only once dialogue and combat scene are over
 * (`bis` = shown up to then, null = not yet), gambits immediately.
 */
function useHits(log: StoredEvent[], until: number | null) {
  const seen = useRef<number | null>(null)
  const [hits, setHits] = useState<Record<string, { text: string; crit: boolean; n: number }>>({})
  // One timer for hiding the markers: a new hit restarts it (the old one would wipe the new markers early)
  const away = useRef<ReturnType<typeof setTimeout>>()
  const show = useCallback((x: Record<string, { text: string; crit: boolean; n: number }>) => {
    setHits(x)
    clearTimeout(away.current)
    away.current = setTimeout(() => setHits({}), 1300)
  }, [])
  useEffect(() => () => clearTimeout(away.current), [])
  useEffect(() => {
    const last = log.at(-1)?.seq ?? 0
    if (seen.current === null) {
      seen.current = last
      return
    }
    // After "take back" the log is shorter: continue counting from there
    if (last < seen.current) seen.current = last
    // Gambits (E-96) show their hits on the map immediately
    const gambits = log.filter((e) => e.seq > seen.current! && e.event.type === 'action/effect' && !!e.event.hits?.length)
    if (gambits.length) {
      const x: Record<string, { text: string; crit: boolean; n: number }> = {}
      for (const e of gambits) {
        const w = e.event as Extract<typeof e.event, { type: 'action/effect' }>
        for (const t of w.hits ?? []) x[t.id] = { text: t.hit ? (t.damage > 0 ? `−${t.damage}` : (t.status ?? 'Treffer')) : 'Verfehlt', crit: false, n: e.seq }
      }
      show(x)
      sfx(Object.values(x).some((t) => t.text !== 'Verfehlt') ? 'hit' : 'miss')
    }
    seen.current = Math.max(seen.current, last)
  }, [log, show])

  // Fights: as soon as the map catches up (after dialogue and combat scene)
  const combatUntil = useRef<number | null>(null)
  useEffect(() => {
    if (until === null) return
    const before = combatUntil.current
    combatUntil.current = until
    if (before === null) return // first state: show nothing old
    const isNew = log.filter((e) => e.seq > before && e.seq <= until && e.event.type === 'combat')
    if (isNew.length === 0) return
    // With a combat scene it sounded there; without one the hit sounds on the map
    const withoutScene = readSceneSetting() === 'off'
    const t = setTimeout(() => {
      const x: Record<string, { text: string; crit: boolean; n: number }> = {}
      for (const e of isNew) {
        const k = e.event as Extract<typeof e.event, { type: 'combat' }>
        for (const [who, id] of [
          ['attacker', k.defender],
          ['defender', k.attacker],
        ] as const) {
          const strikesList = k.strikes.filter((s: Strike) => s.by === who)
          if (!strikesList.length) continue
          const damage = strikesList.reduce((a: number, s: Strike) => a + (s.hit ? s.damage : 0), 0)
          x[id] = { text: damage > 0 ? `−${damage}` : 'Verfehlt', crit: strikesList.some((s: Strike) => s.crit && s.hit), n: e.seq }
        }
      }
      show(x)
      // Without a combat scene the hit sounds on the map
      if (withoutScene) {
        const stats = Object.values(x)
        sfx(stats.some((w) => w.crit) ? 'crit' : stats.some((w) => w.text !== 'Verfehlt') ? 'hit' : 'miss')
      }
    }, 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [until])
  return hits
}

/** Exploration (E-132): notice, lock and doors/chests/levers next to the selected character. */
function ExplorationBar({ state: gameState, selected, isGm }: { state: GameStatus['state']; selected: UnitState | null; isGm: boolean }) {
  const command = useCommand()
  const message = useNotify()
  const map = gameState.map ? content.maps.get(gameState.map) : undefined
  const near =
    selected && map
      ? map.objects.filter(
          (o) =>
            ['door', 'chest', 'lever'].includes(o.kind) &&
            manhattan(selected, { x: o.tile[0], y: o.tile[1] }) <= 1 &&
            !gameState.opened.includes(`${o.tile[0]},${o.tile[1]}`) &&
            (o.kind !== 'door' || o.closed),
        )
      : []
  const doIt = { door: 'öffnen', chest: 'öffnen', lever: 'umlegen' } as Record<string, string>
  return (
    <div className="exploration-strip" role="status">
      <strong>Erkundung</strong>
      <span className="grow">
        {gameState.exploration?.locked && !isGm
          ? 'Die Spielleitung hat die Bewegung angehalten.'
          : selected
            ? `${selected.name}: ein Feld anklicken. Esc oder die Figur noch einmal anklicken hebt die Auswahl auf.`
            : 'Eigene Figur anklicken, dann ein Feld.'}
      </span>
      {selected &&
        near.map((o) => (
          <button key={`${o.tile}`} onClick={async () => message(await command({ type: 'interact', id: selected.id, x: o.tile[0], y: o.tile[1] }))}>
            {o.name} {doIt[o.kind]}
          </button>
        ))}
    </div>
  )
}

/** Objective of the encounter for everyone, with progress (E-84). The GM text with spoilers stays in the GM tab. */
function TargetBar({ state: gameState }: { state: GameStatus['state'] }) {
  const s = victoryState(contentFor(gameState), gameState)
  if (!s) return null
  return (
    <div className="target-strip" role="status" aria-label="Ziel der Begegnung">
      <strong>Ziel</strong>
      {s.gmOnly ? (
        <span className="muted">sagt die Spielleitung an</span>
      ) : (
        s.rows.map((z, i) => (
          <span key={i} className={`target ${z.fulfilled ? 'met' : ''}`}>
            {i > 0 && <span className="or">oder</span>}
            {z.fulfilled && <Icon name="check" size={14} />}
            {z.text}
            <span className="progress">({z.progress})</span>
          </span>
        ))
      )}
    </div>
  )
}
