/** Character sheet (06 M2): stats, combat stats, ranks, abilities, inventory, class change, GM tools. */
import { NoteLinkButton } from '../vault/VaultPicker.tsx'
import { BondList } from '../bonds/BondList.tsx'
import { GameIcon } from '../../components/GameIcon.tsx'
import { WEAPON_TYPE_ICON, inventoryIcon } from '../../lib/gameIcons.ts'
import { ConfirmButton } from '../../components/ConfirmButton.tsx'
import { SaveToVaultButton, VAULT_FOLDER } from '../vault/SaveToVault.tsx'
import { safeName } from '../vault/vaultFs.ts'
import { VaultImageButton } from '../vault/VaultPicker.tsx'
import { useCommand } from '../../lib/gameContext.tsx'
import { useState } from 'react'
import { api, inCampaign } from '../../lib/api.ts'
import { CritImageManager } from '../../components/Crop.tsx'
import {
  classCap,
  CLASS_TIERS,
  SLOTS,
  LEVEL_FROM,
  type Content,
  type CharClass,
  MOVEMENT_RANK_LABEL,
  WEAPON_TYPE_LABEL,
  CLASS_TIER_LABEL,
} from '@faden/content'
import { MOVEMENT_RANK_TYPES, STAT_KEYS, WEAPON_TYPES, type MovementRankType, type WeaponType } from '@faden/rules'
import { classUnlocked, withClassFloor, type Command, type CharacterState, type GameState } from '@faden/game'
import { sheetData, sheetMarkdown, abilitySource, STAT_LABEL, type Entry, type AbilitiesData } from './sheetData.ts'
import { explanation, STAT_EXPLANATION } from '../../lib/explanations.ts'
import { characterImageKey } from '@faden/shared'

interface Props {
  c: Content
  state: GameState
  f: CharacterState
  isGm: boolean
  isOwner: boolean
}

