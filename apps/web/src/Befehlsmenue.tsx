/**
 * Befehlsmenü neben der Einheit (E-90): nach dem Ziehen (oder bei erneutem Klick auf die
 * Einheit) erscheinen die möglichen Befehle. „Angreifen“ hebt die Ziele hervor; mit Ziel gleitet die Vorhersage ein.
 */
import { useEffect, useState } from 'react'
import { manhattan } from '@faden/rules'
import {
  activeAbilities,
  attackForecast,
  freeTilesNear,
  healTargetsOf,
  inventoryOf,
  artsOf,
  possibleSupports,
  range,
  SUPPORT_NAMES,
  SUPPORT_TEXTS,
  weaponsOf,
  type Command,
  type UnitState,
  type GameState,
} from '@faden/game'
import { content, contentFor, artName, weaponName, weaponExtra } from './inhalt.ts'
import { ForecastBox } from './EinheitPanel.tsx'
import { Symbol, type SymbolName } from './Symbol.tsx'
import { sfx } from './klang/sfx.ts'

export type MenuMode =
  'menue' | 'unterstuetzen' | 'angriff' | 'heilen' | 'gegenstand' | 'oeffnen' | 'tragen' | 'absetzen' | 'wachruetteln' | `faehigkeit:${string}`

interface Props {
  stand: GameState
  e: UnitState
  modus: MenuMode
  setModus: (m: MenuMode) => void
  ziel: string | null
  setZiel: (id: string | null) => void
  befehl: (b: Command) => Promise<string | null>
  meldung: (t: string | null) => void
  schliessen: () => void
  /** Seitenleiste mit allen Aktionen öffnen (Tauschen, Fähigkeiten …). */
  mehr: () => void
  /** Statusbild der Einheit öffnen (E-116). */
  details?: () => void
  /** Gambit-Felder auf der Karte zeigen (null = keine). */
  setVorschau?: (tiles: string[] | null) => void
}

/** Gegner, die die Einheit vom aktuellen Feld mit irgendeiner Waffe erreicht. */
export function attackable(gameState: GameState, e: UnitState): UnitState[] {
  const c = contentFor(gameState)
  const weapons = weaponsOf(c, e).filter((w) => content.waffen.get(w)?.art !== 'stab')
  return Object.values(gameState.einheiten).filter((u) => {
    if (!u.aktiv || u.seite === e.seite || (u.amBoden && e.seite === 'gegner')) return false
    if (u.ueberall) return weapons.length > 0 // Omnis (E-124): von jedem Feld
    const d = manhattan(e, u)
    return weapons.some((w) => {
      const [min, max] = range(c, gameState, e.id, w)
      return d >= min && d <= max
    })
  })
}

