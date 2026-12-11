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
import { characterImageKey } from '@faden/shared'

const STATUS: Record<CharacterState['status'], string> = { submitted: 'wartet auf Freigabe', returned: 'zur Überarbeitung', released: 'spielt mit' }

export function Characters(props: {
  state: GameState
  me: Me
  command: (b: Command) => Promise<string | null>
  images: Record<string, number>
  playerNames: Record<string, string>
  contentVersion: number
}) {
  if (props.me.role === 'gm') return <CharactersEditor {...props} />
  return <PlayerCharacters {...props} />
}

/** Spielerfigur im Detail: Prüfen/Freigeben, Überarbeiten oder Bogen (für Spieler und SL). */
export function PlayerCharacterView({
  f,
  state: gameState,
  me: me,
  command: command,
  images: images,
}: {
  f: CharacterState
  state: GameState
  me: Me
  command: (b: Command) => Promise<string | null>
  images: Record<string, number>
}) {
  const [edit, setEdit] = useState(false)
  const isGm = me.role === 'gm'
  const c = contentFor(gameState)
  if (f.status !== 'released' && (edit || (f.status === 'returned' && f.owner === me.id)))
    return <Creation key={f.id} draft={f} command={command} done={() => setEdit(false)} />
  if (f.status !== 'released') return <Check f={f} isGm={isGm} isOwner={f.owner === me.id} command={command} edit={() => setEdit(true)} />
  return (
    <Sheet
      key={f.id}
      c={c}
      state={gameState}
      f={f}
      isGm={isGm}
      isOwner={f.owner === me.id}
      command={command}
      image={images[characterImageKey(f.id)]}
      images={images}
    />
  )
}

function PlayerCharacters({
  state: gameState,
  me: me,
  command: command,
  images: images,
  playerNames: playerNames,
}: {
  state: GameState
  me: Me
  command: (b: Command) => Promise<string | null>
  images: Record<string, number>
  playerNames: Record<string, string>
}) {
  const isGm = false
  const all = Object.values(gameState.characters)
  const visible = isGm ? all : [...all.filter((f) => f.owner === me.id), ...all.filter((f) => f.owner !== me.id && f.status === 'released')]
  // Erben (E-115): Spieler sehen den, den sie spielen; die SL pflegt sie im FigurenEditor (E-136, Abschnitt „Im Spiel“)
  const heirs = isGm ? [] : [...content.characters.values()].filter((x) => !gameState.characters[x.id] && gameState.assignment[x.id] === me.id)
  const isHeir = (id: string | null) => !!id && heirs.some((x) => x.id === id)
  const [selection, setSelection] = useState<string | null>(visible[0]?.id ?? heirs[0]?.id ?? null)
  const [isNew, setIsNew] = useState(false)
  const [, setEdit] = useState(false)
  /** IDs vor dem Einreichen einer neuen Figur – die neue wird gewählt, sobald sie vom Server kommt. */
  const [waitForNew, setWaitForNew] = useState<Set<string> | null>(null)
  useEffect(() => {
    if (!waitForNew) return
    const newOnes = Object.values(gameState.characters).find((x) => !waitForNew.has(x.id) && (isGm || x.owner === me.id))
    if (newOnes) {
      setSelection(newOnes.id)
      setWaitForNew(null)
    }
  }, [gameState.characters, waitForNew, isGm, me.id])
  // Ohne (gültige) Auswahl: die erste eigene bzw. sichtbare Figur zeigen
  const selected = selection && (gameState.characters[selection] || isHeir(selection)) ? selection : (visible[0]?.id ?? heirs[0]?.id ?? null)
  const f = selected ? gameState.characters[selected] : undefined
  const c = contentFor(gameState)

  let contentData
  if (isNew) {
    contentData = (
      <Creation
        command={command}
        done={(id, submitted) => {
          setIsNew(false)
          if (id) setSelection(id)
          else if (submitted) setWaitForNew(new Set(Object.keys(gameState.characters)))
        }}
      />
    )
  } else if (selected && isHeir(selected)) {
    const sp = gameState.assignment[selected]
    contentData = (
      <HeirSheet
        key={selected}
        c={c}
        state={gameState}
        id={selected}
        isGm={isGm}
        playing={!!sp && sp === me.id}
        playerName={sp ? (playerNames[sp] ?? 'ein Spieler') : null}
        command={command}
        {...(images[characterImageKey(selected)] ? { image: images[characterImageKey(selected)] } : {})}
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
    contentData = <PlayerCharacterView key={f.id} f={f} state={gameState} me={me} command={command} images={images} />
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
                  <strong>{x.creation.name}</strong>
                  <span className={`status-marke ${x.status}`}>{STATUS[x.status]}</span>
                  <span className="hinweis">
                    {[
                      x.status === 'released' ? `${content.classes.get(x.classId)?.name} · Stufe ${x.level}` : null,
                      isGm || x.owner !== me.id ? x.ownerName : null,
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
                const sp = gameState.assignment[x.id]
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
                        {[x.title, `Stufe ${x.level}`, isGm ? (sp ? (playerNames[sp] ?? 'ein Spieler') : 'Spielleitung') : null].filter(Boolean).join(' · ')}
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
  isGm: isGm,
  isOwner: isOwner,
  command: command,
  edit: edit,
}: {
  f: CharacterState
  isGm: boolean
  isOwner: boolean
  command: (b: Command) => Promise<string | null>
  edit: () => void
}) {
  const [comment, setComment] = useState('')
  const [personal, setPersonal] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const problemList = checkCreation(content, f.creation)
  const freeText = f.creation.personal === null
  const personalList = [...content.abilities.values()].filter((x) => x.source === 'personal' && !x.level)
  return (
    <section className="panel pruefen">
      <h1>{f.creation.name}</h1>
      <p className="hinweis">
        Von {f.ownerName} · {f.status === 'submitted' ? 'wartet auf Freigabe' : 'zur Überarbeitung zurückgegeben'}
      </p>
      {f.comment && (
        <p className="kommentar">
          <strong>Anmerkung der SL:</strong> {f.comment}
        </p>
      )}
      <Overview e={f.creation} />
      {problemList.length > 0 && (
        <ul className="regeln warn">
          {problemList.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {message && <p className="warn">{message}</p>}
      {isGm && f.status === 'submitted' && (
        <div className="aktionen">
          {freeText && (
            <label>
              Eigene Fähigkeit als Regel (optional)
              <select value={personal} onChange={(e) => setPersonal(e.target.value)}>
                <option value="">ohne Regelwirkung lassen („Eigene Fähigkeit“)</option>
                {personalList.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} – {x.description}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="knopf-reihe">
            <button
              className="primaer"
              disabled={problemList.length > 0}
              onClick={async () => setMessage(await command({ type: 'release_character', character: f.id, ...(personal ? { personal: personal } : {}) }))}
            >
              Freigeben
            </button>
          </div>
          <form
            className="zeile"
            onSubmit={async (e) => {
              e.preventDefault()
              setMessage(await command({ type: 'return_character', character: f.id, comment: comment }))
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
          <button className="leise" onClick={async () => setMessage(await command({ type: 'delete_character', character: f.id }))}>
            Entwurf löschen
          </button>
        </div>
      )}
    </section>
  )
}
