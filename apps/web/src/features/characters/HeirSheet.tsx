/**
 * Sheet of an heir (E-115): stats, ranks and inventory come fixed from the data (one-shot),
 * abilities and combat arts are slotted as for player characters; the GM grants and revokes.
 */
import { useState } from 'react'
import type { Content } from '@faden/content'
import type { Command, GameState } from '@faden/game'
import { heirSheetData, WEAPON_TYPE_NAME, STAT_LABEL } from './sheetData.ts'
import { Abilities } from './Sheet.tsx'
import { explanation, STAT_EXPLANATION } from '../../lib/explanations.ts'
import { characterImageKey } from '@faden/shared'

interface Props {
  c: Content
  state: GameState
  id: string
  isGm: boolean
  /** Does the logged-in player play this heir? */
  playing: boolean
  playerName: string | null
  command: (b: Command) => Promise<string | null>
  image?: number
}

export function HeirSheet({ c, state: gameState, id, isGm: isGm, playing: playing, playerName: playerName, command: command, image: image }: Props) {
  const d = heirSheetData(c, id, gameState.heirSlots?.[id])
  const [message, setMessage] = useState<string | null>(null)
  const off = async (b: Command) => setMessage(await command(b))
  return (
    <div className="bow">
      <header className="bogen-kopf">
        <div className="portraet">
          <div className="portraet-bild">
            {image ? <img src={`/api/images/${characterImageKey(id)}?v=${image}`} alt={`Bild von ${d.name}`} /> : <span>{d.name[0] ?? '?'}</span>}
          </div>
        </div>
        <div className="wachsen">
          <h1>{d.name}</h1>
          <p className="hinweis">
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
        <span className="abzeichen">Erbe</span>
      </header>
      {message && (
        <p className="warn" role="alert">
          {message}
        </p>
      )}
      {d.description && <p className="bogen-beschreibung">{d.description}</p>}

      <div className="bogen-raster">
        <section className="panel">
          <h2>Werte</h2>
          <table className="werte-tabelle">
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
                  <th className="erklaert" title={STAT_EXPLANATION[w.k]}>
                    {STAT_LABEL[w.k]}
                  </th>
                  <td className={`zahl gross ${w.shown >= w.limit ? 'am-limit' : ''}`}>{w.shown}</td>
                  <td className="zahl hinweis">{w.limit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="panel">
          <h2>Kampf</h2>
          <dl className="werte-liste">
            {d.combat.map(([k, v]) => (
              <div key={k}>
                <dt className="erklaert" title={explanation(k)}>
                  {k}
                </dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <h2>Mentale Werte</h2>
          <dl className="werte-liste">
            {d.mental.map(([k, v]) => (
              <div key={k}>
                <dt className="erklaert" title={explanation(k)}>
                  {k}
                </dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="panel">
          <h2>Ränge</h2>
          <ul className="liste klein">
            {d.ranks.map((r) => (
              <li key={r.kind} className="rang-zeile">
                <span>{WEAPON_TYPE_NAME[r.kind]}</span>
                <strong>{r.rank}</strong>
                {r.unlocking && <span className="hinweis rang-frei">{r.unlocking}</span>}
              </li>
            ))}
          </ul>
          <p className="hinweis">Die Erben sind fertig: Ränge, Werte und Inventar stehen fest.</p>
        </section>

        <Abilities c={c} d={d} character={id} may={isGm || playing} camp={!gameState.encounter} isGm={isGm} off={off} />

        <section className="panel">
          <h2>Inventar</h2>
          <ul className="liste">
            {d.inventory.map((x, i) => (
              <li key={`${x.id}${i}`} className="item">
                <span>
                  <strong>{x.name}</strong>
                  <br />
                  <span className="hinweis">{x.info}</span>
                </span>
              </li>
            ))}
          </ul>
          {isGm && <p className="hinweis">Gegenstände im Kampf: Spiel → SL → Eingreifen.</p>}
        </section>
      </div>
    </div>
  )
}
