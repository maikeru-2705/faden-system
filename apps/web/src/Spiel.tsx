/** Der Spielbildschirm: Kopfzeile, Karte mit Befehlsmenü, Seitenleiste (UI-Überarbeitung E-88 bis E-90). */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { manhattan, type Strike } from '@faden/rules'
import { angriffsbereich, bedrohung, bewegungsbereich, stabbereich, kannHandeln, reichweite, siegStand, type EinheitState, type GespeichertesEreignis } from '@faden/game'
import { api } from './api.ts'
import { EinheitPanel } from './EinheitPanel.tsx'
import { EinheitDetails } from './EinheitDetails.tsx'
import { content, inhaltFuer } from './inhalt.ts'
import { Karte, type Bereiche } from './Karte.tsx'
import { ProtokollPanel } from './ProtokollPanel.tsx'
import { SlPanel } from './SlPanel.tsx'
import type { Spiel as SpielZustand } from './verbindung.ts'
import { Werkstatt } from './werkstatt/Werkstatt.tsx'
import { Figuren } from './figuren/Figuren.tsx'
import { Aufstieg } from './figuren/Aufstieg.tsx'
import { MusikLeiste } from './musik/Musik.tsx'
import { ZielAnsage } from './ZielAnsage.tsx'
import { Kampfszene, leseSzenenEinstellung, SzenenVorwaermen } from './kampf/Kampfszene.tsx'
import { Befehlsmenue, angreifbar, type MenueModus } from './Befehlsmenue.tsx'
import { PhasenBanner, Randhinweise, useEreignisKlaenge } from './Rueckmeldung.tsx'
import { SzenenAnzeige } from './Szenen.tsx'
import { ProbenAnfragen } from './ProbenAnfragen.tsx'
import { ladeKlaenge, sfx, setzeSfx, useSfxEinstellung } from './klang/sfx.ts'
import { Symbol, type SymbolName } from './Symbol.tsx'

type Reiter = 'einheit' | 'protokoll' | 'sl'
type Ansicht = 'spiel' | 'figuren' | 'werkstatt'

