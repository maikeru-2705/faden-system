/** Werkzeuge der Spielleitung: Einladungen, Zuteilung, Begegnungen, Phasen, Eingriffe. */
import { useEffect, useState } from 'react'
import {
  diesesPhasenende,
  erkundetFrei,
  SPONTAN,
  gegnerVorschlag,
  hatZustand,
  mitZustand,
  naechstesPhasenende,
  offeneGegner,
  siegStand,
  standardTeilnehmer,
  gambitAnkuendbar,
  WUNDEN_GRENZE,
  ZUSTAND_NAME,
  type Befehl,
  type MusikAktion,
  type EinheitState,
  type Spielstand,
  type ZustandArt,
} from '@faden/game'
import { api } from './api.ts'
import { content, inhaltFuer } from './inhalt.ts'
import type { Anwesenheit } from './verbindung.ts'
import { Symbol } from './Symbol.tsx'

type Bereich = 'runde' | 'erkundung' | 'eingreifen' | 'begegnung' | 'szene' | 'spieler'

interface Props {
  /** Musik der Szene starten (E-102). */
  musikBefehl?: (a: MusikAktion) => Promise<string | null>
  stand: Spielstand
  anwesenheit: Anwesenheit
  auswahl: EinheitState | null
  befehl: (b: Befehl) => Promise<string | null>
  rueckgaengig: () => void
  meldung: (t: string | null) => void
  versetzen: boolean
  setVersetzen: (v: boolean) => void
  /** Nächster Klick auf ein Kartenfeld setzt eine Marke (E-132); null = aus. */
  platzieren: ((x: number, y: number) => void) | null
  setPlatzieren: (f: ((x: number, y: number) => void) | null) => void
}

