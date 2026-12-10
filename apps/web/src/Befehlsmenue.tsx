/**
 * Befehlsmenü neben der Einheit (E-90): nach dem Ziehen (oder bei erneutem Klick auf die
 * Einheit) erscheinen die möglichen Befehle. „Angreifen“ hebt die Ziele hervor; mit Ziel gleitet die Vorhersage ein.
 */
import { useEffect, useState } from 'react'
import { manhattan } from '@faden/rules'
import {
  aktiveFaehigkeiten,
  angriffVorhersage,
  freieFelderNahe,
  heilZiele,
  inventarVon,
  kuensteVon,
  moeglicheUnterstuetzungen,
  reichweite,
  UNTERSTUETZUNG_NAMEN,
  UNTERSTUETZUNG_TEXTE,
  waffenVon,
  type Befehl,
  type EinheitState,
  type Spielstand,
} from '@faden/game'
import { content, inhaltFuer, kunstName, waffeName, waffeZusatz } from './inhalt.ts'
import { Vorhersage } from './EinheitPanel.tsx'
import { Symbol, type SymbolName } from './Symbol.tsx'
import { sfx } from './klang/sfx.ts'

export type MenueModus =
  'menue' | 'unterstuetzen' | 'angriff' | 'heilen' | 'gegenstand' | 'oeffnen' | 'tragen' | 'absetzen' | 'wachruetteln' | `faehigkeit:${string}`

interface Props {
  stand: Spielstand
  e: EinheitState
  modus: MenueModus
  setModus: (m: MenueModus) => void
  ziel: string | null
  setZiel: (id: string | null) => void
  befehl: (b: Befehl) => Promise<string | null>
  meldung: (t: string | null) => void
  schliessen: () => void
  /** Seitenleiste mit allen Aktionen öffnen (Tauschen, Fähigkeiten …). */
  mehr: () => void
  /** Statusbild der Einheit öffnen (E-116). */
  details?: () => void
  /** Gambit-Felder auf der Karte zeigen (null = keine). */
  setVorschau?: (felder: string[] | null) => void
}

/** Gegner, die die Einheit vom aktuellen Feld mit irgendeiner Waffe erreicht. */
export function angreifbar(stand: Spielstand, e: EinheitState): EinheitState[] {
  const c = inhaltFuer(stand)
  const waffen = waffenVon(c, e).filter((w) => content.waffen.get(w)?.art !== 'stab')
  return Object.values(stand.einheiten).filter((u) => {
    if (!u.aktiv || u.seite === e.seite || (u.amBoden && e.seite === 'gegner')) return false
    if (u.ueberall) return waffen.length > 0 // Omnis (E-124): von jedem Feld
    const d = manhattan(e, u)
    return waffen.some((w) => {
      const [min, max] = reichweite(c, stand, e.id, w)
      return d >= min && d <= max
    })
  })
}

