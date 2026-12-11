/** Seitenleiste: gewählte Einheit, ihre Aktionen und die Vorhersage. */
import { useState } from 'react'
import { manhattan, type Forecast } from '@faden/rules'
import {
  attackForecast,
  exploredFree,
  isPredictable,
  canAct,
  artsOf,
  healTargetsOf,
  weaponsOf,
  type Command,
  type UnitState,
  type GameState,
} from '@faden/game'
import { content, contentFor, artName, shortStatus, weaponName, weaponExtra, hitStatus } from './inhalt.ts'
import { ActionsPanel } from './AktionenPanel.tsx'
import { torporTooltip, STAT_EXPLANATION } from './erklaerungen.ts'
import { Symbol } from './Symbol.tsx'

interface Props {
  stand: GameState
  einheit: UnitState
  ziel: string | null
  setZiel: (id: string | null) => void
  steuerbar: boolean
  befehl: (b: Command) => Promise<string | null>
  meldung: (t: string | null) => void
  /** Statusbild öffnen (E-116). */
  details?: () => void
}

export function UnitPanel({
  stand: gameState,
  einheit: e,
  ziel: target,
  setZiel: setTarget,
  steuerbar: controllable,
  befehl: command,
  meldung: message,
  details,
}: Props) {
  const [art, setArt] = useState('')
  const c = contentFor(gameState)
  const weapon = content.waffen.get(e.waffe)
  const arts = artsOf(c, e)
    .map((k) => content.kampfkuenste.get(k)!)
    .filter((k) => k.art === weapon?.art)
  const targetUnitOf = target ? gameState.einheiten[target] : undefined
  const fc: Forecast | string | null =
    targetUnitOf && targetUnitOf.seite !== e.seite ? attackForecast(c, gameState, e.id, targetUnitOf.id, e.waffe, art || undefined) : null
  const may = controllable && canAct(e) && !e.hatGehandelt
  // Erkundung (E-132): keine Kampfbefehle
  const free = exploredFree(gameState)

  const execute = async (b: Command) => {
    const f = await command(b)
    message(f)
    if (!f) setArt('')
  }

  // Heilen und Wachrütteln: mögliche Ziele
  const allies = Object.values(gameState.einheiten).filter((u) => u.aktiv && u.seite === e.seite && u.id !== e.id)
  const heal = healTargetsOf(c, gameState, e.id)
  const healTargets = heal.ziele
  const rouseTargets = allies.filter((u) => u.erstarrung > 0 && manhattan(e, u) === 1)

  return (
    <section className="panel" aria-label={`Einheit ${e.name}`}>
      <header className="panel-kopf">
        <h2 className={`einheit-name ${e.seite}`}>{e.name}</h2>
        <span className="status">{shortStatus(e)}</span>
        {details && (
          <button className="leise klein" title="Werte, Zustände, Fähigkeiten, Techniken, Inventar (Taste R)" onClick={details}>
            <Symbol name="person" /> Status
          </button>
        )}
      </header>
      <dl className="werte-zeile">
        <div>
          <dt className="erklaert" title={STAT_EXPLANATION.hp}>
            HP
          </dt>
          <dd>
            {e.hp}/{e.maxHp}
          </dd>
        </div>
        <div>
          <dt className="erklaert" title={torporTooltip(e.erstarrung)}>
            Erstarrung
          </dt>
          <dd title={torporTooltip(e.erstarrung)}>{e.erstarrung}</dd>
        </div>
        <div>
          <dt>Waffe</dt>
          <dd>{weaponName(e.waffe)}</dd>
        </div>
        {isPredictable(e) && (
          <div>
            <dt>Achtung</dt>
            <dd className="warn">vorhersehbar</dd>
          </div>
        )}
      </dl>

      {controllable && (
        <div className="aktionen">
          <label>
            Waffe
            <select value={e.waffe} onChange={(ev) => execute({ typ: 'waffe_wechseln', id: e.id, waffe: ev.target.value })}>
              {weaponsOf(c, e).map((w) => (
                <option key={w} value={w}>
                  {weaponName(w)}
                  {weaponExtra(e, w)}
                </option>
              ))}
            </select>
          </label>
          {arts.length > 0 && !free && (
            <label>
              Kampfkunst
              <select value={art} onChange={(ev) => setArt(ev.target.value)}>
                <option value="">Normaler Angriff</option>
                {arts.map((k) => (
                  <option key={k.id} value={k.id} disabled={(e.haltbarkeit[e.waffe] ?? 0) <= 0}>
                    {k.name} (−{k.hb} Hb)
                  </option>
                ))}
              </select>
            </label>
          )}

          {free && (
            <p className="hinweis">
              Erkundung: ein Feld anklicken zum Ziehen (unter der Maus blau = geht, rot gestrichelt = gesperrt). Gegenstände benutzen und tauschen geht auch
              hier.
            </p>
          )}
          {!free && !e.hatGehandelt && canAct(e) && (
            <p className="hinweis">
              {e.hatBewegt
                ? 'Bewegt. Jetzt eine Aktion wählen oder warten.'
                : 'Blaues Feld anklicken zum Bewegen, rot markierten Gegner anklicken zum Angreifen.'}
            </p>
          )}

          {fc && typeof fc === 'string' && <p className="warn">{fc}</p>}
          {fc && typeof fc !== 'string' && targetUnitOf && <ForecastBox fc={fc} a={e} d={targetUnitOf} kunst={art || null} />}
          {fc && typeof fc !== 'string' && targetUnitOf && (
            <div className="knopf-reihe">
              <button
                className="primaer"
                disabled={!may}
                onClick={() => execute({ typ: 'angreifen', id: e.id, ziel: targetUnitOf.id, ...(art ? { kunst: art } : {}) }).then(() => setTarget(null))}
              >
                {art ? `${artName(art)} einsetzen` : 'Angreifen'}
              </button>
              <button className="leise" onClick={() => setTarget(null)}>
                Abbrechen
              </button>
            </div>
          )}

          {!free && (
            <div className="knopf-reihe">
              {healTargets.map((h) => (
                <button key={`${h.stab}${h.ziel.id}`} disabled={!may} onClick={() => execute({ typ: 'heilen', id: e.id, ziel: h.ziel.id, stab: h.stab })}>
                  {weaponName(h.stab)}: {h.ziel.name} heilen
                </button>
              ))}
              {rouseTargets.map((u) => (
                <button key={`w${u.id}`} disabled={!may} onClick={() => execute({ typ: 'wachruetteln', id: e.id, ziel: u.id })}>
                  {u.name} wachrütteln
                </button>
              ))}
              <button disabled={!may} onClick={() => execute({ typ: 'warten', id: e.id })}>
                Warten
              </button>
            </div>
          )}
          <ActionsPanel stand={gameState} e={e} darf={may} ausfuehren={execute} />
        </div>
      )}
    </section>
  )
}

