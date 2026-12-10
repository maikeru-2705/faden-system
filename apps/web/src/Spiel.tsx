/** Der Spielbildschirm: Kopfzeile, Karte mit Befehlsmenü, Seitenleiste (UI-Überarbeitung E-88 bis E-90). */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { manhattan, type Strike } from '@faden/rules'
import {
  angriffsbereich,
  bedrohung,
  bewegungsbereich,
  erkundetFrei,
  erkundungsbereich,
  stabbereich,
  kannHandeln,
  reichweite,
  siegStand,
  type EinheitState,
  type GespeichertesEreignis,
} from '@faden/game'
import { api } from './api.ts'
import { EinheitPanel } from './EinheitPanel.tsx'
import { EinheitDetails } from './EinheitDetails.tsx'
import { content, inhaltFuer } from './inhalt.ts'
import { VERGEHEN_MS, Karte, type Bereiche } from './Karte.tsx'
import { ProtokollPanel } from './ProtokollPanel.tsx'
import { SlPanel } from './SlPanel.tsx'
import type { Spiel as SpielZustand } from './verbindung.ts'
import { Werkstatt } from './werkstatt/Werkstatt.tsx'
import { Figuren } from './figuren/Figuren.tsx'
import { Aufstieg } from './figuren/Aufstieg.tsx'
import { MusikLeiste } from './musik/Musik.tsx'
import { ZielAnsage } from './ZielAnsage.tsx'
import { Kampfszene, leseSzenenEinstellung, SzenenVorwaermen } from './kampf/Kampfszene.tsx'
import { Kampfgespraech, useKampfgespraeche } from './kampf/Kampfgespraech.tsx'
import { AusgangEinblendung } from './Ausgang.tsx'
import { musikRuhe } from './musik/wiedergabe.ts'
import { Befehlsmenue, angreifbar, type MenueModus } from './Befehlsmenue.tsx'
import { PhasenBanner, Randhinweise, useEreignisKlaenge } from './Rueckmeldung.tsx'
import { SzenenAnzeige } from './Szenen.tsx'
import { ProbenAnfragen } from './ProbenAnfragen.tsx'
import { ladeKlaenge, sfx } from './klang/sfx.ts'
import { Symbol, type SymbolName } from './Symbol.tsx'
import { Einstellungen } from './Einstellungen.tsx'
import { inFormField, useKeyLayer } from './hooks/useKeyLayer.ts'

type Reiter = 'einheit' | 'protokoll' | 'sl'
type Ansicht = 'spiel' | 'figuren' | 'werkstatt'