export function Spiel({ spiel }: { spiel: SpielZustand }) {
  const { stand, ich, befehl } = spiel
  const [auswahl, setAuswahl] = useState<string | null>(null)
  const [ziel, setZiel] = useState<string | null>(null)
  const [bedrohungZeigen, setBedrohungZeigen] = useState(false)
  const [versetzen, setVersetzen] = useState(false)
  const [meldung, setMeldung] = useState<string | null>(null)
  const [reiter, setReiter] = useState<Reiter>('einheit')
  const [ansicht, setAnsicht] = useState<Ansicht>('spiel')
  const [menueOffen, setMenueOffen] = useState(false)
  const [modus, setModus] = useState<MenueModus>('menue')
  const [vorschau, setVorschau] = useState<string[] | null>(null)
  const zielAnsageVorher = useRef<boolean | undefined>(undefined)
  const istSl = ich?.rolle === 'sl'

  const steuerbar = (e: EinheitState) => istSl || (e.seite === 'spieler' && e.spielerId === ich?.id)
  const gewaehlt = auswahl ? (stand.einheiten[auswahl] ?? null) : null
  // Statusbild (E-116): Spieler sehen verbündete Einheiten an, die SL alle
  const [details, setDetails] = useState<string | null>(null)
  const darfAnsehen = (u: EinheitState) => istSl || u.seite === 'spieler'
  const detailEinheit = details ? stand.einheiten[details] : undefined
  const schliesseDetails = useCallback(() => setDetails(null), [])
  const kannJetzt = !!gewaehlt && !stand.aufstellung && steuerbar(gewaehlt) && kannHandeln(gewaehlt) && !gewaehlt.hatGehandelt && (istSl || stand.phase === 'spieler')

  // Menü schließen, wenn die Einheit fertig ist oder die Auswahl wechselt
  useEffect(() => {
    if (!kannJetzt) {
      setMenueOffen(false)
      setModus('menue')
    }
  }, [kannJetzt])
  // Nach dem Ziehen öffnet das Menü von selbst (wie in Fire Emblem)
  const vorherBewegt = useRef(false)
  useEffect(() => {
    if (gewaehlt?.hatBewegt && !vorherBewegt.current && kannJetzt) setMenueOffen(true)
    vorherBewegt.current = !!gewaehlt?.hatBewegt
  }, [gewaehlt?.hatBewegt, kannJetzt])

  // Esc schließt Menü bzw. geht einen Schritt zurück
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return
      // „R“ wie in Fire Emblem: Status der gewählten Einheit
      if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey && gewaehlt && darfAnsehen(gewaehlt)) {
        setDetails((d) => (d ? null : gewaehlt.id))
        return
      }
      if (e.key !== 'Escape') return
      if (details) setDetails(null)
      else if (ziel) setZiel(null)
      else if (modus !== 'menue') setModus('menue')
      else if (gewaehlt && kannJetzt && gewaehlt.hatBewegt && gewaehlt.vorher) {
        // Wie „B“ in Fire Emblem: Zug zurücknehmen (E-109)
        setMenueOffen(false)
        void befehl({ typ: 'zug_zuruecknehmen', id: gewaehlt.id }).then(setMeldung)
      } else if (menueOffen) setMenueOffen(false)
      else setAuswahl(null)
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [ziel, modus, menueOffen, gewaehlt, kannJetzt, befehl, details, istSl])

  const bereiche: Bereiche = useMemo(() => {
    const leer: Bereiche = { bewegung: new Set(), angriff: new Set(), bedrohung: new Set(), ziele: new Set() }
    if (!stand.karte) return leer
    const c = inhaltFuer(stand)
    if (bedrohungZeigen) leer.bedrohung = bedrohung(c, stand, stand.phase === 'spieler' ? 'gegner' : 'spieler')
    if (!gewaehlt || !gewaehlt.aktiv) return leer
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stand, gewaehlt, bedrohungZeigen, spiel.inhaltVersion, menueOffen, modus])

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
      setMeldung(await befehl({ typ: 'bewegen', id: gewaehlt.id, x, y }))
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
  const eigene = Object.values(stand.einheiten).filter((e) => e.aktiv && e.seite === 'spieler' && e.spielerId === ich?.id)
  const treffer = useTreffer(spiel.protokoll)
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
          <strong className="titel-name">{ansicht === 'werkstatt' ? 'Werkstatt' : ansicht === 'figuren' ? 'Figuren' : begegnung ? begegnung.name : 'Faden-System'}</strong>
          {ansicht === 'spiel' && begegnung && (
            <span className={`phase ${stand.phase}`}>
              Runde {stand.runde} · {stand.phase === 'spieler' ? 'Spielerphase' : 'Gegnerphase'}
            </span>
          )}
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
          <span className={`verbindungs-punkt ${spiel.verbunden ? 'an' : 'aus'}`} title={spiel.verbunden ? 'verbunden' : 'verbinde …'} aria-label={spiel.verbunden ? 'verbunden' : 'Verbindung wird aufgebaut'} role="status" />
          <Nutzermenue name={ich?.name ?? ''} rolle={istSl ? 'Spielleitung' : 'Spieler'} />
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
      <Kampfszene protokoll={spiel.protokoll} stand={stand} bilder={spiel.bilder} />
      <SzenenVorwaermen bild={vorwaermBild} />
      {ansicht === 'spiel' && <PhasenBanner stand={stand} />}
      {ansicht === 'spiel' && stand.begegnung && stand.zielAnsage && <ZielAnsage stand={stand} befehl={befehl} />}
      <Randhinweise protokoll={spiel.protokoll} stand={stand} ichName={ich?.name} />
      {ansicht !== 'werkstatt' && (
        <SzenenAnzeige stand={stand} bilder={spiel.bilder} istSl={istSl} namen={Object.fromEntries(spiel.anwesenheit.spieler.map((p) => [p.id, p.name]))} />
      )}
      {ansicht === 'figuren' && ich ? (
        <Figuren stand={stand} ich={ich} befehl={befehl} bilder={spiel.bilder} spielerNamen={Object.fromEntries(spiel.anwesenheit.spieler.map((p) => [p.id, p.name]))} />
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
            stand={stand}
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
            vorschau={menueOffen ? vorschau : null}
            leerText={istSl ? 'Noch keine Begegnung. Starte sie im Reiter „SL“ oder in der Werkstatt.' : 'Noch keine Begegnung. Die Spielleitung startet sie gleich.'}
            menue={
              menueOffen && gewaehlt && kannJetzt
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
                <EinheitPanel stand={stand} einheit={gewaehlt} ziel={ziel} setZiel={setZiel} steuerbar={steuerbar(gewaehlt)} befehl={befehl} meldung={setMeldung} {...(darfAnsehen(gewaehlt) ? { details: () => setDetails(gewaehlt.id) } : {})} />
              ) : (
                <section className="panel leer-hinweis">
                  <Symbol name="karte" groesse={28} />
                  <p className="hinweis">
                    {stand.karte
                      ? 'Eine eigene Einheit anklicken: Blau zeigt, wohin sie kann, Rot, wen sie erreicht. Nach dem Ziehen erscheinen die Befehle neben ihr; noch einmal anklicken öffnet sie an Ort und Stelle.'
                      : istSl
                        ? 'Im Reiter „SL“ Spieler einladen, Erben zuteilen und eine Begegnung starten.'
                        : 'Warte, bis die Spielleitung die Begegnung startet.'}
                  </p>
                </section>
              ))}
            {reiter === 'protokoll' && ich && <ProtokollPanel stand={stand} protokoll={spiel.protokoll} ich={ich} befehl={befehl} meldung={setMeldung} anwesenheit={spiel.anwesenheit} />}
            {reiter === 'sl' && istSl && (
              <SlPanel stand={stand} anwesenheit={spiel.anwesenheit} auswahl={gewaehlt} befehl={befehl} rueckgaengig={spiel.rueckgaengig} meldung={setMeldung} versetzen={versetzen} setVersetzen={setVersetzen} musikBefehl={spiel.musikBefehl} />
            )}
          </aside>
          {detailEinheit && darfAnsehen(detailEinheit) && <EinheitDetails stand={stand} e={detailEinheit} bilder={spiel.bilder} schliessen={schliesseDetails} />}
        </main>
      )}
    </div>
  )
}