export function Befehlsmenue({ stand, e, modus, setModus, ziel, setZiel, befehl, meldung, schliessen, mehr, details, setVorschau }: Props) {
  const c = inhaltFuer(stand)
  const [waffe, setWaffe] = useState(e.waffe)
  const [kunst, setKunst] = useState('')
  const [option, setOption] = useState<string | null>(null)
  useEffect(() => {
    setOption(null)
    setVorschau?.(null)
  }, [modus, setVorschau])
  useEffect(() => () => setVorschau?.(null), [setVorschau])
  useEffect(() => setWaffe(e.waffe), [e.waffe, e.id])
  useEffect(() => sfx('menue'), [e.id])
  useEffect(() => {
    if (modus !== 'menue') sfx('waehlen')
  }, [modus])
  useEffect(() => {
    if (ziel) sfx('waehlen')
  }, [ziel])

  const ausfuehren = async (b: Befehl) => {
    const f = await befehl(b)
    meldung(f)
    if (!f) schliessen()
  }

  // Was geht von hier aus?
  const ziele = angreifbar(stand, e)
  const verbuendete = Object.values(stand.einheiten).filter((u) => u.aktiv && u.seite === e.seite && u.id !== e.id)
  // Heilen (Stab): erscheint immer, wenn die Einheit einen Stab trägt; ohne Ziel ausgegraut mit Grund
  const heilen = heilZiele(c, stand, e.id)
  const heilziele = heilen.ziele.map(({ stab, ziel: u }) => ({ stab, u }))
  const nachbarn = verbuendete.filter((u) => manhattan(e, u) === 1)
  const items = inventarVon(c, e).filter((id) => c.gegenstaende.get(id)?.art === 'verbrauch')
  const karte = stand.karte ? c.karten.get(stand.karte) : undefined
  const objekte = (karte?.objekte ?? []).filter(
    (o) =>
      ['tuer', 'truhe', 'hebel'].includes(o.art) &&
      manhattan(e, { x: o.feld[0], y: o.feld[1] }) <= 1 &&
      !stand.geoeffnet.includes(`${o.feld[0]},${o.feld[1]}`) &&
      (o.art !== 'tuer' || o.geschlossen),
  )
  const getragen = e.traegt ? stand.einheiten[e.traegt] : undefined
  const wach = nachbarn.filter((u) => u.erstarrung > 0)
  // Stoßen, Umstellen, Platztausch, Zurückziehen (E-110)
  const hilfen = moeglicheUnterstuetzungen(c, stand, e)
  // Zug zurücknehmen (E-109) mit „B“
  const zugZurueck = e.hatBewegt && !!e.vorher
  // Aktive Fähigkeiten mit Wirkung (E-98); ohne Ziel in Reichweite erscheinen sie nicht
  const faehig = aktiveFaehigkeiten(c, stand, e.id).filter((a) => a.automatisch && (a.ziele === 'selbst' || a.ziele.length > 0 || a.gesperrt))

  const eintrag = (name: SymbolName, text: string, onClick: () => void, aus = false, titel?: string) => (
    <button key={text} className="befehl" onClick={onClick} disabled={aus} title={titel}>
      <Symbol name={name} />
      <span>{text}</span>
    </button>
  )
  const zurueck = (
    <button className="leise befehl-zurueck" onClick={() => (sfx('zurueck'), setZiel(null), setModus('menue'))}>
      <Symbol name="links" /> Zurück
    </button>
  )

  if (modus === 'angriff') {
    const zielE = ziel ? stand.einheiten[ziel] : undefined
    if (!zielE)
      return (
        <div className="befehlsmenue" role="menu" aria-label="Ziel wählen">
          <p className="befehl-titel">Ziel wählen</p>
          <p className="hinweis">Rot umrandete Gegner anklicken.</p>
          {ziele.map((u) => eintrag('angriff', u.name, () => setZiel(u.id)))}
          {zurueck}
        </div>
      )
    const kuenste = kuensteVon(c, e)
      .map((k) => content.kampfkuenste.get(k)!)
      .filter((k) => k.art === content.waffen.get(waffe)?.art)
    const fc = angriffVorhersage(c, stand, e.id, zielE.id, waffe, kunst || undefined)
    const waffen = waffenVon(c, e).filter((w) => content.waffen.get(w)?.art !== 'stab')
    return (
      <div className="befehlsmenue vorhersage-fenster" role="dialog" aria-label={`Vorhersage gegen ${zielE.name}`}>
        <div className="zeile">
          <select value={waffe} onChange={(ev) => (setWaffe(ev.target.value), setKunst(''))} aria-label="Waffe">
            {waffen.map((w) => (
              <option key={w} value={w}>
                {waffeName(w)}
                {waffeZusatz(e, w)}
              </option>
            ))}
          </select>
          {kuenste.length > 0 && (
            <select value={kunst} onChange={(ev) => setKunst(ev.target.value)} aria-label="Kampftechnik">
              <option value="">Normaler Angriff</option>
              {kuenste.map((k) => (
                <option key={k.id} value={k.id} disabled={(e.haltbarkeit[waffe] ?? 0) <= 0}>
                  {k.name} (−{k.hb} Hb)
                </option>
              ))}
            </select>
          )}
        </div>
        {typeof fc === 'string' ? <p className="warn">{fc}</p> : <Vorhersage fc={fc} a={e} d={zielE} kunst={kunst || null} />}
        {zielE.barriere && (
          <p className="hinweis">
            {zielE.barriere.versiegelt
              ? 'Die Kreise sind versiegelt: Dieser Angriff bewirkt nichts.'
              : `Kreise statt HP: Der Schaden trifft den äußeren Kreis (${zielE.barriere.punkte}/${zielE.barriere.max}); ${zielE.barriere.kreise} Kreise übrig.`}
          </p>
        )}
        <div className="knopf-reihe">
          <button
            className="primaer"
            disabled={typeof fc === 'string'}
            onClick={async () => {
              if (waffe !== e.waffe) {
                const f = await befehl({ typ: 'waffe_wechseln', id: e.id, waffe })
                if (f) return meldung(f)
              }
              await ausfuehren({ typ: 'angreifen', id: e.id, ziel: zielE.id, waffe, ...(kunst ? { kunst } : {}) })
              setZiel(null)
            }}
          >
            <Symbol name="angriff" /> {kunst ? `${kunstName(kunst)} einsetzen` : 'Angreifen'}
          </button>
          {zurueck}
        </div>
      </div>
    )
  }

  if (modus.startsWith('faehigkeit:')) {
    const a = faehig.find((x) => x.id === modus.slice('faehigkeit:'.length))
    const ziele = a && a.ziele !== 'selbst' ? a.ziele : []
    const gewaehlt = ziele.find((z) => z.id === option)
    // Gambit: erst Richtung/Ziel wählen (Felder leuchten auf), dann Vorhersage je Ziel bestätigen (E-96)
    if (gewaehlt?.felder)
      return (
        <div className="befehlsmenue vorhersage-fenster" role="dialog" aria-label={`${a!.name}: Vorhersage`}>
          <p className="befehl-titel">
            {a!.name} · {gewaehlt.text}
          </p>
          {gewaehlt.vorschau?.length ? (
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
                {gewaehlt.vorschau.map((v) => (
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
            <button className="primaer" onClick={() => ausfuehren({ typ: 'faehigkeit_einsetzen', id: e.id, faehigkeit: a!.id, ziel: gewaehlt.id })}>
              <Symbol name="angriff" /> Ausführen
            </button>
            <button className="leise befehl-zurueck" onClick={() => (setOption(null), setVorschau?.(null))}>
              <Symbol name="links" /> Zurück
            </button>
          </div>
        </div>
      )
    return (
      <div className="befehlsmenue" role="menu" aria-label={a?.name}>
        <p className="befehl-titel">{a?.name}</p>
        {ziele.map((z) => (
          <button
            key={z.id}
            className="befehl"
            onMouseEnter={() => z.felder && setVorschau?.(z.felder)}
            onFocus={() => z.felder && setVorschau?.(z.felder)}
            onMouseLeave={() => z.felder && !option && setVorschau?.(null)}
            onClick={() =>
              z.felder ? (setOption(z.id), setVorschau?.(z.felder)) : ausfuehren({ typ: 'faehigkeit_einsetzen', id: e.id, faehigkeit: a!.id, ziel: z.id })
            }
          >
            <Symbol name="pfeil" />
            <span>{z.text}</span>
          </button>
        ))}
        {zurueck}
      </div>
    )
  }

  if (modus === 'unterstuetzen')
    return (
      <div className="befehlsmenue" role="menu" aria-label="Unterstützen">
        <p className="befehl-titel">Unterstützen</p>
        {hilfen.map((h) => (
          <button
            key={h.art + h.ziel.id}
            className="befehl"
            title={UNTERSTUETZUNG_TEXTE[h.art]}
            onMouseEnter={() => setVorschau?.(h.felder.map((f) => `${f.x},${f.y}`))}
            onFocus={() => setVorschau?.(h.felder.map((f) => `${f.x},${f.y}`))}
            onMouseLeave={() => setVorschau?.(null)}
            onClick={() => ausfuehren({ typ: 'unterstuetzen', id: e.id, ziel: h.ziel.id, art: h.art })}
          >
            <Symbol name="pfeil" />
            <span>
              {UNTERSTUETZUNG_NAMEN[h.art]} · {h.ziel.name}
            </span>
          </button>
        ))}
        {zurueck}
      </div>
    )

  if (modus !== 'menue') {
    const liste: Array<{ key: string; text: string; b: Befehl }> =
      modus === 'heilen'
        ? heilziele.map(({ stab, u }) => ({
            key: stab + u.id,
            text: `${u.name} (${u.hp}/${u.maxHp}${u.amBoden ? ', am Boden' : ''}) · ${waffeName(stab)}${waffeZusatz(e, stab)}`,
            b: { typ: 'heilen', id: e.id, ziel: u.id, stab },
          }))
        : modus === 'gegenstand'
          ? items.flatMap((id) => {
              const g = c.gegenstaende.get(id)!
              const rest = e.ladungen?.[id] ?? g.ladungen
              return [
                { key: id, text: `${g.name} (${rest}) für ${e.name}`, b: { typ: 'gegenstand_benutzen', id: e.id, gegenstand: id } as Befehl },
                ...nachbarn.map((u) => ({
                  key: id + u.id,
                  text: `${g.name} → ${u.name}${u.amBoden ? ' (am Boden)' : ''}`,
                  b: { typ: 'gegenstand_benutzen', id: e.id, gegenstand: id, ziel: u.id } as Befehl,
                })),
              ]
            })
          : modus === 'oeffnen'
            ? objekte.map((o) => ({
                key: `${o.feld}`,
                text: `${o.name}${o.verschlossen ? ' (verschlossen)' : ''}`,
                b: { typ: 'interagieren', id: e.id, x: o.feld[0], y: o.feld[1] },
              }))
            : modus === 'tragen'
              ? nachbarn
                  .filter((u) => !u.traegt)
                  .map((u) => ({ key: u.id, text: `${u.name}${u.amBoden ? ' (am Boden)' : ''}`, b: { typ: 'retten', id: e.id, ziel: u.id } }))
              : modus === 'absetzen' && getragen
                ? freieFelderNahe(c, stand, getragen, e.x, e.y, 1).map(([x, y]) => ({
                    key: `${x},${y}`,
                    text: `Feld [${x}, ${y}]`,
                    b: { typ: 'absetzen', id: e.id, x, y },
                  }))
                : wach.map((u) => ({ key: u.id, text: `${u.name} (Erstarrung ${u.erstarrung})`, b: { typ: 'wachruetteln', id: e.id, ziel: u.id } }))
    return (
      <div className="befehlsmenue" role="menu">
        {liste.map((x) => (
          <button key={x.key} className="befehl" onClick={() => ausfuehren(x.b)}>
            <Symbol name="pfeil" />
            <span>{x.text}</span>
          </button>
        ))}
        {zurueck}
      </div>
    )
  }

  return (
    <div className="befehlsmenue" role="menu" aria-label={`Befehle für ${e.name}`}>
      <p className="befehl-titel">{e.name}</p>
      {ziele.length > 0 && eintrag('angriff', 'Angreifen', () => setModus('angriff'))}
      {heilen.hatStab &&
        eintrag(
          'heilen',
          heilziele.length ? 'Heilen' : 'Heilen (niemand in Reichweite)',
          () => setModus('heilen'),
          !heilziele.length,
          heilen.grund ?? undefined,
        )}
      {heilen.hatStab && !heilziele.length && heilen.grund && <p className="befehl-grund">{heilen.grund}</p>}
      {items.length > 0 && eintrag('beutel', 'Gegenstand', () => setModus('gegenstand'))}
      {objekte.length > 0 && eintrag('tuer', 'Öffnen', () => setModus('oeffnen'))}
      {wach.length > 0 && eintrag('haken', 'Wachrütteln', () => setModus('wachruetteln'))}
      {getragen
        ? eintrag('tragen', 'Absetzen', () => setModus('absetzen'))
        : nachbarn.some((u) => !u.traegt) && eintrag('tragen', 'Tragen', () => setModus('tragen'))}
      {hilfen.length > 0 && eintrag('tauschen', 'Unterstützen', () => setModus('unterstuetzen'))}
      {faehig.map((a) =>
        eintrag(
          'stern',
          a.gesperrt ? `${a.name} (${a.gesperrt})` : a.name,
          () => (a.ziele === 'selbst' ? ausfuehren({ typ: 'faehigkeit_einsetzen', id: e.id, faehigkeit: a.id }) : setModus(`faehigkeit:${a.id}`)),
          !!a.gesperrt,
        ),
      )}
      {details && eintrag('person', 'Status', details)}
      {eintrag('protokoll', 'Mehr …', mehr)}
      {eintrag('warten', 'Warten', () => ausfuehren({ typ: 'warten', id: e.id }))}
      {zugZurueck ? (
        <button
          className="leise befehl-zurueck"
          title="Zug zurücknehmen (Esc)"
          onClick={async () => {
            sfx('zurueck')
            const f = await befehl({ typ: 'zug_zuruecknehmen', id: e.id })
            meldung(f)
            if (!f) schliessen()
          }}
        >
          <Symbol name="links" /> Zug zurück
        </button>
      ) : (
        <button className="leise befehl-zurueck" onClick={schliessen}>
          <Symbol name="schliessen" /> Schließen
        </button>
      )}
    </div>
  )
}
