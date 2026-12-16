/**
 * Sheet of an heir (E-115): stats, ranks and inventory come fixed from the data (one-shot),
 * abilities and combat arts are slotted as for player characters; the GM grants and revokes.
 */
import { WEAPON_TYPE_LABEL } from '@faden/content'
import { GameIcon } from '../../components/GameIcon.tsx'
import { WEAPON_TYPE_ICON } from '../../lib/gameIcons.ts'
import { content } from '../../lib/content.ts'
import { useCommand } from '../../lib/gameContext.tsx'
import { useState } from 'react'
import type { Content } from '@faden/content'
import type { Command, GameState } from '@faden/game'
import { heirSheetData, STAT_LABEL } from './sheetData.ts'
import { Abilities } from './Sheet.tsx'
import { explanation, STAT_EXPLANATION } from '../../lib/explanations.ts'
import { characterImageKey } from '@faden/shared'
import { inCampaign } from '../../lib/api.ts'

interface Props {
  c: Content
  state: GameState
  id: string
  isGm: boolean
  /** Does the logged-in player play this heir? */
  playing: boolean
  playerName: string | null
  image?: number
}

export function HeirSheet({ c, state: gameState, id, isGm, playing, playerName, image }: Props) {
  const command = useCommand()
  const d = heirSheetData(c, id, gameState.heirSlots?.[id])
  const [message, setMessage] = useState<string | null>(null)
  const off = async (b: Command) => setMessage(await command(b))
  return (
    <div className="bow">
      <header className="sheet-header">
        <div className="portrait">
          <div className="portrait-image">
            {image ? <img src={inCampaign(`/images/${characterImageKey(id)}?v=${image}`)} alt={`Bild von ${d.name}`} /> : <span>{d.name[0] ?? '?'}</span>}
          </div>
        </div>
        <div className="grow">
          <h1>{d.name}</h1>
          <p className="hint">
            {[
              d.title,
              d.classId,
              `Stufe ${d.level}`,
              d.beastForm && `Tierform: ${d.beastForm}`,
              playerName ? `gespielt von ${playerName}` : 'bei der Spielleitung',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <span className="badge">{content.terms.heir.one}</span>
      </header>
      {message && (
        <p className="warn" role="alert">
          {message}
        </p>
      )}
      {d.description && <p className="sheet-description">{d.description}</p>}

      <div className="sheet-raster">
        <section className="panel">
          <h2>Werte</h2>
          <table className="stats-table">
            <thead>
              <tr>
                <th />
                <th>Wert</th>
                <th>Grenze</th>
              </tr>
            </thead>
            <tbody>
              {d.stats.map((w) => (
                <tr key={w.k}>
                  <th className="explained" title={STAT_EXPLANATION[w.k]}>
                    {STAT_LABEL[w.k]}
                  </th>
                  <td className={`number large ${w.shown >= w.limit ? 'at-limit' : ''}`}>{w.shown}</td>
                  <td className="number hint">{w.limit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="panel">
          <h2>Kampf</h2>
          <dl className="stats-list">
            {d.combat.map(([k, v]) => (
              <div key={k}>
                <dt className="explained" title={explanation(k)}>
                  {k}
                </dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <h2>Mentale Werte</h2>
          <dl className="stats-list">
            {d.mental.map(([k, v]) => (
              <div key={k}>
                <dt className="explained" title={explanation(k)}>
                  {k}
                </dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="panel">
          <h2>Ränge</h2>
          <ul className="list small">
            {d.ranks.map((r) => (
              <li key={r.kind} className="rank-line-row">
                <span>
                  <GameIcon name={WEAPON_TYPE_ICON[r.kind]} size={16} /> {WEAPON_TYPE_LABEL[r.kind]}
                </span>
                <strong>{r.rank}</strong>
                {r.unlocking && <span className="hint rank-free">{r.unlocking}</span>}
              </li>
            ))}
          </ul>
          <p className="hint">Vorgefertigte Figuren sind fertig: Ränge, Werte und Inventar stehen fest.</p>
        </section>

        <Abilities c={c} d={d} character={id} may={isGm || playing} camp={!gameState.encounter} isGm={isGm} off={off} />

        <section className="panel">
          <h2>Inventar</h2>
          <ul className="list">
            {d.inventory.map((x, i) => (
              <li key={`${x.id}${i}`} className="item">
                <span>
                  <strong>{x.name}</strong>
                  <br />
                  <span className="muted">{x.info}</span>
                </span>
              </li>
            ))}
          </ul>
          {isGm && <p className="hint">Gegenstände im Kampf: Spiel → SL → Eingreifen.</p>}
        </section>
      </div>
    </div>
  )
}
