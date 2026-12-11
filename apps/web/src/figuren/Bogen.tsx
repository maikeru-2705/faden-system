/** Figurenbogen (06 M2): Werte, Kampfwerte, Ränge, Fähigkeiten, Inventar, Klassenwechsel, SL-Werkzeuge. */
import { useState } from 'react'
import { api } from '../api.ts'
import { CritImageManager } from '../Ausschnitt.tsx'
import { classCap, CLASS_TIERS, SLOTS, LEVEL_FROM, type Content, type CharClass } from '@faden/content'
import { MOVEMENT_RANK_TYPES, STAT_KEYS, WEAPON_TYPES, type MovementRankType, type WeaponType } from '@faden/rules'
import { classUnlocked, withClassFloor, type Command, type CharacterState, type GameState } from '@faden/game'
import { MOVEMENT_TYPE_NAME, sheetData, sheetMarkdown, abilitySource, WEAPON_TYPE_NAME, STAT_LABEL, type Entry, type AbilitiesData } from './bogen.ts'
import { explanation, torporTooltip, STAT_EXPLANATION } from '../erklaerungen.ts'

interface Props {
  c: Content
  stand: GameState
  f: CharacterState
  istSl: boolean
  istBesitzer: boolean
  befehl: (b: Command) => Promise<string | null>
}

const LEVEL_NAME: Record<string, string> = {
  grund: 'Grund',
  anfaenger: 'Anfänger',
  spezialist: 'Spezialist',
  fortgeschritten: 'Fortgeschritten',
  meister: 'Meister',
}