/** Nutzermenü in der Kopfzeile: Name, Rolle, Abmelden. */
function Nutzermenue({ name, rolle }: { name: string; rolle: string }) {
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
          <SfxRegler />
          <button role="menuitem" className="leise" onClick={() => api.abmelden().finally(() => (location.href = '/'))}>
            <Symbol name="abmelden" /> Abmelden
          </button>
        </div>
      )}
    </div>
  )
}

/** Lautstärke der Klangeffekte, nur für diesen Browser (E-91). */
function SfxRegler() {
  const e = useSfxEinstellung()
  return (
    <div className="sfx-regler">
      <span className="hinweis">Klangeffekte</span>
      <div className="zeile">
        <button className="symbol leise" aria-label={e.stumm ? 'Klangeffekte an' : 'Klangeffekte aus'} title={e.stumm ? 'Klangeffekte an' : 'Klangeffekte aus'} onClick={() => setzeSfx({ stumm: !e.stumm })}>
          <Symbol name={e.stumm ? 'stumm' : 'laut'} />
        </button>
        <input
          className="lautstaerke"
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={e.laut}
          aria-label="Lautstärke der Klangeffekte"
          onChange={(ev) => setzeSfx({ laut: Number(ev.target.value), stumm: false })}
          onPointerUp={() => sfx('treffer')}
        />
      </div>
    </div>
  )
}

/** Treffer der letzten Kämpfe kurz auf den Marken zeigen (Blitz und Zahl), wenn die Kampfszene aus ist (E-90). */
function useTreffer(protokoll: GespeichertesEreignis[]) {
  const gesehen = useRef<number | null>(null)
  const [treffer, setTreffer] = useState<Record<string, { text: string; krit: boolean; n: number }>>({})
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
        for (const t of w.treffer ?? []) x[t.id] = { text: t.getroffen ? (t.schaden > 0 ? `−${t.schaden}` : (t.zustand ?? 'Treffer')) : 'Verfehlt', krit: false, n: e.seq }
      }
      setTreffer(x)
      sfx(Object.values(x).some((t) => t.text !== 'Verfehlt') ? 'treffer' : 'verfehlt')
      setTimeout(() => setTreffer({}), 1300)
    }
    const neu = protokoll.filter((e) => e.seq > gesehen.current! && e.ereignis.typ === 'kampf')
    gesehen.current = Math.max(gesehen.current, letzte)
    if (neu.length === 0) return
    // Mit Kampfszene sieht man es dort; danach trotzdem kurz auf der Karte
    const warten = leseSzenenEinstellung() === 'aus' ? 0 : 2600
    const t = setTimeout(() => {
      const x: Record<string, { text: string; krit: boolean; n: number }> = {}
      for (const e of neu) {
        const k = e.ereignis as Extract<typeof e.ereignis, { typ: 'kampf' }>
        for (const [wer, id] of [['attacker', k.verteidiger], ['defender', k.angreifer]] as const) {
          const schlaege = k.schlaege.filter((s: Strike) => s.by === wer)
          if (!schlaege.length) continue
          const schaden = schlaege.reduce((a: number, s: Strike) => a + (s.hit ? s.damage : 0), 0)
          x[id] = { text: schaden > 0 ? `−${schaden}` : 'Verfehlt', krit: schlaege.some((s: Strike) => s.crit && s.hit), n: e.seq }
        }
      }
      setTreffer(x)
      // Ohne Kampfszene klingt der Treffer auf der Karte
      if (warten === 0) {
        const werte = Object.values(x)
        sfx(werte.some((w) => w.krit) ? 'krit' : werte.some((w) => w.text !== 'Verfehlt') ? 'treffer' : 'verfehlt')
      }
      setTimeout(() => setTreffer({}), 1300)
    }, warten)
    return () => clearTimeout(t)
  }, [protokoll])
  return treffer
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
