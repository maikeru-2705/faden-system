/** Der Spielbildschirm: Kopfzeile, Karte mit Befehlsmenü, Seitenleiste (UI-Überarbeitung E-88 bis E-90). */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import { api } from './api.ts'
import { UnitPanel } from './EinheitPanel.tsx'
import { UnitDetails } from './EinheitDetails.tsx'
import { content, contentFor } from './inhalt.ts'
import { FADE_OUT_MS, GameMap, type Areas } from './Karte.tsx'
import { LogPanel } from './ProtokollPanel.tsx'
import { GmPanel } from './SlPanel.tsx'
import type { Game as GameStatus } from './verbindung.ts'
import { Workshop } from './werkstatt/Werkstatt.tsx'
import { Characters } from './figuren/Figuren.tsx'
import { LevelUp } from './figuren/Aufstieg.tsx'
import { MusicBar } from './musik/Musik.tsx'
import { TargetAnnouncement } from './ZielAnsage.tsx'
import { CombatScene, readSceneSetting, ScenePrewarm } from './kampf/Kampfszene.tsx'
import { CombatDialogue, useCombatDialogues } from './kampf/Kampfgespraech.tsx'
import { OutcomeOverlay } from './Ausgang.tsx'
import { musicQuiet } from './musik/wiedergabe.ts'
import { CommandMenu, attackable, type MenuMode } from './Befehlsmenue.tsx'
import { PhaseBanner, EdgeHints, useEventSounds } from './Rueckmeldung.tsx'
import { SceneDisplay } from './Szenen.tsx'
import { CheckRequests } from './ProbenAnfragen.tsx'
import { loadSounds, sfx } from './klang/sfx.ts'
import { Symbol, type SymbolName } from './Symbol.tsx'
import { Settings } from './Einstellungen.tsx'
import { inFormField, useKeyLayer } from './hooks/useKeyLayer.ts'
import { isUnitImageKey } from '@faden/shared'

type Tab = 'unit' | 'log' | 'gm'
type View = 'game' | 'characters' | 'workshop'

