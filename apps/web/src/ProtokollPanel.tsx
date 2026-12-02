/** Protokoll aller Ereignisse und Chat; darunter Proben würfeln. */
import { useEffect, useRef, useState } from 'react'
import { FERTIGKEIT_BONUS, FERTIGKEITEN, figurEinheit, figurMental } from '@faden/content'
import type { Difficulty } from '@faden/rules'
import { angeforderteProbe, fertigkeitenVon, type Befehl, type GespeichertesEreignis, type Spielstand } from '@faden/game'
import type { Anwesenheit } from './verbindung.ts'
import type { Ich } from './api.ts'
import { beschreibe, inhaltFuer } from './inhalt.ts'
import { leseSzenenEinstellung, schreibSzenenEinstellung, type SzenenEinstellung } from './kampf/Kampfszene.tsx'

interface Props {
  stand: Spielstand
  protokoll: GespeichertesEreignis[]
  ich: Ich
  befehl: (b: Befehl) => Promise<string | null>
  meldung: (t: string | null) => void
  anwesenheit: Anwesenheit
}

export function ProtokollPanel({ stand, protokoll, ich, befehl, meldung, anwesenheit }: Props) {
  const [text, setText] = useState('')
  /** '' = an alle, 'sl' = nur SL, sonst Spieler-ID (Flüstern, E-103). */
  const [an, setAn] = useState('')
  const andere = anwesenheit.spieler.filter((p) => !p.widerrufen && p.id !== ich.id)
  const ende = useRef<HTMLLIElement | null>(null)
  // Block-Body: scrollIntoView liefert in neuen Browsern ein Promise, das React sonst als Cleanup aufrufen würde
  useEffect(() => {
    ende.current?.scrollIntoView({ block: 'nearest' })
  }, [protokoll.length])

  return (
    <div className="protokoll-panel">
      <ol className="protokoll" aria-live="polite">
        {protokoll.map((e) => {
          const ev = e.ereignis
          const art = ev.typ === 'chat' ? (ev.nurSl || ev.an ? 'chat verdeckt' : 'chat') : ev.typ === 'kampf' || ev.typ === 'probe' ? 'wurf' : 'system'
          return (
            <li key={e.seq} className={art}>
              {ev.typ === 'chat' && <strong>{ev.von}: </strong>}
              {beschreibe(e, stand)}
            </li>
          )
        })}
        <li ref={ende} aria-hidden="true" />
      </ol>
      <form
        className="zeile"
        onSubmit={async (ev) => {
          ev.preventDefault()
          if (!text.trim()) return
          const ziel = andere.find((p) => p.id === an)
          const f = await befehl({ typ: 'chat', text, ...(an === 'sl' ? { nurSl: true } : ziel ? { an: [ziel.id], anNamen: [ziel.name] } : {}) })
          meldung(f)
          if (!f) setText('')
        }}
      >
        <input id="chat-text" value={text} onChange={(e) => setText(e.target.value)} placeholder={an ? 'Flüstern …' : 'Nachricht an alle'} maxLength={1000} />
        <select id="chat-an" value={an} onChange={(e) => setAn(e.target.value)} aria-label="An wen?">
          <option value="">an alle</option>
          <option value="sl">{ich.rolle === 'sl' ? 'verdeckt (nur SL)' : 'nur an die SL'}</option>
          {andere.map((p) => (
            <option key={p.id} value={p.id}>
              an {p.name}
            </option>
          ))}
        </select>
        <button type="submit">Senden</button>
      </form>
      <ProbeForm stand={stand} ich={ich} befehl={befehl} meldung={meldung} />
      <SzenenWahl />
    </div>
  )
}

const WERTE: Array<[string, string]> = [
  ['wissen', 'Wissen'],
  ['weisheit', 'Weisheit'],
  ['wille', 'Wille'],
  ['wunsch', 'Wunsch'],
  ['str', 'Str'],
  ['spd', 'Spd'],
  ['dex', 'Dex'],
  ['cha', 'Cha'],
]

