/**
 * The camp screen: while the party rests, everyone sees who is there with their gold, the shop and the loot,
 * and the GM sees which bond talks are ready. A chip brings it back after it was closed.
 */
import { useEffect, useRef, useState } from 'react'
import { goldOf, readyTalks, type GameState, type Me } from '@faden/game'
import { Dialog } from '../../components/Dialog.tsx'
import { contentFor } from '../../lib/content.ts'
import { useCommand, useNotify } from '../../lib/gameContext.tsx'
import { buildCampaignPath, navigate, gmPath, useCampaignRoute } from '../../lib/router.ts'
import { newestEntry } from '../chronicle/ChronicleBook.tsx'
import { TradeBody } from '../trade/TradePanel.tsx'

export function CampScreen({ state: gameState, me }: { state: GameState; me: Me }) {
  const camp = !!gameState.camp
  const [shown, setShown] = useState(false)
  const was = useRef(false)
  // Opens by itself when the camp begins (not when it is already running on arrival)
  useEffect(() => {
    if (camp && was.current === false && opened.current) setShown(true)
    was.current = camp
    opened.current = true
  }, [camp])
  const opened = useRef(false)
  if (!camp) return null
  return (
    <>
      <button className="camp-chip" onClick={() => setShown(true)}>
        Lager
      </button>
      {shown && (
        <Dialog title="Lager" onClose={() => setShown(false)} size="large" className="camp-dialog">
          <CampBody state={gameState} me={me} close={() => setShown(false)} />
        </Dialog>
      )}
    </>
  )
}

function CampBody({ state: gameState, me, close }: { state: GameState; me: Me; close: () => void }) {
  const command = useCommand()
  const message = useNotify()
  const route = useCampaignRoute()
  const c = contentFor(gameState)
  const isGm = me.role === 'gm'
  const party = Object.values(gameState.characters).filter((f) => f.status === 'released')
  const talks = isGm ? readyTalks(c, gameState) : []
  const trade = !!gameState.shop || (gameState.loot ?? []).length > 0
  return (
    <div className="camp-body">
      <section>
        <h3>Die Gruppe rastet</h3>
        <ul className="list small">
          {party.map((f) => (
            <li key={f.id} className="line-row">
              <span className="grow">
                <strong>{f.creation.name.split(' ')[0]}</strong> <span className="muted small">Stufe {f.level}</span>
              </span>
              <span>{goldOf(gameState, f.id)} Gold</span>
            </li>
          ))}
          {party.length === 0 && <li className="hint">Noch keine freigegebene Figur.</li>}
        </ul>
        <p className="hint">Die Verletzungen der Kapitel sind geheilt. Ausrüstung ordnest du auf dem Reiter „Figuren“.</p>
        <button
          className="quiet"
          onClick={() => {
            close()
            if (route) navigate(buildCampaignPath(route.id, 'characters'))
          }}
        >
          Zu den Figuren
        </button>
      </section>
      {trade ? (
        <section>
          <h3>Laden und Beute</h3>
          <TradeBody state={gameState} me={me} />
        </section>
      ) : (
        isGm && <p className="hint">Kein Laden offen. Unter SL → Handel öffnest du einen oder verteilst Beute.</p>
      )}
      {talks.length > 0 && (
        <section>
          <h3>Unterstützungsgespräche bereit</h3>
          <ul className="list small">
            {talks.map((t) => (
              <li key={t.scene}>{c.scenes.get(t.scene)?.title ?? t.scene}</li>
            ))}
          </ul>
          <button
            className="quiet"
            onClick={() => {
              close()
              if (route) navigate(gmPath(route.id, 'bonds'))
            }}
          >
            Zu den Bindungen
          </button>
        </section>
      )}
      {newestEntry(gameState) && (
        <section>
          <h3>Zuletzt in der Chronik</h3>
          <p>
            <strong>{newestEntry(gameState)!.title}</strong>
          </p>
        </section>
      )}
      {isGm && (
        <div className="button-row">
          <button
            className="primary"
            onClick={async () => {
              message(await command({ type: 'break_camp' }))
              close()
            }}
          >
            Weiter – Lager abbrechen
          </button>
        </div>
      )}
    </div>
  )
}