export function Game({ game: game }: { game: GameStatus }) {
  const { state: gameState, me: me, command: command } = game
  const [selection, setSelection] = useState<string | null>(null)
  /** Erkundung: zuletzt gezogene Figur, damit die Leiste Türen und Truhen neben ihr anbietet. */
  const [last, setLast] = useState<string | null>(null)
  const [target, setTarget] = useState<string | null>(null)
  const [showThreat, setShowThreat] = useState(false)
  const [relocate, setRelocate] = useState(false)
  // Marke setzen (E-132): der nächste Klick aufs Feld
  const [placing, setPlacingRaw] = useState<{ f: (x: number, y: number) => void } | null>(null)
  const setPlacing = useCallback((f: ((x: number, y: number) => void) | null) => setPlacingRaw(f ? { f } : null), [])
  const [message, setMessage] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('unit')
  const [view, setView] = useState<View>('game')
  const [menuOpen, setMenuOpen] = useState(false)
  const [mode, setMode] = useState<MenuMode>('menu')
  const [preview, setPreview] = useState<string[] | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const closeSettings = useCallback(() => setSettingsOpen(false), [])
  const targetAnnouncementBefore = useRef<boolean | undefined>(undefined)
  const isGm = me?.role === 'gm'
  const controllable = useCallback((e: UnitState) => isGm || (e.side === 'player' && e.playerId === me?.id), [isGm, me?.id])
  const selected = selection ? (gameState.units[selection] ?? null) : null
  const barCharacter = [selected, last ? gameState.units[last] : undefined].find((e): e is UnitState => !!e && e.active && controllable(e)) ?? null
  // Statusbild (E-116): Spieler sehen verbündete Einheiten an, die SL alle
  const [details, setDetails] = useState<string | null>(null)
  const mayView = (u: UnitState) => isGm || u.side === 'player'
  const detailUnit = details ? gameState.units[details] : undefined
  const closeDetails = useCallback(() => setDetails(null), [])
  // Erkundung (E-132): frei ziehen, kein Befehlsmenü
  const free = exploredFree(gameState)
  const canNow =
    !free && !!selected && !gameState.deployment && controllable(selected) && canAct(selected) && !selected.hasActed && (isGm || gameState.phase === 'player')

  // Menü schließen, wenn die Einheit fertig ist oder die Auswahl wechselt
  useEffect(() => {
    if (!canNow) {
      setMenuOpen(false)
      setMode('menu')
    }
  }, [canNow])
  // Nach dem Ziehen öffnet das Menü von selbst
  const movedBefore = useRef(false)
  useEffect(() => {
    if (selected?.hasMoved && !movedBefore.current && canNow) setMenuOpen(true)
    movedBefore.current = !!selected?.hasMoved
  }, [selected?.hasMoved, canNow])

  // Esc schließt Menü bzw. geht einen Schritt zurück
  // Only reached when no dialog or fight scene is open above the game (useKeyLayer)
  useKeyLayer(
    (e) => {
      if (inFormField(e)) return false
      // „R“: Status der gewählten Einheit
      if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey && selected && mayView(selected)) {
        setDetails((d) => (d ? null : selected.id))
        return true
      }
      if (e.key !== 'Escape') return false
      if (details) setDetails(null)
      else if (target) setTarget(null)
      else if (mode !== 'menu') setMode('menu')
      else if (selected && canNow && selected.hasMoved && selected.before) {
        // „B“: Zug zurücknehmen (E-109)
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
    // Aufstellung (E-104): Startfelder zeigen
    if (gameState.deployment) {
      if (controllable(selected) && selected.side === 'player')
        empty.movement = new Set(gameState.deployment.filter((k) => k !== `${selected.x},${selected.y}`))
      return empty
    }
    // Canto (E-99): nach der Aktion noch Restbewegung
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
    // Aufstellung: zweite eigene Einheit anklicken = tauschen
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
    // Gegner anklicken, während eine eigene Einheit gewählt ist: Ziel → Vorhersage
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
    // Erkundung (E-134): noch einmal anklicken hebt die Auswahl auf
    if (free && id === selection) {
      setSelection(null)
      return
    }
    // Gewählte eigene Einheit noch einmal anklicken: Befehlsmenü an Ort und Stelle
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
      // Erkundung (E-134): ein Klick, ein Zug; danach ist die Figur wieder abgewählt (die Leiste bietet Türen usw. weiter an)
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
  // Kampfgespräche (E-133): vor der Kampfszene
  const dialogue = useCombatDialogues(game.log, gameState, game.images)
  // Die Karte zeigt Schaden, Niederlagen usw. erst, wenn Gespräch und Kampfszene vorbei sind (E-137)
  const [shownUntil, setShownUntil] = useState<number | null>(null)
  const mapStateBefore = useRef(gameState)
  const frozen =
    !!dialogue.current || (shownUntil !== null && game.log.some((e) => e.seq > shownUntil && (e.event.type === 'combat' || e.event.type === 'dialogue/shown')))
  if (!frozen) mapStateBefore.current = gameState
  const mapState = frozen ? mapStateBefore.current : gameState
  const hits = useHits(game.log, frozen ? null : shownUntil)
  // Sieg/Niederlage (E-139): erst wenn die Karte nachgezogen hat und der Besiegte vergangen ist; dann Klang und Einblendung.
  // Beim Laden einer schon entschiedenen Begegnung gleich, ohne Klang. Von der SL ausgerufen: sofort.
  const mapOutcome = mapState.outcome ?? null
  const [showOutcome, setShowOutcome] = useState(!!mapOutcome)
  const outcomeBefore = useRef(mapOutcome)
  useEffect(() => {
    const before = outcomeBefore.current
    outcomeBefore.current = mapOutcome
    if (!mapOutcome) {
      setShowOutcome(false)
      // Nach dem Abschließen: erst den Stopp bzw. die Musik von vor dem Kampf vom Server abwarten, dann wieder hörbar (E-140)
      const t = setTimeout(() => musicQuiet(false), before ? 1000 : 0)
      return () => clearTimeout(t)
    }
    if (before) {
      // schon entschieden (z. B. Seite neu geladen): Einblendung gleich, Musik still, ohne Fanfare
      musicQuiet(true)
      return setShowOutcome(true)
    }
    const t = setTimeout(
      () => {
        // Musik verstummt, Fanfare und Einblendung kommen – alles im selben Moment (E-140)
        musicQuiet(true)
        setShowOutcome(true)
        sfx(mapOutcome.kind === 'victory' ? 'victory' : 'defeat')
      },
      mapOutcome.auto ? FADE_OUT_MS + 150 : 0,
    )
    return () => clearTimeout(t)
  }, [mapOutcome])
  // Ein Porträt für das Vorwärmen der Kampfszene (E-106)
  const portraitKey = Object.keys(game.images).find((k) => isUnitImageKey(k))
  const prewarmImage = portraitKey ? `/api/images/${portraitKey}?v=${game.images[portraitKey]}` : null
  useEventSounds(game.log)
  useEffect(() => {
    if (gameState.targetAnnouncement && targetAnnouncementBefore.current !== true) sfx('objective')
    targetAnnouncementBefore.current = !!gameState.targetAnnouncement
  }, [gameState.targetAnnouncement])
  useEffect(() => void loadSounds(), [])

  const views: Array<[View, string, SymbolName]> = [
    ['game', 'Spiel', 'map'],
    ['characters', 'Figuren', 'characters'],
    ...(isGm ? ([['workshop', 'Werkstatt', 'workshop']] as Array<[View, string, SymbolName]>) : []),
  ]

  return (
    <div className="spiel">
      <header className="kopf">
        <div className="titel">
          <strong className="titel-name">{view === 'workshop' ? 'Werkstatt' : view === 'characters' ? 'Figuren' : trackTitle}</strong>
          {view === 'game' && gameState.encounter && (
            <span className={`phase ${gameState.phase}`}>
              {gameState.round === 0 ? 'Hinterhalt' : `Runde ${gameState.round}`} · {gameState.phase === 'player' ? 'Spielerphase' : 'Gegnerphase'}
            </span>
          )}
          {view === 'game' && free && <span className="phase exploration">Erkundung</span>}
        </div>
        <nav className="umschalter" aria-label="Ansicht">
          {views.map(([a, text, symbol]) => (
            <button key={a} aria-pressed={view === a} onClick={() => setView(a)}>
              <Symbol name={symbol} />
              <span>{text}</span>
            </button>
          ))}
        </nav>
        <div className="kopf-rechts">
          <MusicBar music={game.music} clockOffset={game.clockOffset} isGm={isGm} musicCommand={game.musicCommand} message={setMessage} />
          <span
            className={`verbindungs-punkt ${game.connected ? 'an' : 'aus'}`}
            title={game.connected ? 'verbunden' : 'verbinde …'}
            aria-label={game.connected ? 'verbunden' : 'Verbindung wird aufgebaut'}
            role="status"
          />
          <UserMenu name={me?.name ?? ''} role={isGm ? 'Spielleitung' : 'Spieler'} settings={() => setSettingsOpen(true)} />
        </div>
      </header>

      {(message || game.error) && (
        <div className="meldung" role="alert">
          <Symbol name="warning" />
          <span className="wachsen">{message ?? game.error}</span>
          <button
            className="leise symbol"
            onClick={() => {
              setMessage(null)
              game.clearError()
            }}
            aria-label="Meldung schließen"
          >
            <Symbol name="close" />
          </button>
        </div>
      )}

      {view === 'game' && gameState.encounter && <TargetBar state={gameState} />}
      {view === 'game' && free && <ExplorationBar state={gameState} selected={barCharacter} isGm={isGm} command={command} message={setMessage} />}
      {view === 'game' && gameState.deployment && (
        <div className="aufstellung-leiste" role="status">
          <strong>Aufstellung</strong>
          <span className="wachsen">Eigene Einheit wählen, dann ein Startfeld oder eine andere eigene Einheit (tauschen). Die SL beginnt den Kampf.</span>
          {isGm && (
            <button className="primaer" onClick={async () => setMessage(await command({ type: 'begin_combat' }))}>
              Kampf beginnen
            </button>
          )}
        </div>
      )}
      {me && <CheckRequests state={gameState} me={me} command={command} message={setMessage} />}
      <LevelUp log={game.log} state={gameState} />
      {dialogue.current && <CombatDialogue key={dialogue.current.seq} dialogue={dialogue.current} done={dialogue.further} />}
      <CombatScene
        log={game.log}
        state={gameState}
        images={game.images}
        critAnimations={game.critAnimations}
        paused={!!dialogue.current}
        shownUntil={setShownUntil}
      />
      <ScenePrewarm image={prewarmImage} />
      {view === 'game' && <PhaseBanner state={gameState} />}
      {view === 'game' && gameState.encounter && gameState.targetAnnouncement && <TargetAnnouncement state={gameState} command={command} />}
      <EdgeHints log={game.log} state={gameState} myName={me?.name} />
      {view !== 'workshop' && (
        <SceneDisplay state={gameState} images={game.images} isGm={isGm} names={Object.fromEntries(game.presence.player.map((p) => [p.id, p.name]))} />
      )}
      <Settings open={settingsOpen} isGm={!!isGm} close={closeSettings} />
      {view === 'characters' && me ? (
        <Characters
          state={gameState}
          me={me}
          command={command}
          images={game.images}
          contentVersion={game.contentVersion}
          playerNames={Object.fromEntries(game.presence.player.map((p) => [p.id, p.name]))}
        />
      ) : view === 'workshop' && isGm ? (
        <Workshop
          contentVersion={game.contentVersion}
          state={gameState}
          images={game.images}
          music={game.music}
          command={command}
          startInGame={async (id) => {
            setView('game')
            setSelection(null)
            setTarget(null)
            setMessage(await command({ type: 'start_encounter', encounter: id }))
          }}
        />
      ) : (
        <main className="buehne">
          <GameMap
            state={mapState}
            selection={selection}
            areas={areas}
            controllable={controllable}
            onTile={onTile}
            onUnit={onUnit}
            images={game.images}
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
                        command={command}
                        message={setMessage}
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
          <aside className="seite">
            <div role="tablist" className="reiter">
              <button role="tab" aria-selected={tab === 'unit'} onClick={() => setTab('unit')}>
                Einheit
              </button>
              <button role="tab" aria-selected={tab === 'log'} onClick={() => setTab('log')}>
                Protokoll
              </button>
              {isGm && (
                <button role="tab" aria-selected={tab === 'gm'} onClick={() => setTab('gm')}>
                  SL
                </button>
              )}
            </div>
            {tab === 'unit' &&
              (selected ? (
                <UnitPanel
                  state={gameState}
                  unit={selected}
                  target={target}
                  setTarget={setTarget}
                  controllable={controllable(selected)}
                  command={command}
                  message={setMessage}
                  {...(mayView(selected) ? { details: () => setDetails(selected.id) } : {})}
                />
              ) : (
                <section className="panel leer-hinweis">
                  <Symbol name="map" size={28} />
                  <p className="hinweis">
                    {free
                      ? 'Erkundung: Eine eigene Figur anklicken, dann ein Feld – ohne Züge. Danach ist sie abgewählt; für den nächsten Zug wieder anklicken. Türen und Truhen öffnet ihr in der Leiste oben, wenn ihr daneben steht.'
                      : gameState.map
                        ? 'Eine eigene Einheit anklicken: Blau zeigt, wohin sie kann, Rot, wen sie erreicht. Nach dem Ziehen erscheinen die Befehle neben ihr; noch einmal anklicken öffnet sie an Ort und Stelle.'
                        : isGm
                          ? 'Im Reiter „SL“ Spieler einladen, Erben zuteilen und eine Begegnung starten.'
                          : 'Warte, bis die Spielleitung die Begegnung startet.'}
                  </p>
                </section>
              ))}
            {tab === 'log' && me && <LogPanel state={gameState} log={game.log} me={me} command={command} message={setMessage} presence={game.presence} />}
            {tab === 'gm' && isGm && (
              <GmPanel
                state={gameState}
                presence={game.presence}
                selection={selected}
                command={command}
                undo={game.undo}
                message={setMessage}
                relocate={relocate}
                setRelocate={setRelocate}
                musicCommand={game.musicCommand}
                placing={placing?.f ?? null}
                setPlacing={setPlacing}
              />
            )}
          </aside>
          {detailUnit && mayView(detailUnit) && <UnitDetails state={gameState} e={detailUnit} images={game.images} close={closeDetails} />}
        </main>
      )}
    </div>
  )
}

/** Nutzermenü in der Kopfzeile: Name, Rolle, Abmelden. */
function UserMenu({ name, role: role, settings: settings }: { name: string; role: string; settings: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  return (
    <div className="nutzermenue" ref={ref}>
      <button className="leise" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Symbol name="person" />
        <span className="nutzer-name">{name}</span>
      </button>
      {open && (
        <div className="aufklapp" role="menu">
          <p className="aufklapp-kopf">
            <strong>{name}</strong>
            <br />
            <span className="hinweis">{role}</span>
          </p>
          <button
            role="menuitem"
            className="leise"
            onClick={() => {
              setOpen(false)
              settings()
            }}
          >
            <Symbol name="gear" /> Einstellungen
          </button>
          <button role="menuitem" className="leise" onClick={() => api.logout().finally(() => (location.href = '/'))}>
            <Symbol name="logout" /> Abmelden
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * Treffer kurz auf den Marken zeigen (Blitz und Zahl, E-90). Kämpfe erst, wenn Gespräch und Kampfszene vorbei sind
 * (`bis` = bis dahin gezeigt, null = noch nicht), Gambits sofort.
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
    // Nach „Zurücknehmen“ ist das Protokoll kürzer: dort weiterzählen
    if (last < seen.current) seen.current = last
    // Gambits (E-96) zeigen ihre Treffer sofort auf der Karte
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

  // Kämpfe: sobald die Karte nachzieht (nach Gespräch und Kampfszene)
  const combatUntil = useRef<number | null>(null)
  useEffect(() => {
    if (until === null) return
    const before = combatUntil.current
    combatUntil.current = until
    if (before === null) return // erster Stand: nichts Altes zeigen
    const isNew = log.filter((e) => e.seq > before && e.seq <= until && e.event.type === 'combat')
    if (isNew.length === 0) return
    // Mit Kampfszene klang es dort; ohne klingt der Treffer auf der Karte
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
      // Ohne Kampfszene klingt der Treffer auf der Karte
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

/** Erkundung (E-132): Hinweis, Sperre und Türen/Truhen/Hebel neben der gewählten Figur. */
function ExplorationBar({
  state: gameState,
  selected: selected,
  isGm: isGm,
  command: command,
  message: message,
}: {
  state: GameStatus['state']
  selected: UnitState | null
  isGm: boolean
  command: GameStatus['command']
  message: (m: string | null) => void
}) {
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
    <div className="erkundung-leiste" role="status">
      <strong>Erkundung</strong>
      <span className="wachsen">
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

/** Ziel der Begegnung für alle, mit Fortschritt (E-84). Der SL-Text mit Spoilern bleibt im SL-Reiter. */
function TargetBar({ state: gameState }: { state: GameStatus['state'] }) {
  const s = victoryState(contentFor(gameState), gameState)
  if (!s) return null
  return (
    <div className="ziel-leiste" role="status" aria-label="Ziel der Begegnung">
      <strong>Ziel</strong>
      {s.gmOnly ? (
        <span className="hinweis">sagt die Spielleitung an</span>
      ) : (
        s.rows.map((z, i) => (
          <span key={i} className={`target ${z.fulfilled ? 'erfuellt' : ''}`}>
            {i > 0 && <span className="oder">oder</span>}
            {z.fulfilled && <Symbol name="check" size={14} />}
            {z.text}
            <span className="fortschritt">({z.progress})</span>
          </span>
        ))
      )}
    </div>
  )
}