export function Spiel({ spiel }: { spiel: SpielZustand }) {
  const { stand, ich, befehl } = spiel
  const [auswahl, setAuswahl] = useState<string | null>(null)
  /** Erkundung: zuletzt gezogene Figur, damit die Leiste Türen und Truhen neben ihr anbietet. */
  const [zuletzt, setZuletzt] = useState<string | null>(null)
  const [ziel, setZiel] = useState<string | null>(null)
  const [bedrohungZeigen, setBedrohungZeigen] = useState(false)
  const [versetzen, setVersetzen] = useState(false)
  // Marke setzen (E-132): der nächste Klick aufs Feld
  const [platzieren, setPlatzierenRoh] = useState<{ f: (x: number, y: number) => void } | null>(null)
  const setPlatzieren = useCallback((f: ((x: number, y: number) => void) | null) => setPlatzierenRoh(f ? { f } : null), [])
  const [meldung, setMeldung] = useState<string | null>(null)
  const [reiter, setReiter] = useState<Reiter>('einheit')
  const [ansicht, setAnsicht] = useState<Ansicht>('spiel')
  const [menueOffen, setMenueOffen] = useState(false)
  const [modus, setModus] = useState<MenueModus>('menue')
  const [vorschau, setVorschau] = useState<string[] | null>(null)
  const [einstellungenOffen, setEinstellungenOffen] = useState(false)
  const schliesseEinstellungen = useCallback(() => setEinstellungenOffen(false), [])
  const zielAnsageVorher = useRef<boolean | undefined>(undefined)
  const istSl = ich?.rolle === 'sl'
  const steuerbar = useCallback((e: EinheitState) => istSl || (e.seite === 'spieler' && e.spielerId === ich?.id), [istSl, ich?.id])
  const gewaehlt = auswahl ? (stand.einheiten[auswahl] ?? null) : null
  const leistenFigur = [gewaehlt, zuletzt ? stand.einheiten[zuletzt] : undefined].find((e): e is EinheitState => !!e && e.aktiv && steuerbar(e)) ?? null
  // Statusbild (E-116): Spieler sehen verbündete Einheiten an, die SL alle
  const [details, setDetails] = useState<string | null>(null)
  const darfAnsehen = (u: EinheitState) => istSl || u.seite === 'spieler'
  const detailEinheit = details ? stand.einheiten[details] : undefined
  const schliesseDetails = useCallback(() => setDetails(null), [])
  // Erkundung (E-132): frei ziehen, kein Befehlsmenü
  const frei = erkundetFrei(stand)
  const kannJetzt =
    !frei && !!gewaehlt && !stand.aufstellung && steuerbar(gewaehlt) && kannHandeln(gewaehlt) && !gewaehlt.hatGehandelt && (istSl || stand.phase === 'spieler')

  // Menü schließen, wenn die Einheit fertig ist oder die Auswahl wechselt
  useEffect(() => {
    if (!kannJetzt) {
      setMenueOffen(false)
      setModus('menue')
    }
  }, [kannJetzt])
  // Nach dem Ziehen öffnet das Menü von selbst
  const vorherBewegt = useRef(false)
  useEffect(() => {
    if (gewaehlt?.hatBewegt && !vorherBewegt.current && kannJetzt) setMenueOffen(true)
    vorherBewegt.current = !!gewaehlt?.hatBewegt
  }, [gewaehlt?.hatBewegt, kannJetzt])

  // Esc schließt Menü bzw. geht einen Schritt zurück
  // Only reached when no dialog or fight scene is open above the game (useKeyLayer)
  useKeyLayer(
    (e) => {
      if (inFormField(e)) return false
      // „R“: Status der gewählten Einheit
      if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey && gewaehlt && darfAnsehen(gewaehlt)) {
        setDetails((d) => (d ? null : gewaehlt.id))
        return true
      }
      if (e.key !== 'Escape') return false
      if (details) setDetails(null)
      else if (ziel) setZiel(null)
      else if (modus !== 'menue') setModus('menue')
      else if (gewaehlt && kannJetzt && gewaehlt.hatBewegt && gewaehlt.vorher) {
        // „B“: Zug zurücknehmen (E-109)
        setMenueOffen(false)
        void befehl({ typ: 'zug_zuruecknehmen', id: gewaehlt.id }).then(setMeldung)
      } else if (menueOffen) setMenueOffen(false)
      else setAuswahl(null)
      return true
    },
    { level: 'screen' },
  )

  const basisInhalt = content
  const bereiche: Bereiche = useMemo(() => {
    const leer: Bereiche = { bewegung: new Set(), angriff: new Set(), bedrohung: new Set(), ziele: new Set() }
    if (!stand.karte) return leer
    const c = inhaltFuer(stand, basisInhalt)
    if (bedrohungZeigen) leer.bedrohung = bedrohung(c, stand, stand.phase === 'spieler' ? 'gegner' : 'spieler')
    if (!gewaehlt || !gewaehlt.aktiv) return leer
    if (frei) {
      if (steuerbar(gewaehlt) && (istSl || !stand.erkundung?.gesperrt)) {
        leer.bewegung = new Set(erkundungsbereich(c, stand, gewaehlt.id, istSl).keys())
        leer.bewegung.delete(`${gewaehlt.x},${gewaehlt.y}`)
        leer.ohneFarbe = true
      }
      return leer
    }
    // Aufstellung (E-104): Startfelder zeigen
    if (stand.aufstellung) {
      if (steuerbar(gewaehlt) && gewaehlt.seite === 'spieler') leer.bewegung = new Set(stand.aufstellung.filter((k) => k !== `${gewaehlt.x},${gewaehlt.y}`))
      return leer
    }
    // Canto (E-99): nach der Aktion noch Restbewegung
    if (steuerbar(gewaehlt) && gewaehlt.hatGehandelt && (gewaehlt.rest ?? 0) > 0) {
      leer.bewegung = new Set(bewegungsbereich(c, stand, gewaehlt.id).keys())
      leer.bewegung.delete(`${gewaehlt.x},${gewaehlt.y}`)
      return leer
    }
    if (steuerbar(gewaehlt) && !gewaehlt.hatGehandelt && !gewaehlt.amBoden) {
      if (!gewaehlt.hatBewegt && !menueOffen) {
        leer.bewegung = new Set(bewegungsbereich(c, stand, gewaehlt.id).keys())
        leer.bewegung.delete(`${gewaehlt.x},${gewaehlt.y}`)
        leer.angriff = angriffsbereich(c, stand, gewaehlt.id)
        leer.heilung = stabbereich(c, stand, gewaehlt.id)
      }
      if (!menueOffen || modus === 'angriff') {
        const [min, max] = reichweite(c, stand, gewaehlt.id)
        for (const u of Object.values(stand.einheiten)) {
          if (!u.aktiv || u.seite === gewaehlt.seite) continue
          const d = manhattan(gewaehlt, u)
          if (d >= min && d <= max) leer.ziele.add(`${u.x},${u.y}`)
        }
        if (modus === 'angriff') for (const u of angreifbar(stand, gewaehlt)) leer.ziele.add(`${u.x},${u.y}`)
      }
    }
    return leer
  }, [stand, gewaehlt, bedrohungZeigen, basisInhalt, menueOffen, modus, frei, istSl, steuerbar])

  const onEinheit = (id: string) => {
    const u = stand.einheiten[id]
    if (!u) return
    // Aufstellung: zweite eigene Einheit anklicken = tauschen
    if (stand.aufstellung && gewaehlt && gewaehlt.id !== id && steuerbar(gewaehlt) && u.seite === 'spieler' && stand.aufstellung.includes(`${u.x},${u.y}`)) {
      void befehl({ typ: 'aufstellen', id: gewaehlt.id, x: u.x, y: u.y }).then(setMeldung)
      setAuswahl(null)
      return
    }
    // Gegner anklicken, während eine eigene Einheit gewählt ist: Ziel → Vorhersage
    if (gewaehlt && steuerbar(gewaehlt) && u.seite !== gewaehlt.seite) {
      if (kannJetzt && angreifbar(stand, gewaehlt).some((x) => x.id === id)) {
        setZiel(id)
        setModus('angriff')
        setMenueOffen(true)
        return
      }
      if (!steuerbar(u)) {
        setAuswahl(id)
        setZiel(null)
        setMenueOffen(false)
        return
      }
    }
    // Erkundung (E-134): noch einmal anklicken hebt die Auswahl auf
    if (frei && id === auswahl) {
      setAuswahl(null)
      return
    }
    // Gewählte eigene Einheit noch einmal anklicken: Befehlsmenü an Ort und Stelle
    if (id === auswahl && kannJetzt) {
      setMenueOffen((o) => !o)
      setModus('menue')
      return
    }
    setAuswahl(id)
    setZiel(null)
    setVersetzen(false)
    setMenueOffen(false)
    setModus('menue')
    setReiter((r) => (r === 'sl' && istSl ? 'sl' : 'einheit'))
  }

  const onFeld = async (x: number, y: number) => {
    if (platzieren && istSl) {
      platzieren.f(x, y)
      return
    }
    if (versetzen && gewaehlt && istSl) {
      setVersetzen(false)
      setMeldung(await befehl({ typ: 'sl_einheit', id: gewaehlt.id, patch: { x, y } }))
      return
    }
    const auf = Object.values(stand.einheiten).find((u) => u.aktiv && u.x === x && u.y === y)
    if (auf) return onEinheit(auf.id)
    if (stand.aufstellung && gewaehlt && bereiche.bewegung.has(`${x},${y}`)) {
      setMeldung(await befehl({ typ: 'aufstellen', id: gewaehlt.id, x, y }))
      return
    }
    if (gewaehlt && bereiche.bewegung.has(`${x},${y}`)) {
      const m = await befehl(frei ? { typ: 'erkunden_ziehen', id: gewaehlt.id, x, y } : { typ: 'bewegen', id: gewaehlt.id, x, y })
      setMeldung(m)
      // Erkundung (E-134): ein Klick, ein Zug; danach ist die Figur wieder abgewählt (die Leiste bietet Türen usw. weiter an)
      if (frei && !m) {
        setZuletzt(gewaehlt.id)
        setAuswahl(null)
      }
      return
    }
    if (menueOffen) {
      setMenueOffen(false)
      setModus('menue')
      setZiel(null)
      return
    }
    setAuswahl(null)
    setZiel(null)
  }

  const begegnung = stand.begegnung ? content.begegnungen.get(stand.begegnung) : undefined
  const erkundungsKarte = stand.erkundung ? content.karten.get(stand.erkundung.karte) : undefined
  const titel = begegnung ? begegnung.name : stand.begegnung ? 'Kampf' : erkundungsKarte ? erkundungsKarte.name : 'Faden-System'
  const eigene = Object.values(stand.einheiten).filter((e) => e.aktiv && e.seite === 'spieler' && e.spielerId === ich?.id)
  // Kampfgespräche (E-133): vor der Kampfszene
  const gespraech = useKampfgespraeche(spiel.protokoll, stand, spiel.bilder)
  // Die Karte zeigt Schaden, Niederlagen usw. erst, wenn Gespräch und Kampfszene vorbei sind (E-137)
  const [gezeigtBis, setGezeigtBis] = useState<number | null>(null)
  const kartenStandVorher = useRef(stand)
  const eingefroren =
    !!gespraech.aktuell ||
    (gezeigtBis !== null && spiel.protokoll.some((e) => e.seq > gezeigtBis && (e.ereignis.typ === 'kampf' || e.ereignis.typ === 'gespraech/gezeigt')))
  if (!eingefroren) kartenStandVorher.current = stand
  const kartenStand = eingefroren ? kartenStandVorher.current : stand
  const treffer = useTreffer(spiel.protokoll, eingefroren ? null : gezeigtBis)
  // Sieg/Niederlage (E-139): erst wenn die Karte nachgezogen hat und der Besiegte vergangen ist; dann Klang und Einblendung.
  // Beim Laden einer schon entschiedenen Begegnung gleich, ohne Klang. Von der SL ausgerufen: sofort.
  const kartenAusgang = kartenStand.ausgang ?? null
  const [ausgangZeigen, setAusgangZeigen] = useState(!!kartenAusgang)
  const ausgangVorher = useRef(kartenAusgang)
  useEffect(() => {
    const vorher = ausgangVorher.current
    ausgangVorher.current = kartenAusgang
    if (!kartenAusgang) {
      setAusgangZeigen(false)
      // Nach dem Abschließen: erst den Stopp bzw. die Musik von vor dem Kampf vom Server abwarten, dann wieder hörbar (E-140)
      const t = setTimeout(() => musikRuhe(false), vorher ? 1000 : 0)
      return () => clearTimeout(t)
    }
    if (vorher) {
      // schon entschieden (z. B. Seite neu geladen): Einblendung gleich, Musik still, ohne Fanfare
      musikRuhe(true)
      return setAusgangZeigen(true)
    }
    const t = setTimeout(
      () => {
        // Musik verstummt, Fanfare und Einblendung kommen – alles im selben Moment (E-140)
        musikRuhe(true)
        setAusgangZeigen(true)
        sfx(kartenAusgang.art === 'sieg' ? 'sieg' : 'niederlage')
      },
      kartenAusgang.auto ? VERGEHEN_MS + 150 : 0,
    )
    return () => clearTimeout(t)
  }, [kartenAusgang])
  // Ein Porträt für das Vorwärmen der Kampfszene (E-106)
  const portraetSchluessel = Object.keys(spiel.bilder).find((k) => k.startsWith('figur_') || k.startsWith('gegner_'))
  const vorwaermBild = portraetSchluessel ? `/api/bilder/${portraetSchluessel}?v=${spiel.bilder[portraetSchluessel]}` : null
  useEreignisKlaenge(spiel.protokoll)
  useEffect(() => {
    if (stand.zielAnsage && zielAnsageVorher.current !== true) sfx('zielansage')
    zielAnsageVorher.current = !!stand.zielAnsage
  }, [stand.zielAnsage])
  useEffect(() => void ladeKlaenge(), [])

  const ansichten: Array<[Ansicht, string, SymbolName]> = [
    ['spiel', 'Spiel', 'karte'],
    ['figuren', 'Figuren', 'figuren'],
    ...(istSl ? ([['werkstatt', 'Werkstatt', 'werkstatt']] as Array<[Ansicht, string, SymbolName]>) : []),
  ]

  return (
    <div className="spiel">
      <header className="kopf">
        <div className="titel">
          <strong className="titel-name">{ansicht === 'werkstatt' ? 'Werkstatt' : ansicht === 'figuren' ? 'Figuren' : titel}</strong>
          {ansicht === 'spiel' && stand.begegnung && (
            <span className={`phase ${stand.phase}`}>
              {stand.runde === 0 ? 'Hinterhalt' : `Runde ${stand.runde}`} · {stand.phase === 'spieler' ? 'Spielerphase' : 'Gegnerphase'}
            </span>
          )}
          {ansicht === 'spiel' && frei && <span className="phase erkundung">Erkundung</span>}
        </div>
        <nav className="umschalter" aria-label="Ansicht">
          {ansichten.map(([a, text, symbol]) => (
            <button key={a} aria-pressed={ansicht === a} onClick={() => setAnsicht(a)}>
              <Symbol name={symbol} />
              <span>{text}</span>
            </button>
          ))}
        </nav>
        <div className="kopf-rechts">
          <MusikLeiste musik={spiel.musik} uhrVersatz={spiel.uhrVersatz} istSl={istSl} musikBefehl={spiel.musikBefehl} meldung={setMeldung} />
          <span
            className={`verbindungs-punkt ${spiel.verbunden ? 'an' : 'aus'}`}
            title={spiel.verbunden ? 'verbunden' : 'verbinde …'}
            aria-label={spiel.verbunden ? 'verbunden' : 'Verbindung wird aufgebaut'}
            role="status"
          />
          <Nutzermenue name={ich?.name ?? ''} rolle={istSl ? 'Spielleitung' : 'Spieler'} einstellungen={() => setEinstellungenOffen(true)} />
        </div>
      </header>

      {(meldung || spiel.fehler) && (
        <div className="meldung" role="alert">
          <Symbol name="warnung" />
          <span className="wachsen">{meldung ?? spiel.fehler}</span>
          <button
            className="leise symbol"
            onClick={() => {
              setMeldung(null)
              spiel.fehlerLoeschen()
            }}
            aria-label="Meldung schließen"
          >
            <Symbol name="schliessen" />
          </button>
        </div>
      )}

      {ansicht === 'spiel' && stand.begegnung && <ZielLeiste stand={stand} />}
      {ansicht === 'spiel' && frei && <ErkundungsLeiste stand={stand} gewaehlt={leistenFigur} istSl={istSl} befehl={befehl} meldung={setMeldung} />}
      {ansicht === 'spiel' && stand.aufstellung && (
        <div className="aufstellung-leiste" role="status">
          <strong>Aufstellung</strong>
          <span className="wachsen">Eigene Einheit wählen, dann ein Startfeld oder eine andere eigene Einheit (tauschen). Die SL beginnt den Kampf.</span>
          {istSl && (
            <button className="primaer" onClick={async () => setMeldung(await befehl({ typ: 'kampf_beginnen' }))}>
              Kampf beginnen
            </button>
          )}
        </div>
      )}
      {ich && <ProbenAnfragen stand={stand} ich={ich} befehl={befehl} meldung={setMeldung} />}
      <Aufstieg protokoll={spiel.protokoll} stand={stand} />
      {gespraech.aktuell && <Kampfgespraech key={gespraech.aktuell.seq} gespraech={gespraech.aktuell} fertig={gespraech.weiter} />}
      <Kampfszene
        protokoll={spiel.protokoll}
        stand={stand}
        bilder={spiel.bilder}
        kritAnimationen={spiel.kritAnimationen}
        pausiert={!!gespraech.aktuell}
        gezeigtBis={setGezeigtBis}
      />
      <SzenenVorwaermen bild={vorwaermBild} />
      {ansicht === 'spiel' && <PhasenBanner stand={stand} />}
      {ansicht === 'spiel' && stand.begegnung && stand.zielAnsage && <ZielAnsage stand={stand} befehl={befehl} />}
      <Randhinweise protokoll={spiel.protokoll} stand={stand} ichName={ich?.name} />
      {ansicht !== 'werkstatt' && (
        <SzenenAnzeige stand={stand} bilder={spiel.bilder} istSl={istSl} namen={Object.fromEntries(spiel.anwesenheit.spieler.map((p) => [p.id, p.name]))} />
      )}
      <Einstellungen offen={einstellungenOffen} istSl={!!istSl} schliessen={schliesseEinstellungen} />
      {ansicht === 'figuren' && ich ? (
        <Figuren
          stand={stand}
          ich={ich}
          befehl={befehl}
          bilder={spiel.bilder}
          inhaltVersion={spiel.inhaltVersion}
          spielerNamen={Object.fromEntries(spiel.anwesenheit.spieler.map((p) => [p.id, p.name]))}
        />
      ) : ansicht === 'werkstatt' && istSl ? (
        <Werkstatt
          inhaltVersion={spiel.inhaltVersion}
          stand={stand}
          bilder={spiel.bilder}
          musik={spiel.musik}
          befehl={befehl}
          imSpielStarten={async (id) => {
            setAnsicht('spiel')
            setAuswahl(null)
            setZiel(null)
            setMeldung(await befehl({ typ: 'begegnung_starten', begegnung: id }))
          }}
        />
      ) : (
        <main className="buehne">
          <Karte
            stand={kartenStand}
            auswahl={auswahl}
            bereiche={bereiche}
            steuerbar={steuerbar}
            onFeld={onFeld}
            onEinheit={onEinheit}
            bilder={spiel.bilder}
            bedrohungZeigen={bedrohungZeigen}
            setBedrohungZeigen={setBedrohungZeigen}
            eigene={eigene}
            treffer={treffer}
            ueberlagerung={
              kartenAusgang && ausgangZeigen ? (
                <AusgangEinblendung ausgang={kartenAusgang} istSl={!!istSl} abschliessen={async () => setMeldung(await befehl({ typ: 'begegnung_beenden' }))} />
              ) : null
            }
            vorschau={menueOffen ? vorschau : null}
            istSl={istSl}
            leerText={
              istSl ? 'Noch keine Begegnung. Starte sie im Reiter „SL“ oder in der Werkstatt.' : 'Noch keine Begegnung. Die Spielleitung startet sie gleich.'
            }
            menue={
              menueOffen && gewaehlt && kannJetzt && !stand.ausgang
                ? {
                    x: gewaehlt.x,
                    y: gewaehlt.y,
                    inhalt: (
                      <Befehlsmenue
                        stand={stand}
                        e={gewaehlt}
                        modus={modus}
                        setModus={setModus}
                        ziel={ziel}
                        setZiel={setZiel}
                        befehl={befehl}
                        meldung={setMeldung}
                        schliessen={() => {
                          setMenueOffen(false)
                          setModus('menue')
                          setZiel(null)
                        }}
                        mehr={() => {
                          setMenueOffen(false)
                          setReiter('einheit')
                        }}
                        setVorschau={setVorschau}
                        details={() => setDetails(gewaehlt.id)}
                      />
                    ),
                  }
                : null
            }
          />
          <aside className="seite">
            <div role="tablist" className="reiter">
              <button role="tab" aria-selected={reiter === 'einheit'} onClick={() => setReiter('einheit')}>
                Einheit
              </button>
              <button role="tab" aria-selected={reiter === 'protokoll'} onClick={() => setReiter('protokoll')}>
                Protokoll
              </button>
              {istSl && (
                <button role="tab" aria-selected={reiter === 'sl'} onClick={() => setReiter('sl')}>
                  SL
                </button>
              )}
            </div>
            {reiter === 'einheit' &&
              (gewaehlt ? (
                <EinheitPanel
                  stand={stand}
                  einheit={gewaehlt}
                  ziel={ziel}
                  setZiel={setZiel}
                  steuerbar={steuerbar(gewaehlt)}
                  befehl={befehl}
                  meldung={setMeldung}
                  {...(darfAnsehen(gewaehlt) ? { details: () => setDetails(gewaehlt.id) } : {})}
                />
              ) : (
                <section className="panel leer-hinweis">
                  <Symbol name="karte" groesse={28} />
                  <p className="hinweis">
                    {frei
                      ? 'Erkundung: Eine eigene Figur anklicken, dann ein Feld – ohne Züge. Danach ist sie abgewählt; für den nächsten Zug wieder anklicken. Türen und Truhen öffnet ihr in der Leiste oben, wenn ihr daneben steht.'
                      : stand.karte
                        ? 'Eine eigene Einheit anklicken: Blau zeigt, wohin sie kann, Rot, wen sie erreicht. Nach dem Ziehen erscheinen die Befehle neben ihr; noch einmal anklicken öffnet sie an Ort und Stelle.'
                        : istSl
                          ? 'Im Reiter „SL“ Spieler einladen, Erben zuteilen und eine Begegnung starten.'
                          : 'Warte, bis die Spielleitung die Begegnung startet.'}
                  </p>
                </section>
              ))}
            {reiter === 'protokoll' && ich && (
              <ProtokollPanel stand={stand} protokoll={spiel.protokoll} ich={ich} befehl={befehl} meldung={setMeldung} anwesenheit={spiel.anwesenheit} />
            )}
            {reiter === 'sl' && istSl && (
              <SlPanel
                stand={stand}
                anwesenheit={spiel.anwesenheit}
                auswahl={gewaehlt}
                befehl={befehl}
                rueckgaengig={spiel.rueckgaengig}
                meldung={setMeldung}
                versetzen={versetzen}
                setVersetzen={setVersetzen}
                musikBefehl={spiel.musikBefehl}
                platzieren={platzieren?.f ?? null}
                setPlatzieren={setPlatzieren}
              />
            )}
          </aside>
          {detailEinheit && darfAnsehen(detailEinheit) && (
            <EinheitDetails stand={stand} e={detailEinheit} bilder={spiel.bilder} schliessen={schliesseDetails} />
          )}
        </main>
      )}
    </div>
  )
}

