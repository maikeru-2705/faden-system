/**
 * The conversation on stage: faces of everyone in it (player characters left, NPCs right), the last line as a speech
 * bubble, the history below and a field to speak. Everyone sees it; who may speak follows the engine's rules.
 */
import { useEffect, useRef, useState } from 'react'
import { Select } from '../../components/Select.tsx'
import type { GameState, Me } from '@faden/game'
import { characterImageKey } from '@faden/shared'
import { cropStyle, dialogueImage } from '../../components/Crop.tsx'
import { useCommand, useImages, useNotify } from '../../lib/gameContext.tsx'
import { contentFor } from '../../lib/content.ts'
import { inCampaign } from '../../lib/api.ts'

const controller = (s: GameState, id: string) => s.assignment[id] ?? s.characters[id]?.owner ?? null

export function ConversationStage({ state: gameState, me }: { state: GameState; me: Me }) {
  const talk = gameState.conversation
  const command = useCommand()
  const message = useNotify()
  const images = useImages()
  const [text, setText] = useState('')
  const [speaker, setSpeaker] = useState<string | null>(null)
  const history = useRef<HTMLOListElement>(null)
  const lines = talk?.lines ?? []
  useEffect(() => {
    history.current?.scrollTo({ top: history.current.scrollHeight })
  }, [lines.length])
  if (!talk) return null

  const c = contentFor(gameState)
  const isGm = me.role === 'gm'
  const mine = talk.participants.filter((p) => controller(gameState, p) === me.id)
  const may = isGm || (talk.playersMaySpeak && mine.length > 0)
  const asWho = isGm ? speaker : ((mine.includes(speaker ?? '') ? speaker : mine[0]) ?? null)
  const last = lines.at(-1)
  const nameOf = (id: string | null) => (id ? (c.characters.get(id)?.name ?? id) : 'Erzähler')
  const run = talk.script
  const pending = run?.pending ?? null
  const mayAnswer = pending?.type === 'choice' && (isGm || controller(gameState, pending.who) === me.id)
  const finished = !!run && run.cursor === null && !pending
  const step = async (b: Parameters<typeof command>[0]) => message(await command(b))
  const send = async () => {
    const t = text.trim()
    if (!t || (!isGm && !asWho)) return
    setText('')
    message(await command({ type: 'say', character: asWho, text: t }))
  }
  const backdrop = talk.backdrop && images[`szene_${talk.backdrop}`] ? inCampaign(`/images/szene_${talk.backdrop}?v=${images[`szene_${talk.backdrop}`]}`) : null
  const side = (p: string) => (controller(gameState, p) !== null ? 'left' : 'right')

  return (
    <section
      className="conversation-stage"
      aria-label={`Gespräch: ${talk.title}`}
      style={backdrop ? { backgroundImage: `linear-gradient(#0009, #000d), url("${backdrop}")` } : undefined}
    >
      <header className="conversation-head">
        <strong>{talk.title}</strong>
        {isGm && (
          <span className="conversation-gm">
            <label className="check">
              <input
                type="checkbox"
                checked={talk.playersMaySpeak}
                onChange={async (e) => message(await command({ type: 'conversation_settings', playersMaySpeak: e.target.checked }))}
              />
              Spieler dürfen sprechen
            </label>
            <button className="quiet" onClick={async () => message(await command({ type: 'close_conversation' }))}>
              Gespräch beenden
            </button>
          </span>
        )}
      </header>
      <div className="conversation-faces">
        {(['left', 'right'] as const).map((s) => (
          <div key={s} className={`conversation-side ${s}`}>
            {talk.participants
              .filter((p) => side(p) === s)
              .map((p) => {
                const img = dialogueImage(characterImageKey(p), images, gameState)
                return (
                  <div key={p} className={`conversation-person${last?.who === p ? ' speaking' : ''}`}>
                    <div className={`stage-face ${img?.crop?.form === 'circle' ? 'circle' : ''}`} style={img ? cropStyle(img.url, img.crop) : undefined}>
                      {!img && nameOf(p).slice(0, 2)}
                    </div>
                    <span>{nameOf(p).split(' ')[0]}</span>
                  </div>
                )
              })}
          </div>
        ))}
      </div>
      <div className="conversation-bubble" aria-live="polite">
        {last ? (
          <>
            <strong>{nameOf(last.who)}</strong>
            <p>{last.text}</p>
          </>
        ) : (
          <p className="muted">Noch nichts gesagt.</p>
        )}
      </div>
      {run && (
        <div className="conversation-script">
          {pending?.type === 'choice' ? (
            mayAnswer ? (
              <div className="conversation-choices">
                <span>{nameOf(pending.who)} antwortet:</span>
                {pending.options.map((o, i) => (
                  <button key={i} onClick={() => step({ type: 'script_choose', option: i })}>
                    {o}
                  </button>
                ))}
              </div>
            ) : (
              <p className="hint">Warten auf die Antwort von {nameOf(pending.who)} …</p>
            )
          ) : pending?.type === 'check' ? (
            <p className="hint">Eine Probe entscheidet, wie es weitergeht …</p>
          ) : (
            isGm && (
              <button className="primary" disabled={finished} onClick={() => step({ type: 'script_next' })}>
                {finished ? 'Drehbuch zu Ende' : 'Weiter'}
              </button>
            )
          )}
          {isGm && (
            <button className="quiet" onClick={() => step({ type: 'script_leave' })}>
              Drehbuch verlassen
            </button>
          )}
        </div>
      )}
      <ol className="conversation-history" ref={history} aria-label="Bisheriges Gespräch">
        {lines.slice(0, -1).map((l) => (
          <li key={l.seq}>
            <strong>{nameOf(l.who)}:</strong> {l.text}
          </li>
        ))}
      </ol>
      {may ? (
        <form
          className="conversation-input"
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          {isGm ? (
            <Select value={speaker ?? ''} onChange={(e) => setSpeaker(e.target.value || null)} aria-label="Sprechen als">
              <option value="">Erzähler</option>
              {talk.participants.map((p) => (
                <option key={p} value={p}>
                  {nameOf(p)}
                </option>
              ))}
            </Select>
          ) : mine.length > 1 ? (
            <Select value={asWho ?? ''} onChange={(e) => setSpeaker(e.target.value)} aria-label="Sprechen als">
              {mine.map((p) => (
                <option key={p} value={p}>
                  {nameOf(p)}
                </option>
              ))}
            </Select>
          ) : (
            <strong>{nameOf(asWho)}</strong>
          )}
          <input value={text} maxLength={1000} placeholder="Was sagst du?" onChange={(e) => setText(e.target.value)} aria-label="Nachricht" />
          <button className="primary" type="submit" disabled={!text.trim()}>
            Sagen
          </button>
        </form>
      ) : (
        <p className="hint conversation-hint">
          {mine.length === 0 ? 'Du hörst zu: Deine Figur ist in diesem Gespräch nicht dabei.' : 'Die Spielleitung hält gerade das Wort.'}
        </p>
      )}
    </section>
  )
}
