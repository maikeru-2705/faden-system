/**
 * "Figuren" view. Player: own characters, own heir (E-115), creation, sheet.
 * GM: everything in one place by category (E-136) – player characters, heirs, companions, NPCs and enemy templates.
 */
import { useCommand, useImages } from '../../lib/gameContext.tsx'
import { Select } from '../../components/Select.tsx'
import { ConfirmButton } from '../../components/ConfirmButton.tsx'
import { useEffect, useState } from 'react'
import { checkCreation, type Command, type CharacterState, type GameState } from '@faden/game'
import type { Me } from '../../lib/api.ts'
import { content, contentFor } from '../../lib/content.ts'
import { Sheet } from './Sheet.tsx'
import { Creation, Overview } from './Creation.tsx'
import { HeirSheet } from './HeirSheet.tsx'
import { CharactersEditor } from '../workshop/characters/CharactersEditor.tsx'
import { characterImageKey } from '@faden/shared'

const STATUS: Record<CharacterState['status'], string> = { submitted: 'wartet auf Freigabe', returned: 'zur Überarbeitung', released: 'spielt mit' }

export function Characters(props: {
  state: GameState
  me: Me
  command: (b: Command) => Promise<string | null>
  images: Record<string, number>
  playerNames: Record<string, string>
}) {
  if (props.me.role === 'gm') return <CharactersEditor {...props} />
  return <PlayerCharacters {...props} />
}

/** Player character in detail: review/release, rework or sheet (for players and GM). */
export function PlayerCharacterView({ f, state: gameState, me }: { f: CharacterState; state: GameState; me: Me }) {
  const images = useImages()
  const [edit, setEdit] = useState(false)
  const isGm = me.role === 'gm'
  const c = contentFor(gameState)
  if (f.status !== 'released' && (edit || (f.status === 'returned' && f.owner === me.id))) return <Creation key={f.id} draft={f} done={() => setEdit(false)} />
  if (f.status !== 'released') return <Check f={f} isGm={isGm} isOwner={f.owner === me.id} edit={() => setEdit(true)} />
  return <Sheet key={f.id} c={c} state={gameState} f={f} isGm={isGm} isOwner={f.owner === me.id} image={images[characterImageKey(f.id)]} />
}

