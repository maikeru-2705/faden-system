import { manhattan } from '@faden/rules'
import type { UnitState } from '@faden/game'
import { useCommand, useNotify } from '../../lib/gameContext.tsx'
import { content } from '../../lib/content.ts'
import type { Game as GameStatus } from '../../lib/useGame.ts'

/** Exploration (E-132): notice, lock and doors/chests/levers next to the selected character. */
export function ExplorationBar({ state: gameState, selected, isGm }: { state: GameStatus['state']; selected: UnitState | null; isGm: boolean }) {
  const command = useCommand()
  const message = useNotify()
  const map = gameState.map ? content.maps.get(gameState.map) : undefined
  const near =
    selected && map
      ? map.objects.filter(
          (o) =>
            ['door', 'chest', 'lever'].includes(o.kind) &&
            manhattan(selected, { x: o.tile[0], y: o.tile[1] }) <= 1 &&
            !gameState.opened.includes(`${o.tile[0]},${o.tile[1]}`) &&
            (o.kind !== 'door' || o.closed),
        )
      : []
  const doIt = { door: 'öffnen', chest: 'öffnen', lever: 'umlegen' } as Record<string, string>
  return (
    <div className="exploration-strip" role="status">
      <strong>Erkundung</strong>
      <span className="grow">
        {gameState.exploration?.locked && !isGm
          ? 'Die Spielleitung hat die Bewegung angehalten.'
          : selected
            ? `${selected.name}: ein Feld anklicken. Esc oder die Figur noch einmal anklicken hebt die Auswahl auf.`
            : 'Eigene Figur anklicken, dann ein Feld.'}
      </span>
      {selected &&
        near.map((o) => (
          <button key={`${o.tile}`} onClick={async () => message(await command({ type: 'interact', id: selected.id, x: o.tile[0], y: o.tile[1] }))}>
            {o.name} {doIt[o.kind]}
          </button>
        ))}
    </div>
  )
}
