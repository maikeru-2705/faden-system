/** Der Spielbildschirm: Kopfzeile, Karte, Seitenleiste. */
import { useMemo, useState } from 'react'
import { manhattan } from '@faden/rules'
import { angriffsbereich, bedrohung, bewegungsbereich, reichweite, siegStand, type EinheitState } from '@faden/game'
import { api } from './api.ts'
import { EinheitPanel } from './EinheitPanel.tsx'
import { content, inhaltFuer } from './inhalt.ts'
import { Karte, type Bereiche } from './Karte.tsx'
import { ProtokollPanel } from './ProtokollPanel.tsx'
import { SlPanel } from './SlPanel.tsx'
import type { Spiel as SpielZustand } from './verbindung.ts'
import { Werkstatt } from './werkstatt/Werkstatt.tsx'
import { Figuren } from './figuren/Figuren.tsx'
import { Aufstieg } from './figuren/Aufstieg.tsx'
import { MusikLeiste } from './musik/Musik.tsx'
import { Kampfszene } from './kampf/Kampfszene.tsx'

type Reiter = 'einheit' | 'protokoll' | 'sl'

export function Spiel({ spiel }: { spiel: SpielZustand }) {
  const { stand, ich, befehl } = spiel
  const [auswahl, setAuswahl] = useState<string | null>(null)
  const [ziel, setZiel] = useState<string | null>(null)
  const [bedrohungZeigen, setBedrohungZeigen] = useState(false)
  const [versetzen, setVersetzen] = useState(false)
  const [meldung, setMeldung] = useState<string | null>(null)
  const [reiter, setReiter] = useState<Reiter>('einheit')
  const [ansicht, setAnsicht] = useState<'spiel' | 'figuren' | 'werkstatt'>('spiel')
  const istSl = ich?.rolle === 'sl'

  const steuerbar = (e: EinheitState) => istSl || (e.seite === 'spieler' && e.spielerId === ich?.id)
  const gewaehlt = auswahl ? stand.einheiten[auswahl] ?? null : null

  const bereiche: Bereiche = useMemo(() => {
    const leer: Bereiche = { bewegung: new Set(), angriff: new Set(), bedrohung: new Set(), ziele: new Set() }
    if (!stand.karte) return leer
    const c = inhaltFuer(stand)
    if (bedrohungZeigen) leer.bedrohung = bedrohung(c, stand, stand.phase === 'spieler' ? 'gegner' : 'spieler')
    if (!gewaehlt || !gewaehlt.aktiv) return leer
    if (steuerbar(gewaehlt) && !gewaehlt.hatGehandelt && !gewaehlt.amBoden) {
      if (!gewaehlt.hatBewegt) {
        leer.bewegung = new Set(bewegungsbereich(c, stand, gewaehlt.id).keys())
        leer.bewegung.delete(`${gewaehlt.x},${gewaehlt.y}`)
      }
      leer.angriff = angriffsbereich(c, stand, gewaehlt.id)
      // Ziele: Gegner in Reichweite vom aktuellen Feld
      const [min, max] = reichweite(c, stand, gewaehlt.id)
      for (const u of Object.values(stand.einheiten)) {
        if (!u.aktiv || u.seite === gewaehlt.seite) continue
        const d = manhattan(gewaehlt, u)
        if (d >= min && d <= max) leer.ziele.add(`${u.x},${u.y}`)
      }
    }
    return leer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stand, gewaehlt, bedrohungZeigen, spiel.inhaltVersion])

  const onEinheit = (id: string) => {
    const u = stand.einheiten[id]
    if (!u) return
    if (gewaehlt && steuerbar(gewaehlt) && u.seite !== gewaehlt.seite) {
      setZiel(id)
      setReiter('einheit')
      return
    }
    setAuswahl(id)
    setZiel(null)
    setVersetzen(false)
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
    if (gewaehlt && bereiche.bewegung.has(`${x},${y}`)) {
      setMeldung(await befehl({ typ: 'bewegen', id: gewaehlt.id, x, y }))
      return
    }
    setAuswahl(null)
    setZiel(null)
  }

  const begegnung = stand.begegnung ? content.begegnungen.get(stand.begegnung) : undefined
  const eigene = Object.values(stand.einheiten).filter((e) => e.seite === 'spieler' && e.spielerId === ich?.id)

  return (
    <div className="spiel">
      <header className="kopf">
        <div className="titel">
          <strong>{ansicht === 'werkstatt' ? 'Werkstatt' : ansicht === 'figuren' ? 'Figuren' : begegnung ? begegnung.name : 'Faden-System'}</strong>
          {ansicht === 'spiel' && begegnung && (
            <span className={`phase ${stand.phase}`}>
              Runde {stand.runde} · {stand.phase === 'spieler' ? 'Spielerphase' : 'Gegnerphase'}
            </span>
          )}
        </div>
        <div className="kopf-rechts">
          <div className="umschalter" role="group" aria-label="Ansicht">
            <button aria-pressed={ansicht === 'spiel'} onClick={() => setAnsicht('spiel')}>
              Spiel
            </button>
            <button aria-pressed={ansicht === 'figuren'} onClick={() => setAnsicht('figuren')}>
              Figuren
            </button>
            {istSl && (
              <button aria-pressed={ansicht === 'werkstatt'} onClick={() => setAnsicht('werkstatt')}>
                Werkstatt
              </button>
            )}
          </div>
          {ansicht === 'spiel' && eigene.length > 0 && (
            <span className="eigene">
              {eigene.map((e) => (
                <button key={e.id} className={`chip ${e.id === auswahl ? 'aktiv' : ''}`} onClick={() => onEinheit(e.id)}>
                  {e.name} {e.hp}/{e.maxHp}
                </button>
              ))}
            </span>
          )}
          {ansicht === 'spiel' && stand.karte && (
            <label className="check">
              <input id="bedrohung" type="checkbox" checked={bedrohungZeigen} onChange={(e) => setBedrohungZeigen(e.target.checked)} /> Bedrohung
            </label>
          )}
          <MusikLeiste musik={spiel.musik} uhrVersatz={spiel.uhrVersatz} istSl={istSl} musikBefehl={spiel.musikBefehl} meldung={setMeldung} />
          <span className={`verbindung ${spiel.verbunden ? 'an' : 'aus'}`}>{spiel.verbunden ? 'verbunden' : 'verbinde …'}</span>
          <span className="ich">{ich?.name}</span>
          <button className="leise" onClick={() => api.abmelden().finally(() => (location.href = '/'))}>
            Abmelden
          </button>
        </div>
      </header>

      {(meldung || spiel.fehler) && (
        <div className="meldung" role="alert">
          {meldung ?? spiel.fehler}
          <button
            className="leise"
            onClick={() => {
              setMeldung(null)
              spiel.fehlerLoeschen()
            }}
            aria-label="Meldung schließen"
          >
            ×
          </button>
        </div>
      )}

      {ansicht === 'spiel' && stand.begegnung && <ZielLeiste stand={stand} />}
      <Aufstieg protokoll={spiel.protokoll} stand={stand} />
      <Kampfszene protokoll={spiel.protokoll} stand={stand} bilder={spiel.bilder} />
      {ansicht === 'figuren' && ich ? (
        <Figuren stand={stand} ich={ich} befehl={befehl} />
      ) : ansicht === 'werkstatt' && istSl ? (
        <Werkstatt
          inhaltVersion={spiel.inhaltVersion}
          stand={stand}
          bilder={spiel.bilder}
          imSpielStarten={async (id) => {
            setAnsicht('spiel')
            setAuswahl(null)
            setZiel(null)
            setMeldung(await befehl({ typ: 'begegnung_starten', begegnung: id }))
          }}
        />
      ) : (
      <main className="buehne">
        <Karte stand={stand} auswahl={auswahl} bereiche={bereiche} steuerbar={steuerbar} onFeld={onFeld} onEinheit={onEinheit} />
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
              />
            ) : (
              <section className="panel">
                <p className="hinweis">
                  {stand.karte
                    ? 'Eine Einheit auf der Karte anklicken. Eigene Einheiten zeigen ihre Bewegung (blau) und Angriffsreichweite (rot).'
                    : istSl
                      ? 'Im Reiter „SL“ Spieler einladen, Erben zuteilen und eine Begegnung starten.'
                      : 'Warte, bis die Spielleitung die Begegnung startet.'}
                </p>
              </section>
            ))}
          {reiter === 'protokoll' && ich && <ProtokollPanel stand={stand} protokoll={spiel.protokoll} ich={ich} befehl={befehl} meldung={setMeldung} />}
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
            />
          )}
        </aside>
      </main>
      )}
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
            {z.erfuellt ? '✓ ' : ''}
            {z.text}
            <span className="fortschritt">({z.fortschritt})</span>
          </span>
        ))
      )}
    </div>
  )
}