/** Nutzermenü in der Kopfzeile: Name, Rolle, Abmelden. */
function Nutzermenue({ name, rolle, einstellungen }: { name: string; rolle: string; einstellungen: () => void }) {
  const [offen, setOffen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!offen) return
    const weg = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOffen(false)
    document.addEventListener('mousedown', weg)
    return () => document.removeEventListener('mousedown', weg)
  }, [offen])
  return (
    <div className="nutzermenue" ref={ref}>
      <button className="leise" aria-haspopup="menu" aria-expanded={offen} onClick={() => setOffen(!offen)}>
        <Symbol name="person" />
        <span className="nutzer-name">{name}</span>
      </button>
      {offen && (
        <div className="aufklapp" role="menu">
          <p className="aufklapp-kopf">
            <strong>{name}</strong>
            <br />
            <span className="hinweis">{rolle}</span>
          </p>
          <button
            role="menuitem"
            className="leise"
            onClick={() => {
              setOffen(false)
              einstellungen()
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
function useTreffer(protokoll: GespeichertesEreignis[], bis: number | null) {
  const gesehen = useRef<number | null>(null)
  const [treffer, setTreffer] = useState<Record<string, { text: string; krit: boolean; n: number }>>({})
  // One timer for hiding the markers: a new hit restarts it (the old one would wipe the new markers early)
  const weg = useRef<ReturnType<typeof setTimeout>>()
  const zeigen = useCallback((x: Record<string, { text: string; krit: boolean; n: number }>) => {
    setTreffer(x)
    clearTimeout(weg.current)
    weg.current = setTimeout(() => setTreffer({}), 1300)
  }, [])
  useEffect(() => () => clearTimeout(weg.current), [])
  useEffect(() => {
    const letzte = protokoll.at(-1)?.seq ?? 0
    if (gesehen.current === null) {
      gesehen.current = letzte
      return
    }
    // Nach „Zurücknehmen“ ist das Protokoll kürzer: dort weiterzählen
    if (letzte < gesehen.current) gesehen.current = letzte
    // Gambits (E-96) zeigen ihre Treffer sofort auf der Karte
    const gambits = protokoll.filter((e) => e.seq > gesehen.current! && e.ereignis.typ === 'aktion/wirkung' && !!e.ereignis.treffer?.length)
    if (gambits.length) {
      const x: Record<string, { text: string; krit: boolean; n: number }> = {}
      for (const e of gambits) {
        const w = e.ereignis as Extract<typeof e.ereignis, { typ: 'aktion/wirkung' }>
        for (const t of w.treffer ?? [])
          x[t.id] = { text: t.getroffen ? (t.schaden > 0 ? `−${t.schaden}` : (t.zustand ?? 'Treffer')) : 'Verfehlt', krit: false, n: e.seq }
      }
      zeigen(x)
      sfx(Object.values(x).some((t) => t.text !== 'Verfehlt') ? 'treffer' : 'verfehlt')
    }
    gesehen.current = Math.max(gesehen.current, letzte)
  }, [protokoll, zeigen])

  // Kämpfe: sobald die Karte nachzieht (nach Gespräch und Kampfszene)
  const kampfBis = useRef<number | null>(null)
  useEffect(() => {
    if (bis === null) return
    const vorher = kampfBis.current
    kampfBis.current = bis
    if (vorher === null) return // erster Stand: nichts Altes zeigen
    const neu = protokoll.filter((e) => e.seq > vorher && e.seq <= bis && e.ereignis.typ === 'kampf')
    if (neu.length === 0) return
    // Mit Kampfszene klang es dort; ohne klingt der Treffer auf der Karte
    const ohneSzene = leseSzenenEinstellung() === 'aus'
    const t = setTimeout(() => {
      const x: Record<string, { text: string; krit: boolean; n: number }> = {}
      for (const e of neu) {
        const k = e.ereignis as Extract<typeof e.ereignis, { typ: 'kampf' }>
        for (const [wer, id] of [
          ['attacker', k.verteidiger],
          ['defender', k.angreifer],
        ] as const) {
          const schlaege = k.schlaege.filter((s: Strike) => s.by === wer)
          if (!schlaege.length) continue
          const schaden = schlaege.reduce((a: number, s: Strike) => a + (s.hit ? s.damage : 0), 0)
          x[id] = { text: schaden > 0 ? `−${schaden}` : 'Verfehlt', krit: schlaege.some((s: Strike) => s.crit && s.hit), n: e.seq }
        }
      }
      zeigen(x)
      // Ohne Kampfszene klingt der Treffer auf der Karte
      if (ohneSzene) {
        const werte = Object.values(x)
        sfx(werte.some((w) => w.krit) ? 'krit' : werte.some((w) => w.text !== 'Verfehlt') ? 'treffer' : 'verfehlt')
      }
    }, 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bis])
  return treffer
}

/** Erkundung (E-132): Hinweis, Sperre und Türen/Truhen/Hebel neben der gewählten Figur. */
function ErkundungsLeiste({
  stand,
  gewaehlt,
  istSl,
  befehl,
  meldung,
}: {
  stand: SpielZustand['stand']
  gewaehlt: EinheitState | null
  istSl: boolean
  befehl: SpielZustand['befehl']
  meldung: (m: string | null) => void
}) {
  const karte = stand.karte ? content.karten.get(stand.karte) : undefined
  const nah =
    gewaehlt && karte
      ? karte.objekte.filter(
          (o) =>
            ['tuer', 'truhe', 'hebel'].includes(o.art) &&
            manhattan(gewaehlt, { x: o.feld[0], y: o.feld[1] }) <= 1 &&
            !stand.geoeffnet.includes(`${o.feld[0]},${o.feld[1]}`) &&
            (o.art !== 'tuer' || o.geschlossen),
        )
      : []
  const tun = { tuer: 'öffnen', truhe: 'öffnen', hebel: 'umlegen' } as Record<string, string>
  return (
    <div className="erkundung-leiste" role="status">
      <strong>Erkundung</strong>
      <span className="wachsen">
        {stand.erkundung?.gesperrt && !istSl
          ? 'Die Spielleitung hat die Bewegung angehalten.'
          : gewaehlt
            ? `${gewaehlt.name}: ein Feld anklicken. Esc oder die Figur noch einmal anklicken hebt die Auswahl auf.`
            : 'Eigene Figur anklicken, dann ein Feld.'}
      </span>
      {gewaehlt &&
        nah.map((o) => (
          <button key={`${o.feld}`} onClick={async () => meldung(await befehl({ typ: 'interagieren', id: gewaehlt.id, x: o.feld[0], y: o.feld[1] }))}>
            {o.name} {tun[o.art]}
          </button>
        ))}
    </div>
  )
}

/** Ziel der Begegnung für alle, mit Fortschritt (E-84). Der SL-Text mit Spoilern bleibt im SL-Reiter. */
function ZielLeiste({ stand }: { stand: SpielZustand['stand'] }) {
  const s = siegStand(inhaltFuer(stand), stand)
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