export function Sheet({ c, state: gameState, f, isGm, isOwner, image }: Props & { image?: number }) {
  const command = useCommand()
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
      <header className="sheet-header">
        <div className="sheet-portrait">
          <Portrait f={f} image={image} may={may && f.status === 'released'} message={setMessage} />
          <span className="level-badge" aria-label={`Stufe ${d.level}`}>
            <small>Stufe</small>
            {d.level}
          </span>
        </div>
        <div className="sheet-identity">
          <h1>{d.name}</h1>
          <p className="sheet-facts">
            <strong>{d.classId}</strong>
            <span>{d.background}</span>
            <span>{d.origin}</span>
          </p>
          <p className="muted small">Gespielt von {f.ownerName}</p>
          {f.chapter && (
            <p className="chapter-line-row">
              Seit dem letzten Lager: HP {f.chapter.hp}
              {f.chapter.wounds > 0 && (
                <span className="badge enemy">
                  {f.chapter.wounds} {f.chapter.wounds === 1 ? 'Wunde' : 'Wunden'} (−{f.chapter.wounds * 20} % max HP)
                </span>
              )}
            </p>
          )}
        </div>
        <div className="sheet-vitals">
          <div className="xp-strip" role="meter" aria-label="Erfahrung" aria-valuemin={0} aria-valuemax={d.expNext} aria-valuenow={d.exp}>
            <span>
              Erfahrung <strong>{d.exp}</strong>/{d.expNext}
            </span>
            <div className="xp-bar">
              <div style={{ width: `${Math.min(100, (d.exp / d.expNext) * 100)}%` }} />
            </div>
          </div>
          <p className="gold-line">
            <GameIcon name="shiny-purse" size={18} />
            <strong>{f.gold ?? 0}</strong> Gold
          </p>
        </div>
        <div className="sheet-tools">
          {may && f.status === 'released' && <CritImageManager base={characterImageKey(f.id)} state={gameState} message={setMessage} />}
          <button className="quiet" onClick={download}>
            Als Markdown herunterladen
          </button>
          <SaveToVaultButton path={`${VAULT_FOLDER}/Figuren/${safeName(f.creation.name)}.md`} text={() => sheetMarkdown(c, f)} replace />
          <NoteLinkButton kind="characters" id={f.id} name={f.creation.name} />
        </div>
      </header>
      {message && (
        <p className="warn" role="alert">
          {message}
        </p>
      )}
      {f.creation.description && <p className="sheet-description">{f.creation.description}</p>}

      <div className="sheet-raster">
        <section className="panel">
          <h2>Werte</h2>
          <table className="stats-table">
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
                  <th className="explained" title={STAT_EXPLANATION[w.k]}>
                    {STAT_LABEL[w.k]}
                  </th>
                  <td className={`number large ${w.shown >= w.limit ? 'at-limit' : ''}`}>{w.shown}</td>
                  <td className="number hint">
                    {w.personal}
                    {w.mod ? ` ${w.mod > 0 ? '+' : '−'} ${Math.abs(w.mod)}` : ''}
                  </td>
                  <td className="number hint">{w.limit}</td>
                  {may && <td className="number hint">{w.growthRates} %</td>}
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
          <p className="hint">Fertigkeiten: {d.skills.join(', ') || '–'}</p>
        </section>

        <BondList state={gameState} character={f.id} />
        <section className="panel">
          <h2>Ränge</h2>
          <ul className="list small">
            {d.ranks.map((r) => (
              <li key={r.kind} className="rank-line-row">
                <span>
                  <GameIcon name={WEAPON_TYPE_ICON[r.kind]} size={16} /> {WEAPON_TYPE_LABEL[r.kind]}
                  {r.talent ? ' ★' : ''}
                </span>
                <strong>{r.rank}</strong>
                <span className="rank-bar" title={r.next ? `${r.exp}/${r.next} Rang-EP` : `${r.exp} Rang-EP (höchster Rang)`}>
                  <span style={{ width: `${r.next ? Math.min(100, (r.exp / r.next) * 100) : 100}%` }} />
                </span>
                {r.unlocking && (r.exp > 0 || r.talent) && <span className="hint rank-free">{r.unlocking}</span>}
              </li>
            ))}
          </ul>
          <p className="hint">★ = Talent</p>
          <h3>Bewegungsränge</h3>
          <ul className="list small">
            {d.movementRanks.map((r) => (
              <li key={r.kind} className="rank-line-row">
                <span>{MOVEMENT_RANK_LABEL[r.kind]}</span>
                <strong>{r.rank}</strong>
                <span className="rank-bar" title={r.next ? `${r.exp}/${r.next} Rang-EP` : `${r.exp} Rang-EP (höchster Rang)`}>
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
 * Abilities and combat arts (E-111): personal and class always apply; from the learned ones
 * one fills 5 ability and 3 art slots in camp. The GM can grant and revoke.
 */
export function Abilities({
  c,
  d,
  character,
  may,
  camp,
  isGm,
  off,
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
        <span className="ability-name">
          <strong>{x.name}</strong>
          <span className="badge">{x.source}</span>
        </span>
        <span className="ability-text">{x.description}</span>
      </>
    )
    return (
      <li key={x.id} className={`ability-card ${an ? 'on' : 'off'} ${kind && canChoose ? 'selectable' : ''}`}>
        {kind && canChoose ? (
          <label className="ability-content" title={an ? 'Klicken zum Ablegen' : 'Klicken zum Ausrüsten'}>
            <input type="checkbox" checked={an} onChange={() => toggle(kind, x.id)} aria-label={`${x.name} ausrüsten`} />
            {contentData}
          </label>
        ) : (
          <div className="ability-content">{contentData}</div>
        )}
        {isGm && kind && (
          <button
            className="quiet small ability-drain"
            aria-label={`${x.name} entziehen`}
            title="Der Figur wegnehmen (rückgängig über „verleihen“)"
            onClick={() => void off({ type: 'grant_ability', character, kind: kind === 'arts' ? 'art' : 'ability', id: x.id, revoke: true })}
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
      <div className="ability-column">
        <h3>
          {trackTitle}{' '}
          <span className={`ability-counter ${inside.length > max[kind] ? 'warn' : ''}`}>
            {inside.length}/{max[kind]}
          </span>
        </h3>
        {all.length === 0 ? (
          <p className="hint">{empty}</p>
        ) : (
          <>
            <ul className="ability-grid ability-slots">
              {inside.map((x) => map(x, kind))}
              {Array.from({ length: free }, (_, i) => (
                <li key={`frei${i}`} className="ability-card empty" aria-label="freier Slot">
                  frei
                </li>
              ))}
            </ul>
            {rest.length > 0 && (
              <>
                <h4>Gelernt, nicht ausgerüstet ({rest.length})</h4>
                <ul className="ability-grid">{rest.map((x) => map(x, kind))}</ul>
              </>
            )}
          </>
        )}
      </div>
    )
  }

  return (
    <section className="panel abilities-panel">
      <div className="ability-header">
        <h2>Fähigkeiten und Kampftechniken</h2>
        {canChoose && !choice && <span className="muted">Karte anklicken zum Aus- oder Ablegen.</span>}
        {may && !canChoose && <span className="muted">Ausrüsten geht im Lager.</span>}
      </div>
      <h3>Immer aktiv</h3>
      <ul className="ability-grid ability-always">
        {map(d.personal, null)}
        {d.classAbilities.map((x) => map(x, null))}
        {d.more.map((x) => map(x, null))}
      </ul>
      <div className="ability-columns">
        {column('abilities', 'Fähigkeiten', 'Noch nichts gelernt. Meisterungen (Klassen-EP) und Waffenränge bringen neue Fähigkeiten.')}
        {column('arts', 'Kampftechniken', 'Noch keine. Ab Waffenrang D lernt man die erste Technik.')}
      </div>
      {choice && (
        <div className="button-row ability-strip">
          <button
            className="primary"
            disabled={tooMany}
            onClick={async () => {
              await off({ type: 'equip_abilities', character, abilities: choice.abilities, arts: choice.arts })
              setChoice(null)
            }}
          >
            Ausrüstung übernehmen
          </button>
          <button className="quiet" onClick={() => setChoice(null)}>
            Verwerfen
          </button>
          {tooMany && <span className="warn">Zu viele gewählt.</span>}
        </div>
      )}
      {isGm && <Grant c={c} character={character} off={off} />}
    </section>
  )
}

/** GM: grant an ability or combat art (story, lore, custom ones from the workshop). */
function Grant({ c, character, off }: { c: Content; character: string; off: (b: Command) => Promise<void> }) {
  const [value, setValue] = useState('')
  const abilities = [...c.abilities.values()].filter((x) => x.source !== 'class' && x.id !== 'eigene').sort((a, b) => a.name.localeCompare(b.name, 'de'))
  const arts = [...c.combatArts.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'))
  return (
    <form
      className="line-row"
      onSubmit={(e) => {
        e.preventDefault()
        const [kind, id] = value.split(':') as ['ability' | 'art', string]
        if (id) void off({ type: 'grant_ability', character, kind, id }).then(() => setValue(''))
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
              {k.name} ({WEAPON_TYPE_LABEL[k.kind]} {k.rank})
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
  may,
  camp,
  off,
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
      <ul className="list">
        {d.inventory.map((x, i) => (
          <li key={`${x.id}${i}`} className="item">
            <span>
              <GameIcon name={inventoryIcon(x.id)} size={18} /> <strong>{x.name}</strong>
              {i === 0 && ' (ausgerüstet)'}
              <br />
              <span className="muted">{x.info}</span>
            </span>
            {may && camp && (
              <span className="button-row">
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
        <p className="muted">Leer.</p>
      ) : (
        <ul className="list small">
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
      {!camp && <p className="hint">Tauschen geht im Lager (wenn keine Begegnung läuft).</p>}
    </section>
  )
}

function ClassChange({ c, f, may, camp, isGm, off }: { c: Content; f: CharacterState; may: boolean; camp: boolean; isGm: boolean; off: (b: Command) => void }) {
  const [preview, setPreview] = useState<string | null>(null)
  const classes = [...c.classes.values()].filter((k) => k.level !== 'lore')
  const current = c.classes.get(f.classId)!
  const target = preview ? c.classes.get(preview) : undefined
  return (
    <section className="panel classes-panel">
      <h2>Klasse</h2>
      <p>
        Aktuell: <strong>{current.name}</strong> ({CLASS_TIER_LABEL[current.level]}) · Klassen-EP {f.classExp[f.classId] ?? 0}
      </p>
      {target && (
        <div className="preview-class">
          <h3>
            {current.name} → {target.name}
          </h3>
          <ClassComparison f={f} current={current} target={target} />
          <div className="button-row">
            <button
              className="primary"
              disabled={!camp || !may}
              onClick={() => {
                off({ type: 'change_class', character: f.id, classId: target.id })
                setPreview(null)
              }}
            >
              {target.name} werden
            </button>
            <button className="quiet" onClick={() => setPreview(null)}>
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
              {CLASS_TIER_LABEL[level]} (ab Stufe {LEVEL_FROM[level]})
            </summary>
            <ul className="list small">
              {list.map((k) => {
                const free = classUnlocked(c, f, k.id)
                return (
                  <li key={k.id} className="classes-line-row">
                    <button
                      className={`zones-button ${k.id === f.classId ? 'selected' : ''}`}
                      disabled={k.id === f.classId || (!free.free && !isGm)}
                      onClick={() => setPreview(k.id)}
                    >
                      {k.name}
                    </button>
                    <span className="muted">{k.id === f.classId ? 'aktuell' : free.free ? 'frei' : free.reason}</span>
                  </li>
                )
              })}
            </ul>
          </details>
        )
      })}
      {!camp && <p className="hint">Klassen wechseln geht im Lager.</p>}
    </section>
  )
}

function GmTools({ c, f, camp, off }: { c: Content; f: CharacterState; camp: boolean; off: (b: Command) => void }) {
  const [ep, setEp] = useState(20)
  const [reason, setReason] = useState('Meilenstein')
  const [kind, setKind] = useState<WeaponType | MovementRankType>(f.creation.talents[0] ?? 'sword')
  const [amount, setAmount] = useState(5)
  const [master, setMaster] = useState('')
  const weapons = [...c.weapons.values()].filter((w) => !w.natural)
  const [item, setItem] = useState(weapons[0]?.id ?? '')
  const masterClasses = [...c.classes.values()].filter((k) => k.level === 'master' && !f.storyUnlocked.includes(k.id))
  return (
    <section className="panel">
      <h2>Spielleitung</h2>
      <form
        className="line-row"
        onSubmit={(e) => {
          e.preventDefault()
          off({ type: 'grant_exp', characters: [f.id], amount: ep, reason })
        }}
      >
        <input type="number" min={1} max={1000} value={ep} onChange={(e) => setEp(Number(e.target.value) || 0)} aria-label="EP" className="narrow" />
        <input value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Grund" />
        <button type="submit">EP geben</button>
      </form>
      <form
        className="line-row"
        onSubmit={(e) => {
          e.preventDefault()
          off({ type: 'training', character: f.id, kind, amount })
        }}
      >
        <select value={kind} onChange={(e) => setKind(e.target.value as WeaponType | MovementRankType)} aria-label="Waffen- oder Bewegungsart">
          {WEAPON_TYPES.map((a) => (
            <option key={a} value={a}>
              {WEAPON_TYPE_LABEL[a]}
            </option>
          ))}
          {MOVEMENT_RANK_TYPES.map((a) => (
            <option key={a} value={a}>
              {MOVEMENT_RANK_LABEL[a]}
            </option>
          ))}
        </select>
        <input type="number" min={1} max={20} value={amount} onChange={(e) => setAmount(Number(e.target.value) || 0)} aria-label="Rang-EP" className="narrow" />
        <button type="submit" disabled={!camp} title={camp ? 'Rang-EP für diese Waffenart' : 'Nur im Lager: erst die laufende Begegnung beenden'}>
          Training
        </button>
      </form>
      {!camp && (
        <p className="hint">Training (Rang-EP) geht nur im Lager. Erst die laufende Begegnung abschließen (Spiel → SL → Runde). „EP geben“ geht immer.</p>
      )}
      <form
        className="line-row"
        onSubmit={(e) => {
          e.preventDefault()
          off({ type: 'give_item', character: f.id, item })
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
                {w.name} ({WEAPON_TYPE_LABEL[w.kind]} {w.rank})
              </option>
            ))}
          </optgroup>
        </select>
        <button type="submit">Geben</button>
      </form>
      {masterClasses.length > 0 && (
        <form
          className="line-row"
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
      <ConfirmButton
        className="quiet"
        note={`„${f.creation.name}“ löschen? Rückgängig nur über „Letzten Schritt zurücknehmen“.`}
        onConfirm={() => off({ type: 'delete_character', character: f.id })}
      >
        Figur löschen
      </ConfirmButton>
    </section>
  )
}

/** Difference as a colored tag: green = rises, red = falls. */
function Delta({ d, unit = '' }: { d: number; unit?: string }) {
  if (d === 0) return <span className="delta equal">–</span>
  return (
    <span className={`delta ${d > 0 ? 'plus' : 'minus'}`}>
      {d > 0 ? '▲ +' : '▼ −'}
      {Math.abs(d)}
      {unit}
    </span>
  )
}

/** Before/after on class change: stats (with class floor), caps and growth (personal + class). */
function ClassComparison({ f, current, target }: { f: CharacterState; current: CharClass; target: CharClass }) {
  const laterOn = withClassFloor(f.stats, target)
  const shown = (stats: typeof f.stats, k: CharClass, st: (typeof STAT_KEYS)[number]) => Math.min(stats[st] + (k.modifiers[st] ?? 0), classCap(k, st))
  const growthRates = (k: CharClass, st: (typeof STAT_KEYS)[number]) => Math.max(0, f.creation.growthRates[st] + (k.growthRates[st] ?? 0))
  return (
    <>
      <table className="stats-table small compare">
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
                <td className="number">
                  {w0} → <strong>{w1}</strong>
                </td>
                <td>
                  <Delta d={w1 - w0} />
                </td>
                <td className="number hint">
                  {g0} → {g1}
                </td>
                <td>
                  <Delta d={g1 - g0} />
                </td>
                <td className="number">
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
            <td className="number">
              {current.mov} → <strong>{target.mov}</strong>
            </td>
            <td>
              <Delta d={target.mov - current.mov} />
            </td>
            <td colSpan={4} />
          </tr>
        </tbody>
      </table>
      <p className="hint">
        Wachstum = persönlich + Klasse. Waffen: {[...target.weapons.main, ...target.weapons.beside].map((a: WeaponType) => WEAPON_TYPE_LABEL[a]).join(', ')} ·{' '}
        {target.movementType}
        {STAT_KEYS.some((st) => laterOn[st] > f.stats[st]) ? ' · Klassenboden hebt Werte an' : ''}
      </p>
    </>
  )
}

/** Portrait of the character: for combat scene and marker (E-81); owner and GM can set it themselves (E-94). */
function Portrait({ f, image, may, message }: { f: Props['f']; image?: number; may: boolean; message: (t: string | null) => void }) {
  const key = characterImageKey(f.id)
  return (
    <div className="portrait">
      <div className="portrait-image">
        {image ? <img src={inCampaign(`/images/${key}?v=${image}`)} alt={`Bild von ${f.creation.name}`} /> : <span>{f.creation.name[0] ?? '?'}</span>}
      </div>
      {may && (
        <details className="portrait-edit">
          <summary>Bild bearbeiten</summary>
          <div className="portrait-buttons">
            <label className="button-file">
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
            <VaultImageButton
              accept="image/png,image/jpeg,image/webp,image/gif"
              onFile={async (file) => {
                try {
                  await api.uploadImage(key, file)
                  message(null)
                } catch (err) {
                  message((err as Error).message)
                }
              }}
            />
            {image ? (
              <button className="quiet" onClick={() => api.deleteImage(key).catch((err: Error) => message(err.message))}>
                Entfernen
              </button>
            ) : null}
          </div>
        </details>
      )}
    </div>
  )
}