function PlayerCharacters({ state: gameState, me, playerNames }: { state: GameState; me: Me; playerNames: Record<string, string> }) {
  const images = useImages()
  const isGm = false
  const all = Object.values(gameState.characters)
  const visible = isGm ? all : [...all.filter((f) => f.owner === me.id), ...all.filter((f) => f.owner !== me.id && f.status === 'released')]
  // Heirs (E-115): players see the one they play; the GM maintains them in the character editor (E-136, section "Im Spiel")
  const heirs = isGm ? [] : [...content.characters.values()].filter((x) => !gameState.characters[x.id] && gameState.assignment[x.id] === me.id)
  const isHeir = (id: string | null) => !!id && heirs.some((x) => x.id === id)
  const [selection, setSelection] = useState<string | null>(visible[0]?.id ?? heirs[0]?.id ?? null)
  const [isNew, setIsNew] = useState(false)
  const [, setEdit] = useState(false)
  /** IDs before submitting a new character – the new one is selected as soon as it comes from the server. */
  const [waitForNew, setWaitForNew] = useState<Set<string> | null>(null)
  useEffect(() => {
    if (!waitForNew) return
    const newOnes = Object.values(gameState.characters).find((x) => !waitForNew.has(x.id) && (isGm || x.owner === me.id))
    if (newOnes) {
      setSelection(newOnes.id)
      setWaitForNew(null)
    }
  }, [gameState.characters, waitForNew, isGm, me.id])
  // Without a (valid) selection: show the first own or visible character
  const selected = selection && (gameState.characters[selection] || isHeir(selection)) ? selection : (visible[0]?.id ?? heirs[0]?.id ?? null)
  const f = selected ? gameState.characters[selected] : undefined
  const c = contentFor(gameState)

  let contentData
  if (isNew) {
    contentData = (
      <Creation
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
        {...(images[characterImageKey(selected)] ? { image: images[characterImageKey(selected)] } : {})}
      />
    )
  } else if (!f) {
    contentData = (
      <section className="panel characters-empty">
        <h1>Figuren</h1>
        <p>
          {isGm
            ? 'Noch keine Spielerfiguren. Die Spieler erschaffen ihre Figuren hier und reichen sie ein; du gibst sie frei.'
            : 'Du hast noch keine Figur. Leg los mit „Neue Figur“.'}
        </p>
        {!isGm && (
          <button className="primary" onClick={() => setIsNew(true)}>
            Neue Figur erschaffen
          </button>
        )}
      </section>
    )
  } else {
    contentData = <PlayerCharacterView key={f.id} f={f} state={gameState} me={me} />
  }

  return (
    <main className="characters-view">
      <nav className="side characters-list" aria-label="Figuren">
        <section className="panel">
          <h2>{isGm ? 'Alle Spielerfiguren' : 'Figuren'}</h2>
          <ul className="list">
            {visible.map((x) => (
              <li key={x.id}>
                <button
                  className={`character-button ${x.id === selected && !isNew ? 'selected' : ''}`}
                  onClick={() => {
                    setSelection(x.id)
                    setIsNew(false)
                    setEdit(false)
                  }}
                >
                  <strong>{x.creation.name}</strong>
                  <span className={`status-marker ${x.status}`}>{STATUS[x.status]}</span>
                  <span className="muted">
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
            <h2>{content.terms.heir.many}</h2>
            <ul className="list">
              {heirs.map((x) => {
                const sp = gameState.assignment[x.id]
                return (
                  <li key={x.id}>
                    <button
                      className={`character-button ${x.id === selected && !isNew ? 'selected' : ''}`}
                      onClick={() => {
                        setSelection(x.id)
                        setIsNew(false)
                        setEdit(false)
                      }}
                    >
                      <strong>{x.name}</strong>
                      <span className="muted">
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
      <div className="characters-content">{contentData}</div>
    </main>
  )
}

function Check({ f, isGm, isOwner, edit }: { f: CharacterState; isGm: boolean; isOwner: boolean; edit: () => void }) {
  const command = useCommand()
  const [comment, setComment] = useState('')
  const [personal, setPersonal] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const problemList = checkCreation(content, f.creation)
  const freeText = f.creation.personal === null
  const personalList = [...content.abilities.values()].filter((x) => x.source === 'personal' && !x.level)
  return (
    <section className="panel review">
      <h1>{f.creation.name}</h1>
      <p className="hint">
        Von {f.ownerName} · {f.status === 'submitted' ? 'wartet auf Freigabe' : 'zur Überarbeitung zurückgegeben'}
      </p>
      {f.comment && (
        <p className="comment">
          <strong>Anmerkung der Spielleitung:</strong> {f.comment}
        </p>
      )}
      <Overview e={f.creation} />
      {problemList.length > 0 && (
        <ul className="rules warn">
          {problemList.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {message && <p className="warn">{message}</p>}
      {isGm && f.status === 'submitted' && (
        <div className="actions">
          {freeText && (
            <label>
              Eigene Fähigkeit als Regel (optional)
              <Select value={personal} onChange={(e) => setPersonal(e.target.value)}>
                <option value="">ohne Regelwirkung lassen („Eigene Fähigkeit“)</option>
                {personalList.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} – {x.description}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <div className="button-row">
            <button
              className="primary"
              disabled={problemList.length > 0}
              onClick={async () => setMessage(await command({ type: 'release_character', character: f.id, ...(personal ? { personal } : {}) }))}
            >
              Freigeben
            </button>
          </div>
          <form
            className="line-row"
            onSubmit={async (e) => {
              e.preventDefault()
              setMessage(await command({ type: 'return_character', character: f.id, comment }))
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
        <div className="button-row">
          <button onClick={edit}>Bearbeiten</button>
          <ConfirmButton onConfirm={async () => setMessage(await command({ type: 'delete_character', character: f.id }))}>Entwurf löschen</ConfirmButton>
        </div>
      )}
    </section>
  )
}
