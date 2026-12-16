/** The bonds of one character: who, which rank, how far to the next rank. */
import { BOND_RANKS, bondPair, bondRank, rankIndex, type GameState } from '@faden/game'
import { content } from '../../lib/content.ts'

export const BOND_RANK_TEXT: Record<'C' | 'B' | 'A', string> = {
  C: 'Rang C: +5 % Treffer, wenn sie nebeneinander stehen',
  B: 'Rang B: +5 % Treffer, +5 % Ausweichen',
  A: 'Rang A: +10 % Treffer, +5 % Ausweichen, +5 % Krit',
}

export function BondList({ state: gameState, character }: { state: GameState; character: string }) {
  const rows = Object.entries(gameState.bonds ?? {})
    .map(([key, points]) => ({ pair: bondPair(key), points }))
    .filter((b) => b.points > 0 && b.pair.includes(character))
    .map((b) => ({ other: b.pair.find((p) => p !== character)!, points: b.points }))
    .sort((a, b) => b.points - a.points)
  return (
    <section className="panel">
      <h2>Bindungen</h2>
      {rows.length === 0 ? (
        <p className="hint">Noch keine. Wer Seite an Seite kämpft, kommt sich näher.</p>
      ) : (
        <ul className="list small">
          {rows.map((r) => {
            const rank = bondRank(r.points)
            const next = BOND_RANKS[rankIndex(rank)]
            return (
              <li key={r.other} className="line-row" title={rank ? BOND_RANK_TEXT[rank] : 'Noch kein Rang'}>
                <span className="grow">{content.characters.get(r.other)?.name ?? r.other}</span>
                <strong>{rank ? `♥ ${rank}` : '–'}</strong>
                <span className="hint">{next ? `${r.points}/${next.at}` : `${r.points} (höchster Rang)`}</span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