export function SlPanel({
  stand,
  anwesenheit,
  auswahl,
  befehl,
  rueckgaengig,
  meldung,
  versetzen,
  setVersetzen,
  musikBefehl,
  platzieren,
  setPlatzieren,
}: Props) {
  const [name, setName] = useState('')
  const [links, setLinks] = useState<Record<string, string>>({})
  const [begegnung, setBegegnung] = useState([...content.begegnungen.keys()][0] ?? '')
  const b = content.begegnungen.get(begegnung)
  const [startzone, setStartzone] = useState('')
  const zonen = b ? b.startzonen : []
  const zone = zonen.includes(startzone) ? startzone : (zonen[0] ?? '')
  const c = inhaltFuer(stand)
  const [teilnehmerWahl, setTeilnehmer] = useState<string[] | null>(null)
  const [mitAufstellung, setMitAufstellung] = useState(true)
  const teilnehmer = (teilnehmerWahl ?? standardTeilnehmer(c, stand)).filter((id) => c.figuren.has(id))
  const zonenFelder = b ? (content.karten.get(b.karte)?.zonen.find((z) => z.id === zone)?.felder.length ?? 0) : 0

  // Unterreiter (E-88): während der Runde zuerst „Runde“, sonst „Begegnung“ bzw. „Spieler“, solange niemand eingeladen ist
  const [bereich, setBereich] = useState<Bereich>(() =>
    stand.begegnung ? 'runde' : stand.erkundung ? 'erkundung' : anwesenheit.spieler.length ? 'begegnung' : 'spieler',
  )
  const erkundungLaeuft = !!stand.erkundung
  useEffect(() => {
    if (stand.begegnung) setBereich('runde')
    else if (erkundungLaeuft) setBereich('erkundung')
  }, [stand.begegnung, erkundungLaeuft])

  const ausfuehren = async (x: Befehl) => meldung(await befehl(x))
  const linkZeigen = (id: string, pfad: string) => setLinks((l) => ({ ...l, [id]: `${location.origin}${pfad}` }))

  return (
    <div className="sl-panel">
      <nav className="unterreiter" aria-label="Bereiche der Spielleitung">
        {(
          [
            ['runde', 'Runde'],
            ['erkundung', 'Erkundung'],
            ['eingreifen', 'Eingreifen'],
            ['begegnung', 'Begegnung'],
            ['szene', 'Szene'],
            ['spieler', 'Spieler'],
          ] as Array<[Bereich, string]>
        ).map(([k, t]) => (
          <button key={k} aria-pressed={bereich === k} onClick={() => setBereich(k)}>
            {t}
          </button>
        ))}
      </nav>
      {bereich === 'runde' && !stand.begegnung && (
        <section className="panel leer-hinweis">
          <p className="hinweis">Kein Kampf läuft. Unter „Begegnung“ einen starten oder unter „Erkundung“ auf der Karte beginnen.</p>
        </section>
      )}
      {bereich === 'runde' && stand.begegnung && (stand.ankuendigungen?.length ?? 0) > 0 && (
        <section className="panel">
          <Ankuendigungen stand={stand} ausfuehren={ausfuehren} />
        </section>
      )}
      {bereich === 'runde' && stand.begegnung && stand.phase === 'gegner' && (
        <section className="panel">
          <Gegnerzug stand={stand} ausfuehren={ausfuehren} />
        </section>
      )}
      {bereich === 'erkundung' && (
        <ErkundungSteuerung
          stand={stand}
          ausfuehren={ausfuehren}
          teilnehmer={teilnehmer}
          setTeilnehmer={setTeilnehmer}
          platzieren={platzieren}
          setPlatzieren={setPlatzieren}
        />
      )}
      {bereich === 'szene' && <SzenenSteuerung stand={stand} anwesenheit={anwesenheit} ausfuehren={ausfuehren} musikBefehl={musikBefehl} />}
      {bereich === 'spieler' && (
        <>
          <section className="panel">
            <h2>Spieler einladen</h2>
            <form
              className="zeile"
              onSubmit={async (ev) => {
                ev.preventDefault()
                if (!name.trim()) return
                try {
                  const r = await api.spielerEinladen(name.trim())
                  linkZeigen(r.id, r.pfad)
                  setName('')
                  meldung(null)
                } catch (err) {
                  meldung((err as Error).message)
                }
              }}
            >
              <input id="sl-einladen-name" placeholder="Name des Spielers" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
              <button type="submit">Link erstellen</button>
            </form>
            <ul className="liste">
              {anwesenheit.spieler.map((s) => {
                const online = anwesenheit.online.some((o) => o.id === s.id)
                return (
                  <li key={s.id}>
                    <div className="zeile">
                      <span className={online ? 'punkt online' : 'punkt'} aria-label={online ? 'online' : 'offline'} />
                      <strong>{s.name}</strong>
                      {s.widerrufen && <span className="warn">widerrufen</span>}
                      <span className="wachsen" />
                      <button
                        className="leise"
                        onClick={async () => {
                          try {
                            const r = await api.neuerLink(s.id)
                            linkZeigen(s.id, r.pfad)
                          } catch (err) {
                            meldung((err as Error).message)
                          }
                        }}
                      >
                        Neuer Link
                      </button>
                      {!s.widerrufen && (
                        <button className="leise" onClick={() => api.spielerWiderrufen(s.id).catch((e: Error) => meldung(e.message))}>
                          Sperren
                        </button>
                      )}
                    </div>
                    {links[s.id] && <LinkKasten url={links[s.id]!} />}
                  </li>
                )
              })}
            </ul>
            <p className="hinweis">Jeder Link ist ein Schlüssel. Nur an die richtige Person schicken. „Neuer Link“ macht den alten ungültig.</p>
          </section>

          <section className="panel">
            <h2>Erben zuteilen</h2>
            <p className="hinweis">Spielerfiguren steuert automatisch, wer sie erschaffen hat.</p>
            <div className="raster-2">
              {[...content.figuren.values()].map((f) => (
                <label key={f.id}>
                  {f.name.split(' ')[0]}
                  <select
                    value={stand.zuteilung[f.id] ?? ''}
                    onChange={(ev) => {
                      const sp = anwesenheit.spieler.find((s) => s.id === ev.target.value)
                      ausfuehren({ typ: 'zuteilen', figur: f.id, spieler: ev.target.value || null, ...(sp ? { spielerName: sp.name } : {}) })
                    }}
                  >
                    <option value="">Spielleitung</option>
                    {anwesenheit.spieler
                      .filter((s) => !s.widerrufen)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </label>
              ))}
            </div>
          </section>
          <section className="panel">
            <h2>Sicherung</h2>
            <p className="hinweis">
              Kopie des Spielstands (Figuren, Protokoll, Spieler) als Datei. Musik, Bilder und Klänge liegen in daten/ und werden mit dem Ordner gesichert.
            </p>
            <div className="knopf-reihe">
              <a className="knopf" href="/api/sl/sicherung" download>
                Sicherung herunterladen
              </a>
            </div>
          </section>
        </>
      )}

      {bereich === 'begegnung' && !stand.begegnung && Object.values(stand.figuren).some((f) => f.status === 'freigegeben') && (
        <section className="panel">
          <h2>Kapitel und Lager</h2>
          <p className="hinweis">
            HP, Haltbarkeit und Wunden bleiben zwischen den Begegnungen; Erstarrung endet mit dem Kampf. Das Lager (etwa einmal pro Session) stellt alles wieder
            her.
          </p>
          <ul className="liste klein">
            {Object.values(stand.figuren)
              .filter((f) => f.status === 'freigegeben')
              .map((f) => (
                <li key={f.id}>
                  <strong>{f.erschaffung.name}</strong>{' '}
                  {f.kapitel ? (
                    <span className="hinweis">
                      HP {f.kapitel.hp}
                      {f.kapitel.wunden ? ` · ${f.kapitel.wunden} ${f.kapitel.wunden === 1 ? 'Wunde' : 'Wunden'}` : ''}
                      {f.kapitel.erstarrung ? ` · Erstarrung ${f.kapitel.erstarrung}` : ''}
                    </span>
                  ) : (
                    <span className="hinweis">ausgeruht</span>
                  )}
                </li>
              ))}
          </ul>
          <div className="knopf-reihe">
            <button
              onClick={() => ausfuehren({ typ: 'lager_aufschlagen' })}
              disabled={
                !Object.values(stand.figuren).some((f) => f.kapitel) && !Object.values(stand.einheiten).some((e) => e.seite === 'spieler' && e.hp < e.maxHp)
              }
            >
              Lager aufschlagen
            </button>
          </div>
        </section>
      )}
      {bereich === 'begegnung' && (
        <section className="panel">
          <h2>Begegnung</h2>
          <label>
            Begegnung
            <select id="sl-begegnung" value={begegnung} onChange={(e) => setBegegnung(e.target.value)}>
              {[...content.begegnungen.values()].map((x) => (
                <option key={x.id} value={x.id}>
                  {x.ort} – {x.name}
                </option>
              ))}
            </select>
          </label>
          {zonen.length > 1 && (
            <label>
              Startzone der Erben
              <select id="sl-startzone" value={zone} onChange={(e) => setStartzone(e.target.value)}>
                {zonen.map((z) => (
                  <option key={z} value={z}>
                    {content.karten.get(b!.karte)!.zonen.find((x) => x.id === z)?.name ?? z}
                  </option>
                ))}
              </select>
            </label>
          )}
          {b && (
            <details>
              <summary>Sonderregeln ({b.regeln.length})</summary>
              <ul className="regeln">
                {b.regeln.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
                <li>
                  <strong>Sieg:</strong> {b.siegbedingung}
                </li>
              </ul>
            </details>
          )}
          <fieldset className="teilnehmer">
            <legend>
              Es kämpfen mit ({teilnehmer.length}/{zonenFelder} Startfelder)
            </legend>
            {[...c.figuren.values()].map((f) => (
              <label key={f.id} className="check">
                <input
                  type="checkbox"
                  checked={teilnehmer.includes(f.id)}
                  disabled={(stand.figuren[f.id]?.kapitel?.wunden ?? 0) >= WUNDEN_GRENZE}
                  onChange={(e) => setTeilnehmer(e.target.checked ? [...teilnehmer, f.id] : teilnehmer.filter((x) => x !== f.id))}
                />
                {f.name.split(' ')[0]}
                {stand.figuren[f.id] ? ' (Spielerfigur)' : f.begleiter ? ' (Begleiter)' : ''}
                {(stand.figuren[f.id]?.kapitel?.wunden ?? 0) >= WUNDEN_GRENZE && (
                  <span className="warn"> – {WUNDEN_GRENZE} Wunden, bis zum Lager nicht einsetzbar</span>
                )}
              </label>
            ))}
          </fieldset>
          <div className="knopf-reihe">
            <label className="check" title="Die Spieler stellen ihre Einheiten in der Startzone um; du beginnst dann den Kampf">
              <input type="checkbox" checked={mitAufstellung} onChange={(e) => setMitAufstellung(e.target.checked)} /> Aufstellung vor dem Kampf
            </label>
            {stand.erkundung && <p className="hinweis">Während der Erkundung beginnt der Kampf auf der Karte: Reiter „Erkundung“, „Kampf hier beginnen“.</p>}
            <button
              className="primaer"
              disabled={!!stand.erkundung}
              onClick={() => ausfuehren({ typ: 'begegnung_starten', begegnung, startzone: zone, teilnehmer, aufstellung: mitAufstellung })}
            >
              {stand.begegnung ? 'Neu starten' : 'Starten'}
            </button>
            {stand.begegnung && (
              <button title="Abrupt beenden, ohne Sieg oder Niederlage" onClick={() => ausfuehren({ typ: 'begegnung_beenden' })}>
                {stand.ausgang ? 'Abschließen' : stand.erkundung ? 'Kampf abbrechen' : 'Abbrechen'}
              </button>
            )}
          </div>
        </section>
      )}

      {bereich === 'runde' && stand.begegnung && (
        <section className="panel">
          <h2>
            {stand.runde === 0 ? 'Hinterhalt' : `Runde ${stand.runde}`} · {stand.phase === 'spieler' ? 'Spielerphase' : 'Gegnerphase'}
          </h2>
          {stand.erkundung && <p className="hinweis">Kampf auf der Erkundungskarte: Nach dem Abschließen geht die Erkundung hier weiter.</p>}
          <AusgangSteuerung stand={stand} ausfuehren={ausfuehren} />
          <Sieg stand={stand} ausfuehren={ausfuehren} />
          <div className="knopf-reihe">
            <button className="primaer" onClick={() => ausfuehren({ typ: 'phase_beenden' })}>
              {stand.phase === 'spieler' ? 'Spielerphase beenden' : 'Gegnerphase beenden'}
            </button>
            <button onClick={rueckgaengig}>
              <Symbol name="zurueck" /> Letzten Schritt zurücknehmen
            </button>
          </div>
          <Verstaerkung stand={stand} ausfuehren={ausfuehren} />
        </section>
      )}

      {bereich === 'eingreifen' && !auswahl && (
        <section className="panel leer-hinweis">
          <p className="hinweis">Eine Einheit auf der Karte anklicken: HP, Erstarrung, Versetzen, Zug zurückgeben, Gegenstände.</p>
        </section>
      )}
      {bereich === 'eingreifen' && auswahl && (
        <section className="panel">
          <h2>Eingreifen: {auswahl.name}</h2>
          {auswahl.barriere && <BarriereWerkzeug e={auswahl} stand={stand} ausfuehren={ausfuehren} />}
          <Ankuendigen e={auswahl} stand={stand} ausfuehren={ausfuehren} />
          <GegenstandGeben id={auswahl.id} ausfuehren={ausfuehren} />
          <div className="raster-2">
            <label>
              HP
              <input
                id="sl-hp"
                type="number"
                min={0}
                max={auswahl.maxHp}
                defaultValue={auswahl.hp}
                key={`${auswahl.id}-${auswahl.hp}`}
                onBlur={(e) => ausfuehren({ typ: 'sl_einheit', id: auswahl.id, patch: { hp: Math.max(0, Math.min(auswahl.maxHp, Number(e.target.value))) } })}
              />
            </label>
            <label>
              Erstarrung
              <select
                id="sl-erstarrung"
                value={auswahl.erstarrung}
                onChange={(e) => ausfuehren({ typ: 'sl_einheit', id: auswahl.id, patch: { erstarrung: Number(e.target.value) } })}
              >
                {[0, 1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <fieldset className="zustaende-wahl">
            <legend>Zustände</legend>
            {(['festgesetzt', 'handlungsunfaehig', 'beschwert', 'markiert', 'gestaerkt'] as ZustandArt[]).map((art) => (
              <label key={art} className="check" title={art === 'gestaerkt' ? 'bis Ende dieser Phase' : 'bis Ende der nächsten eigenen Phase'}>
                <input
                  type="checkbox"
                  checked={hatZustand(auswahl, art)}
                  onChange={(ev) =>
                    ausfuehren({
                      typ: 'sl_einheit',
                      id: auswahl.id,
                      patch: {
                        zustaende: ev.target.checked
                          ? mitZustand(auswahl.zustaende, {
                              art,
                              quelle: 'SL',
                              bis: art === 'gestaerkt' ? diesesPhasenende(stand) : naechstesPhasenende(stand, auswahl.seite),
                            })
                          : (auswahl.zustaende ?? []).filter((z) => z.art !== art),
                      },
                    })
                  }
                />
                {ZUSTAND_NAME[art]}
              </label>
            ))}
          </fieldset>
          <div className="knopf-reihe">
            <button className={versetzen ? 'primaer' : ''} onClick={() => setVersetzen(!versetzen)}>
              {versetzen ? 'Feld anklicken …' : 'Versetzen'}
            </button>
            <button onClick={() => ausfuehren({ typ: 'sl_einheit', id: auswahl.id, patch: { hatBewegt: false, hatGehandelt: false } })}>Zug zurückgeben</button>
            {auswahl.amBoden ? (
              <button onClick={() => ausfuehren({ typ: 'sl_einheit', id: auswahl.id, patch: { amBoden: null, hp: Math.max(1, auswahl.hp) } })}>
                Aufstehen lassen
              </button>
            ) : (
              auswahl.seite === 'spieler' && (
                <button
                  onClick={() =>
                    ausfuehren({ typ: 'sl_einheit', id: auswahl.id, patch: { hp: 0, amBoden: { kind: 'countdown', remaining: 2, carried: false } } })
                  }
                >
                  Zu Boden
                </button>
              )
            )}
            <button
              onClick={() =>
                ausfuehren({ typ: 'sl_einheit', id: auswahl.id, patch: { aktiv: !auswahl.aktiv, status: auswahl.aktiv ? 'zurueckgezogen' : 'kampfbereit' } })
              }
            >
              {auswahl.aktiv ? 'Vom Feld nehmen' : 'Aufs Feld'}
            </button>
          </div>
        </section>
      )}
    </div>
  )
}

/** Kreise einer Barriere (E-124): Anzeige, Siegel lösen (die Wende), Kreis brechen (ein gesprochener Satz). */
function BarriereWerkzeug({ e, stand, ausfuehren }: { e: EinheitState; stand: Spielstand; ausfuehren: (b: Befehl) => Promise<void> | void }) {
  const b = e.barriere!
  const gesamt = content.gegner.get(e.quelle.kind === 'gegner' ? e.quelle.vorlage : '')?.barriere?.kreise ?? b.kreise
  const erben = Object.values(stand.einheiten).filter((u) => u.seite === 'spieler' && u.aktiv)
  const [wer, setWer] = useState('')
  return (
    <fieldset>
      <legend>Kreise (Barriere)</legend>
      <div className="barriere-anzeige" aria-label={`${b.kreise} von ${gesamt} Kreisen`}>
        {Array.from({ length: gesamt }, (_, i) => (
          <span key={i} className={`kreis ${i >= b.kreise ? 'gebrochen' : b.versiegelt ? 'versiegelt' : ''}`} />
        ))}
        <span className="hinweis klein">{b.versiegelt ? 'versiegelt – Treffer bewirken nichts' : `äußerer Kreis ${b.punkte}/${b.max}`}</span>
      </div>
      <div className="knopf-reihe">
        {b.versiegelt && <button onClick={() => ausfuehren({ typ: 'barriere_oeffnen', id: e.id })}>Siegel lösen (die Wende)</button>}
        <select value={wer} onChange={(x) => setWer(x.target.value)} aria-label="Wer spricht den Satz?">
          <option value="">ohne Grund</option>
          {erben.map((u) => (
            <option key={u.id} value={u.name}>
              {u.name} spricht den Satz
            </option>
          ))}
        </select>
        <button disabled={b.kreise <= 0} onClick={() => ausfuehren({ typ: 'kreis_brechen', id: e.id, ...(wer ? { grund: `${wer} spricht den Satz` } : {}) })}>
          Kreis brechen
        </button>
      </div>
    </fieldset>
  )
}

/** Gambit ankündigen (E-124): Die Felder leuchten für alle, bis die SL die Seite ausführt. */
function Ankuendigen({ e, stand, ausfuehren }: { e: EinheitState; stand: Spielstand; ausfuehren: (b: Befehl) => Promise<void> | void }) {
  const c = inhaltFuer(stand)
  const gambits = [...c.faehigkeiten.values()]
    .filter((f) => f.effekte.some((x) => x.typ === 'gambit'))
    .filter(
      (f) =>
        gambitAnkuendbar(c, stand, e, f.id).length > 0 && (e.quelle.kind === 'gegner' ? c.gegner.get(e.quelle.vorlage)?.faehigkeiten.includes(f.id) : false),
    )
  if (!gambits.length) return null
  return (
    <details>
      <summary>Gambit ankündigen</summary>
      {gambits.map((f) => (
        <div key={f.id}>
          <strong>{f.name}</strong>
          <div className="knopf-reihe">
            {gambitAnkuendbar(c, stand, e, f.id).map((o) => (
              <button key={o.id} onClick={() => ausfuehren({ typ: 'ankuendigen', id: e.id, faehigkeit: f.id, option: o.id })}>
                {o.text}
              </button>
            ))}
          </div>
        </div>
      ))}
    </details>
  )
}

/** Angekündigte Seiten (E-124): ausführen (in der Phase der Einheit) oder verwerfen. */
function Ankuendigungen({ stand, ausfuehren }: { stand: Spielstand; ausfuehren: (b: Befehl) => Promise<void> | void }) {
  return (
    <>
      <h2>Angekündigt</h2>
      <ul className="ankuendigungen">
        {(stand.ankuendigungen ?? []).map((a) => {
          const von = stand.einheiten[a.von]
          const dran = von && von.seite === stand.phase && !von.hatGehandelt
          return (
            <li key={a.id}>
              <span>
                {von?.name}: <strong>{content.faehigkeiten.get(a.faehigkeit)?.name ?? a.faehigkeit}</strong> · {a.felder.length} Felder
              </span>
              <button
                className="primaer"
                disabled={!dran}
                title={dran ? '' : 'In der Phase der Einheit, solange sie handeln kann'}
                onClick={() => ausfuehren({ typ: 'angekuendigtes_ausfuehren', ankuendigung: a.id })}
              >
                Ausführen
              </button>
              <button className="leise" onClick={() => ausfuehren({ typ: 'ankuendigung_verwerfen', ankuendigung: a.id })}>
                Verwerfen
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}

/** Gegnerphase (E-78): Vorschlag je Gegner, einzeln oder alle ausführen. Von Hand ziehen geht weiterhin. */
function Gegnerzug({ stand, ausfuehren }: { stand: Spielstand; ausfuehren: (b: Befehl) => Promise<void> | void }) {
  const [laeuft, setLaeuft] = useState(false)
  const c = inhaltFuer(stand)
  const offen = offeneGegner(stand)
  if (offen.length === 0) return <p className="hinweis">Alle Gegner haben gehandelt. Jetzt die Gegnerphase beenden.</p>
  const los = async (b: Befehl) => {
    setLaeuft(true)
    await ausfuehren(b)
    setLaeuft(false)
  }
  return (
    <div className="gegnerzug">
      <div className="zeile">
        <strong className="wachsen">Gegnerzug ({offen.length} offen)</strong>
        <button className="primaer" disabled={laeuft} onClick={() => los({ typ: 'gegner_zug' })}>
          Alle ausführen
        </button>
      </div>
      <ul className="liste klein">
        {offen.map((e) => {
          const v = gegnerVorschlag(c, stand, e.id)
          return (
            <li key={e.id} className="gegnerzug-zeile">
              <span>
                <strong>{e.name}</strong>
                {v && (v.feld[0] !== e.x || v.feld[1] !== e.y) ? ` → [${v.feld[0]}, ${v.feld[1]}]` : ''}
                <br />
                <span className="hinweis">{v?.text ?? '–'}</span>
              </span>
              <button disabled={laeuft || !v} onClick={() => los({ typ: 'gegner_zug', id: e.id })}>
                Ausführen
              </button>
            </li>
          )
        })}
      </ul>
      <p className="hinweis">Lieber selbst ziehen? Gegner auf der Karte anklicken und wie eine eigene Einheit bewegen.</p>
    </div>
  )
}

/**
 * Sieg, Niederlage, Abbruch (E-138). Steht der Ausgang fest, sehen alle die Einblendung über der Karte;
 * „Abschließen“ beendet die Begegnung damit, „Weiterkämpfen“ nimmt ihn zurück (dann nicht mehr von selbst).
 */
function AusgangSteuerung({ stand, ausfuehren }: { stand: Spielstand; ausfuehren: (b: Befehl) => void }) {
  const a = stand.ausgang
  if (a)
    return (
      <div className={`ausgang-steuerung ${a.art}`} role="status">
        <p>
          <strong>{a.art === 'sieg' ? 'Sieg' : 'Niederlage'}</strong>
          {a.auto ? ' – von selbst erkannt' : ''}
          {a.grund ? `: ${a.grund}` : ''}. Alle sehen die Einblendung; die Karte ist gesperrt.
        </p>
        <div className="knopf-reihe">
          <button className="primaer" onClick={() => ausfuehren({ typ: 'begegnung_beenden' })}>
            Abschließen
          </button>
          <button
            className="leise"
            title="Ausgang zurücknehmen; in dieser Begegnung dann nicht mehr von selbst"
            onClick={() => ausfuehren({ typ: 'begegnung_ausgang', art: null })}
          >
            Zurücknehmen, weiterkämpfen
          </button>
        </div>
      </div>
    )
  return (
    <div className="knopf-reihe">
      <button title="Sieg ausrufen: Einblendung für alle, dann abschließen" onClick={() => ausfuehren({ typ: 'begegnung_ausgang', art: 'sieg' })}>
        Gewonnen
      </button>
      <button title="Niederlage ausrufen: Einblendung für alle, dann abschließen" onClick={() => ausfuehren({ typ: 'begegnung_ausgang', art: 'niederlage' })}>
        Verloren
      </button>
      <button className="leise" title="Abrupt beenden, ohne Sieg oder Niederlage" onClick={() => ausfuehren({ typ: 'begegnung_beenden' })}>
        Begegnung abbrechen
      </button>
    </div>
  )
}

/** Sieg-Hinweis (E-80): Bedingung erfüllt, aber kein Ausgang (die SL hat ihn zurückgenommen, E-138). */
function Sieg({ stand, ausfuehren }: { stand: Spielstand; ausfuehren: (b: Befehl) => void }) {
  const s = siegStand(inhaltFuer(stand), stand)
  if (!s?.erfuellt || stand.ausgang) return null
  const b = stand.begegnung ? content.begegnungen.get(stand.begegnung) : undefined
  return (
    <div className="sieg" role="status">
      <strong>
        Sieg?{' '}
        {s.zeilen
          .filter((z) => z.erfuellt)
          .map((z) => z.text)
          .join(' · ')}{' '}
        – erfüllt.
      </strong>
      {b && <p className="hinweis">Siegbedingung: {b.siegbedingung}</p>}
      <button
        className="primaer"
        onClick={() =>
          ausfuehren({
            typ: 'begegnung_ausgang',
            art: 'sieg',
            grund: s.zeilen
              .filter((z) => z.erfuellt)
              .map((z) => z.text)
              .join(' · '),
          })
        }
      >
        Gewonnen
      </button>
    </div>
  )
}

function Verstaerkung({ stand, ausfuehren }: { stand: Spielstand; ausfuehren: (b: Befehl) => void }) {
  const wartend = Object.values(stand.einheiten).filter((e) => !e.aktiv && e.status === 'wartet_auf_einsatz')
  if (wartend.length === 0) return null
  return (
    <div>
      <p className="hinweis">Verstärkung: ohne Bedingung kommt sie von selbst zu Beginn der Gegnerphase ihrer Runde; mit Bedingung lässt du sie erscheinen.</p>
      <ul className="liste klein">
        {wartend.map((e) => (
          <li key={e.id} className="gegnerzug-zeile">
            <span>
              {e.name}{' '}
              <span className="hinweis">
                {e.einsatz ? `Runde ${e.einsatz.runde}${e.einsatz.bedingung ? ` · Bedingung: ${e.einsatz.bedingung}` : ' · automatisch'}` : ''}
              </span>
            </span>
            <button onClick={() => ausfuehren({ typ: 'sl_einheit', id: e.id, patch: { aktiv: true, status: 'kampfbereit' } })}>Jetzt</button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Erkundung (E-132): beginnen, Bereiche aufdecken, Bewegung anhalten, Marken, Kampf hier beginnen, beenden. */
function ErkundungSteuerung({
  stand,
  ausfuehren,
  teilnehmer,
  setTeilnehmer,
  platzieren,
  setPlatzieren,
}: {
  stand: Spielstand
  ausfuehren: (b: Befehl) => Promise<void> | void
  teilnehmer: string[]
  setTeilnehmer: (t: string[]) => void
  platzieren: ((x: number, y: number) => void) | null
  setPlatzieren: (f: ((x: number, y: number) => void) | null) => void
}) {
  const c = inhaltFuer(stand)
  const karten = [...content.karten.values()].filter((k) => k.art === 'erkundung')
  const [karteId, setKarteId] = useState(karten[0]?.id ?? '')
  const gewaehlteKarte = content.karten.get(karteId)
  const starts = gewaehlteKarte?.zonen.filter((z) => z.art === 'start') ?? []
  const [startzone, setStartzone] = useState('')
  const zone = starts.find((z) => z.id === startzone) ?? starts[0]
  const [vorlage, setVorlage] = useState([...content.gegner.keys()][0] ?? '')
  const [stufe, setStufe] = useState(5)
  const [markenName, setMarkenName] = useState('')
  const [kampf, setKampf] = useState<string>(SPONTAN)
  const [figurDazu, setFigurDazu] = useState('')
  const [beginnt, setBeginnt] = useState<'spieler' | 'gegner'>('spieler')
  // Platzieren beim Verlassen des Reiters beenden
  useEffect(() => () => setPlatzieren(null), [setPlatzieren])

  if (!stand.erkundung) {
    return (
      <section className="panel">
        <h2>Erkundung beginnen</h2>
        {karten.length === 0 ? (
          <p className="hinweis">Noch keine Erkundungskarte. In der Werkstatt bei einer Karte „Art: Erkundung“ wählen und Bereiche zeichnen.</p>
        ) : (
          <>
            <label>
              Karte
              <select id="sl-erkundung-karte" value={karteId} onChange={(e) => setKarteId(e.target.value)}>
                {karten.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                  </option>
                ))}
              </select>
            </label>
            {starts.length > 1 && (
              <label>
                Startzone
                <select value={zone?.id ?? ''} onChange={(e) => setStartzone(e.target.value)}>
                  {starts.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!zone && <p className="warn">Die Karte braucht eine Startzone.</p>}
            <fieldset className="teilnehmer">
              <legend>
                Dabei ({teilnehmer.length}/{zone?.felder.length ?? 0} Startfelder)
              </legend>
              {[...c.figuren.values()].map((f) => (
                <label key={f.id} className="check">
                  <input
                    type="checkbox"
                    checked={teilnehmer.includes(f.id)}
                    onChange={(e) => setTeilnehmer(e.target.checked ? [...teilnehmer, f.id] : teilnehmer.filter((x) => x !== f.id))}
                  />
                  {f.name.split(' ')[0]}
                  {stand.figuren[f.id] ? ' (Spielerfigur)' : f.begleiter ? ' (Begleiter)' : ''}
                </label>
              ))}
            </fieldset>
            <div className="knopf-reihe">
              <button
                className="primaer"
                disabled={!!stand.begegnung || !zone}
                onClick={() => ausfuehren({ typ: 'erkundung_starten', karte: karteId, ...(zone ? { startzone: zone.id } : {}), teilnehmer })}
              >
                Erkundung beginnen
              </button>
            </div>
            {stand.begegnung && <p className="hinweis">Erst die laufende Begegnung beenden.</p>}
          </>
        )}
      </section>
    )
  }

  const karte = content.karten.get(stand.erkundung.karte)
  const bereiche = karte?.zonen.filter((z) => z.art === 'bereich') ?? []
  const frei = erkundetFrei(stand)
  const begegnungenHier = [...content.begegnungen.values()].filter((b) => b.karte === stand.erkundung!.karte)
  const marken = Object.values(stand.einheiten).filter((e) => e.aktiv && (e.seite === 'gegner' || !e.spielerId))
  const fehlende = [...c.figuren.values()].filter((f) => !stand.einheiten[`figur:${f.id}`])
  const dazu = fehlende.find((f) => f.id === figurDazu) ?? fehlende[0]
  return (
    <>
      <section className="panel">
        <h2>Erkundung: {karte?.name ?? stand.erkundung.karte}</h2>
        {!frei && <p className="hinweis">Es wird gekämpft. Nach dem Kampf („Runde“ → Abschließen bzw. Abbrechen) geht die Erkundung hier weiter.</p>}
        <label className="check" title="Spieler können ihre Figuren nicht mehr ziehen; du schon">
          <input type="checkbox" checked={stand.erkundung.gesperrt} onChange={(e) => ausfuehren({ typ: 'erkundung_sperren', an: e.target.checked })} /> Bewegung
          anhalten
        </label>
        <h3>Bereiche</h3>
        {bereiche.length === 0 ? (
          <p className="hinweis">Die Karte hat keine verdeckten Bereiche – alles ist sichtbar.</p>
        ) : (
          <ul className="liste klein">
            {bereiche.map((z) => (
              <li key={z.id}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={stand.erkundung!.aufgedeckt.includes(z.id)}
                    onChange={(e) => ausfuehren({ typ: 'bereich_aufdecken', bereich: z.id, aufgedeckt: e.target.checked })}
                  />
                  {z.name} <span className="hinweis">({z.felder.length} Felder)</span>
                </label>
                {z.hinweis && <div className="hinweis">{z.hinweis}</div>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {frei && (
        <section className="panel">
          <h2>Marken und Figuren</h2>
          <p className="hinweis">Gegner spontan aus einer Vorlage setzen. Verdeckte Felder sehen die Spieler nicht – auch keine Marken darauf.</p>
          <div className="raster-2">
            <label>
              Vorlage
              <select value={vorlage} onChange={(e) => setVorlage(e.target.value)}>
                {[...content.gegner.values()].map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Stufe
              <input type="number" min={1} max={50} value={stufe} onChange={(e) => setStufe(Number(e.target.value) || 1)} />
            </label>
          </div>
          <label>
            Name (optional)
            <input value={markenName} maxLength={40} onChange={(e) => setMarkenName(e.target.value)} />
          </label>
          <div className="knopf-reihe">
            <button
              className={platzieren ? 'aktiv' : ''}
              aria-pressed={!!platzieren}
              onClick={() =>
                setPlatzieren(
                  platzieren
                    ? null
                    : (x: number, y: number) =>
                        void ausfuehren({ typ: 'marke_setzen', vorlage, stufe, x, y, ...(markenName.trim() ? { name: markenName.trim() } : {}) }),
                )
              }
            >
              {platzieren ? 'Feld auf der Karte anklicken … (abbrechen)' : 'Marke setzen'}
            </button>
          </div>
          {dazu && (
            <div className="zeile">
              <label className="wachsen">
                Figur dazunehmen (Begleiter, Nachzügler)
                <select value={dazu.id} onChange={(e) => setFigurDazu(e.target.value)}>
                  {fehlende.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                disabled={!!platzieren}
                onClick={() =>
                  setPlatzieren((x: number, y: number) => {
                    void ausfuehren({ typ: 'marke_setzen', figur: dazu.id, x, y })
                    setPlatzieren(null)
                  })
                }
              >
                Aufs Feld …
              </button>
            </div>
          )}
          {marken.length > 0 && (
            <ul className="liste klein">
              {marken.map((e) => (
                <li key={e.id} className="zeile">
                  <span className="wachsen">
                    {e.name}{' '}
                    <span className="hinweis">
                      [{e.x}, {e.y}]
                    </span>
                  </span>
                  <button className="leise" onClick={() => ausfuehren({ typ: 'marke_entfernen', id: e.id })}>
                    Entfernen
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {frei && (
        <section className="panel">
          <h2>Kampf hier beginnen</h2>
          <p className="hinweis">Alle bleiben, wo sie stehen. Eine vorbereitete Begegnung dieser Karte bringt ihre Gegner mit; die Marken kämpfen immer mit.</p>
          <label>
            Gegner
            <select value={kampf} onChange={(e) => setKampf(e.target.value)}>
              <option value={SPONTAN}>Nur die Marken auf der Karte</option>
              {begegnungenHier.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="teilnehmer">
            <legend>Wer beginnt?</legend>
            <label className="check">
              <input type="radio" name="beginnt" checked={beginnt === 'spieler'} onChange={() => setBeginnt('spieler')} /> Die Spieler (Spielerphase)
            </label>
            <label className="check">
              <input type="radio" name="beginnt" checked={beginnt === 'gegner'} onChange={() => setBeginnt('gegner')} /> Hinterhalt: die Gegner
            </label>
          </fieldset>
          <div className="knopf-reihe">
            <button className="primaer" onClick={() => ausfuehren({ typ: 'kampf_hier', ...(kampf !== SPONTAN ? { begegnung: kampf } : {}), beginnt })}>
              Kampf beginnen
            </button>
          </div>
        </section>
      )}
      {frei && (
        <section className="panel">
          <div className="knopf-reihe">
            <button onClick={() => ausfuehren({ typ: 'erkundung_beenden' })}>Erkundung beenden</button>
          </div>
          <p className="hinweis">HP und Wunden der Spielerfiguren bleiben im Kapitel bis zum Lager.</p>
        </section>
      )}
    </>
  )
}

function LinkKasten({ url }: { url: string }) {
  const [kopiert, setKopiert] = useState(false)
  return (
    <div className="link-kasten">
      <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Einladungslink" />
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url)
            setKopiert(true)
            setTimeout(() => setKopiert(false), 1500)
          } catch {
            /* Feld ist markierbar */
          }
        }}
      >
        {kopiert ? 'Kopiert' : 'Kopieren'}
      </button>
    </div>
  )
}

/** SL: einer Einheit in der Begegnung einen Gegenstand geben (z. B. den Erben im One-Shot). */
function GegenstandGeben({ id, ausfuehren }: { id: string; ausfuehren: (b: Befehl) => void }) {
  const [g, setG] = useState('heiltrank')
  return (
    <form
      className="zeile"
      onSubmit={(e) => {
        e.preventDefault()
        ausfuehren({ typ: 'einheit_gegenstand', id, gegenstand: g })
      }}
    >
      <select value={g} onChange={(e) => setG(e.target.value)} aria-label="Gegenstand geben">
        {[...content.gegenstaende.values()].map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <button type="submit">Geben</button>
    </form>
  )
}

/** Szenen zeigen (E-102): Szene wählen, an alle oder einzelne Spieler, ggf. mit Musik. */
function SzenenSteuerung({
  stand,
  anwesenheit,
  ausfuehren,
  musikBefehl,
}: {
  stand: Spielstand
  anwesenheit: Anwesenheit
  ausfuehren: (b: Befehl) => Promise<void>
  musikBefehl?: (a: MusikAktion) => Promise<string | null>
}) {
  const ids = [...content.szenen.keys()]
  const [szene, setSzene] = useState(stand.szene?.id ?? ids[0] ?? '')
  const [an, setAn] = useState<string[]>([])
  const s = content.szenen.get(szene)
  if (ids.length === 0)
    return (
      <section className="panel leer-hinweis">
        <p className="hinweis">Noch keine Szenen. In der Werkstatt unter „Szenen“ anlegen.</p>
      </section>
    )
  return (
    <section className="panel">
      <h2>Szene zeigen</h2>
      {stand.szene && (
        <div className="sieg">
          <p>
            Gezeigt: <strong>{content.szenen.get(stand.szene.id)?.titel ?? stand.szene.id}</strong>
            {stand.szene.an ? ` (nur ${stand.szene.an.map((x) => anwesenheit.spieler.find((p) => p.id === x)?.name ?? x).join(', ')})` : ' (alle)'}
          </p>
          <div className="knopf-reihe">
            <button onClick={() => ausfuehren({ typ: 'szene_beenden' })}>Szene beenden</button>
          </div>
        </div>
      )}
      <label>
        Szene
        <select value={szene} onChange={(e) => setSzene(e.target.value)}>
          {ids.map((x) => (
            <option key={x} value={x}>
              {content.szenen.get(x)?.titel ?? x}
            </option>
          ))}
        </select>
      </label>
      {s?.notiz && <p className="hinweis">Notiz: {s.notiz}</p>}
      <fieldset className="zustaende-wahl">
        <legend>An wen? (keiner angekreuzt = alle)</legend>
        {anwesenheit.spieler
          .filter((p) => !p.widerrufen)
          .map((p) => (
            <label key={p.id} className="check">
              <input type="checkbox" checked={an.includes(p.id)} onChange={(e) => setAn(e.target.checked ? [...an, p.id] : an.filter((x) => x !== p.id))} />
              {p.name}
            </label>
          ))}
      </fieldset>
      <div className="knopf-reihe">
        <button
          className="primaer"
          onClick={async () => {
            await ausfuehren({ typ: 'szene_zeigen', szene, ...(an.length ? { an } : {}) })
            if (s?.musik && musikBefehl) await musikBefehl({ art: 'spielen', titel: s.musik })
          }}
        >
          Zeigen{s?.musik ? ' (mit Musik)' : ''}
        </button>
      </div>
    </section>
  )
}
