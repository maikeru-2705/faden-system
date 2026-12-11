/**
 * Ansicht „Figuren“. Spieler: eigene Figuren, der eigene Erbe (E-115), Erschaffung, Bogen.
 * SL: alles an einem Ort nach Kategorien (E-136) – Spielerfiguren, Erben, Begleiter, NSCs und Gegnervorlagen.
 */
import { useEffect, useState } from 'react'
import { checkCreation, type Command, type CharacterState, type GameState } from '@faden/game'
import type { Me } from '../api.ts'
import { content, contentFor } from '../inhalt.ts'
import { Sheet } from './Bogen.tsx'
import { Creation, Overview } from './Erschaffung.tsx'
import { HeirSheet } from './ErbeBogen.tsx'
import { CharactersEditor } from '../werkstatt/FigurenEditor.tsx'

const STATUS: Record<CharacterState['status'], string> = { eingereicht: 'wartet auf Freigabe', zurueck: 'zur Überarbeitung', freigegeben: 'spielt mit' }

export function Characters(props: {
  stand: GameState
  ich: Me
  befehl: (b: Command) => Promise<string | null>
  bilder: Record<string, number>
  spielerNamen: Record<string, string>
  inhaltVersion: number
}) {
  if (props.ich.rolle === 'sl') return <CharactersEditor {...props} />
  return <PlayerCharacters {...props} />
}

/** Spielerfigur im Detail: Prüfen/Freigeben, Überarbeiten oder Bogen (für Spieler und SL). */
export function PlayerCharacterView({
  f,
  stand: gameState,
  ich: me,
  befehl: command,
  bilder: images,
}: {
  f: CharacterState
  stand: GameState
  ich: Me
  befehl: (b: Command) => Promise<string | null>
  bilder: Record<string, number>
}) {
  const [edit, setEdit] = useState(false)
  const isGm = me.rolle === 'sl'
  const c = contentFor(gameState)
  if (f.status !== 'freigegeben' && (edit || (f.status === 'zurueck' && f.besitzer === me.id)))
    return <Creation key={f.id} entwurf={f} befehl={command} fertig={() => setEdit(false)} />
  if (f.status !== 'freigegeben') return <Check f={f} istSl={isGm} istBesitzer={f.besitzer === me.id} befehl={command} bearbeiten={() => setEdit(true)} />
  return (
    <Sheet
      key={f.id}
      c={c}
      stand={gameState}
      f={f}
      istSl={isGm}
      istBesitzer={f.besitzer === me.id}
      befehl={command}
      bild={images[`figur_${f.id}`]}
      bilder={images}
    />
  )
}

