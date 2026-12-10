/** Seitenleiste: gewählte Einheit, ihre Aktionen und die Vorhersage. */
import { useState } from 'react'
import { manhattan, type Forecast } from '@faden/rules'
import {
  angriffVorhersage,
  erkundetFrei,
  istVorhersehbar,
  kannHandeln,
  kuensteVon,
  heilZiele,
  waffenVon,
  type Befehl,
  type EinheitState,
  type Spielstand,
} from '@faden/game'
import { content, inhaltFuer, kunstName, kurzStatus, waffeName, waffeZusatz, trefferZustand } from './inhalt.ts'
import { AktionenPanel } from './AktionenPanel.tsx'
import { erstarrungTooltip, WERT_ERKLAERUNG } from './erklaerungen.ts'
import { Symbol } from './Symbol.tsx'

interface Props {
  stand: Spielstand
  einheit: EinheitState
  ziel: string | null
  setZiel: (id: string | null) => void
  steuerbar: boolean
  befehl: (b: Befehl) => Promise<string | null>
  meldung: (t: string | null) => void
  /** Statusbild öffnen (E-116). */
  details?: () => void
}

export function EinheitPanel({ stand, einheit: e, ziel, setZiel, steuerbar, befehl, meldung, details }: Props) {
  const [kunst, setKunst] = useState('')
  const c = inhaltFuer(stand)
  const waffe = content.waffen.get(e.waffe)
  const kuenste = kuensteVon(c, e)
    .map((k) => content.kampfkuenste.get(k)!)
    .filter((k) => k.art === waffe?.art)
  const zielEinheit = ziel ? stand.einheiten[ziel] : undefined
  const fc: Forecast | string | null =
    zielEinheit && zielEinheit.seite !== e.seite ? angriffVorhersage(c, stand, e.id, zielEinheit.id, e.waffe, kunst || undefined) : null
  const darf = steuerbar && kannHandeln(e) && !e.hatGehandelt
  // Erkundung (E-132): keine Kampfbefehle
  const frei = erkundetFrei(stand)

  const ausfuehren = async (b: Befehl) => {
    const f = await befehl(b)
    meldung(f)
    if (!f) setKunst('')
  }

  // Heilen und Wachrütteln: mögliche Ziele
  const verbuendete = Object.values(stand.einheiten).filter((u) => u.aktiv && u.seite === e.seite && u.id !== e.id)
  const heilen = heilZiele(c, stand, e.id)
  const heilziele = heilen.ziele
  const wachZiele = verbuendete.filter((u) => u.erstarrung > 0 && manhattan(e, u) === 1)

  return (
    <section className="panel" aria-label={`Einheit ${e.name}`}>
      <header className="panel-kopf">
        <h2 className={`einheit-name ${e.seite}`}>{e.name}</h2>
        <span className="status">{kurzStatus(e)}</span>
        {details && (
          <button className="leise klein" title="Werte, Zustände, Fähigkeiten, Techniken, Inventar (Taste R)" onClick={details}>
            <Symbol name="person" /> Status
          </button>
        )}
      </header>
      <dl className="werte-zeile">
        <div>
          <dt className="erklaert" title={WERT_ERKLAERUNG.hp}>
            HP
          </dt>
          <dd>
            {e.hp}/{e.maxHp}
          </dd>
        </div>
        <div>
          <dt className="erklaert" title={erstarrungTooltip(e.erstarrung)}>
            Erstarrung
          </dt>
          <dd title={erstarrungTooltip(e.erstarrung)}>{e.erstarrung}</dd>
        </div>
        <div>
          <dt>Waffe</dt>
          <dd>{waffeName(e.waffe)}</dd>
        </div>
        {istVorhersehbar(e) && (
          <div>
            <dt>Achtung</dt>
            <dd className="warn">vorhersehbar</dd>
          </div>
        )}
      </dl>

      {steuerbar && (
        <div className="aktionen">
          <label>
            Waffe
            <select value={e.waffe} onChange={(ev) => ausfuehren({ typ: 'waffe_wechseln', id: e.id, waffe: ev.target.value })}>
              {waffenVon(c, e).map((w) => (
                <option key={w} value={w}>
                  {waffeName(w)}
                  {waffeZusatz(e, w)}
                </option>
              ))}
            </select>
          </label>
          {kuenste.length > 0 && !frei && (
            <label>
              Kampfkunst
              <select value={kunst} onChange={(ev) => setKunst(ev.target.value)}>
                <option value="">Normaler Angriff</option>
                {kuenste.map((k) => (
                  <option key={k.id} value={k.id} disabled={(e.haltbarkeit[e.waffe] ?? 0) <= 0}>
                    {k.name} (−{k.hb} Hb)
                  </option>
                ))}
              </select>
            </label>
          )}

          {frei && (
            <p className="hinweis">
              Erkundung: ein Feld anklicken zum Ziehen (unter der Maus blau = geht, rot gestrichelt = gesperrt). Gegenstände benutzen und tauschen geht auch
              hier.
            </p>
          )}
          {!frei && !e.hatGehandelt && kannHandeln(e) && (
            <p className="hinweis">
              {e.hatBewegt
                ? 'Bewegt. Jetzt eine Aktion wählen oder warten.'
                : 'Blaues Feld anklicken zum Bewegen, rot markierten Gegner anklicken zum Angreifen.'}
            </p>
          )}

          {fc && typeof fc === 'string' && <p className="warn">{fc}</p>}
          {fc && typeof fc !== 'string' && zielEinheit && <Vorhersage fc={fc} a={e} d={zielEinheit} kunst={kunst || null} />}
          {fc && typeof fc !== 'string' && zielEinheit && (
            <div className="knopf-reihe">
              <button
                className="primaer"
                disabled={!darf}
                onClick={() => ausfuehren({ typ: 'angreifen', id: e.id, ziel: zielEinheit.id, ...(kunst ? { kunst } : {}) }).then(() => setZiel(null))}
              >
                {kunst ? `${kunstName(kunst)} einsetzen` : 'Angreifen'}
              </button>
              <button className="leise" onClick={() => setZiel(null)}>
                Abbrechen
              </button>
            </div>
          )}

          {!frei && (
            <div className="knopf-reihe">
              {heilziele.map((h) => (
                <button key={`${h.stab}${h.ziel.id}`} disabled={!darf} onClick={() => ausfuehren({ typ: 'heilen', id: e.id, ziel: h.ziel.id, stab: h.stab })}>
                  {waffeName(h.stab)}: {h.ziel.name} heilen
                </button>
              ))}
              {wachZiele.map((u) => (
                <button key={`w${u.id}`} disabled={!darf} onClick={() => ausfuehren({ typ: 'wachruetteln', id: e.id, ziel: u.id })}>
                  {u.name} wachrütteln
                </button>
              ))}
              <button disabled={!darf} onClick={() => ausfuehren({ typ: 'warten', id: e.id })}>
                Warten
              </button>
            </div>
          )}
          <AktionenPanel stand={stand} e={e} darf={darf} ausfuehren={ausfuehren} />
        </div>
      )}
    </section>
  )
}

