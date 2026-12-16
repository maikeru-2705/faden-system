/** "Begegnung" area of the GM panel: chapter state and camp, choosing and starting an encounter with its participants. */
import { defaultParticipants, WOUND_LIMIT, type Command, type GameState } from '@faden/game'
import { Select } from '../../../components/Select.tsx'
import { ConfirmButton } from '../../../components/ConfirmButton.tsx'
import { content, contentFor } from '../../../lib/content.ts'
import { Help } from '../../../components/Help.tsx'

export interface EncounterChoice {
  encounter: string
  startZone: string
  withDeployment: boolean
}

export const firstEncounter = (): EncounterChoice => ({ encounter: [...content.encounters.keys()][0] ?? '', startZone: '', withDeployment: true })

export function EncounterArea({
  state: gameState,
  execute,
  participantChoice,
  setParticipants,
  choice,
  setChoice,
}: {
  state: GameState
  execute: (x: Command) => Promise<void>
  /** Chosen participants (shared with the exploration area); null = the default */
  participantChoice: string[] | null
  setParticipants: (ids: string[] | null) => void
  /** Kept by the panel, so it survives switching between the areas */
  choice: EncounterChoice
  setChoice: (c: EncounterChoice) => void
}) {
  const { encounter, startZone, withDeployment } = choice
  const setEncounter = (id: string) => setChoice({ ...choice, encounter: id })
  const setStartZone = (id: string) => setChoice({ ...choice, startZone: id })
  const setWithDeployment = (v: boolean) => setChoice({ ...choice, withDeployment: v })
  const b = content.encounters.get(encounter)
  const zones = b ? b.startZones : []
  const zone = zones.includes(startZone) ? startZone : (zones[0] ?? '')
  const c = contentFor(gameState)
  const participants = (participantChoice ?? defaultParticipants(c, gameState)).filter((id) => c.characters.has(id))
  const zoneTiles = b ? (content.maps.get(b.map)?.zones.find((z) => z.id === zone)?.tiles.length ?? 0) : 0
  return (
    <>
      {!gameState.encounter && Object.values(gameState.characters).some((f) => f.status === 'released') && (
        <section className="panel">
          <h2>
            Kapitel und Lager{' '}
            <Help>
              HP, Haltbarkeit und Wunden bleiben zwischen den Begegnungen; Zustände
              {content.counters.size ? ` und ${[...content.counters.values()].map((z) => z.name).join(', ')}` : ''} enden mit dem Kampf. Das Lager (etwa einmal
              pro Session) stellt alles wieder her.
            </Help>
          </h2>
          <ul className="list small">
            {Object.values(gameState.characters)
              .filter((f) => f.status === 'released')
              .map((f) => (
                <li key={f.id}>
                  <strong>{f.creation.name}</strong>{' '}
                  {f.chapter ? (
                    <span className="muted">
                      HP {f.chapter.hp}
                      {f.chapter.wounds ? ` · ${f.chapter.wounds} ${f.chapter.wounds === 1 ? 'Wunde' : 'Wunden'}` : ''}
                    </span>
                  ) : (
                    <span className="muted">ausgeruht</span>
                  )}
                </li>
              ))}
          </ul>
          <div className="button-row">
            <button
              onClick={() => execute({ type: 'make_camp' })}
              disabled={!!gameState.camp}
              title={gameState.camp ? 'Das Lager läuft schon (Lager-Knopf unten links)' : 'Heilt alle und öffnet das Lager mit Laden und Beute'}
            >
              Lager aufschlagen
            </button>
          </div>
        </section>
      )}
      <section className="panel">
        <h2>Begegnung</h2>
        <label>
          Begegnung
          <Select id="gm-encounter" value={encounter} onChange={(e) => setEncounter(e.target.value)}>
            {[...content.encounters.values()].map((x) => (
              <option key={x.id} value={x.id}>
                {x.place} – {x.name}
              </option>
            ))}
          </Select>
        </label>
        {zones.length > 1 && (
          <label>
            Startzone der {content.terms.heir.many}
            <Select id="gm-start-zone" value={zone} onChange={(e) => setStartZone(e.target.value)}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {content.maps.get(b!.map)!.zones.find((x) => x.id === z)?.name ?? z}
                </option>
              ))}
            </Select>
          </label>
        )}
        {b && (
          <details>
            <summary>Sonderregeln ({b.rules.length})</summary>
            <ul className="rules">
              {b.rules.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
              <li>
                <strong>Sieg:</strong> {b.victoryCondition}
              </li>
            </ul>
          </details>
        )}
        <fieldset className="participants">
          <legend>
            Es kämpfen mit ({participants.length}/{zoneTiles} Startfelder)
          </legend>
          {[...c.characters.values()].map((f) => (
            <label key={f.id} className="check">
              <input
                type="checkbox"
                checked={participants.includes(f.id)}
                disabled={(gameState.characters[f.id]?.chapter?.wounds ?? 0) >= WOUND_LIMIT}
                onChange={(e) => setParticipants(e.target.checked ? [...participants, f.id] : participants.filter((x) => x !== f.id))}
              />
              {f.name.split(' ')[0]}
              {gameState.characters[f.id] ? ' (Spielerfigur)' : f.companion ? ` (${content.terms.companion.one})` : ''}
              {(gameState.characters[f.id]?.chapter?.wounds ?? 0) >= WOUND_LIMIT && (
                <span className="warn"> – {WOUND_LIMIT} Wunden, bis zum Lager nicht einsetzbar</span>
              )}
            </label>
          ))}
        </fieldset>
        <div className="button-row">
          <label className="check" title="Die Spieler stellen ihre Einheiten in der Startzone um; du beginnst dann den Kampf">
            <input type="checkbox" checked={withDeployment} onChange={(e) => setWithDeployment(e.target.checked)} /> Aufstellung vor dem Kampf
          </label>
          {gameState.exploration && <p className="hint">Während der Erkundung beginnt der Kampf auf der Karte: Reiter „Erkundung“, „Kampf hier beginnen“.</p>}
          {gameState.encounter ? (
            <ConfirmButton
              className="primary"
              confirmLabel="Wirklich neu starten?"
              disabled={!!gameState.exploration}
              onConfirm={() => execute({ type: 'start_encounter', encounter, startZone: zone, participants, deployment: withDeployment })}
            >
              Neu starten
            </ConfirmButton>
          ) : (
            <button
              className="primary"
              disabled={!!gameState.exploration}
              onClick={() => execute({ type: 'start_encounter', encounter, startZone: zone, participants, deployment: withDeployment })}
            >
              Starten
            </button>
          )}
          {gameState.encounter &&
            (gameState.outcome ? (
              <button title="Abrupt beenden, ohne Sieg oder Niederlage" onClick={() => execute({ type: 'end_encounter' })}>
                Abschließen
              </button>
            ) : (
              <ConfirmButton
                className=""
                confirmLabel={gameState.exploration ? 'Kampf wirklich abbrechen?' : 'Wirklich abbrechen?'}
                title="Abrupt beenden, ohne Sieg oder Niederlage"
                onConfirm={() => execute({ type: 'end_encounter' })}
              >
                {gameState.exploration ? 'Kampf abbrechen' : 'Abbrechen'}
              </ConfirmButton>
            ))}
        </div>
      </section>
    </>
  )
}