function ProbeForm({ stand, ich, befehl, meldung }: Omit<Props, 'protokoll' | 'anwesenheit'>) {
  const c = inhaltFuer(stand)
  const eigene = [...c.figuren.values()].filter((f) => ich.rolle === 'sl' || stand.zuteilung[f.id] === ich.id)
  const [figur, setFigur] = useState(eigene[0]?.id ?? '')
  const [wert, setWert] = useState('weisheit')
  const [schwierigkeit, setSchwierigkeit] = useState<Difficulty>('normal')
  const [bonus, setBonus] = useState(0)
  const [fertigkeit, setFertigkeit] = useState('')
  const sf = stand.figuren[figur]
  const geuebt = !!fertigkeit && !!sf && fertigkeitenVon(sf.erschaffung).includes(fertigkeit)
  const zahl = (() => {
    if (!figur) return 0
    const m = figurMental(c, figur) as unknown as Record<string, number>
    const s = figurEinheit(c, figur).stats as unknown as Record<string, number>
    return m[wert] ?? s[wert] ?? 0
  })()
  if (eigene.length === 0) return null
  return (
    <details className="probe">
      <summary>Probe würfeln</summary>
      <div className="raster-2">
        <label>
          Figur
          <select id="probe-figur" value={figur} onChange={(e) => setFigur(e.target.value)}>
            {eigene.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name.split(' ')[0]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Wert ({zahl})
          <select id="probe-wert" value={wert} onChange={(e) => setWert(e.target.value)}>
            {WERTE.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          Schwierigkeit
          <select id="probe-schwierigkeit" value={schwierigkeit} onChange={(e) => setSchwierigkeit(e.target.value as Difficulty)}>
            <option value="leicht">Leicht (+30)</option>
            <option value="normal">Normal</option>
            <option value="schwer">Schwer (−20)</option>
            <option value="sehr_schwer">Sehr schwer (−40)</option>
            <option value="heroisch">Heroisch (−60)</option>
          </select>
        </label>
        <label>
          Fertigkeit{fertigkeit ? (geuebt ? ` (geübt, +${FERTIGKEIT_BONUS})` : ' (nicht geübt)') : ''}
          <select id="probe-fertigkeit" value={fertigkeit} onChange={(e) => setFertigkeit(e.target.value)}>
            <option value="">(keine)</option>
            {FERTIGKEITEN.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sonstiges (±)
          <input id="probe-bonus" type="number" value={bonus} onChange={(e) => setBonus(Number(e.target.value) || 0)} />
        </label>
      </div>
      <button
        className="primaer"
        onClick={async () =>
          meldung(
            await befehl({
              typ: 'probe',
              wer: c.figuren.get(figur)!.name.split(' ')[0]!,
              wert: WERTE.find(([k]) => k === wert)![1],
              zahl,
              schwierigkeit,
              bonus,
              ...(geuebt ? { fertigkeit: FERTIGKEIT_BONUS } : {}),
              ...(fertigkeit ? { notiz: FERTIGKEITEN.find((f) => f.id === fertigkeit)!.name } : {}),
            }),
          )
        }
      >
        W100 würfeln
      </button>
      {ich.rolle === 'sl' && (
        <button
          title="Der Spieler dieser Figur sieht die Chance und würfelt selbst"
          onClick={async () =>
            meldung(
              await befehl({
                typ: 'probe_anfordern',
                figur,
                wert,
                schwierigkeit,
                ...(bonus ? { bonus } : {}),
                ...(fertigkeit ? { fertigkeit } : {}),
              }),
            )
          }
        >
          Beim Spieler anfordern
        </button>
      )}
      {ich.rolle === 'sl' && (stand.probenAnfragen ?? []).length > 0 && (
        <ul className="liste klein">
          {stand.probenAnfragen!.map((a) => {
            const p = angeforderteProbe(c, stand, a)
            return (
              <li key={a.id} className="zeile">
                <span className="wachsen">
                  offen: {p.wer} – {p.wertName} ({p.chance} %)
                </span>
                <button className="leise" onClick={async () => meldung(await befehl({ typ: 'probe_abbrechen', id: a.id }))}>
                  zurückziehen
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </details>
  )
}

/** Kampfszene an/aus – gilt nur für diesen Browser (E-82). */
function SzenenWahl() {
  const [wert, setWert] = useState<SzenenEinstellung>(leseSzenenEinstellung)
  return (
    <label className="szenen-wahl">
      Kampfszenen
      <select
        value={wert}
        onChange={(e) => {
          const v = e.target.value as SzenenEinstellung
          schreibSzenenEinstellung(v)
          setWert(v)
        }}
      >
        <option value="an">immer zeigen</option>
        <option value="bosse">nur bei Bossen</option>
        <option value="aus">nicht zeigen</option>
      </select>
    </label>
  )
}