export function Vorhersage({ fc, a, d, kunst }: { fc: Forecast; a: EinheitState; d: EinheitState; kunst: string | null }) {
  const zeile = (label: string, l: string, r: string) => (
    <div className="fc-zeile">
      <span className="fc-l">{l}</span>
      <span className="fc-label">{label}</span>
      <span className="fc-r">{r}</span>
    </div>
  )
  const df = fc.defender
  // Der Technik-Bonus gilt nur im ersten Schlag – das Nachsetzen zeigt seinen eigenen Wert
  const schaden = (s: typeof fc.attacker) =>
    `${s.damage}${s.strikes > 1 ? ` ×${s.strikes}` : ''}${s.attacks === 2 ? (s.folge && s.folge.damage !== s.damage ? ` (+${s.folge.damage})` : ' (+)') : ''}`
  const treffer = (s: typeof fc.attacker) => `${s.hit} %${s.attacks === 2 && s.folge && s.folge.hit !== s.hit ? ` / ${s.folge.hit} %` : ''}`
  return (
    <div className="vorhersage" aria-label="Vorhersage">
      <div className="fc-kopf">
        <span className="spieler-farbe">{a.name}</span>
        <span className="gegner-farbe">{d.name}</span>
      </div>
      {zeile('HP', String(a.hp), String(d.hp))}
      {zeile('Schaden', schaden(fc.attacker), df ? schaden(df) : '–')}
      {zeile('Treffer', treffer(fc.attacker), df ? treffer(df) : '–')}
      {zeile('Krit', `${fc.attacker.crit} %`, df ? `${df.crit} %` : '–')}
      {[...new Set([...(fc.attacker.status ?? []), ...(df?.status ?? [])].map((z) => trefferZustand(z)))].map((name) => {
        const l = fc.attacker.status?.find((z) => trefferZustand(z) === name)
        const r = df?.status?.find((z) => trefferZustand(z) === name)
        return (
          <div key={name} className="fc-zustand">
            {zeile(name, l ? `${l.chance} %` : '–', r ? `${r.chance} %` : '–')}
          </div>
        )
      })}
      <p className="fc-fuss">
        {kunst ? `${kunstName(kunst)} · ` : ''}
        {fc.attacker.kunstProc ? `Auslöser ${fc.attacker.kunstProc.chance} %: Angriff +${fc.attacker.kunstProc.atk} · ` : ''}
        {fc.attacker.effectiveness > 1 ? 'effektiv · ' : ''}
        {!df ? 'kein Gegenangriff · ' : ''}(+) = setzt nach
      </p>
    </div>
  )
}
