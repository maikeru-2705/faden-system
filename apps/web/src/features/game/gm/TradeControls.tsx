/** GM: hand out gold, put loot in the pool, open and close a shop. */
import { useState } from 'react'
import { Select } from '../../../components/Select.tsx'
import { priceOf, type Command, type GameState } from '@faden/game'
import { contentFor } from '../../../lib/content.ts'

export function TradeControls({ state: gameState, execute }: { state: GameState; execute: (b: Command) => Promise<void> }) {
  const c = contentFor(gameState)
  const people = Object.values(gameState.characters).filter((f) => f.status === 'released')
  const things = [...c.items.values(), ...[...c.weapons.values()].filter((w) => !w.natural && !w.spell)]
  const forSale = things.filter((t) => priceOf(c, t.id) !== null)
  const [who, setWho] = useState('')
  const [amount, setAmount] = useState(50)
  const [loot, setLoot] = useState('')
  const [name, setName] = useState('Händler')
  const [stock, setStock] = useState<Record<string, number | null>>({})
  const shop = gameState.shop
  return (
    <section className="panel">
      <h2>Gold</h2>
      <div className="raster-2">
        <label>
          An
          <Select value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">alle</option>
            {people.map((f) => (
              <option key={f.id} value={f.id}>
                {f.creation.name.split(' ')[0]} ({f.gold ?? 0})
              </option>
            ))}
          </Select>
        </label>
        <label>
          Menge (negativ nimmt weg)
          <input type="number" value={amount} onChange={(e) => setAmount(Math.round(Number(e.target.value) || 0))} />
        </label>
      </div>
      <button disabled={!amount || people.length === 0} onClick={() => execute({ type: 'grant_gold', character: who || null, amount })}>
        Gold geben
      </button>

      <h2>Beute</h2>
      <p className="hint">Im Haufen: {(gameState.loot ?? []).length}. Die Spieler nehmen sich ihren Teil selbst.</p>
      <label>
        Beute hinzufügen
        <Select
          value={loot}
          onChange={(e) => {
            const v = e.target.value
            setLoot('')
            if (v) void execute({ type: 'add_loot', items: [v] })
          }}
        >
          <option value="">wählen …</option>
          {things.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </label>

      <h2>Laden</h2>
      {shop ? (
        <>
          <p>
            Offen: <strong>{shop.name}</strong> ({shop.stock.length} Waren)
          </p>
          <button onClick={() => execute({ type: 'close_shop' })}>Laden schließen</button>
        </>
      ) : forSale.length === 0 ? (
        <p className="hint">Noch nichts hat einen Preis. In der Werkstatt unter „Waffen“ und „Gegenstände“ Preise eintragen.</p>
      ) : (
        <>
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </label>
          <fieldset className="statuses-choice">
            <legend>Waren (Zahl = Vorrat, leer = unbegrenzt)</legend>
            {forSale.map((t) => (
              <label key={t.id} className="check">
                <input
                  type="checkbox"
                  checked={t.id in stock}
                  onChange={(e) =>
                    setStock((cur) => {
                      const { [t.id]: _gone, ...rest } = cur
                      return e.target.checked ? { ...rest, [t.id]: null } : rest
                    })
                  }
                />
                {t.name} ({priceOf(c, t.id)} Gold)
                {t.id in stock && (
                  <input
                    type="number"
                    min={1}
                    max={99}
                    className="stock-count"
                    aria-label={`Vorrat ${t.name}`}
                    value={stock[t.id] ?? ''}
                    onChange={(e) => setStock((cur) => ({ ...cur, [t.id]: e.target.value === '' ? null : Math.max(1, Math.round(Number(e.target.value))) }))}
                  />
                )}
              </label>
            ))}
          </fieldset>
          <button
            className="primary"
            disabled={!name.trim() || Object.keys(stock).length === 0 || !!gameState.encounter}
            onClick={() => execute({ type: 'open_shop', name: name.trim(), stock: Object.entries(stock).map(([item, count]) => ({ item, count })) })}
          >
            Laden öffnen
          </button>
        </>
      )}
    </section>
  )
}