export function CommandMenu({
  stand: gameState,
  e,
  modus: mode,
  setModus: setMode,
  ziel: target,
  setZiel: setTarget,
  befehl: command,
  meldung: message,
  schliessen: close,
  mehr: more,
  details,
  setVorschau: setPreview,
}: Props) {
  const c = contentFor(gameState)
  const [weapon, setWeapon] = useState(e.waffe)
  const [art, setArt] = useState('')
  const [option, setOption] = useState<string | null>(null)
  useEffect(() => {
    setOption(null)
    setPreview?.(null)
  }, [mode, setPreview])
  useEffect(() => () => setPreview?.(null), [setPreview])
  useEffect(() => setWeapon(e.waffe), [e.waffe, e.id])
  useEffect(() => sfx('menue'), [e.id])
  useEffect(() => {
    if (mode !== 'menue') sfx('waehlen')
  }, [mode])
  useEffect(() => {
    if (target) sfx('waehlen')
  }, [target])

  const execute = async (b: Command) => {
    const f = await command(b)
    message(f)
    if (!f) close()
  }

  // Was geht von hier aus?
  const targets = attackable(gameState, e)
  const allies = Object.values(gameState.einheiten).filter((u) => u.aktiv && u.seite === e.seite && u.id !== e.id)
  // Heilen (Stab): erscheint immer, wenn die Einheit einen Stab trägt; ohne Ziel ausgegraut mit Grund
  const heal = healTargetsOf(c, gameState, e.id)
  const healTargets = heal.ziele.map(({ stab: staff, ziel: u }) => ({ stab: staff, u }))
  const neighbours = allies.filter((u) => manhattan(e, u) === 1)
  const items = inventoryOf(c, e).filter((id) => c.gegenstaende.get(id)?.art === 'verbrauch')
  const map = gameState.karte ? c.karten.get(gameState.karte) : undefined
  const objects = (map?.objekte ?? []).filter(
    (o) =>
      ['tuer', 'truhe', 'hebel'].includes(o.art) &&
      manhattan(e, { x: o.feld[0], y: o.feld[1] }) <= 1 &&
      !gameState.geoeffnet.includes(`${o.feld[0]},${o.feld[1]}`) &&
      (o.art !== 'tuer' || o.geschlossen),
  )
  const carried = e.traegt ? gameState.einheiten[e.traegt] : undefined
  const awake = neighbours.filter((u) => u.erstarrung > 0)
  // Stoßen, Umstellen, Platztausch, Zurückziehen (E-110)
  const helpers = possibleSupports(c, gameState, e)
  // Zug zurücknehmen (E-109) mit „B“
  const undoTurn = e.hatBewegt && !!e.vorher
  // Aktive Fähigkeiten mit Wirkung (E-98); ohne Ziel in Reichweite erscheinen sie nicht
  const able = activeAbilities(c, gameState, e.id).filter((a) => a.automatisch && (a.ziele === 'selbst' || a.ziele.length > 0 || a.gesperrt))

  const entry = (name: SymbolName, text: string, onClick: () => void, off = false, trackTitle?: string) => (
    <button key={text} className="befehl" onClick={onClick} disabled={off} title={trackTitle}>
      <Symbol name={name} />
      <span>{text}</span>
    </button>
  )
  const back = (
    <button className="leise befehl-zurueck" onClick={() => (sfx('zurueck'), setTarget(null), setMode('menue'))}>
      <Symbol name="links" /> Zurück
    </button>
  )

  if (mode === 'angriff') {
    const targetUnit = target ? gameState.einheiten[target] : undefined
    if (!targetUnit)
      return (
        <div className="befehlsmenue" role="menu" aria-label="Ziel wählen">
          <p className="befehl-titel">Ziel wählen</p>
          <p className="hinweis">Rot umrandete Gegner anklicken.</p>
          {targets.map((u) => entry('angriff', u.name, () => setTarget(u.id)))}
          {back}
        </div>
      )
    const arts = artsOf(c, e)
      .map((k) => content.kampfkuenste.get(k)!)
      .filter((k) => k.art === content.waffen.get(weapon)?.art)
    const fc = attackForecast(c, gameState, e.id, targetUnit.id, weapon, art || undefined)
    const weapons = weaponsOf(c, e).filter((w) => content.waffen.get(w)?.art !== 'stab')
    return (
      <div className="befehlsmenue vorhersage-fenster" role="dialog" aria-label={`Vorhersage gegen ${targetUnit.name}`}>
        <div className="zeile">
          <select value={weapon} onChange={(ev) => (setWeapon(ev.target.value), setArt(''))} aria-label="Waffe">
            {weapons.map((w) => (
              <option key={w} value={w}>
                {weaponName(w)}
                {weaponExtra(e, w)}
              </option>
            ))}
          </select>
          {arts.length > 0 && (
            <select value={art} onChange={(ev) => setArt(ev.target.value)} aria-label="Kampftechnik">
              <option value="">Normaler Angriff</option>
              {arts.map((k) => (
                <option key={k.id} value={k.id} disabled={(e.haltbarkeit[weapon] ?? 0) <= 0}>
                  {k.name} (−{k.hb} Hb)
                </option>
              ))}
            </select>
          )}
        </div>
        {typeof fc === 'string' ? <p className="warn">{fc}</p> : <ForecastBox fc={fc} a={e} d={targetUnit} kunst={art || null} />}
        {targetUnit.barriere && (
          <p className="hinweis">
            {targetUnit.barriere.versiegelt
              ? 'Die Kreise sind versiegelt: Dieser Angriff bewirkt nichts.'
              : `Kreise statt HP: Der Schaden trifft den äußeren Kreis (${targetUnit.barriere.punkte}/${targetUnit.barriere.max}); ${targetUnit.barriere.kreise} Kreise übrig.`}
          </p>
        )}
        <div className="knopf-reihe">
          <button
            className="primaer"
            disabled={typeof fc === 'string'}
            onClick={async () => {
              if (weapon !== e.waffe) {
                const f = await command({ typ: 'waffe_wechseln', id: e.id, waffe: weapon })
                if (f) return message(f)
              }
              await execute({ typ: 'angreifen', id: e.id, ziel: targetUnit.id, waffe: weapon, ...(art ? { kunst: art } : {}) })
              setTarget(null)
            }}
          >
            <Symbol name="angriff" /> {art ? `${artName(art)} einsetzen` : 'Angreifen'}
          </button>
          {back}
        </div>
      </div>
    )
  }

  if (mode.startsWith('faehigkeit:')) {
    const a = able.find((x) => x.id === mode.slice('faehigkeit:'.length))
    const targets = a && a.ziele !== 'selbst' ? a.ziele : []
    const selected = targets.find((z) => z.id === option)
    // Gambit: erst Richtung/Ziel wählen (Felder leuchten auf), dann Vorhersage je Ziel bestätigen (E-96)
    if (selected?.felder)
      return (
        <div className="befehlsmenue vorhersage-fenster" role="dialog" aria-label={`${a!.name}: Vorhersage`}>
          <p className="befehl-titel">
            {a!.name} · {selected.text}
          </p>
          {selected.vorschau?.length ? (
            <table className="gambit-tabelle">
              <thead>
                <tr>
                  <th>Ziel</th>
                  <th>Treffer</th>
                  <th>Schaden</th>
                  <th>Zustand</th>
                </tr>
              </thead>
              <tbody>
                {selected.vorschau.map((v) => (
                  <tr key={v.id}>
                    <td>{v.name}</td>
                    <td>{v.hit} %</td>
                    <td>{v.schaden ?? '–'}</td>
                    <td>{v.zustand ?? '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="hinweis">Trifft niemanden sofort.</p>
          )}
          <p className="hinweis">Kein Gegenangriff.</p>
          <div className="knopf-reihe">
            <button className="primaer" onClick={() => execute({ typ: 'faehigkeit_einsetzen', id: e.id, faehigkeit: a!.id, ziel: selected.id })}>
              <Symbol name="angriff" /> Ausführen
            </button>
            <button className="leise befehl-zurueck" onClick={() => (setOption(null), setPreview?.(null))}>
              <Symbol name="links" /> Zurück
            </button>
          </div>
        </div>
      )
    return (
      <div className="befehlsmenue" role="menu" aria-label={a?.name}>
        <p className="befehl-titel">{a?.name}</p>
        {targets.map((z) => (
          <button
            key={z.id}
            className="befehl"
            onMouseEnter={() => z.felder && setPreview?.(z.felder)}
            onFocus={() => z.felder && setPreview?.(z.felder)}
            onMouseLeave={() => z.felder && !option && setPreview?.(null)}
            onClick={() =>
              z.felder ? (setOption(z.id), setPreview?.(z.felder)) : execute({ typ: 'faehigkeit_einsetzen', id: e.id, faehigkeit: a!.id, ziel: z.id })
            }
          >
            <Symbol name="pfeil" />
            <span>{z.text}</span>
          </button>
        ))}
        {back}
      </div>
    )
  }

  if (mode === 'unterstuetzen')
    return (
      <div className="befehlsmenue" role="menu" aria-label="Unterstützen">
        <p className="befehl-titel">Unterstützen</p>
        {helpers.map((h) => (
          <button
            key={h.art + h.ziel.id}
            className="befehl"
            title={SUPPORT_TEXTS[h.art]}
            onMouseEnter={() => setPreview?.(h.felder.map((f) => `${f.x},${f.y}`))}
            onFocus={() => setPreview?.(h.felder.map((f) => `${f.x},${f.y}`))}
            onMouseLeave={() => setPreview?.(null)}
            onClick={() => execute({ typ: 'unterstuetzen', id: e.id, ziel: h.ziel.id, art: h.art })}
          >
            <Symbol name="pfeil" />
            <span>
              {SUPPORT_NAMES[h.art]} · {h.ziel.name}
            </span>
          </button>
        ))}
        {back}
      </div>
    )

  if (mode !== 'menue') {
    const list: Array<{ key: string; text: string; b: Command }> =
      mode === 'heilen'
        ? healTargets.map(({ stab: staff, u }) => ({
            key: staff + u.id,
            text: `${u.name} (${u.hp}/${u.maxHp}${u.amBoden ? ', am Boden' : ''}) · ${weaponName(staff)}${weaponExtra(e, staff)}`,
            b: { typ: 'heilen', id: e.id, ziel: u.id, stab: staff },
          }))
        : mode === 'gegenstand'
          ? items.flatMap((id) => {
              const g = c.gegenstaende.get(id)!
              const rest = e.ladungen?.[id] ?? g.ladungen
              return [
                { key: id, text: `${g.name} (${rest}) für ${e.name}`, b: { typ: 'gegenstand_benutzen', id: e.id, gegenstand: id } as Command },
                ...neighbours.map((u) => ({
                  key: id + u.id,
                  text: `${g.name} → ${u.name}${u.amBoden ? ' (am Boden)' : ''}`,
                  b: { typ: 'gegenstand_benutzen', id: e.id, gegenstand: id, ziel: u.id } as Command,
                })),
              ]
            })
          : mode === 'oeffnen'
            ? objects.map((o) => ({
                key: `${o.feld}`,
                text: `${o.name}${o.verschlossen ? ' (verschlossen)' : ''}`,
                b: { typ: 'interagieren', id: e.id, x: o.feld[0], y: o.feld[1] },
              }))
            : mode === 'tragen'
              ? neighbours
                  .filter((u) => !u.traegt)
                  .map((u) => ({ key: u.id, text: `${u.name}${u.amBoden ? ' (am Boden)' : ''}`, b: { typ: 'retten', id: e.id, ziel: u.id } }))
              : mode === 'absetzen' && carried
                ? freeTilesNear(c, gameState, carried, e.x, e.y, 1).map(([x, y]) => ({
                    key: `${x},${y}`,
                    text: `Feld [${x}, ${y}]`,
                    b: { typ: 'absetzen', id: e.id, x, y },
                  }))
                : awake.map((u) => ({ key: u.id, text: `${u.name} (Erstarrung ${u.erstarrung})`, b: { typ: 'wachruetteln', id: e.id, ziel: u.id } }))
    return (
      <div className="befehlsmenue" role="menu">
        {list.map((x) => (
          <button key={x.key} className="befehl" onClick={() => execute(x.b)}>
            <Symbol name="pfeil" />
            <span>{x.text}</span>
          </button>
        ))}
        {back}
      </div>
    )
  }

  return (
    <div className="befehlsmenue" role="menu" aria-label={`Befehle für ${e.name}`}>
      <p className="befehl-titel">{e.name}</p>
      {targets.length > 0 && entry('angriff', 'Angreifen', () => setMode('angriff'))}
      {heal.hatStab &&
        entry(
          'heilen',
          healTargets.length ? 'Heilen' : 'Heilen (niemand in Reichweite)',
          () => setMode('heilen'),
          !healTargets.length,
          heal.grund ?? undefined,
        )}
      {heal.hatStab && !healTargets.length && heal.grund && <p className="befehl-grund">{heal.grund}</p>}
      {items.length > 0 && entry('beutel', 'Gegenstand', () => setMode('gegenstand'))}
      {objects.length > 0 && entry('tuer', 'Öffnen', () => setMode('oeffnen'))}
      {awake.length > 0 && entry('haken', 'Wachrütteln', () => setMode('wachruetteln'))}
      {carried
        ? entry('tragen', 'Absetzen', () => setMode('absetzen'))
        : neighbours.some((u) => !u.traegt) && entry('tragen', 'Tragen', () => setMode('tragen'))}
      {helpers.length > 0 && entry('tauschen', 'Unterstützen', () => setMode('unterstuetzen'))}
      {able.map((a) =>
        entry(
          'stern',
          a.gesperrt ? `${a.name} (${a.gesperrt})` : a.name,
          () => (a.ziele === 'selbst' ? execute({ typ: 'faehigkeit_einsetzen', id: e.id, faehigkeit: a.id }) : setMode(`faehigkeit:${a.id}`)),
          !!a.gesperrt,
        ),
      )}
      {details && entry('person', 'Status', details)}
      {entry('protokoll', 'Mehr …', more)}
      {entry('warten', 'Warten', () => execute({ typ: 'warten', id: e.id }))}
      {undoTurn ? (
        <button
          className="leise befehl-zurueck"
          title="Zug zurücknehmen (Esc)"
          onClick={async () => {
            sfx('zurueck')
            const f = await command({ typ: 'zug_zuruecknehmen', id: e.id })
            message(f)
            if (!f) close()
          }}
        >
          <Symbol name="links" /> Zug zurück
        </button>
      ) : (
        <button className="leise befehl-zurueck" onClick={close}>
          <Symbol name="schliessen" /> Schließen
        </button>
      )}
    </div>
  )
}