export function ForecastBox({ fc, a, d, kunst: art }: { fc: Forecast; a: UnitState; d: UnitState; kunst: string | null }) {
  const line = (label: string, l: string, r: string) => (
    <div className="fc-zeile">
      <span className="fc-l">{l}</span>
      <span className="fc-label">{label}</span>
      <span className="fc-r">{r}</span>
    </div>
  )
  const df = fc.defender
  // Der Technik-Bonus gilt nur im ersten Schlag – das Nachsetzen zeigt seinen eigenen Wert
  const damage = (s: typeof fc.attacker) =>
    `${s.damage}${s.strikes > 1 ? ` ×${s.strikes}` : ''}${s.attacks === 2 ? (s.folge && s.folge.damage !== s.damage ? ` (+${s.folge.damage})` : ' (+)') : ''}`
  const hits = (s: typeof fc.attacker) => `${s.hit} %${s.attacks === 2 && s.folge && s.folge.hit !== s.hit ? ` / ${s.folge.hit} %` : ''}`
  return (
    <div className="vorhersage" aria-label="Vorhersage">
      <div className="fc-kopf">
        <span className="spieler-farbe">{a.name}</span>
        <span className="gegner-farbe">{d.name}</span>
      </div>
      {line('HP', String(a.hp), String(d.hp))}
      {line('Schaden', damage(fc.attacker), df ? damage(df) : '–')}
      {line('Treffer', hits(fc.attacker), df ? hits(df) : '–')}
      {line('Krit', `${fc.attacker.crit} %`, df ? `${df.crit} %` : '–')}
      {[...new Set([...(fc.attacker.status ?? []), ...(df?.status ?? [])].map((z) => hitStatus(z)))].map((name) => {
        const l = fc.attacker.status?.find((z) => hitStatus(z) === name)
        const r = df?.status?.find((z) => hitStatus(z) === name)
        return (
          <div key={name} className="fc-zustand">
            {line(name, l ? `${l.chance} %` : '–', r ? `${r.chance} %` : '–')}
          </div>
        )
      })}
      <p className="fc-fuss">
        {art ? `${artName(art)} · ` : ''}
        {fc.attacker.kunstProc ? `Auslöser ${fc.attacker.kunstProc.chance} %: Angriff +${fc.attacker.kunstProc.atk} · ` : ''}
        {fc.attacker.effectiveness > 1 ? 'effektiv · ' : ''}
        {!df ? 'kein Gegenangriff · ' : ''}(+) = setzt nach
      </p>
    </div>
  )
}
