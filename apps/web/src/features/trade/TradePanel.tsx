/**
 * Loot and the shop for everyone: a chip shows up when loot waits or a shop is open; it opens the dialog where
 * players take loot, buy and sell for their own characters (the GM for any).
 */
import { useState } from 'react'
import { Select } from '../../components/Select.tsx'
import { goldOf, nameOfThing, priceOf, sellPriceOf, controllerOf, type GameState, type Me } from '@faden/game'
import { Dialog } from '../../components/Dialog.tsx'
import { useCommand, useNotify } from '../../lib/gameContext.tsx'
import { contentFor } from '../../lib/content.ts'

export function TradePanel({ state: gameState, me }: { state: GameState; me: Me }) {
  const [shown, setShown] = useState(false)
  const loot = gameState.loot ?? []
  const shop = gameState.shop
  if (loot.length === 0 && !shop) return null
  return (
    <>
      <button className="trade-chip" onClick={() => setShown(true)}>
        {shop ? `Laden: ${shop.name}` : 'Beute'}
        {loot.length > 0 && ` · ${loot.length} Beute`}
      </button>
      {shown && (
        <Dialog title={shop ? `Laden „${shop.name}“` : 'Beute'} onClose={() => setShown(false)} size="large" className="trade-dialog">
          <TradeBody state={gameState} me={me} />
        </Dialog>
      )}
    </>
  )
}

export function TradeBody({ state: gameState, me }: { state: GameState; me: Me }) {
  const command = useCommand()
  const message = useNotify()
  const c = contentFor(gameState)
  const mine = Object.values(gameState.characters).filter((f) => f.status === 'released' && (me.role === 'gm' || controllerOf(gameState, f.id) === me.id))
  const [who, setWho] = useState(mine[0]?.id ?? '')
  const f = gameState.characters[who] ?? mine[0]
  const loot = gameState.loot ?? []
  const shop = gameState.shop
  const run = async (b: Parameters<typeof command>[0]) => message(await command(b))
  if (!f) return <p className="hint">Du hast keine freigegebene Figur, die hier etwas nehmen oder kaufen könnte.</p>
  return (
    <div className="trade-body">
      <label>
        Für
        <Select value={f.id} onChange={(e) => setWho(e.target.value)}>
          {mine.map((x) => (
            <option key={x.id} value={x.id}>
              {x.creation.name.split(' ')[0]} – {goldOf(gameState, x.id)} Gold
            </option>
          ))}
        </Select>
      </label>
      <p className="trade-gold">
        <strong>{goldOf(gameState, f.id)} Gold</strong>
      </p>
      {loot.length > 0 && (
        <section>
          <h3>Beute</h3>
          <ul className="list small">
            {loot.map((item, i) => (
              <li key={i} className="line-row">
                <span className="grow">{nameOfThing(c, item)}</span>
                <button onClick={() => run({ type: 'claim_loot', index: i, character: f.id })}>Nehmen ({f.creation.name.split(' ')[0]})</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {shop && (
        <>
          <section>
            <h3>Kaufen</h3>
            <ul className="list small">
              {shop.stock.map((l) => {
                const price = priceOf(c, l.item) ?? 0
                const out = l.count !== null && l.count <= 0
                return (
                  <li key={l.item} className="line-row">
                    <span className="grow">
                      {nameOfThing(c, l.item)}
                      {l.count !== null && <span className="muted small"> ({l.count} da)</span>}
                    </span>
                    <span>{price} Gold</span>
                    <button disabled={out || goldOf(gameState, f.id) < price} onClick={() => run({ type: 'buy', character: f.id, item: l.item })}>
                      Kaufen
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
          <section>
            <h3>Verkaufen</h3>
            <ul className="list small">
              {f.inventory.map((item, i) => {
                const price = sellPriceOf(c, item)
                return (
                  <li key={`${item}-${i}`} className="line-row">
                    <span className="grow">{nameOfThing(c, item)}</span>
                    {price === null ? <span className="muted small">unverkäuflich</span> : <span>{price} Gold</span>}
                    <button disabled={price === null} onClick={() => run({ type: 'sell', character: f.id, index: i })}>
                      Verkaufen
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
