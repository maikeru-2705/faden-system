/** "Runde" area of the GM panel: announcements, the enemy turn, outcome and victory, ending the phase, reinforcements. */
import type { Command, GameState } from '@faden/game'
import { Icon } from '../../../components/Icon.tsx'
import { Announcements, EnemyTurn, OutcomeControls, Victory, Reinforcement } from './EncounterControls.tsx'

export function RoundArea({ state: gameState, execute, undo: undoStep }: { state: GameState; execute: (x: Command) => Promise<void>; undo: () => void }) {
  if (!gameState.encounter)
    return (
      <section className="panel empty-hint">
        <p className="hint">Kein Kampf läuft. Unter „Begegnung“ einen starten oder unter „Erkundung“ auf der Karte beginnen.</p>
      </section>
    )
  return (
    <>
      {(gameState.announcements?.length ?? 0) > 0 && (
        <section className="panel">
          <Announcements state={gameState} execute={execute} />
        </section>
      )}
      {gameState.phase === 'enemy' && (
        <section className="panel">
          <EnemyTurn state={gameState} execute={execute} />
        </section>
      )}
      <section className="panel">
        <h2>
          {gameState.round === 0 ? 'Hinterhalt' : `Runde ${gameState.round}`} · {gameState.phase === 'player' ? 'Spielerphase' : 'Gegnerphase'}
        </h2>
        {gameState.exploration && <p className="hint">Kampf auf der Erkundungskarte: Nach dem Abschließen geht die Erkundung hier weiter.</p>}
        <OutcomeControls state={gameState} execute={execute} />
        <Victory state={gameState} execute={execute} />
        <div className="button-row">
          <button className="primary" onClick={() => execute({ type: 'end_phase' })}>
            {gameState.phase === 'player' ? 'Spielerphase beenden' : 'Gegnerphase beenden'}
          </button>
          <button onClick={undoStep}>
            <Icon name="undo" /> Letzten Schritt zurücknehmen
          </button>
        </div>
        <Reinforcement state={gameState} execute={execute} />
      </section>
    </>
  )
}
