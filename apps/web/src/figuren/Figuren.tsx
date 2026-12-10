/**
 * Ansicht „Figuren“. Spieler: eigene Figuren, der eigene Erbe (E-115), Erschaffung, Bogen.
 * SL: alles an einem Ort nach Kategorien (E-136) – Spielerfiguren, Erben, Begleiter, NSCs und Gegnervorlagen.
 */
import { useEffect, useState } from 'react'
import { pruefeErschaffung, type Befehl, type FigurState, type Spielstand } from '@faden/game'
import type { Ich } from '../api.ts'
import { content, inhaltFuer } from '../inhalt.ts'
import { Bogen } from './Bogen.tsx'
import { Erschaffung, Uebersicht } from './Erschaffung.tsx'
import { ErbeBogen } from './ErbeBogen.tsx'
import { FigurenEditor } from '../werkstatt/FigurenEditor.tsx'

const STATUS: Record<FigurState['status'], string> = { eingereicht: 'wartet auf Freigabe', zurueck: 'zur Überarbeitung', freigegeben: 'spielt mit' }

export function Figuren(props: {
  stand: Spielstand
  ich: Ich
  befehl: (b: Befehl) => Promise<string | null>
  bilder: Record<string, number>
  spielerNamen: Record<string, string>
  inhaltVersion: number
}) {
  if (props.ich.rolle === 'sl') return <FigurenEditor {...props} />
  return <SpielerFiguren {...props} />
}

/** Spielerfigur im Detail: Prüfen/Freigeben, Überarbeiten oder Bogen (für Spieler und SL). */
export function SpielerfigurAnsicht({
  f,
  stand,
  ich,
  befehl,
  bilder,
}: {
  f: FigurState
  stand: Spielstand
  ich: Ich
  befehl: (b: Befehl) => Promise<string | null>
  bilder: Record<string, number>
}) {
  const [bearbeiten, setBearbeiten] = useState(false)
  const istSl = ich.rolle === 'sl'
  const c = inhaltFuer(stand)
  if (f.status !== 'freigegeben' && (bearbeiten || (f.status === 'zurueck' && f.besitzer === ich.id)))
    return <Erschaffung key={f.id} entwurf={f} befehl={befehl} fertig={() => setBearbeiten(false)} />
  if (f.status !== 'freigegeben')
    return <Pruefen f={f} istSl={istSl} istBesitzer={f.besitzer === ich.id} befehl={befehl} bearbeiten={() => setBearbeiten(true)} />
  return (
    <Bogen
      key={f.id}
      c={c}
      stand={stand}
      f={f}
      istSl={istSl}
      istBesitzer={f.besitzer === ich.id}
      befehl={befehl}
      bild={bilder[`figur_${f.id}`]}
      bilder={bilder}
    />
  )
}

