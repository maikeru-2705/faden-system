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

type Tab = 'einheit' | 'protokoll' | 'sl'
type View = 'spiel' | 'figuren' | 'werkstatt'

export function Game({ spiel: game }: { spiel: GameStatus }) {
  const { stand: gameState, ich: me, befehl: command } = game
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
  const [tab, setTab] = useState<Tab>('einheit')
  const [view, setView] = useState<View>('spiel')
  const [menuOpen, setMenuOpen] = useState(false)
  const [mode, setMode] = useState<MenuMode>('menue')
  const [preview, setPreview] = useState<string[] | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const closeSettings = useCallback(() => setSettingsOpen(false), [])
  const targetAnnouncementBefore = useRef<boolean | undefined>(undefined)
  const isGm = me?.rolle === 'sl'
  const controllable = useCallback((e: UnitState) => isGm || (e.seite === 'spieler' && e.spielerId === me?.id), [isGm, me?.id])
  const selected = selection ? (gameState.einheiten[selection] ?? null) : null
  const barCharacter = [selected, last ? gameState.einheiten[last] : undefined].find((e): e is UnitState => !!e && e.aktiv && controllable(e)) ?? null
  // Statusbild (E-116): Spieler sehen verbündete Einheiten an, die SL alle
  const [details, setDetails] = useState<string | null>(null)
  const mayView = (u: UnitState) => isGm || u.seite === 'spieler'
  const detailUnit = details ? gameState.einheiten[details] : undefined
  const closeDetails = useCallback(() => setDetails(null), [])
  // Erkundung (E-132): frei ziehen, kein Befehlsmenü
  const free = exploredFree(gameState)
  const canNow =
    !free &&
    !!selected &&
    !gameState.aufstellung &&
    controllable(selected) &&
    canAct(selected) &&
    !selected.hatGehandelt &&
    (isGm || gameState.phase === 'spieler')

  // Menü schließen, wenn die Einheit fertig ist oder die Auswahl wechselt
  useEffect(() => {
    if (!canNow) {
      setMenuOpen(false)
      setMode('menue')
    }
  }, [canNow])
  // Nach dem Ziehen öffnet das Menü von selbst
  const movedBefore = useRef(false)
  useEffect(() => {
    if (selected?.hatBewegt && !movedBefore.current && canNow) setMenuOpen(true)
    movedBefore.current = !!selected?.hatBewegt
  }, [selected?.hatBewegt, canNow])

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
      else if (mode !== 'menue') setMode('menue')
      else if (selected && canNow && selected.hatBewegt && selected.vorher) {
        // „B“: Zug zurücknehmen (E-109)
        setMenuOpen(false)
        void command({ typ: 'zug_zuruecknehmen', id: selected.id }).then(setMessage)
      } else if (menuOpen) setMenuOpen(false)
      else setSelection(null)
      return true
    },
    { level: 'screen' },
  )

  const baseContent = content
  const areas: Areas = useMemo(() => {
    const empty: Areas = { bewegung: new Set(), angriff: new Set(), bedrohung: new Set(), ziele: new Set() }
    if (!gameState.karte) return empty
    const c = contentFor(gameState, baseContent)
    if (showThreat) empty.bedrohung = threat(c, gameState, gameState.phase === 'spieler' ? 'gegner' : 'spieler')
    if (!selected || !selected.aktiv) return empty
    if (free) {
      if (controllable(selected) && (isGm || !gameState.erkundung?.gesperrt)) {
        empty.bewegung = new Set(explorationRange(c, gameState, selected.id, isGm).keys())
        empty.bewegung.delete(`${selected.x},${selected.y}`)
        empty.ohneFarbe = true
      }
      return empty
    }
    // Aufstellung (E-104): Startfelder zeigen
    if (gameState.aufstellung) {
      if (controllable(selected) && selected.seite === 'spieler')
        empty.bewegung = new Set(gameState.aufstellung.filter((k) => k !== `${selected.x},${selected.y}`))
      return empty
    }
    // Canto (E-99): nach der Aktion noch Restbewegung
    if (controllable(selected) && selected.hatGehandelt && (selected.rest ?? 0) > 0) {
      empty.bewegung = new Set(moveRange(c, gameState, selected.id).keys())
      empty.bewegung.delete(`${selected.x},${selected.y}`)
      return empty
    }
    if (controllable(selected) && !selected.hatGehandelt && !selected.amBoden) {
      if (!selected.hatBewegt && !menuOpen) {
        empty.bewegung = new Set(moveRange(c, gameState, selected.id).keys())
        empty.bewegung.delete(`${selected.x},${selected.y}`)
        empty.angriff = attackRange(c, gameState, selected.id)
        empty.heilung = staffRange(c, gameState, selected.id)
      }
      if (!menuOpen || mode === 'angriff') {
        const [min, max] = range(c, gameState, selected.id)
        for (const u of Object.values(gameState.einheiten)) {
          if (!u.aktiv || u.seite === selected.seite) continue
          const d = manhattan(selected, u)
          if (d >= min && d <= max) empty.ziele.add(`${u.x},${u.y}`)
        }
        if (mode === 'angriff') for (const u of attackable(gameState, selected)) empty.ziele.add(`${u.x},${u.y}`)
      }
    }
    return empty
  }, [gameState, selected, showThreat, baseContent, menuOpen, mode, free, isGm, controllable])

  const onUnit = (id: string) => {
    const u = gameState.einheiten[id]
    if (!u) return
    // Aufstellung: zweite eigene Einheit anklicken = tauschen
    if (
      gameState.aufstellung &&
      selected &&
      selected.id !== id &&
      controllable(selected) &&
      u.seite === 'spieler' &&
      gameState.aufstellung.includes(`${u.x},${u.y}`)
    ) {
      void command({ typ: 'aufstellen', id: selected.id, x: u.x, y: u.y }).then(setMessage)
      setSelection(null)
      return
    }
    // Gegner anklicken, während eine eigene Einheit gewählt ist: Ziel → Vorhersage
    if (selected && controllable(selected) && u.seite !== selected.seite) {
      if (canNow && attackable(gameState, selected).some((x) => x.id === id)) {
        setTarget(id)
        setMode('angriff')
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
      setMode('menue')
      return
    }
    setSelection(id)
    setTarget(null)
    setRelocate(false)
    setMenuOpen(false)
    setMode('menue')
    setTab((r) => (r === 'sl' && isGm ? 'sl' : 'einheit'))
  }

  const onTile = async (x: number, y: number) => {
    if (placing && isGm) {
      placing.f(x, y)
      return
    }
    if (relocate && selected && isGm) {
      setRelocate(false)
      setMessage(await command({ typ: 'sl_einheit', id: selected.id, patch: { x, y } }))
      return
    }
    const onto = Object.values(gameState.einheiten).find((u) => u.aktiv && u.x === x && u.y === y)
    if (onto) return onUnit(onto.id)
    if (gameState.aufstellung && selected && areas.bewegung.has(`${x},${y}`)) {
      setMessage(await command({ typ: 'aufstellen', id: selected.id, x, y }))
      return
    }
    if (selected && areas.bewegung.has(`${x},${y}`)) {
      const m = await command(free ? { typ: 'erkunden_ziehen', id: selected.id, x, y } : { typ: 'bewegen', id: selected.id, x, y })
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
      setMode('menue')
      setTarget(null)
      return
    }
    setSelection(null)
    setTarget(null)
  }

  const encounter = gameState.begegnung ? content.begegnungen.get(gameState.begegnung) : undefined
  const explorationMap = gameState.erkundung ? content.karten.get(gameState.erkundung.karte) : undefined
  const trackTitle = encounter ? encounter.name : gameState.begegnung ? 'Kampf' : explorationMap ? explorationMap.name : 'Faden-System'
  const own = Object.values(gameState.einheiten).filter((e) => e.aktiv && e.seite === 'spieler' && e.spielerId === me?.id)
  // Kampfgespräche (E-133): vor der Kampfszene
  const dialogue = useCombatDialogues(game.protokoll, gameState, game.bilder)
  // Die Karte zeigt Schaden, Niederlagen usw. erst, wenn Gespräch und Kampfszene vorbei sind (E-137)
  const [shownUntil, setShownUntil] = useState<number | null>(null)
  const mapStateBefore = useRef(gameState)
  const frozen =
    !!dialogue.aktuell ||
    (shownUntil !== null && game.protokoll.some((e) => e.seq > shownUntil && (e.ereignis.typ === 'kampf' || e.ereignis.typ === 'gespraech/gezeigt')))
  if (!frozen) mapStateBefore.current = gameState
  const mapState = frozen ? mapStateBefore.current : gameState
  const hits = useHits(game.protokoll, frozen ? null : shownUntil)
  // Sieg/Niederlage (E-139): erst wenn die Karte nachgezogen hat und der Besiegte vergangen ist; dann Klang und Einblendung.
  // Beim Laden einer schon entschiedenen Begegnung gleich, ohne Klang. Von der SL ausgerufen: sofort.
  const mapOutcome = mapState.ausgang ?? null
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
        sfx(mapOutcome.art === 'sieg' ? 'sieg' : 'niederlage')
      },
      mapOutcome.auto ? FADE_OUT_MS + 150 : 0,
    )
    return () => clearTimeout(t)
  }, [mapOutcome])
  // Ein Porträt für das Vorwärmen der Kampfszene (E-106)
  const portraitKey = Object.keys(game.bilder).find((k) => k.startsWith('figur_') || k.startsWith('gegner_'))
  const prewarmImage = portraitKey ? `/api/bilder/${portraitKey}?v=${game.bilder[portraitKey]}` : null
  useEventSounds(game.protokoll)
  useEffect(() => {
    if (gameState.zielAnsage && targetAnnouncementBefore.current !== true) sfx('zielansage')
    targetAnnouncementBefore.current = !!gameState.zielAnsage
  }, [gameState.zielAnsage])
  useEffect(() => void loadSounds(), [])

  const views: Array<[View, string, SymbolName]> = [
    ['spiel', 'Spiel', 'karte'],
    ['figuren', 'Figuren', 'figuren'],
    ...(isGm ? ([['werkstatt', 'Werkstatt', 'werkstatt']] as Array<[View, string, SymbolName]>) : []),
  ]

  return (
    <div className="spiel">
      <header className="kopf">
        <div className="titel">
          <strong className="titel-name">{view === 'werkstatt' ? 'Werkstatt' : view === 'figuren' ? 'Figuren' : trackTitle}</strong>
          {view === 'spiel' && gameState.begegnung && (
            <span className={`phase ${gameState.phase}`}>
              {gameState.runde === 0 ? 'Hinterhalt' : `Runde ${gameState.runde}`} · {gameState.phase === 'spieler' ? 'Spielerphase' : 'Gegnerphase'}
            </span>
          )}
          {view === 'spiel' && free && <span className="phase erkundung">Erkundung</span>}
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
          <MusicBar musik={game.musik} uhrVersatz={game.uhrVersatz} istSl={isGm} musikBefehl={game.musikBefehl} meldung={setMessage} />
          <span
            className={`verbindungs-punkt ${game.verbunden ? 'an' : 'aus'}`}
            title={game.verbunden ? 'verbunden' : 'verbinde …'}
            aria-label={game.verbunden ? 'verbunden' : 'Verbindung wird aufgebaut'}
            role="status"
          />
          <UserMenu name={me?.name ?? ''} rolle={isGm ? 'Spielleitung' : 'Spieler'} einstellungen={() => setSettingsOpen(true)} />
        </div>
      </header>

      {(message || game.fehler) && (
        <div className="meldung" role="alert">
          <Symbol name="warnung" />
          <span className="wachsen">{message ?? game.fehler}</span>
          <button
            className="leise symbol"
            onClick={() => {
              setMessage(null)
              game.fehlerLoeschen()
            }}
            aria-label="Meldung schließen"
          >
            <Symbol name="schliessen" />
          </button>
        </div>
      )}

      {view === 'spiel' && gameState.begegnung && <TargetBar stand={gameState} />}
      {view === 'spiel' && free && <ExplorationBar stand={gameState} gewaehlt={barCharacter} istSl={isGm} befehl={command} meldung={setMessage} />}
      {view === 'spiel' && gameState.aufstellung && (
        <div className="aufstellung-leiste" role="status">
          <strong>Aufstellung</strong>
          <span className="wachsen">Eigene Einheit wählen, dann ein Startfeld oder eine andere eigene Einheit (tauschen). Die SL beginnt den Kampf.</span>
          {isGm && (
            <button className="primaer" onClick={async () => setMessage(await command({ typ: 'kampf_beginnen' }))}>
              Kampf beginnen
            </button>
          )}
        </div>
      )}
      {me && <CheckRequests stand={gameState} ich={me} befehl={command} meldung={setMessage} />}
      <LevelUp protokoll={game.protokoll} stand={gameState} />
      {dialogue.aktuell && <CombatDialogue key={dialogue.aktuell.seq} gespraech={dialogue.aktuell} fertig={dialogue.weiter} />}
      <CombatScene
        protokoll={game.protokoll}
        stand={gameState}
        bilder={game.bilder}
        kritAnimationen={game.kritAnimationen}
        pausiert={!!dialogue.aktuell}
        gezeigtBis={setShownUntil}
      />
      <ScenePrewarm bild={prewarmImage} />
      {view === 'spiel' && <PhaseBanner stand={gameState} />}
      {view === 'spiel' && gameState.begegnung && gameState.zielAnsage && <TargetAnnouncement stand={gameState} befehl={command} />}
      <EdgeHints protokoll={game.protokoll} stand={gameState} ichName={me?.name} />
      {view !== 'werkstatt' && (
        <SceneDisplay stand={gameState} bilder={game.bilder} istSl={isGm} namen={Object.fromEntries(game.anwesenheit.spieler.map((p) => [p.id, p.name]))} />
      )}
      <Settings offen={settingsOpen} istSl={!!isGm} schliessen={closeSettings} />
      {view === 'figuren' && me ? (
        <Characters
          stand={gameState}
          ich={me}
          befehl={command}
          bilder={game.bilder}
          inhaltVersion={game.inhaltVersion}
          spielerNamen={Object.fromEntries(game.anwesenheit.spieler.map((p) => [p.id, p.name]))}
        />
      ) : view === 'werkstatt' && isGm ? (
        <Workshop
          inhaltVersion={game.inhaltVersion}
          stand={gameState}
          bilder={game.bilder}
          musik={game.musik}
          befehl={command}
          imSpielStarten={async (id) => {
            setView('spiel')
            setSelection(null)
            setTarget(null)
            setMessage(await command({ typ: 'begegnung_starten', begegnung: id }))
          }}
        />
      ) : (
        <main className="buehne">
          <GameMap
            stand={mapState}
            auswahl={selection}
            bereiche={areas}
            steuerbar={controllable}
            onFeld={onTile}
            onEinheit={onUnit}
            bilder={game.bilder}
            bedrohungZeigen={showThreat}
            setBedrohungZeigen={setShowThreat}
            eigene={own}
            treffer={hits}
            ueberlagerung={
              mapOutcome && showOutcome ? (
                <OutcomeOverlay ausgang={mapOutcome} istSl={!!isGm} abschliessen={async () => setMessage(await command({ typ: 'begegnung_beenden' }))} />
              ) : null
            }
            vorschau={menuOpen ? preview : null}
            istSl={isGm}
            leerText={
              isGm ? 'Noch keine Begegnung. Starte sie im Reiter „SL“ oder in der Werkstatt.' : 'Noch keine Begegnung. Die Spielleitung startet sie gleich.'
            }
            menue={
              menuOpen && selected && canNow && !gameState.ausgang
                ? {
                    x: selected.x,
                    y: selected.y,
                    inhalt: (
                      <CommandMenu
                        stand={gameState}
                        e={selected}
                        modus={mode}
                        setModus={setMode}
                        ziel={target}
                        setZiel={setTarget}
                        befehl={command}
                        meldung={setMessage}
                        schliessen={() => {
                          setMenuOpen(false)
                          setMode('menue')
                          setTarget(null)
                        }}
                        mehr={() => {
                          setMenuOpen(false)
                          setTab('einheit')
                        }}
                        setVorschau={setPreview}
                        details={() => setDetails(selected.id)}
                      />
                    ),
                  }
                : null
            }
          />
          <aside className="seite">
            <div role="tablist" className="reiter">
              <button role="tab" aria-selected={tab === 'einheit'} onClick={() => setTab('einheit')}>
                Einheit
              </button>
              <button role="tab" aria-selected={tab === 'protokoll'} onClick={() => setTab('protokoll')}>
                Protokoll
              </button>
              {isGm && (
                <button role="tab" aria-selected={tab === 'sl'} onClick={() => setTab('sl')}>
                  SL
                </button>
              )}
            </div>
            {tab === 'einheit' &&
              (selected ? (
                <UnitPanel
                  stand={gameState}
                  einheit={selected}
                  ziel={target}
                  setZiel={setTarget}
                  steuerbar={controllable(selected)}
                  befehl={command}
                  meldung={setMessage}
                  {...(mayView(selected) ? { details: () => setDetails(selected.id) } : {})}
                />
              ) : (
                <section className="panel leer-hinweis">
                  <Symbol name="karte" groesse={28} />
                  <p className="hinweis">
                    {free
                      ? 'Erkundung: Eine eigene Figur anklicken, dann ein Feld – ohne Züge. Danach ist sie abgewählt; für den nächsten Zug wieder anklicken. Türen und Truhen öffnet ihr in der Leiste oben, wenn ihr daneben steht.'
                      : gameState.karte
                        ? 'Eine eigene Einheit anklicken: Blau zeigt, wohin sie kann, Rot, wen sie erreicht. Nach dem Ziehen erscheinen die Befehle neben ihr; noch einmal anklicken öffnet sie an Ort und Stelle.'
                        : isGm
                          ? 'Im Reiter „SL“ Spieler einladen, Erben zuteilen und eine Begegnung starten.'
                          : 'Warte, bis die Spielleitung die Begegnung startet.'}
                  </p>
                </section>
              ))}
            {tab === 'protokoll' && me && (
              <LogPanel stand={gameState} protokoll={game.protokoll} ich={me} befehl={command} meldung={setMessage} anwesenheit={game.anwesenheit} />
            )}
            {tab === 'sl' && isGm && (
              <GmPanel
                stand={gameState}
                anwesenheit={game.anwesenheit}
                auswahl={selected}
                befehl={command}
                rueckgaengig={game.rueckgaengig}
                meldung={setMessage}
                versetzen={relocate}
                setVersetzen={setRelocate}
                musikBefehl={game.musikBefehl}
                platzieren={placing?.f ?? null}
                setPlatzieren={setPlacing}
              />
            )}
          </aside>
          {detailUnit && mayView(detailUnit) && <UnitDetails stand={gameState} e={detailUnit} bilder={game.bilder} schliessen={closeDetails} />}
        </main>
      )}
    </div>
  )
}

