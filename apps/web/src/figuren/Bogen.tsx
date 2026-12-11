/** Figurenbogen (06 M2): Werte, Kampfwerte, Ränge, Fähigkeiten, Inventar, Klassenwechsel, SL-Werkzeuge. */
import { useState } from 'react'
import { api } from '../api.ts'
import { CritImageManager } from '../Ausschnitt.tsx'
import { classCap, CLASS_TIERS, SLOTS, LEVEL_FROM, type Content, type CharClass } from '@faden/content'
import { MOVEMENT_RANK_TYPES, STAT_KEYS, WEAPON_TYPES, type MovementRankType, type WeaponType } from '@faden/rules'
import { classUnlocked, withClassFloor, type Command, type CharacterState, type GameState } from '@faden/game'
import { MOVEMENT_TYPE_NAME, sheetData, sheetMarkdown, abilitySource, WEAPON_TYPE_NAME, STAT_LABEL, type Entry, type AbilitiesData } from './bogen.ts'
import { explanation, torporTooltip, STAT_EXPLANATION } from '../erklaerungen.ts'
import { characterImageKey } from '@faden/shared'

interface Props {
  c: Content
  state: GameState
  f: CharacterState
  isGm: boolean
  isOwner: boolean
  command: (b: Command) => Promise<string | null>
}

const LEVEL_NAME: Record<string, string> = {
  base: 'Grund',
  beginner: 'Anfänger',
  specialist: 'Spezialist',
  advanced: 'Fortgeschritten',
  master: 'Meister',
}

