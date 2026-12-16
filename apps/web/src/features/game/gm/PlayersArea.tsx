/** "Spieler" area of the GM panel: invitation links, assigning heirs to players, backup download. */
import { useState } from 'react'
import { Select } from '../../../components/Select.tsx'
import { ConfirmButton } from '../../../components/ConfirmButton.tsx'
import type { Command, GameState } from '@faden/game'
import { useNotify } from '../../../lib/gameContext.tsx'
import { api, inCampaign } from '../../../lib/api.ts'
import { content } from '../../../lib/content.ts'
import type { Presence } from '../../../lib/useGame.ts'
import { LinkBox } from './ExplorationControls.tsx'
import { Help } from '../../../components/Help.tsx'

export function PlayersArea({
  state: gameState,
  presence,
  execute,
  links: left,
  setLinks: setLeft,
}: {
  state: GameState
  presence: Presence
  execute: (x: Command) => Promise<void>
  /** Freshly created links per player, kept by the panel while switching areas */
  links: Record<string, string>
  setLinks: (f: (l: Record<string, string>) => Record<string, string>) => void
}) {
  const message = useNotify()
  const [name, setName] = useState('')
  const showLink = (id: string, path: string) => setLeft((l) => ({ ...l, [id]: `${location.origin}${path}` }))
  return (
    <>
      <section className="panel">
        <h2>Spieler einladen</h2>
        <form
          className="line-row"
          onSubmit={async (ev) => {
            ev.preventDefault()
            if (!name.trim()) return
            try {
              const r = await api.invitePlayer(name.trim())
              showLink(r.id, r.path)
              setName('')
              message(null)
            } catch (err) {
              message((err as Error).message)
            }
          }}
        >
          <input id="gm-invite-name" placeholder="Name des Spielers" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          <button type="submit">Link erstellen</button>
        </form>
        <ul className="list">
          {presence.player.map((s) => {
            const online = presence.online.some((o) => o.id === s.id)
            return (
              <li key={s.id}>
                <div className="line-row">
                  <span className={online ? 'dot online' : 'dot'} aria-label={online ? 'online' : 'offline'} />
                  <strong>{s.name}</strong>
                  {s.revoked ? (
                    <span className="warn">widerrufen</span>
                  ) : s.account === null ? (
                    <span className="muted">Link noch nicht angenommen</span>
                  ) : (
                    s.account && s.account !== s.name && <span className="muted">Konto: {s.account}</span>
                  )}
                  <span className="grow" />
                  <button
                    className="quiet"
                    onClick={async () => {
                      try {
                        const r = await api.newLink(s.id)
                        showLink(s.id, r.path)
                      } catch (err) {
                        message((err as Error).message)
                      }
                    }}
                  >
                    Neuer Link
                  </button>
                  {!s.revoked && (
                    <ConfirmButton
                      className="quiet"
                      confirmLabel="Wirklich sperren?"
                      onConfirm={() => api.revokePlayer(s.id).catch((e: Error) => message(e.message))}
                    >
                      Sperren
                    </ConfirmButton>
                  )}
                </div>
                {left[s.id] && <LinkBox url={left[s.id]!} />}
              </li>
            )
          })}
        </ul>
        <p className="hint">Jeder Link ist ein Schlüssel. Nur an die richtige Person schicken. „Neuer Link“ macht den alten ungültig.</p>
      </section>

      <section className="panel">
        <h2>{content.terms.heir.many} zuteilen</h2>
        <p className="hint">Spielerfiguren steuert automatisch, wer sie erschaffen hat.</p>
        <div className="raster-2">
          {[...content.characters.values()].map((f) => (
            <label key={f.id}>
              {f.name.split(' ')[0]}
              <Select
                value={gameState.assignment[f.id] ?? ''}
                onChange={(ev) => {
                  const sp = presence.player.find((s) => s.id === ev.target.value)
                  execute({ type: 'assign', character: f.id, player: ev.target.value || null, ...(sp ? { playerName: sp.name } : {}) })
                }}
              >
                <option value="">Spielleitung</option>
                {presence.player
                  .filter((s) => !s.revoked)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </Select>
            </label>
          ))}
        </div>
      </section>
      <section className="panel">
        <h2>
          Sicherung{' '}
          <Help>
            Kopie des Spielstands (Figuren, Protokoll, Spieler) als Datei. Musik, Bilder und Klänge gehören nicht dazu; sie liegen im Datenordner des Servers.
          </Help>
        </h2>
        <div className="button-row">
          <a className="button" href={inCampaign('/gm/backup')} download>
            Sicherung herunterladen
          </a>
        </div>
      </section>
    </>
  )
}