/** Nutzermenü in der Kopfzeile: Name, Rolle, Abmelden. */
function UserMenu({ name, rolle: role, einstellungen: settings }: { name: string; rolle: string; einstellungen: () => void }) {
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
            <Symbol name="zahnrad" /> Einstellungen
          </button>
          <button role="menuitem" className="leise" onClick={() => api.abmelden().finally(() => (location.href = '/'))}>
            <Symbol name="abmelden" /> Abmelden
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
  const [hits, setHits] = useState<Record<string, { text: string; krit: boolean; n: number }>>({})
  // One timer for hiding the markers: a new hit restarts it (the old one would wipe the new markers early)
  const away = useRef<ReturnType<typeof setTimeout>>()
  const show = useCallback((x: Record<string, { text: string; krit: boolean; n: number }>) => {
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
    const gambits = log.filter((e) => e.seq > seen.current! && e.ereignis.typ === 'aktion/wirkung' && !!e.ereignis.treffer?.length)
    if (gambits.length) {
      const x: Record<string, { text: string; krit: boolean; n: number }> = {}
      for (const e of gambits) {
        const w = e.ereignis as Extract<typeof e.ereignis, { typ: 'aktion/wirkung' }>
        for (const t of w.treffer ?? [])
          x[t.id] = { text: t.getroffen ? (t.schaden > 0 ? `−${t.schaden}` : (t.zustand ?? 'Treffer')) : 'Verfehlt', krit: false, n: e.seq }
      }
      show(x)
      sfx(Object.values(x).some((t) => t.text !== 'Verfehlt') ? 'treffer' : 'verfehlt')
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
    const isNew = log.filter((e) => e.seq > before && e.seq <= until && e.ereignis.typ === 'kampf')
    if (isNew.length === 0) return
    // Mit Kampfszene klang es dort; ohne klingt der Treffer auf der Karte
    const withoutScene = readSceneSetting() === 'aus'
    const t = setTimeout(() => {
      const x: Record<string, { text: string; krit: boolean; n: number }> = {}
      for (const e of isNew) {
        const k = e.ereignis as Extract<typeof e.ereignis, { typ: 'kampf' }>
        for (const [who, id] of [
          ['attacker', k.verteidiger],
          ['defender', k.angreifer],
        ] as const) {
          const strikesList = k.schlaege.filter((s: Strike) => s.by === who)
          if (!strikesList.length) continue
          const damage = strikesList.reduce((a: number, s: Strike) => a + (s.hit ? s.damage : 0), 0)
          x[id] = { text: damage > 0 ? `−${damage}` : 'Verfehlt', krit: strikesList.some((s: Strike) => s.crit && s.hit), n: e.seq }
        }
      }
      show(x)
      // Ohne Kampfszene klingt der Treffer auf der Karte
      if (withoutScene) {
        const stats = Object.values(x)
        sfx(stats.some((w) => w.krit) ? 'krit' : stats.some((w) => w.text !== 'Verfehlt') ? 'treffer' : 'verfehlt')
      }
    }, 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [until])
  return hits
}

/** Erkundung (E-132): Hinweis, Sperre und Türen/Truhen/Hebel neben der gewählten Figur. */
function ExplorationBar({
  stand: gameState,
  gewaehlt: selected,
  istSl: isGm,
  befehl: command,
  meldung: message,
}: {
  stand: GameStatus['stand']
  gewaehlt: UnitState | null
  istSl: boolean
  befehl: GameStatus['befehl']
  meldung: (m: string | null) => void
}) {
  const map = gameState.karte ? content.karten.get(gameState.karte) : undefined
  const near =
    selected && map
      ? map.objekte.filter(
          (o) =>
            ['tuer', 'truhe', 'hebel'].includes(o.art) &&
            manhattan(selected, { x: o.feld[0], y: o.feld[1] }) <= 1 &&
            !gameState.geoeffnet.includes(`${o.feld[0]},${o.feld[1]}`) &&
            (o.art !== 'tuer' || o.geschlossen),
        )
      : []
  const doIt = { tuer: 'öffnen', truhe: 'öffnen', hebel: 'umlegen' } as Record<string, string>
  return (
    <div className="erkundung-leiste" role="status">
      <strong>Erkundung</strong>
      <span className="wachsen">
        {gameState.erkundung?.gesperrt && !isGm
          ? 'Die Spielleitung hat die Bewegung angehalten.'
          : selected
            ? `${selected.name}: ein Feld anklicken. Esc oder die Figur noch einmal anklicken hebt die Auswahl auf.`
            : 'Eigene Figur anklicken, dann ein Feld.'}
      </span>
      {selected &&
        near.map((o) => (
          <button key={`${o.feld}`} onClick={async () => message(await command({ typ: 'interagieren', id: selected.id, x: o.feld[0], y: o.feld[1] }))}>
            {o.name} {doIt[o.art]}
          </button>
        ))}
    </div>
  )
}

/** Ziel der Begegnung für alle, mit Fortschritt (E-84). Der SL-Text mit Spoilern bleibt im SL-Reiter. */
function TargetBar({ stand: gameState }: { stand: GameStatus['stand'] }) {
  const s = victoryState(contentFor(gameState), gameState)
  if (!s) return null
  return (
    <div className="ziel-leiste" role="status" aria-label="Ziel der Begegnung">
      <strong>Ziel</strong>
      {s.nurSl ? (
        <span className="hinweis">sagt die Spielleitung an</span>
      ) : (
        s.zeilen.map((z, i) => (
          <span key={i} className={`ziel ${z.erfuellt ? 'erfuellt' : ''}`}>
            {i > 0 && <span className="oder">oder</span>}
            {z.erfuellt && <Symbol name="haken" groesse={14} />}
            {z.text}
            <span className="fortschritt">({z.fortschritt})</span>
          </span>
        ))
      )}
    </div>
  )
}