function SpielerFiguren({
  stand,
  ich,
  befehl,
  bilder,
  spielerNamen,
}: {
  stand: Spielstand
  ich: Ich
  befehl: (b: Befehl) => Promise<string | null>
  bilder: Record<string, number>
  spielerNamen: Record<string, string>
}) {
  const istSl = false
  const alle = Object.values(stand.figuren)
  const sichtbar = istSl ? alle : [...alle.filter((f) => f.besitzer === ich.id), ...alle.filter((f) => f.besitzer !== ich.id && f.status === 'freigegeben')]
  // Erben (E-115): Spieler sehen den, den sie spielen; die SL pflegt sie im FigurenEditor (E-136, Abschnitt „Im Spiel“)
  const erben = istSl ? [] : [...content.figuren.values()].filter((x) => !stand.figuren[x.id] && stand.zuteilung[x.id] === ich.id)
  const istErbe = (id: string | null) => !!id && erben.some((x) => x.id === id)
  const [auswahl, setAuswahl] = useState<string | null>(sichtbar[0]?.id ?? erben[0]?.id ?? null)
  const [neu, setNeu] = useState(false)
  const [, setBearbeiten] = useState(false)
  /** IDs vor dem Einreichen einer neuen Figur – die neue wird gewählt, sobald sie vom Server kommt. */
  const [warteAufNeue, setWarteAufNeue] = useState<Set<string> | null>(null)
  useEffect(() => {
    if (!warteAufNeue) return
    const neue = Object.values(stand.figuren).find((x) => !warteAufNeue.has(x.id) && (istSl || x.besitzer === ich.id))
    if (neue) {
      setAuswahl(neue.id)
      setWarteAufNeue(null)
    }
  }, [stand.figuren, warteAufNeue, istSl, ich.id])
  // Ohne (gültige) Auswahl: die erste eigene bzw. sichtbare Figur zeigen
  const gewaehlt = auswahl && (stand.figuren[auswahl] || istErbe(auswahl)) ? auswahl : (sichtbar[0]?.id ?? erben[0]?.id ?? null)
  const f = gewaehlt ? stand.figuren[gewaehlt] : undefined
  const c = inhaltFuer(stand)

  let inhalt
  if (neu) {
    inhalt = (
      <Erschaffung
        befehl={befehl}
        fertig={(id, eingereicht) => {
          setNeu(false)
          if (id) setAuswahl(id)
          else if (eingereicht) setWarteAufNeue(new Set(Object.keys(stand.figuren)))
        }}
      />
    )
  } else if (gewaehlt && istErbe(gewaehlt)) {
    const sp = stand.zuteilung[gewaehlt]
    inhalt = (
      <ErbeBogen
        key={gewaehlt}
        c={c}
        stand={stand}
        id={gewaehlt}
        istSl={istSl}
        spielt={!!sp && sp === ich.id}
        spielerName={sp ? (spielerNamen[sp] ?? 'ein Spieler') : null}
        befehl={befehl}
        {...(bilder[`figur_${gewaehlt}`] ? { bild: bilder[`figur_${gewaehlt}`] } : {})}
      />
    )
  } else if (!f) {
    inhalt = (
      <section className="panel figuren-leer">
        <h1>Figuren</h1>
        <p>
          {istSl
            ? 'Noch keine Spielerfiguren. Die Spieler erschaffen ihre Figuren hier und reichen sie ein; du gibst sie frei.'
            : 'Du hast noch keine Figur. Leg los mit „Neue Figur“.'}
        </p>
        {!istSl && (
          <button className="primaer" onClick={() => setNeu(true)}>
            Neue Figur erschaffen
          </button>
        )}
      </section>
    )
  } else {
    inhalt = <SpielerfigurAnsicht key={f.id} f={f} stand={stand} ich={ich} befehl={befehl} bilder={bilder} />
  }

  return (
    <main className="figuren-ansicht">
      <nav className="seite figuren-liste" aria-label="Figuren">
        <section className="panel">
          <h2>{istSl ? 'Alle Spielerfiguren' : 'Figuren'}</h2>
          <ul className="liste">
            {sichtbar.map((x) => (
              <li key={x.id}>
                <button
                  className={`figur-knopf ${x.id === gewaehlt && !neu ? 'gewaehlt' : ''}`}
                  onClick={() => {
                    setAuswahl(x.id)
                    setNeu(false)
                    setBearbeiten(false)
                  }}
                >
                  <strong>{x.erschaffung.name}</strong>
                  <span className={`status-marke ${x.status}`}>{STATUS[x.status]}</span>
                  <span className="hinweis">
                    {[
                      x.status === 'freigegeben' ? `${content.klassen.get(x.klasse)?.name} · Stufe ${x.stufe}` : null,
                      istSl || x.besitzer !== ich.id ? x.besitzerName : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button onClick={() => setNeu(true)}>Neue Figur …</button>
        </section>
        {erben.length > 0 && (
          <section className="panel">
            <h2>Erben</h2>
            <ul className="liste">
              {erben.map((x) => {
                const sp = stand.zuteilung[x.id]
                return (
                  <li key={x.id}>
                    <button
                      className={`figur-knopf ${x.id === gewaehlt && !neu ? 'gewaehlt' : ''}`}
                      onClick={() => {
                        setAuswahl(x.id)
                        setNeu(false)
                        setBearbeiten(false)
                      }}
                    >
                      <strong>{x.name}</strong>
                      <span className="hinweis">
                        {[x.titel, `Stufe ${x.stufe}`, istSl ? (sp ? (spielerNamen[sp] ?? 'ein Spieler') : 'Spielleitung') : null].filter(Boolean).join(' · ')}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </nav>
      <div className="figuren-inhalt">{inhalt}</div>
    </main>
  )
}

function Pruefen({
  f,
  istSl,
  istBesitzer,
  befehl,
  bearbeiten,
}: {
  f: FigurState
  istSl: boolean
  istBesitzer: boolean
  befehl: (b: Befehl) => Promise<string | null>
  bearbeiten: () => void
}) {
  const [kommentar, setKommentar] = useState('')
  const [persoenlich, setPersoenlich] = useState('')
  const [meldung, setMeldung] = useState<string | null>(null)
  const probleme = pruefeErschaffung(content, f.erschaffung)
  const freitext = f.erschaffung.persoenlich === null
  const persoenlicheListe = [...content.faehigkeiten.values()].filter((x) => x.quelle === 'persoenlich' && !x.stufe)
  return (
    <section className="panel pruefen">
      <h1>{f.erschaffung.name}</h1>
      <p className="hinweis">
        Von {f.besitzerName} · {f.status === 'eingereicht' ? 'wartet auf Freigabe' : 'zur Überarbeitung zurückgegeben'}
      </p>
      {f.kommentar && (
        <p className="kommentar">
          <strong>Anmerkung der SL:</strong> {f.kommentar}
        </p>
      )}
      <Uebersicht e={f.erschaffung} />
      {probleme.length > 0 && (
        <ul className="regeln warn">
          {probleme.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {meldung && <p className="warn">{meldung}</p>}
      {istSl && f.status === 'eingereicht' && (
        <div className="aktionen">
          {freitext && (
            <label>
              Eigene Fähigkeit als Regel (optional)
              <select value={persoenlich} onChange={(e) => setPersoenlich(e.target.value)}>
                <option value="">ohne Regelwirkung lassen („Eigene Fähigkeit“)</option>
                {persoenlicheListe.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} – {x.beschreibung}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="knopf-reihe">
            <button
              className="primaer"
              disabled={probleme.length > 0}
              onClick={async () => setMeldung(await befehl({ typ: 'figur_freigeben', figur: f.id, ...(persoenlich ? { persoenlich } : {}) }))}
            >
              Freigeben
            </button>
          </div>
          <form
            className="zeile"
            onSubmit={async (e) => {
              e.preventDefault()
              setMeldung(await befehl({ typ: 'figur_zurueckgeben', figur: f.id, kommentar }))
              setKommentar('')
            }}
          >
            <input value={kommentar} onChange={(e) => setKommentar(e.target.value)} placeholder="Was soll sich ändern?" aria-label="Anmerkung" />
            <button type="submit" disabled={!kommentar.trim()}>
              Zurückgeben
            </button>
          </form>
        </div>
      )}
      {(istBesitzer || istSl) && (
        <div className="knopf-reihe">
          <button onClick={bearbeiten}>Bearbeiten</button>
          <button className="leise" onClick={async () => setMeldung(await befehl({ typ: 'figur_loeschen', figur: f.id }))}>
            Entwurf löschen
          </button>
        </div>
      )}
    </section>
  )
}