export function Sheet({
  c,
  stand: gameState,
  f,
  istSl: isGm,
  istBesitzer: isOwner,
  befehl: command,
  bild: image,
  bilder: images,
}: Props & { bild?: number; bilder: Record<string, number> }) {
  const d = sheetData(c, f)
  const [message, setMessage] = useState<string | null>(null)
  const may = isGm || isOwner
  const camp = !gameState.begegnung
  const off = async (b: Command) => setMessage(await command(b))

  const download = () => {
    const blob = new Blob([sheetMarkdown(c, f)], { type: 'text/markdown;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${f.erschaffung.name}.md`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <div className="bogen">
      <header className="bogen-kopf">
        <Portrait f={f} bild={image} darf={may && f.status === 'freigegeben'} meldung={setMessage} />
        {may && f.status === 'freigegeben' && (
          <CritImageManager basis={`figur_${f.id}`} bilder={images} stand={gameState} befehl={command} meldung={setMessage} />
        )}
        <div className="wachsen">
          <h1>{d.name}</h1>
          <p className="hinweis">
            {d.klasse} · Stufe {d.stufe} · {d.hintergrund} · {d.herkunft} · gespielt von {f.besitzerName}
          </p>
          {f.kapitel && (
            <p className="kapitel-zeile">
              Seit dem letzten Lager: HP {f.kapitel.hp}
              {f.kapitel.wunden > 0 && (
                <span className="abzeichen gegner">
                  {f.kapitel.wunden} {f.kapitel.wunden === 1 ? 'Wunde' : 'Wunden'} (−{f.kapitel.wunden * 20} % max HP)
                </span>
              )}
              {f.kapitel.erstarrung > 0 && (
                <span className="abzeichen erklaert" title={torporTooltip(f.kapitel.erstarrung)}>
                  Erstarrung {f.kapitel.erstarrung}
                </span>
              )}
            </p>
          )}
        </div>
        <div className="ep-leiste" role="meter" aria-label="Erfahrung" aria-valuemin={0} aria-valuemax={100} aria-valuenow={d.ep}>
          <span>EP {d.ep}/100</span>
          <div className="ep-balken">
            <div style={{ width: `${Math.min(100, d.ep)}%` }} />
          </div>
        </div>
        <button onClick={download}>Als Markdown herunterladen</button>
      </header>
      {message && (
        <p className="warn" role="alert">
          {message}
        </p>
      )}
      {f.erschaffung.beschreibung && <p className="bogen-beschreibung">{f.erschaffung.beschreibung}</p>}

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
              {d.werte.map((w) => (
                <tr key={w.k}>
                  <th className="erklaert" title={STAT_EXPLANATION[w.k]}>
                    {STAT_LABEL[w.k]}
                  </th>
                  <td className={`zahl gross ${w.gezeigt >= w.grenze ? 'am-limit' : ''}`}>{w.gezeigt}</td>
                  <td className="zahl hinweis">
                    {w.persoenlich}
                    {w.mod ? ` ${w.mod > 0 ? '+' : '−'} ${Math.abs(w.mod)}` : ''}
                  </td>
                  <td className="zahl hinweis">{w.grenze}</td>
                  {may && <td className="zahl hinweis">{w.wachstum} %</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="panel">
          <h2>Kampf</h2>
          <dl className="werte-liste">
            {d.kampf.map(([k, v]) => (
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
          <p className="hinweis">Fertigkeiten: {d.fertigkeiten.join(', ') || '–'}</p>
        </section>

        <section className="panel">
          <h2>Ränge</h2>
          <ul className="liste klein">
            {d.raenge.map((r) => (
              <li key={r.art} className="rang-zeile">
                <span>
                  {WEAPON_TYPE_NAME[r.art]}
                  {r.talent ? ' ★' : ''}
                </span>
                <strong>{r.rang}</strong>
                <span className="rang-balken" title={r.naechste ? `${r.ep}/${r.naechste} Rang-EP` : `${r.ep} Rang-EP (höchster Rang)`}>
                  <span style={{ width: `${r.naechste ? Math.min(100, (r.ep / r.naechste) * 100) : 100}%` }} />
                </span>
                {r.freischaltung && (r.ep > 0 || r.talent) && <span className="hinweis rang-frei">{r.freischaltung}</span>}
              </li>
            ))}
          </ul>
          <p className="hinweis">★ = Talent</p>
          <h3>Bewegungsränge</h3>
          <ul className="liste klein">
            {d.bewegungsraenge.map((r) => (
              <li key={r.art} className="rang-zeile">
                <span>{MOVEMENT_TYPE_NAME[r.art]}</span>
                <strong>{r.rang}</strong>
                <span className="rang-balken" title={r.naechste ? `${r.ep}/${r.naechste} Rang-EP` : `${r.ep} Rang-EP (höchster Rang)`}>
                  <span style={{ width: `${r.naechste ? Math.min(100, (r.ep / r.naechste) * 100) : 100}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </section>

        <Abilities c={c} d={d} figur={f.id} darf={may && f.status === 'freigegeben'} lager={camp} istSl={isGm} aus={off} />

        <Inventory c={c} stand={gameState} f={f} darf={may} lager={camp} aus={off} />
        <ClassChange c={c} f={f} darf={may} lager={camp} istSl={isGm} aus={off} />
        {isGm && <GmTools c={c} f={f} lager={camp} aus={off} />}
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
  figur: character,
  darf: may,
  lager: camp,
  istSl: isGm,
  aus: off,
}: {
  c: Content
  d: AbilitiesData
  figur: string
  darf: boolean
  lager: boolean
  istSl: boolean
  aus: (b: Command) => Promise<void>
}) {
  const [choice, setChoice] = useState<{ faehigkeiten: string[]; kuenste: string[] } | null>(null)
  const canChoose = may && (camp || isGm)
  const active = (kind: 'faehigkeiten' | 'kuenste', id: string) =>
    choice ? choice[kind].includes(id) : (kind === 'faehigkeiten' ? d.gelernt : d.kuenste).find((x) => x.id === id)?.aus
  const toggle = (kind: 'faehigkeiten' | 'kuenste', id: string) =>
    setChoice((w) => {
      const base = w ?? { faehigkeiten: d.gelernt.filter((x) => x.aus).map((x) => x.id), kuenste: d.kuenste.filter((x) => x.aus).map((x) => x.id) }
      const list = base[kind]
      return { ...base, [kind]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] }
    })
  const num = (kind: 'faehigkeiten' | 'kuenste') =>
    choice ? choice[kind].length : (kind === 'faehigkeiten' ? d.gelernt : d.kuenste).filter((x) => x.aus).length
  const max = { faehigkeiten: SLOTS.faehigkeiten, kuenste: d.kunstSlots }
  const tooMany = num('faehigkeiten') > max.faehigkeiten || num('kuenste') > max.kuenste

  const map = (x: Entry, kind: 'faehigkeiten' | 'kuenste' | null) => {
    const an = kind ? !!active(kind, x.id) : true
    const contentData = (
      <>
        <span className="faeh-name">
          <strong>{x.name}</strong>
          <span className="abzeichen">{x.quelle}</span>
        </span>
        <span className="faeh-text">{x.beschreibung}</span>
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
            onClick={() =>
              void off({ typ: 'faehigkeit_verleihen', figur: character, art: kind === 'kuenste' ? 'kunst' : 'faehigkeit', id: x.id, entziehen: true })
            }
          >
            Entziehen
          </button>
        )}
      </li>
    )
  }

  const column = (kind: 'faehigkeiten' | 'kuenste', trackTitle: string, empty: string) => {
    const all = kind === 'faehigkeiten' ? d.gelernt : d.kuenste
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
        {map(d.persoenlich, null)}
        {d.klassenFaehigkeit && map(d.klassenFaehigkeit, null)}
        {d.weitere.map((x) => map(x, null))}
      </ul>
      <div className="faeh-spalten">
        {column('faehigkeiten', 'Fähigkeiten', 'Noch nichts gelernt. Meisterungen (Klassen-EP) und Waffenränge bringen neue Fähigkeiten.')}
        {column('kuenste', 'Kampftechniken', 'Noch keine. Ab Waffenrang D lernt man die erste Technik.')}
      </div>
      {choice && (
        <div className="knopf-reihe faeh-leiste">
          <button
            className="primaer"
            disabled={tooMany}
            onClick={async () => {
              await off({ typ: 'faehigkeiten_ausruesten', figur: character, faehigkeiten: choice.faehigkeiten, kuenste: choice.kuenste })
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
      {isGm && <Grant c={c} figur={character} aus={off} />}
    </section>
  )
}

/** SL: eine Fähigkeit oder Kampfkunst verleihen (Story, Lore, eigene aus der Werkstatt). */
function Grant({ c, figur: character, aus: off }: { c: Content; figur: string; aus: (b: Command) => Promise<void> }) {
  const [value, setValue] = useState('')
  const abilities = [...c.faehigkeiten.values()].filter((x) => x.quelle !== 'klasse' && x.id !== 'eigene').sort((a, b) => a.name.localeCompare(b.name, 'de'))
  const arts = [...c.kampfkuenste.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'))
  return (
    <form
      className="zeile"
      onSubmit={(e) => {
        e.preventDefault()
        const [kind, id] = value.split(':') as ['faehigkeit' | 'kunst', string]
        if (id) void off({ typ: 'faehigkeit_verleihen', figur: character, art: kind, id }).then(() => setValue(''))
      }}
    >
      <select value={value} onChange={(e) => setValue(e.target.value)} aria-label="Verleihen">
        <option value="">Verleihen …</option>
        <optgroup label="Fähigkeiten">
          {abilities.map((x) => (
            <option key={x.id} value={`faehigkeit:${x.id}`}>
              {x.name} ({abilitySource(c, x.id)})
            </option>
          ))}
        </optgroup>
        <optgroup label="Kampftechniken">
          {arts.map((k) => (
            <option key={k.id} value={`kunst:${k.id}`}>
              {k.name} ({WEAPON_TYPE_NAME[k.art]} {k.rang})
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
  stand: gameState,
  f,
  darf: may,
  lager: camp,
  aus: off,
}: {
  c: Content
  stand: GameState
  f: CharacterState
  darf: boolean
  lager: boolean
  aus: (b: Command) => void
}) {
  const d = sheetData(c, f)
  return (
    <section className="panel">
      <h2>Inventar ({f.inventar.length}/5)</h2>
      <ul className="liste">
        {d.inventar.map((x, i) => (
          <li key={`${x.id}${i}`} className="gegenstand">
            <span>
              <strong>{x.name}</strong>
              {i === 0 && ' (ausgerüstet)'}
              <br />
              <span className="hinweis">{x.info}</span>
            </span>
            {may && camp && (
              <span className="knopf-reihe">
                {i > 0 && <button onClick={() => off({ typ: 'inventar', figur: f.id, aktion: 'ausruesten', index: i })}>Ausrüsten</button>}
                {f.inventar.length > 1 && <button onClick={() => off({ typ: 'inventar', figur: f.id, aktion: 'ablegen', index: i })}>In den Konvoi</button>}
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
            <li key={`${id}${i}`} className="gegenstand">
              <span>{c.waffen.get(id)?.name ?? c.gegenstaende.get(id)?.name ?? id}</span>
              {may && camp && f.inventar.length < 5 && (
                <button onClick={() => off({ typ: 'inventar', figur: f.id, aktion: 'nehmen', index: i })}>Nehmen</button>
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
  darf: may,
  lager: camp,
  istSl: isGm,
  aus: off,
}: {
  c: Content
  f: CharacterState
  darf: boolean
  lager: boolean
  istSl: boolean
  aus: (b: Command) => void
}) {
  const [preview, setPreview] = useState<string | null>(null)
  const classes = [...c.klassen.values()].filter((k) => k.stufe !== 'lore')
  const current = c.klassen.get(f.klasse)!
  const target = preview ? c.klassen.get(preview) : undefined
  return (
    <section className="panel klassen-panel">
      <h2>Klasse</h2>
      <p>
        Aktuell: <strong>{current.name}</strong> ({LEVEL_NAME[current.stufe]}) · Klassen-EP {f.klassenEp[f.klasse] ?? 0}
      </p>
      {target && (
        <div className="vorschau-klasse">
          <h3>
            {current.name} → {target.name}
          </h3>
          <ClassComparison f={f} aktuell={current} ziel={target} />
          <div className="knopf-reihe">
            <button
              className="primaer"
              disabled={!camp || !may}
              onClick={() => {
                off({ typ: 'klasse_wechseln', figur: f.id, klasse: target.id })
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
        const list = classes.filter((k) => k.stufe === level)
        return (
          <details key={level} open={LEVEL_FROM[level] <= f.stufe}>
            <summary>
              {LEVEL_NAME[level]} (ab Stufe {LEVEL_FROM[level]})
            </summary>
            <ul className="liste klein">
              {list.map((k) => {
                const free = classUnlocked(c, f, k.id)
                return (
                  <li key={k.id} className="klassen-zeile">
                    <button
                      className={`zonen-knopf ${k.id === f.klasse ? 'gewaehlt' : ''}`}
                      disabled={k.id === f.klasse || (!free.frei && !isGm)}
                      onClick={() => setPreview(k.id)}
                    >
                      {k.name}
                    </button>
                    <span className="hinweis">{k.id === f.klasse ? 'aktuell' : free.frei ? 'frei' : free.grund}</span>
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

function GmTools({ c, f, lager: camp, aus: off }: { c: Content; f: CharacterState; lager: boolean; aus: (b: Command) => void }) {
  const [ep, setEp] = useState(20)
  const [reason, setReason] = useState('Meilenstein')
  const [kind, setKind] = useState<WeaponType | MovementRankType>(f.erschaffung.talente[0] ?? 'schwert')
  const [amount, setAmount] = useState(5)
  const [master, setMaster] = useState('')
  const [remove, setRemove] = useState(false)
  const weapons = [...c.waffen.values()].filter((w) => !w.natuerlich)
  const [item, setItem] = useState(weapons[0]?.id ?? '')
  const masterClasses = [...c.klassen.values()].filter((k) => k.stufe === 'meister' && !f.storyFrei.includes(k.id))
  return (
    <section className="panel">
      <h2>Spielleitung</h2>
      <form
        className="zeile"
        onSubmit={(e) => {
          e.preventDefault()
          off({ typ: 'ep_vergeben', figuren: [f.id], menge: ep, grund: reason })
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
          off({ typ: 'training', figur: f.id, art: kind, menge: amount })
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
          off({ typ: 'gegenstand_geben', figur: f.id, gegenstand: item })
        }}
      >
        <select value={item} onChange={(e) => setItem(e.target.value)} aria-label="Gegenstand">
          <optgroup label="Gegenstände">
            {[...c.gegenstaende.values()].map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Waffen">
            {weapons.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({WEAPON_TYPE_NAME[w.art]} {w.rang})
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
            if (master) off({ typ: 'story_freigeben', figur: f.id, klasse: master })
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
          <span className="warn">„{f.erschaffung.name}“ löschen? Rückgängig nur über „Letzten Schritt zurücknehmen“.</span>
          <button onClick={() => off({ typ: 'figur_loeschen', figur: f.id })}>Ja, löschen</button>
          <button className="leise" onClick={() => setRemove(false)}>
            Abbrechen
          </button>
        </div>
      )}
    </section>
  )
}

/** Unterschied als farbige Marke: grün = steigt, rot = sinkt. */
function Delta({ d, einheit: unit = '' }: { d: number; einheit?: string }) {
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
function ClassComparison({ f, aktuell: current, ziel: target }: { f: CharacterState; aktuell: CharClass; ziel: CharClass }) {
  const laterOn = withClassFloor(f.werte, target)
  const shown = (stats: typeof f.werte, k: CharClass, st: (typeof STAT_KEYS)[number]) => Math.min(stats[st] + (k.modifikatoren[st] ?? 0), classCap(k, st))
  const growthRates = (k: CharClass, st: (typeof STAT_KEYS)[number]) => Math.max(0, f.erschaffung.wachstum[st] + (k.wachstum[st] ?? 0))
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
            const w0 = shown(f.werte, current, st)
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
                  <Delta d={p1 - p0} einheit=" %" />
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
        Wachstum = persönlich + Klasse. Waffen: {[...target.waffen.haupt, ...target.waffen.neben].map((a: WeaponType) => WEAPON_TYPE_NAME[a]).join(', ')} ·{' '}
        {target.bewegungsart}
        {STAT_KEYS.some((st) => laterOn[st] > f.werte[st]) ? ' · Klassenboden hebt Werte an' : ''}
      </p>
    </>
  )
}

/** Porträt der Figur: für Kampfszene und Marke (E-81); Besitzer und SL können es selbst setzen (E-94). */
function Portrait({ f, bild: image, darf: may, meldung: message }: { f: Props['f']; bild?: number; darf: boolean; meldung: (t: string | null) => void }) {
  const key = `figur_${f.id}`
  return (
    <div className="portraet">
      <div className="portraet-bild">
        {image ? <img src={`/api/bilder/${key}?v=${image}`} alt={`Bild von ${f.erschaffung.name}`} /> : <span>{f.erschaffung.name[0] ?? '?'}</span>}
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
                  await api.bildHochladen(key, file)
                  message(null)
                } catch (err) {
                  message((err as Error).message)
                }
              }}
            />
          </label>
          {image ? (
            <button className="leise" onClick={() => api.bildLoeschen(key).catch((err: Error) => message(err.message))}>
              Entfernen
            </button>
          ) : null}
        </div>
      )}
    </div>
  )
}