export function Sheet({
  c,
  state: gameState,
  f,
  isGm: isGm,
  isOwner: isOwner,
  command: command,
  image: image,
  images: images,
}: Props & { image?: number; images: Record<string, number> }) {
  const d = sheetData(c, f)
  const [message, setMessage] = useState<string | null>(null)
  const may = isGm || isOwner
  const camp = !gameState.encounter
  const off = async (b: Command) => setMessage(await command(b))

  const download = () => {
    const blob = new Blob([sheetMarkdown(c, f)], { type: 'text/markdown;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${f.creation.name}.md`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <div className="bow">
      <header className="bogen-kopf">
        <Portrait f={f} image={image} may={may && f.status === 'released'} message={setMessage} />
        {may && f.status === 'released' && (
          <CritImageManager base={characterImageKey(f.id)} images={images} state={gameState} command={command} message={setMessage} />
        )}
        <div className="wachsen">
          <h1>{d.name}</h1>
          <p className="hinweis">
            {d.classId} · Stufe {d.level} · {d.background} · {d.origin} · gespielt von {f.ownerName}
          </p>
          {f.chapter && (
            <p className="kapitel-zeile">
              Seit dem letzten Lager: HP {f.chapter.hp}
              {f.chapter.wounds > 0 && (
                <span className="abzeichen enemy">
                  {f.chapter.wounds} {f.chapter.wounds === 1 ? 'Wunde' : 'Wunden'} (−{f.chapter.wounds * 20} % max HP)
                </span>
              )}
              {f.chapter.torpor > 0 && (
                <span className="abzeichen erklaert" title={torporTooltip(f.chapter.torpor)}>
                  Erstarrung {f.chapter.torpor}
                </span>
              )}
            </p>
          )}
        </div>
        <div className="ep-leiste" role="meter" aria-label="Erfahrung" aria-valuemin={0} aria-valuemax={100} aria-valuenow={d.exp}>
          <span>EP {d.exp}/100</span>
          <div className="ep-balken">
            <div style={{ width: `${Math.min(100, d.exp)}%` }} />
          </div>
        </div>
        <button onClick={download}>Als Markdown herunterladen</button>
      </header>
      {message && (
        <p className="warn" role="alert">
          {message}
        </p>
      )}
      {f.creation.description && <p className="bogen-beschreibung">{f.creation.description}</p>}

      <div className="bogen-raster">
        <section className="panel">
          <h2>Werte</h2>
          <table className="werte-tabelle">
            <thead>
              <tr>
                <th />
                <th>Wert</th>
                <th title="persönlicher Wert + Klassenmodifikator">Zusammensetzung</th>
                <th>Grenze</th>
                {may && <th>Wachstum</th>}
              </tr>
            </thead>
            <tbody>
              {d.stats.map((w) => (
                <tr key={w.k}>
                  <th className="erklaert" title={STAT_EXPLANATION[w.k]}>
                    {STAT_LABEL[w.k]}
                  </th>
                  <td className={`zahl gross ${w.shown >= w.limit ? 'am-limit' : ''}`}>{w.shown}</td>
                  <td className="zahl hinweis">
                    {w.personal}
                    {w.mod ? ` ${w.mod > 0 ? '+' : '−'} ${Math.abs(w.mod)}` : ''}
                  </td>
                  <td className="zahl hinweis">{w.limit}</td>
                  {may && <td className="zahl hinweis">{w.growthRates} %</td>}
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
          <p className="hinweis">Fertigkeiten: {d.skills.join(', ') || '–'}</p>
        </section>

        <section className="panel">
          <h2>Ränge</h2>
          <ul className="liste klein">
            {d.ranks.map((r) => (
              <li key={r.kind} className="rang-zeile">
                <span>
                  {WEAPON_TYPE_NAME[r.kind]}
                  {r.talent ? ' ★' : ''}
                </span>
                <strong>{r.rank}</strong>
                <span className="rang-balken" title={r.next ? `${r.exp}/${r.next} Rang-EP` : `${r.exp} Rang-EP (höchster Rang)`}>
                  <span style={{ width: `${r.next ? Math.min(100, (r.exp / r.next) * 100) : 100}%` }} />
                </span>
                {r.unlocking && (r.exp > 0 || r.talent) && <span className="hinweis rang-frei">{r.unlocking}</span>}
              </li>
            ))}
          </ul>
          <p className="hinweis">★ = Talent</p>
          <h3>Bewegungsränge</h3>
          <ul className="liste klein">
            {d.movementRanks.map((r) => (
              <li key={r.kind} className="rang-zeile">
                <span>{MOVEMENT_TYPE_NAME[r.kind]}</span>
                <strong>{r.rank}</strong>
                <span className="rang-balken" title={r.next ? `${r.exp}/${r.next} Rang-EP` : `${r.exp} Rang-EP (höchster Rang)`}>
                  <span style={{ width: `${r.next ? Math.min(100, (r.exp / r.next) * 100) : 100}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </section>

        <Abilities c={c} d={d} character={f.id} may={may && f.status === 'released'} camp={camp} isGm={isGm} off={off} />

        <Inventory c={c} state={gameState} f={f} may={may} camp={camp} off={off} />
        <ClassChange c={c} f={f} may={may} camp={camp} isGm={isGm} off={off} />
        {isGm && <GmTools c={c} f={f} camp={camp} off={off} />}
      </div>
    </div>
  )
}

/**
 * Fähigkeiten und Kampftechniken (E-111): persönlich und Klasse gelten immer; aus dem Gelernten
 * belegt man im Lager 5 Fähigkeiten- und 3 Kunst-Slots. Die SL kann verleihen und entziehen.
 */
export function Abilities({
  c,
  d,
  character: character,
  may: may,
  camp: camp,
  isGm: isGm,
  off: off,
}: {
  c: Content
  d: AbilitiesData
  character: string
  may: boolean
  camp: boolean
  isGm: boolean
  off: (b: Command) => Promise<void>
}) {
  const [choice, setChoice] = useState<{ abilities: string[]; arts: string[] } | null>(null)
  const canChoose = may && (camp || isGm)
  const active = (kind: 'abilities' | 'arts', id: string) =>
    choice ? choice[kind].includes(id) : (kind === 'abilities' ? d.learned : d.arts).find((x) => x.id === id)?.off
  const toggle = (kind: 'abilities' | 'arts', id: string) =>
    setChoice((w) => {
      const base = w ?? { abilities: d.learned.filter((x) => x.off).map((x) => x.id), arts: d.arts.filter((x) => x.off).map((x) => x.id) }
      const list = base[kind]
      return { ...base, [kind]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] }
    })
  const num = (kind: 'abilities' | 'arts') => (choice ? choice[kind].length : (kind === 'abilities' ? d.learned : d.arts).filter((x) => x.off).length)
  const max = { abilities: SLOTS.abilities, arts: d.artSlots }
  const tooMany = num('abilities') > max.abilities || num('arts') > max.arts

  const map = (x: Entry, kind: 'abilities' | 'arts' | null) => {
    const an = kind ? !!active(kind, x.id) : true
    const contentData = (
      <>
        <span className="faeh-name">
          <strong>{x.name}</strong>
          <span className="abzeichen">{x.source}</span>
        </span>
        <span className="faeh-text">{x.description}</span>
      </>
    )
    return (
      <li key={x.id} className={`faeh-karte ${an ? 'an' : 'aus'} ${kind && canChoose ? 'waehlbar' : ''}`}>
        {kind && canChoose ? (
          <label className="faeh-inhalt" title={an ? 'Klicken zum Ablegen' : 'Klicken zum Ausrüsten'}>
            <input type="checkbox" checked={an} onChange={() => toggle(kind, x.id)} aria-label={`${x.name} ausrüsten`} />
            {contentData}
          </label>
        ) : (
          <div className="faeh-inhalt">{contentData}</div>
        )}
        {isGm && kind && (
          <button
            className="leise klein faeh-entziehen"
            aria-label={`${x.name} entziehen`}
            title="Der Figur wegnehmen (rückgängig über „verleihen“)"
            onClick={() => void off({ type: 'grant_ability', character: character, kind: kind === 'arts' ? 'art' : 'ability', id: x.id, revoke: true })}
          >
            Entziehen
          </button>
        )}
      </li>
    )
  }

  const column = (kind: 'abilities' | 'arts', trackTitle: string, empty: string) => {
    const all = kind === 'abilities' ? d.learned : d.arts
    const inside = all.filter((x) => active(kind, x.id))
    const rest = all.filter((x) => !active(kind, x.id))
    const free = Math.max(0, max[kind] - inside.length)
    return (
      <div className="faeh-spalte">
        <h3>
          {trackTitle}{' '}
          <span className={`faeh-zaehler ${inside.length > max[kind] ? 'warn' : ''}`}>
            {inside.length}/{max[kind]}
          </span>
        </h3>
        {all.length === 0 ? (
          <p className="hinweis">{empty}</p>
        ) : (
          <>
            <ul className="faeh-gitter faeh-slots">
              {inside.map((x) => map(x, kind))}
              {Array.from({ length: free }, (_, i) => (
                <li key={`frei${i}`} className="faeh-karte leer" aria-label="freier Slot">
                  frei
                </li>
              ))}
            </ul>
            {rest.length > 0 && (
              <>
                <h4>Gelernt, nicht ausgerüstet ({rest.length})</h4>
                <ul className="faeh-gitter">{rest.map((x) => map(x, kind))}</ul>
              </>
            )}
          </>
        )}
      </div>
    )
  }

  return (
    <section className="panel faehigkeiten-panel">
      <div className="faeh-kopf">
        <h2>Fähigkeiten und Kampftechniken</h2>
        {canChoose && !choice && <span className="hinweis">Karte anklicken zum Aus- oder Ablegen.</span>}
        {may && !canChoose && <span className="hinweis">Ausrüsten geht im Lager.</span>}
      </div>
      <h3>Immer aktiv</h3>
      <ul className="faeh-gitter faeh-immer">
        {map(d.personal, null)}
        {d.classAbility && map(d.classAbility, null)}
        {d.more.map((x) => map(x, null))}
      </ul>
      <div className="faeh-spalten">
        {column('abilities', 'Fähigkeiten', 'Noch nichts gelernt. Meisterungen (Klassen-EP) und Waffenränge bringen neue Fähigkeiten.')}
        {column('arts', 'Kampftechniken', 'Noch keine. Ab Waffenrang D lernt man die erste Technik.')}
      </div>
      {choice && (
        <div className="knopf-reihe faeh-leiste">
          <button
            className="primaer"
            disabled={tooMany}
            onClick={async () => {
              await off({ type: 'equip_abilities', character: character, abilities: choice.abilities, arts: choice.arts })
              setChoice(null)
            }}
          >
            Ausrüstung übernehmen
          </button>
          <button className="leise" onClick={() => setChoice(null)}>
            Verwerfen
          </button>
          {tooMany && <span className="warn">Zu viele gewählt.</span>}
        </div>
      )}
      {isGm && <Grant c={c} character={character} off={off} />}
    </section>
  )
}

/** SL: eine Fähigkeit oder Kampfkunst verleihen (Story, Lore, eigene aus der Werkstatt). */
function Grant({ c, character: character, off: off }: { c: Content; character: string; off: (b: Command) => Promise<void> }) {
  const [value, setValue] = useState('')
  const abilities = [...c.abilities.values()].filter((x) => x.source !== 'class' && x.id !== 'eigene').sort((a, b) => a.name.localeCompare(b.name, 'de'))
  const arts = [...c.combatArts.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'))
  return (
    <form
      className="zeile"
      onSubmit={(e) => {
        e.preventDefault()
        const [kind, id] = value.split(':') as ['ability' | 'art', string]
        if (id) void off({ type: 'grant_ability', character: character, kind: kind, id }).then(() => setValue(''))
      }}
    >
      <select value={value} onChange={(e) => setValue(e.target.value)} aria-label="Verleihen">
        <option value="">Verleihen …</option>
        <optgroup label="Fähigkeiten">
          {abilities.map((x) => (
            <option key={x.id} value={`ability:${x.id}`}>
              {x.name} ({abilitySource(c, x.id)})
            </option>
          ))}
        </optgroup>
        <optgroup label="Kampftechniken">
          {arts.map((k) => (
            <option key={k.id} value={`art:${k.id}`}>
              {k.name} ({WEAPON_TYPE_NAME[k.kind]} {k.rank})
            </option>
          ))}
        </optgroup>
      </select>
      <button type="submit" disabled={!value}>
        Verleihen
      </button>
    </form>
  )
}

function Inventory({
  c,
  state: gameState,
  f,
  may: may,
  camp: camp,
  off: off,
}: {
  c: Content
  state: GameState
  f: CharacterState
  may: boolean
  camp: boolean
  off: (b: Command) => void
}) {
  const d = sheetData(c, f)
  return (
    <section className="panel">
      <h2>Inventar ({f.inventory.length}/5)</h2>
      <ul className="liste">
        {d.inventory.map((x, i) => (
          <li key={`${x.id}${i}`} className="item">
            <span>
              <strong>{x.name}</strong>
              {i === 0 && ' (ausgerüstet)'}
              <br />
              <span className="hinweis">{x.info}</span>
            </span>
            {may && camp && (
              <span className="knopf-reihe">
                {i > 0 && <button onClick={() => off({ type: 'inventory', character: f.id, action: 'equip', index: i })}>Ausrüsten</button>}
                {f.inventory.length > 1 && (
                  <button onClick={() => off({ type: 'inventory', character: f.id, action: 'unequip', index: i })}>In den Konvoi</button>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
      <h2>Konvoi der Gruppe ({gameState.konvoi.length})</h2>
      {gameState.konvoi.length === 0 ? (
        <p className="hinweis">Leer.</p>
      ) : (
        <ul className="liste klein">
          {gameState.konvoi.map((id, i) => (
            <li key={`${id}${i}`} className="item">
              <span>{c.weapons.get(id)?.name ?? c.items.get(id)?.name ?? id}</span>
              {may && camp && f.inventory.length < 5 && (
                <button onClick={() => off({ type: 'inventory', character: f.id, action: 'take', index: i })}>Nehmen</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!camp && <p className="hinweis">Tauschen geht im Lager (wenn keine Begegnung läuft).</p>}
    </section>
  )
}

function ClassChange({
  c,
  f,
  may: may,
  camp: camp,
  isGm: isGm,
  off: off,
}: {
  c: Content
  f: CharacterState
  may: boolean
  camp: boolean
  isGm: boolean
  off: (b: Command) => void
}) {
  const [preview, setPreview] = useState<string | null>(null)
  const classes = [...c.classes.values()].filter((k) => k.level !== 'lore')
  const current = c.classes.get(f.classId)!
  const target = preview ? c.classes.get(preview) : undefined
  return (
    <section className="panel klassen-panel">
      <h2>Klasse</h2>
      <p>
        Aktuell: <strong>{current.name}</strong> ({LEVEL_NAME[current.level]}) · Klassen-EP {f.classExp[f.classId] ?? 0}
      </p>
      {target && (
        <div className="vorschau-klasse">
          <h3>
            {current.name} → {target.name}
          </h3>
          <ClassComparison f={f} current={current} target={target} />
          <div className="knopf-reihe">
            <button
              className="primaer"
              disabled={!camp || !may}
              onClick={() => {
                off({ type: 'change_class', character: f.id, classId: target.id })
                setPreview(null)
              }}
            >
              {target.name} werden
            </button>
            <button className="leise" onClick={() => setPreview(null)}>
              Abbrechen
            </button>
          </div>
        </div>
      )}
      {CLASS_TIERS.filter((s) => s !== 'lore').map((level) => {
        const list = classes.filter((k) => k.level === level)
        return (
          <details key={level} open={LEVEL_FROM[level] <= f.level}>
            <summary>
              {LEVEL_NAME[level]} (ab Stufe {LEVEL_FROM[level]})
            </summary>
            <ul className="liste klein">
              {list.map((k) => {
                const free = classUnlocked(c, f, k.id)
                return (
                  <li key={k.id} className="klassen-zeile">
                    <button
                      className={`zonen-knopf ${k.id === f.classId ? 'gewaehlt' : ''}`}
                      disabled={k.id === f.classId || (!free.free && !isGm)}
                      onClick={() => setPreview(k.id)}
                    >
                      {k.name}
                    </button>
                    <span className="hinweis">{k.id === f.classId ? 'aktuell' : free.free ? 'frei' : free.reason}</span>
                  </li>
                )
              })}
            </ul>
          </details>
        )
      })}
      {!camp && <p className="hinweis">Klassen wechseln geht im Lager.</p>}
    </section>
  )
}

function GmTools({ c, f, camp: camp, off: off }: { c: Content; f: CharacterState; camp: boolean; off: (b: Command) => void }) {
  const [ep, setEp] = useState(20)
  const [reason, setReason] = useState('Meilenstein')
  const [kind, setKind] = useState<WeaponType | MovementRankType>(f.creation.talents[0] ?? 'sword')
  const [amount, setAmount] = useState(5)
  const [master, setMaster] = useState('')
  const [remove, setRemove] = useState(false)
  const weapons = [...c.weapons.values()].filter((w) => !w.natural)
  const [item, setItem] = useState(weapons[0]?.id ?? '')
  const masterClasses = [...c.classes.values()].filter((k) => k.level === 'master' && !f.storyUnlocked.includes(k.id))
  return (
    <section className="panel">
      <h2>Spielleitung</h2>
      <form
        className="zeile"
        onSubmit={(e) => {
          e.preventDefault()
          off({ type: 'grant_exp', characters: [f.id], amount: ep, reason: reason })
        }}
      >
        <input type="number" min={1} max={1000} value={ep} onChange={(e) => setEp(Number(e.target.value) || 0)} aria-label="EP" className="schmal" />
        <input value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Grund" />
        <button type="submit">EP geben</button>
      </form>
      <form
        className="zeile"
        onSubmit={(e) => {
          e.preventDefault()
          off({ type: 'training', character: f.id, kind: kind, amount: amount })
        }}
      >
        <select value={kind} onChange={(e) => setKind(e.target.value as WeaponType | MovementRankType)} aria-label="Waffen- oder Bewegungsart">
          {WEAPON_TYPES.map((a) => (
            <option key={a} value={a}>
              {WEAPON_TYPE_NAME[a]}
            </option>
          ))}
          {MOVEMENT_RANK_TYPES.map((a) => (
            <option key={a} value={a}>
              {MOVEMENT_TYPE_NAME[a]}
            </option>
          ))}
        </select>
        <input type="number" min={1} max={20} value={amount} onChange={(e) => setAmount(Number(e.target.value) || 0)} aria-label="Rang-EP" className="schmal" />
        <button type="submit" disabled={!camp} title={camp ? 'Rang-EP für diese Waffenart' : 'Nur im Lager: erst die laufende Begegnung beenden'}>
          Training
        </button>
      </form>
      {!camp && (
        <p className="hinweis">Training (Rang-EP) geht nur im Lager. Erst die laufende Begegnung abschließen (Spiel → SL → Runde). „EP geben“ geht immer.</p>
      )}
      <form
        className="zeile"
        onSubmit={(e) => {
          e.preventDefault()
          off({ type: 'give_item', character: f.id, item: item })
        }}
      >
        <select value={item} onChange={(e) => setItem(e.target.value)} aria-label="Gegenstand">
          <optgroup label="Gegenstände">
            {[...c.items.values()].map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Waffen">
            {weapons.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({WEAPON_TYPE_NAME[w.kind]} {w.rank})
              </option>
            ))}
          </optgroup>
        </select>
        <button type="submit">Geben</button>
      </form>
      {masterClasses.length > 0 && (
        <form
          className="zeile"
          onSubmit={(e) => {
            e.preventDefault()
            if (master) off({ type: 'unlock_story', character: f.id, classId: master })
          }}
        >
          <select value={master} onChange={(e) => setMaster(e.target.value)} aria-label="Meisterklasse">
            <option value="">Story-Bedingung für Meisterklasse …</option>
            {masterClasses.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
          <button type="submit" disabled={!master}>
            Erfüllt
          </button>
        </form>
      )}
      {!remove ? (
        <button className="leise" onClick={() => setRemove(true)}>
          Figur löschen …
        </button>
      ) : (
        <div className="knopf-reihe">
          <span className="warn">„{f.creation.name}“ löschen? Rückgängig nur über „Letzten Schritt zurücknehmen“.</span>
          <button onClick={() => off({ type: 'delete_character', character: f.id })}>Ja, löschen</button>
          <button className="leise" onClick={() => setRemove(false)}>
            Abbrechen
          </button>
        </div>
      )}
    </section>
  )
}

/** Unterschied als farbige Marke: grün = steigt, rot = sinkt. */
function Delta({ d, unit: unit = '' }: { d: number; unit?: string }) {
  if (d === 0) return <span className="delta gleich">–</span>
  return (
    <span className={`delta ${d > 0 ? 'plus' : 'minus'}`}>
      {d > 0 ? '▲ +' : '▼ −'}
      {Math.abs(d)}
      {unit}
    </span>
  )
}

/** Vorher/Nachher beim Klassenwechsel: Werte (mit Klassenboden), Grenzen und Wachstum (persönlich + Klasse). */
function ClassComparison({ f, current: current, target: target }: { f: CharacterState; current: CharClass; target: CharClass }) {
  const laterOn = withClassFloor(f.stats, target)
  const shown = (stats: typeof f.stats, k: CharClass, st: (typeof STAT_KEYS)[number]) => Math.min(stats[st] + (k.modifiers[st] ?? 0), classCap(k, st))
  const growthRates = (k: CharClass, st: (typeof STAT_KEYS)[number]) => Math.max(0, f.creation.growthRates[st] + (k.growthRates[st] ?? 0))
  return (
    <>
      <table className="werte-tabelle klein vergleich">
        <thead>
          <tr>
            <th />
            <th>Wert</th>
            <th />
            <th>Grenze</th>
            <th />
            <th>Wachstum</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {STAT_KEYS.map((st) => {
            const w0 = shown(f.stats, current, st)
            const w1 = shown(laterOn, target, st)
            const g0 = classCap(current, st)
            const g1 = classCap(target, st)
            const p0 = growthRates(current, st)
            const p1 = growthRates(target, st)
            return (
              <tr key={st}>
                <th>{STAT_LABEL[st]}</th>
                <td className="zahl">
                  {w0} → <strong>{w1}</strong>
                </td>
                <td>
                  <Delta d={w1 - w0} />
                </td>
                <td className="zahl hinweis">
                  {g0} → {g1}
                </td>
                <td>
                  <Delta d={g1 - g0} />
                </td>
                <td className="zahl">
                  {p0} → <strong>{p1}</strong> %
                </td>
                <td>
                  <Delta d={p1 - p0} unit=" %" />
                </td>
              </tr>
            )
          })}
          <tr>
            <th>Mov</th>
            <td className="zahl">
              {current.mov} → <strong>{target.mov}</strong>
            </td>
            <td>
              <Delta d={target.mov - current.mov} />
            </td>
            <td colSpan={4} />
          </tr>
        </tbody>
      </table>
      <p className="hinweis">
        Wachstum = persönlich + Klasse. Waffen: {[...target.weapons.main, ...target.weapons.beside].map((a: WeaponType) => WEAPON_TYPE_NAME[a]).join(', ')} ·{' '}
        {target.movementType}
        {STAT_KEYS.some((st) => laterOn[st] > f.stats[st]) ? ' · Klassenboden hebt Werte an' : ''}
      </p>
    </>
  )
}

/** Porträt der Figur: für Kampfszene und Marke (E-81); Besitzer und SL können es selbst setzen (E-94). */
function Portrait({ f, image: image, may: may, message: message }: { f: Props['f']; image?: number; may: boolean; message: (t: string | null) => void }) {
  const key = characterImageKey(f.id)
  return (
    <div className="portraet">
      <div className="portraet-bild">
        {image ? <img src={`/api/images/${key}?v=${image}`} alt={`Bild von ${f.creation.name}`} /> : <span>{f.creation.name[0] ?? '?'}</span>}
      </div>
      {may && (
        <div className="portraet-knoepfe">
          <label className="knopf-datei">
            {image ? 'Bild ändern' : 'Bild wählen'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={async (ev) => {
                const file = ev.target.files?.[0]
                ev.target.value = ''
                if (!file) return
                try {
                  await api.uploadImage(key, file)
                  message(null)
                } catch (err) {
                  message((err as Error).message)
                }
              }}
            />
          </label>
          {image ? (
            <button className="leise" onClick={() => api.deleteImage(key).catch((err: Error) => message(err.message))}>
              Entfernen
            </button>
          ) : null}
        </div>
      )}
    </div>
  )
}