function PlayerCharacters({
  stand: gameState,
  ich: me,
  befehl: command,
  bilder: images,
  spielerNamen: playerNames,
}: {
  stand: GameState
  ich: Me
  befehl: (b: Command) => Promise<string | null>
  bilder: Record<string, number>
  spielerNamen: Record<string, string>
}) {
  const isGm = false
  const all = Object.values(gameState.figuren)
  const visible = isGm ? all : [...all.filter((f) => f.besitzer === me.id), ...all.filter((f) => f.besitzer !== me.id && f.status === 'freigegeben')]
  // Erben (E-115): Spieler sehen den, den sie spielen; die SL pflegt sie im FigurenEditor (E-136, Abschnitt „Im Spiel“)
  const heirs = isGm ? [] : [...content.figuren.values()].filter((x) => !gameState.figuren[x.id] && gameState.zuteilung[x.id] === me.id)
  const isHeir = (id: string | null) => !!id && heirs.some((x) => x.id === id)
  const [selection, setSelection] = useState<string | null>(visible[0]?.id ?? heirs[0]?.id ?? null)
  const [isNew, setIsNew] = useState(false)
  const [, setEdit] = useState(false)
  /** IDs vor dem Einreichen einer neuen Figur – die neue wird gewählt, sobald sie vom Server kommt. */
  const [waitForNew, setWaitForNew] = useState<Set<string> | null>(null)
  useEffect(() => {
    if (!waitForNew) return
    const newOnes = Object.values(gameState.figuren).find((x) => !waitForNew.has(x.id) && (isGm || x.besitzer === me.id))
    if (newOnes) {
      setSelection(newOnes.id)
      setWaitForNew(null)
    }
  }, [gameState.figuren, waitForNew, isGm, me.id])
  // Ohne (gültige) Auswahl: die erste eigene bzw. sichtbare Figur zeigen
  const selected = selection && (gameState.figuren[selection] || isHeir(selection)) ? selection : (visible[0]?.id ?? heirs[0]?.id ?? null)
  const f = selected ? gameState.figuren[selected] : undefined
  const c = contentFor(gameState)

  let contentData
  if (isNew) {
    contentData = (
      <Creation
        befehl={command}
        fertig={(id, submitted) => {
          setIsNew(false)
          if (id) setSelection(id)
          else if (submitted) setWaitForNew(new Set(Object.keys(gameState.figuren)))
        }}
      />
    )
  } else if (selected && isHeir(selected)) {
    const sp = gameState.zuteilung[selected]
    contentData = (
      <HeirSheet
        key={selected}
        c={c}
        stand={gameState}
        id={selected}
        istSl={isGm}
        spielt={!!sp && sp === me.id}
        spielerName={sp ? (playerNames[sp] ?? 'ein Spieler') : null}
        befehl={command}
        {...(images[`figur_${selected}`] ? { bild: images[`figur_${selected}`] } : {})}
      />
    )
  } else if (!f) {
    contentData = (
      <section className="panel figuren-leer">
        <h1>Figuren</h1>
        <p>
          {isGm
            ? 'Noch keine Spielerfiguren. Die Spieler erschaffen ihre Figuren hier und reichen sie ein; du gibst sie frei.'
            : 'Du hast noch keine Figur. Leg los mit „Neue Figur“.'}
        </p>
        {!isGm && (
          <button className="primaer" onClick={() => setIsNew(true)}>
            Neue Figur erschaffen
          </button>
        )}
      </section>
    )
  } else {
    contentData = <PlayerCharacterView key={f.id} f={f} stand={gameState} ich={me} befehl={command} bilder={images} />
  }

  return (
    <main className="figuren-ansicht">
      <nav className="seite figuren-liste" aria-label="Figuren">
        <section className="panel">
          <h2>{isGm ? 'Alle Spielerfiguren' : 'Figuren'}</h2>
          <ul className="liste">
            {visible.map((x) => (
              <li key={x.id}>
                <button
                  className={`figur-knopf ${x.id === selected && !isNew ? 'gewaehlt' : ''}`}
                  onClick={() => {
                    setSelection(x.id)
                    setIsNew(false)
                    setEdit(false)
                  }}
                >
                  <strong>{x.erschaffung.name}</strong>
                  <span className={`status-marke ${x.status}`}>{STATUS[x.status]}</span>
                  <span className="hinweis">
                    {[
                      x.status === 'freigegeben' ? `${content.klassen.get(x.klasse)?.name} · Stufe ${x.stufe}` : null,
                      isGm || x.besitzer !== me.id ? x.besitzerName : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button onClick={() => setIsNew(true)}>Neue Figur …</button>
        </section>
        {heirs.length > 0 && (
          <section className="panel">
            <h2>Erben</h2>
            <ul className="liste">
              {heirs.map((x) => {
                const sp = gameState.zuteilung[x.id]
                return (
                  <li key={x.id}>
                    <button
                      className={`figur-knopf ${x.id === selected && !isNew ? 'gewaehlt' : ''}`}
                      onClick={() => {
                        setSelection(x.id)
                        setIsNew(false)
                        setEdit(false)
                      }}
                    >
                      <strong>{x.name}</strong>
                      <span className="hinweis">
                        {[x.titel, `Stufe ${x.stufe}`, isGm ? (sp ? (playerNames[sp] ?? 'ein Spieler') : 'Spielleitung') : null].filter(Boolean).join(' · ')}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </nav>
      <div className="figuren-inhalt">{contentData}</div>
    </main>
  )
}

function Check({
  f,
  istSl: isGm,
  istBesitzer: isOwner,
  befehl: command,
  bearbeiten: edit,
}: {
  f: CharacterState
  istSl: boolean
  istBesitzer: boolean
  befehl: (b: Command) => Promise<string | null>
  bearbeiten: () => void
}) {
  const [comment, setComment] = useState('')
  const [personal, setPersonal] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const problemList = checkCreation(content, f.erschaffung)
  const freeText = f.erschaffung.persoenlich === null
  const personalList = [...content.faehigkeiten.values()].filter((x) => x.quelle === 'persoenlich' && !x.stufe)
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
      <Overview e={f.erschaffung} />
      {problemList.length > 0 && (
        <ul className="regeln warn">
          {problemList.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {message && <p className="warn">{message}</p>}
      {isGm && f.status === 'eingereicht' && (
        <div className="aktionen">
          {freeText && (
            <label>
              Eigene Fähigkeit als Regel (optional)
              <select value={personal} onChange={(e) => setPersonal(e.target.value)}>
                <option value="">ohne Regelwirkung lassen („Eigene Fähigkeit“)</option>
                {personalList.map((x) => (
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
              disabled={problemList.length > 0}
              onClick={async () => setMessage(await command({ typ: 'figur_freigeben', figur: f.id, ...(personal ? { persoenlich: personal } : {}) }))}
            >
              Freigeben
            </button>
          </div>
          <form
            className="zeile"
            onSubmit={async (e) => {
              e.preventDefault()
              setMessage(await command({ typ: 'figur_zurueckgeben', figur: f.id, kommentar: comment }))
              setComment('')
            }}
          >
            <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Was soll sich ändern?" aria-label="Anmerkung" />
            <button type="submit" disabled={!comment.trim()}>
              Zurückgeben
            </button>
          </form>
        </div>
      )}
      {(isOwner || isGm) && (
        <div className="knopf-reihe">
          <button onClick={edit}>Bearbeiten</button>
          <button className="leise" onClick={async () => setMessage(await command({ typ: 'figur_loeschen', figur: f.id }))}>
            Entwurf löschen
          </button>
        </div>
      )}
    </section>
  )
}
