/**
 * Statusbildschirm einer Einheit während der Begegnung (E-116), aufgeteilt in Seiten:
 * 1 Übersicht (Statuswerte mit Gesamtwert, Kampfwerte, Ausgerüstet und Inventar, Fähigkeitslevel, Fähigkeiten, Zustand),
 * 2 Techniken und Magie (Kampftechniken, Angriffsmagie, Beistehmagie), 3 Klassenübersicht, 4 Steckbrief, 5 Wichtiges.
 * Nur ansehen, nichts ändern. ← → (oder 1–5) blättern; Esc und „R“ schließen (in Spiel.tsx).
 */
import { useEffect, useState } from 'react'
import {
  attackPower,
  attackSpeed,
  avoid,
  build,
  critAvoid,
  critRate,
  healAmount,
  healingBonus,
  hitRate,
  manhattan,
  MOVEMENT_RANK_TYPES,
  protection,
  STAT_KEYS,
  type CombatBonus,
  type CombatUnit,
  type MovementType,
} from '@faden/rules'
import {
  classCap,
  enemyUnit,
  figurEinheit,
  figurFaehigkeiten,
  persoenlicheLinie,
  terrainAt,
  toWeapon,
  zauberVon,
  type Content,
  type Klasse,
  type Steckbrief,
} from '@faden/content'
import {
  gemeisterteKlassen,
  istVorhersehbar,
  inventarVon,
  kampfEinheit,
  kuensteVon,
  movVon,
  rangVon,
  waffenVon,
  zauberNutzungen,
  ZUSTAND_NAME,
  ZUSTAND_TEXT,
  type EinheitState,
  type Spielstand,
} from '@faden/game'
import { inhaltFuer } from './inhalt.ts'
import { ERSTARRUNG_LOESEN, ERSTARRUNG_STUFEN, erklaerung, erstarrungTooltip, erstarrungWirkung, WERT_ERKLAERUNG } from './erklaerungen.ts'
import { kunstInfo, WAFFENART_NAME, WERT_NAME } from './figuren/bogen.ts'
import { Symbol, type SymbolName } from './Symbol.tsx'

const BONUS_NAME: Record<keyof CombatBonus, string> = {
  atk: 'Angriff',
  prot: 'Schutz/Abwehr',
  hit: 'Treffer',
  avoid: 'Ausweichen',
  crit: 'Krit',
  critAvoid: 'Krit-Ausweichen',
  as: 'AT',
}
const QUELLE_NAME: Record<string, string> = {
  klasse: 'Klasse',
  meisterung: 'Meisterung',
  waffenrang: 'Waffenrang',
  persoenlich: 'Persönlich',
  persoenlich_stufe: 'Persönliche Linie',
  lore: 'Lore',
  gegner: 'Gegner',
}
const STUFE_NAME: Record<string, string> = {
  grund: 'Grund',
  anfaenger: 'Anfänger',
  spezialist: 'Spezialist',
  fortgeschritten: 'Fortgeschritten',
  meister: 'Meister',
  lore: 'Lore',
}
export const BEWEGUNG: Record<MovementType, { name: string; symbol: SymbolName; text: string }> = {
  infanterie: { name: 'Infanterie', symbol: 'infanterie', text: 'Zu Fuß: normale Geländekosten.' },
  gepanzert: { name: 'Gepanzert', symbol: 'gepanzert', text: 'Schwere Rüstung: langsam in schwerem Gelände; anfällig für Waffen gegen Gepanzerte.' },
  beritten: { name: 'Beritten', symbol: 'beritten', text: 'Zu Pferd: schnell auf Ebenen, schwer im Wald; anfällig für Waffen gegen Beritten.' },
  flieger: { name: 'Flieger', symbol: 'flieger', text: 'Fliegt über Gelände hinweg; Bögen treffen Flieger besonders hart.' },
  tier: { name: 'Tier', symbol: 'tier', text: 'Tiergestalt: bewegt sich wie ein Tier durchs Gelände.' },
}
const TAG_NAME: Record<string, string> = {
  gepanzert: 'Gepanzert',
  geschrieben: 'Geschriebener',
  leer: 'Leere',
  stille: 'Stille',
  gebrochen: 'Gebrochen',
  lied: 'Lied',
  beritten: 'Beritten',
  flieger: 'Flieger',
}
export const FAMILIE_NAME: Record<string, string> = {
  mensch: 'Mensch',
  wunschlose: 'Wunschlose',
  willenlose: 'Willenlose',
  stille_haende: 'Stille Hände',
  geschriebene: 'Geschriebene',
  traumfresser: 'Traumfresser',
  einzigartig: 'Einzigartig',
}
export const ROLLE_NAME: Record<string, string> = { fussvolk: 'Fußvolk', standard: 'Standard', elite: 'Elite', boss: 'Boss' }
const SEITEN = ['Übersicht', 'Techniken und Magie', 'Klassen', 'Steckbrief', 'Wichtiges'] as const

const vz = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`)
const boni = (b: Partial<CombatBonus>) =>
  (Object.entries(b) as [keyof CombatBonus, number][])
    .filter(([, v]) => v)
    .map(([k, v]) => `${BONUS_NAME[k]} ${vz(v)}`)
    .join(', ')

/** Wirkung, die gerade auf der Einheit liegt (für „Stärkungen“ und „Schwächungen“). */
interface Wirkung {
  name: string
  text: string
  gut: boolean
  dauer?: string
  /** Stufen mit Markierung der aktuellen (Erstarrung). */
  stufen?: Array<{ text: string; aktiv: boolean }>
  tooltip?: string
}

/** Fähigkeiten-IDs einer Einheit: Figur (persönlich, Klasse, ausgerüstet) bzw. Gegnervorlage. */
export function faehigkeitenVon(c: Content, e: EinheitState): string[] {
  if (e.quelle.kind === 'figur') return c.figuren.has(e.quelle.id) ? figurFaehigkeiten(c, e.quelle.id, e.inventar) : []
  return c.gegner.get(e.quelle.vorlage)?.faehigkeiten ?? []
}

/** Aktuelle Klasse und Stufe der Einheit. */
function klasseUndStufe(c: Content, e: EinheitState): { klasse: Klasse | undefined; stufe: number } {
  if (e.quelle.kind === 'figur') {
    const f = c.figuren.get(e.quelle.id)
    return { klasse: c.klassen.get(f?.pfad.at(-1) ?? ''), stufe: f?.stufe ?? 0 }
  }
  const q = e.quelle
  const g = c.gegner.get(q.vorlage)
  const step = g ? ([...g.linie].reverse().find((s) => s.abStufe <= q.stufe) ?? g.linie[0]!) : null
  return { klasse: step ? c.klassen.get(step.klasse) : undefined, stufe: q.stufe }
}

/** Einheit ohne Spielzustand (ohne Gelände, Auren, Zustände) – Vergleichsbasis für die Boni. */
function grund(c: Content, e: EinheitState, waffe: string): CombatUnit {
  return e.quelle.kind === 'figur'
    ? figurEinheit(c, e.quelle.id, { waffe, ...(e.inventar ? { inventar: e.inventar } : {}) })
    : enemyUnit(c, e.quelle.vorlage, e.quelle.stufe, { waffe })
}

/** Auren anderer Einheiten auf dieser Einheit, je Quelle (vgl. `aurenWirkung`). */
function auren(c: Content, stand: Spielstand, e: EinheitState): Wirkung[] {
  const tags = kampfEinheit(c, stand, e.id).tags
  const out: Wirkung[] = []
  for (const q of Object.values(stand.einheiten)) {
    if (!q.aktiv || q.amBoden) continue
    const d = manhattan(q, e)
    for (const fid of faehigkeitenVon(c, q)) {
      const fx = c.faehigkeiten.get(fid)
      for (const a of fx?.effekte ?? []) {
        if (a.typ !== 'aura' || d > a.radius) continue
        if (q.id === e.id && !a.selbst) continue
        const passt = a.ziel === 'verbuendete' ? q.seite === e.seite : q.seite !== e.seite
        if (!passt || (a.zielTags && !a.zielTags.some((t) => tags.includes(t)))) continue
        const teile = [
          boni(a.bonus),
          a.mov ? `Mov ${vz(a.mov)}` : '',
          a.schutz?.minus ? `Zustandschancen gegen sie −${a.schutz.minus}` : '',
          a.schutz?.immun?.length ? `geschützt vor: ${a.schutz.immun.map((z) => ZUSTAND_NAME[z as keyof typeof ZUSTAND_NAME] ?? z).join(', ')}` : '',
        ].filter(Boolean)
        out.push({ name: `${fx!.name} (${q.id === e.id ? 'selbst' : q.name})`, text: teile.join(' · ') || fx!.beschreibung, gut: a.ziel === 'verbuendete' })
      }
    }
  }
  return out
}

function wirkungen(c: Content, stand: Spielstand, e: EinheitState): Wirkung[] {
  const out: Wirkung[] = []
  for (const z of e.zustaende ?? []) {
    out.push({
      name: ZUSTAND_NAME[z.art],
      text: ZUSTAND_TEXT[z.art],
      gut: z.art === 'gestaerkt',
      dauer: z.bis ? `bis Ende Runde ${z.bis.runde}, ${z.bis.phase === 'spieler' ? 'Spielerphase' : 'Gegnerphase'}` : 'bis aufgehoben',
      ...(z.quelle ? { name: `${ZUSTAND_NAME[z.art]} (durch ${z.quelle})` } : {}),
    })
  }
  if (e.erstarrung > 0)
    out.push({
      name: `Erstarrung ${e.erstarrung} von 4`,
      text: `Wirkt jetzt: ${erstarrungWirkung(e.erstarrung)}. ${ERSTARRUNG_LOESEN}`,
      gut: false,
      stufen: ERSTARRUNG_STUFEN.map((s) => ({ text: `Stufe ${s.stufe}: ${s.text}`, aktiv: s.stufe <= e.erstarrung })),
      tooltip: erstarrungTooltip(e.erstarrung),
    })
  if (e.amBoden) out.push({ name: 'Am Boden', text: 'Kann nicht handeln, bis jemand hilft.', gut: false })
  if (istVorhersehbar(e))
    out.push({
      name: 'Vorhersehbar',
      text: 'Zweimal hintereinander dasselbe genutzt: „Das Drehbuch kennt dich“ wirkt gegen sie (Treffer +30, Krit +10).',
      gut: false,
    })
  if (e.traegt) out.push({ name: 'Trägt jemanden', text: `Spd und Dex halbiert (trägt ${stand.einheiten[e.traegt]?.name ?? '…'}).`, gut: false })
  if (stand.wolken?.some((w) => w.felder.includes(`${e.x},${e.y}`)))
    out.push({ name: 'In einer Kristallwolke', text: 'Treffer −10; zu Beginn der Phase droht Erstarrung.', gut: false })
  const karte = stand.karte ? c.karten.get(stand.karte) : undefined
  const g = karte ? terrainAt(c, karte, e.x, e.y) : undefined
  if (g && (g.bonus.ausweichen || g.bonus.def || g.bonus.res))
    out.push({
      name: `Gelände: ${g.name}`,
      text: [g.bonus.ausweichen && `Ausweichen ${vz(g.bonus.ausweichen)}`, g.bonus.def && `Def ${vz(g.bonus.def)}`, g.bonus.res && `Res ${vz(g.bonus.res)}`]
        .filter(Boolean)
        .join(', '),
      gut: g.bonus.ausweichen + g.bonus.def + g.bonus.res >= 0,
    })
  return [...out, ...auren(c, stand, e)]
}

interface Props {
  stand: Spielstand
  e: EinheitState
  bilder: Record<string, number>
  schliessen: () => void
}

export function EinheitDetails({ stand, e, bilder, schliessen }: Props) {
  const [seite, setSeite] = useState(0)
  useEffect(() => {
    const taste = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement || ev.target instanceof HTMLSelectElement) return
      if (ev.key === 'ArrowRight') setSeite((s) => (s + 1) % SEITEN.length)
      else if (ev.key === 'ArrowLeft') setSeite((s) => (s + SEITEN.length - 1) % SEITEN.length)
      else if (/^[1-5]$/.test(ev.key)) setSeite(Number(ev.key) - 1)
      else return
      ev.preventDefault()
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [])

  const c = inhaltFuer(stand)
  const jetzt = kampfEinheit(c, stand, e.id)
  const basis = grund(c, e, e.waffe)
  const { klasse, stufe } = klasseUndStufe(c, e)
  const fid = e.quelle.kind === 'figur' ? e.quelle.id : null
  const bild = fid ? bilder[`figur_${fid}`] : undefined
  const bewegung = BEWEGUNG[jetzt.movement]
  const gepanzert = jetzt.movement === 'gepanzert' || jetzt.tags.includes('gepanzert')
  const gegner = e.quelle.kind === 'gegner' ? c.gegner.get(e.quelle.vorlage) : undefined
  // Art der Einheit (Tags), ohne Doppel zu Bewegung, Rüstung und Familie
  const familie = gegner ? FAMILIE_NAME[gegner.familie]!.slice(0, 6) : ''
  const arten = [
    ...new Set(jetzt.tags.filter((t) => TAG_NAME[t] && t !== 'gepanzert' && t !== jetzt.movement && (!familie || !TAG_NAME[t]!.startsWith(familie)))),
  ]

  return (
    <div className="details-hintergrund" onMouseDown={(ev) => ev.target === ev.currentTarget && schliessen()}>
      <div className="details" role="dialog" aria-modal="true" aria-label={`Status von ${e.name}`}>
        <header className="details-kopf">
          <div className="details-bild-spalte">
            <div className={`details-bild ${e.seite}`}>
              {bild ? <img src={`/api/bilder/figur_${fid}?v=${bild}`} alt="" /> : <span>{e.kuerzel || e.name[0]}</span>}
            </div>
            <ul className="details-marken" aria-label="Einheitentyp">
              <li title={`${bewegung.name}: ${bewegung.text}`}>
                <Symbol name={bewegung.symbol} groesse={16} /> {bewegung.name}
              </li>
              <li
                className={gepanzert ? '' : 'leise'}
                title={gepanzert ? 'Gepanzert: hoher Schutz, aber anfällig für Panzerbrecher und Hammer.' : 'Keine schwere Rüstung.'}
              >
                <Symbol name={gepanzert ? 'gepanzert' : 'ungepanzert'} groesse={16} /> {gepanzert ? 'Rüstung' : 'Ohne Rüstung'}
              </li>
              {gegner && (
                <li title={`Familie: ${FAMILIE_NAME[gegner.familie]}`}>
                  <Symbol name="person" groesse={16} /> {FAMILIE_NAME[gegner.familie]}
                </li>
              )}
              {arten.map((t) => (
                <li key={t}>
                  <Symbol name="stern" groesse={16} /> {TAG_NAME[t]}
                </li>
              ))}
            </ul>
          </div>
          <div className="wachsen">
            <h2 className={`einheit-name ${e.seite}`}>{e.name}</h2>
            <p className="hinweis">
              {klasse?.name ?? '–'} · Stufe {stufe} · {e.seite === 'spieler' ? 'Verbündet' : `Gegner${gegner ? ` (${ROLLE_NAME[gegner.rolle]})` : ''}`}
              {e.hatGehandelt ? ' · hat gehandelt' : ''}
            </p>
            <div className="details-hp" role="meter" aria-label="HP" aria-valuemin={0} aria-valuemax={e.maxHp} aria-valuenow={e.hp}>
              <span>
                HP <strong>{e.hp}</strong>/{e.maxHp}
              </span>
              <span className="ep-balken">
                <div style={{ width: `${Math.max(0, Math.min(100, (e.hp / e.maxHp) * 100))}%` }} />
              </span>
            </div>
            <nav className="details-seiten" role="tablist" aria-label="Seiten">
              {SEITEN.map((s, i) => (
                <button
                  key={s}
                  role="tab"
                  aria-selected={i === seite}
                  className={i === seite ? 'gewaehlt' : 'leise'}
                  onClick={() => setSeite(i)}
                  title={`Seite ${i + 1} (Taste ${i + 1}, ← →)`}
                >
                  <span className="seiten-nr">{i + 1}</span> {s}
                </button>
              ))}
            </nav>
          </div>
          <button className="symbol leise" aria-label="Schließen" title="Schließen (Esc)" onClick={schliessen}>
            <Symbol name="schliessen" />
          </button>
        </header>

        {seite === 0 && <Uebersicht c={c} stand={stand} e={e} jetzt={jetzt} basis={basis} klasse={klasse} />}
        {seite === 1 && <TechnikUndMagie c={c} e={e} jetzt={jetzt} />}
        {seite === 2 && <Klassen c={c} stand={stand} e={e} klasse={klasse} />}
        {seite === 3 && <SteckbriefSeite c={c} stand={stand} e={e} />}
        {seite === 4 && <Wichtiges c={c} e={e} />}
        <p className="hinweis klein details-fuss">
          Seite {seite + 1} von {SEITEN.length} · ← → oder 1–5 zum Blättern · Esc schließt
        </p>
      </div>
    </div>
  )
}

// ── Seite 1: Übersicht ───────────────────────────────────────────────────────

function Uebersicht({
  c,
  stand,
  e,
  jetzt,
  basis,
  klasse,
}: {
  c: Content
  stand: Spielstand
  e: EinheitState
  jetzt: CombatUnit
  basis: CombatUnit
  klasse: Klasse | undefined
}) {
  const mov = movVon(c, e, stand)
  const movBasis = movVon(c, e)
  const waffe = c.waffen.get(e.waffe)
  const kampf: Array<[string, number, number]> = [
    ['Angriff', attackPower(jetzt), attackPower(basis)],
    ['AT', attackSpeed(jetzt), attackSpeed(basis)],
    ['Treffer', hitRate(jetzt), hitRate(basis)],
    ['Ausweichen', avoid(jetzt), avoid(basis)],
    ['Krit', critRate(jetzt), critRate(basis)],
    ['Krit-Ausw.', critAvoid(jetzt), critAvoid(basis)],
    ['Schutz', protection(jetzt, 'physisch'), protection(basis, 'physisch')],
    ['Abwehr', protection(jetzt, 'magisch'), protection(basis, 'magisch')],
    ['Bld', build(jetzt), build(basis)],
    ['Mov', mov, movBasis],
  ]
  const werte = STAT_KEYS.map((s) => ({
    s,
    wert: s === 'hp' ? e.maxHp : jetzt.stats[s],
    grund: s === 'hp' ? e.maxHp : basis.stats[s],
    grenze: klasse ? classCap(klasse, s) : 0,
  }))
  const gesamt = werte.reduce((n, w) => n + w.grund, 0)
  const liste = wirkungen(c, stand, e)
  const gut = liste.filter((w) => w.gut)
  const schlecht = liste.filter((w) => !w.gut)
  const fx = faehigkeitenVon(c, e).flatMap((id) => {
    const x = c.faehigkeiten.get(id)
    if (!x) return []
    const n = e.nutzungen?.[id]
    const nutzung = x.nutzung?.proBegegnung
      ? `${Math.max(0, x.nutzung.proBegegnung - (n?.anzahl ?? 0))}/${x.nutzung.proBegegnung} übrig`
      : x.nutzung?.abklingen && n
        ? `zuletzt Runde ${n.runde}`
        : null
    return [{ id, name: x.name, quelle: x.stufe ? 'persoenlich_stufe' : x.quelle, text: x.beschreibung, nutzung }]
  })
  const persoenlich = fx.filter((x) => x.quelle === 'persoenlich')
  const rest = fx.filter((x) => x.quelle !== 'persoenlich')
  // Persönliche Linie (E-123): die Stufenfähigkeiten mit ihrer Stufe, gelernt und ausgerüstet
  const { stufe: eigeneStufe } = klasseUndStufe(c, e)
  const linie = persoenlich[0] ? persoenlicheLinie(c, persoenlich[0].id).slice(1) : []
  const inventar = inventarVon(c, e).map((id, i) => {
    const w = c.waffen.get(id)
    const g = c.gegenstaende.get(id)
    const info = w ? waffenZeile(c, e, id) : g ? `${e.ladungen?.[id] ?? g.ladungen}/${g.ladungen} Ladungen · ${g.beschreibung}` : ''
    return { key: `${id}${i}`, name: w?.name ?? g?.name ?? id, info, aktiv: id === e.waffe, talisman: g?.art === 'talisman' }
  })
  const raenge = raengeDerEinheit(c, e, klasse)
  const bewegungsraenge = bewegungsraengeDerEinheit(stand, e)

  return (
    <div className="details-raster">
      <section>
        <h3>Statuswerte</h3>
        <ul className="statusbalken">
          {werte.map((w) => {
            const d = w.wert - w.grund
            return (
              <li key={w.s} className={w.grenze && w.grund >= w.grenze ? 'am-limit' : ''}>
                <span className="erklaert" title={WERT_ERKLAERUNG[w.s]}>
                  {WERT_NAME[w.s]}
                </span>
                <strong>
                  {w.wert}
                  {d !== 0 && <span className={`delta ${d > 0 ? 'plus' : 'minus'}`}>{vz(d)}</span>}
                </strong>
                <span className="balken" title={w.grenze ? `Grenze der Klasse: ${w.grenze}` : ''}>
                  <span style={{ width: `${w.grenze ? Math.min(100, (w.grund / w.grenze) * 100) : 0}%` }} />
                </span>
              </li>
            )
          })}
        </ul>
        <p className="gesamtwert erklaert" title="Summe aller Grundwerte (HP bis Cha) ohne Boni.">
          Macht (Gesamt) <strong>{gesamt}</strong>
        </p>
      </section>

      <section>
        <h3>Kampfwerte</h3>
        <dl className="details-werte">
          {kampf.map(([k, v, b]) => (
            <div key={k}>
              <dt className="erklaert" title={erklaerung(k)}>
                {k}
              </dt>
              <dd>
                {v}
                {v !== b && <span className={`delta ${v > b ? 'plus' : 'minus'}`}>{vz(v - b)}</span>}
              </dd>
            </div>
          ))}
        </dl>
        <h3>Ausgerüstet</h3>
        {waffe ? (
          <div className="ausgeruestet-karte">
            <Symbol name={waffe.zauber ? 'zauber' : 'angriff'} />
            <div>
              <strong>{waffe.name}</strong>
              <span className="hinweis">{waffenZeile(c, e, waffe.id)}</span>
            </div>
          </div>
        ) : (
          <p className="hinweis">Nichts.</p>
        )}
        <h3>Inventar</h3>
        <ul className="details-liste">
          {inventar.map((x) => (
            <li key={x.key} className={x.aktiv ? 'aktiv' : ''}>
              <strong>{x.name}</strong>
              {x.aktiv && <span className="abzeichen">ausgerüstet</span>}
              {x.talisman && <span className="abzeichen">getragen</span>}
              <span className="hinweis">{x.info}</span>
            </li>
          ))}
          {inventar.length === 0 && <li className="hinweis">Leer.</li>}
        </ul>
      </section>

      <section>
        <h3>Fähigkeitslevel</h3>
        {raenge.length ? (
          <ul className="rang-raster">
            {raenge.map((r) => (
              <li key={r.art}>
                <span>{WAFFENART_NAME[r.art]}</span>
                <strong className={`rang rang-${r.rang}`}>{r.rang}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hinweis">Keine Ränge (Gegner führen ihre Waffen ohne Rang).</p>
        )}
        {bewegungsraenge.length > 0 && (
          <>
            <h3>Bewegungsränge</h3>
            <ul className="rang-raster">
              {bewegungsraenge.map((r) => (
                <li key={r.art}>
                  <span>{r.name}</span>
                  <strong className={`rang rang-${r.rang}`}>{r.rang}</strong>
                </li>
              ))}
            </ul>
          </>
        )}
        {e.barriere && (
          <>
            <h3>Kreise aus Gold</h3>
            <p className="hinweis">
              {e.barriere.kreise} Kreise übrig
              {e.barriere.versiegelt ? ' · versiegelt: Treffer bewirken nichts' : ` · äußerer Kreis ${e.barriere.punkte}/${e.barriere.max} Punkte`}. Verliert
              nie HP.
            </p>
          </>
        )}
        <h3>Individuelle Fähigkeit</h3>
        {persoenlich.length ? <ul className="details-liste">{persoenlich.map((x) => faehigkeitZeile(x))}</ul> : <p className="hinweis">Keine.</p>}
        {linie.length > 0 && (
          <ul className="linie-liste">
            {linie.map((l) => {
              const x = c.faehigkeiten.get(l.id)!
              const gelernt = eigeneStufe >= (l.ab ?? 0)
              const an = fx.some((y) => y.id === l.id)
              return (
                <li key={l.id} className={gelernt ? 'gelernt' : 'gesperrt'} title={x.beschreibung}>
                  <span className="abzeichen">Stufe {l.ab}</span> <strong>{x.name}</strong>
                  {an ? <span className="abzeichen gut">ausgerüstet</span> : gelernt ? null : <span className="hinweis klein"> noch nicht gelernt</span>}
                  <span className="hinweis">{x.beschreibung}</span>
                </li>
              )
            })}
          </ul>
        )}
        <h3>Ausgerüstete Fähigkeiten</h3>
        {rest.length ? <ul className="details-liste">{rest.map((x) => faehigkeitZeile(x))}</ul> : <p className="hinweis">Keine.</p>}
      </section>

      <section className="details-zustand">
        <div>
          <h3>Stärkungen</h3>
          {gut.length === 0 ? <p className="hinweis">Keine.</p> : <ul className="details-liste">{gut.map((w) => wirkungZeile(w))}</ul>}
        </div>
        <div>
          <h3>Schwächungen</h3>
          {schlecht.length === 0 ? <p className="hinweis">Keine.</p> : <ul className="details-liste">{schlecht.map((w) => wirkungZeile(w))}</ul>}
        </div>
        <p className="hinweis klein">Farbige Zahlen: was gerade dazukommt oder fehlt (Gelände, Auren, Zustände).</p>
      </section>
    </div>
  )
}

function faehigkeitZeile(x: { id: string; name: string; quelle: string; text: string; nutzung: string | null }) {
  return (
    <li key={x.id}>
      <strong>{x.name}</strong> <span className="abzeichen">{QUELLE_NAME[x.quelle] ?? x.quelle}</span>
      {x.nutzung && <span className="abzeichen">{x.nutzung}</span>}
      <span className="hinweis">{x.text}</span>
    </li>
  )
}

/** Werte einer Waffe in einer Zeile; Zauber mit Nutzungen, Waffen mit Haltbarkeit. */
function waffenZeile(c: Content, e: EinheitState, id: string): string {
  const w = c.waffen.get(id)
  if (!w) return ''
  const n = zauberNutzungen(c, e, id)
  const hb = n ? `Nutzungen ${n.rest}/${n.max}` : w.hb > 0 && !w.zauber ? `Hb ${e.haltbarkeit[id] ?? w.hb}/${w.hb}` : ''
  const werte = w.art === 'stab' ? [`Heilt ${w.mt} + Mag ÷ 3`] : [`Mt ${w.mt}`, `Tr ${w.hit}`, `Kr ${w.krit}`, `Gw ${w.wt}`]
  return [`${WAFFENART_NAME[w.art]} ${w.rang}`, ...werte, `Rw ${w.rw[0] === w.rw[1] ? w.rw[0] : w.rw.join('–')}`, hb].filter(Boolean).join(' · ')
}

/** Waffenränge: Figuren aus den Daten (E nur in Waffenarten der Klasse), Gegner keine. */
function raengeDerEinheit(c: Content, e: EinheitState, klasse: Klasse | undefined) {
  if (e.quelle.kind !== 'figur') return []
  const f = c.figuren.get(e.quelle.id)
  if (!f) return []
  const klassenArten = new Set<string>([...(klasse?.waffen.haupt ?? []), ...(klasse?.waffen.neben ?? [])])
  return (Object.entries(f.raenge) as Array<[keyof typeof WAFFENART_NAME, string]>)
    .filter(([art, rang]) => rang !== 'E' || klassenArten.has(art))
    .map(([art, rang]) => ({ art, rang }))
}

function bewegungsraengeDerEinheit(stand: Spielstand, e: EinheitState) {
  if (e.quelle.kind !== 'figur') return []
  const f = stand.figuren[e.quelle.id]
  if (!f) return []
  const name: Record<(typeof MOVEMENT_RANK_TYPES)[number], string> = {
    infanterie: 'Infanterie',
    gepanzert: 'Schwere Rüstung',
    beritten: 'Reiten',
    flieger: 'Fliegen',
  }
  return MOVEMENT_RANK_TYPES.map((art) => ({ art, name: name[art], rang: rangVon(f.rangEp[art] ?? 0) }))
}

// ── Seite 2: Kampftechniken, Angriffsmagie, Beistehmagie ─────────────────────

function TechnikUndMagie({ c, e, jetzt }: { c: Content; e: EinheitState; jetzt: CombatUnit }) {
  const waffe = c.waffen.get(e.waffe)
  const kuenste = kuensteVon(c, e).flatMap((id) => {
    const k = c.kampfkuenste.get(id)
    return k ? [{ id, name: k.name, art: k.art, rang: k.rang, text: kunstInfo(c, id), passt: k.art === waffe?.art }] : []
  })
  // Zauber: Figuren lernen sie über den Rang (auch aufgebrauchte zeigen), Gegner führen sie über ihre Linie
  const f = e.quelle.kind === 'figur' ? c.figuren.get(e.quelle.id) : undefined
  const zauber = f
    ? zauberVon(c, f)
    : waffenVon(c, e).filter((id) => ['wunschmagie', 'willensmagie'].includes(c.waffen.get(id)?.art ?? '') || c.waffen.get(id)?.zauber)
  const angriff = zauber.filter((id) => c.waffen.get(id)?.art !== 'stab')
  const beistand = zauber.filter((id) => c.waffen.get(id)?.art === 'stab')
  const zauberKarte = (id: string) => {
    const w = c.waffen.get(id)!
    const n = zauberNutzungen(c, e, id)
    const leer = n ? n.rest <= 0 : false
    const heil = w.art === 'stab' ? healAmount(jetzt, toWeapon(w)) + healingBonus(jetzt.effects ?? []) : null
    return (
      <li key={id} className={`${id === e.waffe ? 'aktiv' : ''} ${leer ? 'aus' : ''}`}>
        <Symbol name={w.art === 'stab' ? 'heilen' : 'zauber'} groesse={16} />
        <strong>{w.name}</strong>
        <span className="abzeichen">{`${WAFFENART_NAME[w.art]} ${w.rang}`}</span>
        {n && <span className={`abzeichen ${leer ? 'gegner' : ''}`} title="Nutzungen in dieser Begegnung">{`${n.rest}/${n.max}`}</span>}
        {id === e.waffe && <span className="abzeichen">ausgerüstet</span>}
        <span className="hinweis">
          {heil !== null ? `Heilt ${heil} HP · Rw ${w.rw[0] === w.rw[1] ? w.rw[0] : w.rw.join('–')}` : waffenZeile(c, e, id)}
          {w.effektivGegen.length ? ` · effektiv gegen ${w.effektivGegen.join(', ')}` : ''}
          {w.beschreibung ? ` · ${w.beschreibung}` : ''}
        </span>
      </li>
    )
  }
  return (
    <div className="details-raster">
      <section>
        <h3>
          <Symbol name="angriff" groesse={14} /> Kampftechniken
        </h3>
        {kuenste.length === 0 ? (
          <p className="hinweis">Keine.</p>
        ) : (
          <ul className="details-liste">
            {kuenste.map((k) => (
              <li key={k.id} className={k.passt ? '' : 'aus'}>
                <strong>{k.name}</strong> <span className="abzeichen">{`${WAFFENART_NAME[k.art]} ${k.rang}`}</span>
                {!k.passt && <span className="abzeichen">braucht {WAFFENART_NAME[k.art]}</span>}
                <span className="hinweis">{k.text}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="hinweis klein">Der Bonus einer Technik gilt für den ersten Schlag und kostet Haltbarkeit der Waffe.</p>
      </section>
      <section>
        <h3>
          <Symbol name="zauber" groesse={14} /> Angriffsmagie
        </h3>
        {angriff.length ? <ul className="details-liste">{angriff.map(zauberKarte)}</ul> : <p className="hinweis">Keine.</p>}
      </section>
      <section>
        <h3>
          <Symbol name="heilen" groesse={14} /> Beistehmagie
        </h3>
        {beistand.length ? <ul className="details-liste">{beistand.map(zauberKarte)}</ul> : <p className="hinweis">Keine.</p>}
        <p className="hinweis klein">Zauber lernt man über den Rang. Jeder Einsatz kostet eine Nutzung; nach dem Kampf sind alle wieder voll.</p>
      </section>
    </div>
  )
}

// ── Seite 3: Klassenübersicht ────────────────────────────────────────────────

function Klassen({ c, stand, e, klasse }: { c: Content; stand: Spielstand; e: EinheitState; klasse: Klasse | undefined }) {
  let zeilen: Array<{ k: Klasse; status: string }> = []
  if (e.quelle.kind === 'figur') {
    const id = e.quelle.id
    const pc = stand.figuren[id]
    if (pc) {
      const gemeistert = new Set(gemeisterteKlassen(c, pc))
      const ids = [...new Set([...Object.keys(pc.klassenEp).filter((k) => (pc.klassenEp[k] ?? 0) > 0), pc.klasse])]
      zeilen = ids.flatMap((kid) => {
        const k = c.klassen.get(kid)
        const ep = `${pc.klassenEp[kid] ?? 0} Klassen-EP`
        return k
          ? [{ k, status: kid === pc.klasse ? (gemeistert.has(kid) ? 'aktiv · gemeistert' : `aktiv · ${ep}`) : gemeistert.has(kid) ? 'gemeistert' : ep }]
          : []
      })
    } else {
      const f = c.figuren.get(id)
      zeilen = (f?.pfad ?? []).flatMap((kid, i, alle) => {
        const k = c.klassen.get(kid)
        return k ? [{ k, status: i === alle.length - 1 ? 'aktiv' : 'gemeistert' }] : []
      })
    }
  } else {
    const q = e.quelle
    const g = c.gegner.get(q.vorlage)
    zeilen = (g?.linie ?? []).flatMap((l) => {
      const k = c.klassen.get(l.klasse)
      return k ? [{ k, status: k.id === klasse?.id ? 'aktiv' : l.abStufe > q.stufe ? `ab Stufe ${l.abStufe}` : 'früher' }] : []
    })
  }
  return (
    <section className="details-klassen">
      <h3>Klassenübersicht</h3>
      <div className="tabelle-rahmen">
        <table className="klassen-tabelle">
          <thead>
            <tr>
              <th>Klasse</th>
              <th>Stufe</th>
              <th>Waffen</th>
              <th>Bewegung</th>
              <th>Klassenfähigkeit</th>
              <th>Meisterung</th>
              <th>Stand</th>
            </tr>
          </thead>
          <tbody>
            {zeilen.map(({ k, status }) => (
              <tr key={k.id} className={status.startsWith('aktiv') ? 'aktiv' : status === 'gemeistert' ? 'gemeistert' : ''}>
                <th>{k.name}</th>
                <td>{STUFE_NAME[k.stufe] ?? k.stufe}</td>
                <td>{[...k.waffen.haupt, ...k.waffen.neben].map((a) => WAFFENART_NAME[a]).join(', ')}</td>
                <td>
                  <span className="mit-symbol">
                    <Symbol name={BEWEGUNG[k.bewegungsart].symbol} groesse={14} /> {BEWEGUNG[k.bewegungsart].name} · Mov {k.mov}
                  </span>
                </td>
                <td title={c.faehigkeiten.get(k.faehigkeit ?? '')?.beschreibung}>{c.faehigkeiten.get(k.faehigkeit ?? '')?.name ?? '–'}</td>
                <td title={c.faehigkeiten.get(k.meisterung ?? '')?.beschreibung}>{c.faehigkeiten.get(k.meisterung ?? '')?.name ?? '–'}</td>
                <td>
                  <span className="mit-symbol">
                    {status.includes('gemeistert') && <Symbol name="haken" groesse={14} />} {status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {klasse && <p className="hinweis">{klasse.beschreibung}</p>}
    </section>
  )
}

// ── Seite 4: Steckbrief ──────────────────────────────────────────────────────

function SteckbriefSeite({ c, stand, e }: { c: Content; stand: Spielstand; e: EinheitState }) {
  const leer = '—'
  if (e.quelle.kind === 'gegner') {
    const g = c.gegner.get(e.quelle.vorlage)
    if (!g) return <p className="hinweis">Keine Angaben.</p>
    return (
      <section className="steckbrief">
        <dl className="steckbrief-daten">
          <div>
            <dt>Familie</dt>
            <dd>{FAMILIE_NAME[g.familie]}</dd>
          </div>
          <div>
            <dt>Rolle</dt>
            <dd>{ROLLE_NAME[g.rolle]}</dd>
          </div>
          {g.aktionenProPhase > 1 && (
            <div>
              <dt>Aktionen</dt>
              <dd>{g.aktionenProPhase} pro Gegnerphase</dd>
            </div>
          )}
        </dl>
        <p>{g.beschreibung}</p>
      </section>
    )
  }
  const f = c.figuren.get(e.quelle.id)
  const pc = stand.figuren[e.quelle.id]
  const s: Partial<Steckbrief> = f?.steckbrief ?? {}
  const daten: Array<[string, string | undefined]> = [
    ['Titel', f?.titel || undefined],
    ['Alter', s.alter],
    ['Geburtstag', s.geburtstag],
    ['Größe', s.groesse],
    ['Herkunft', s.herkunft ?? pc?.erschaffung.herkunft],
    ['Familie', s.familie],
    ['Tiergestalt', f?.tierform],
  ]
  const liste = (titel: string, xs: readonly string[] | undefined) => (
    <div>
      <h3>{titel}</h3>
      {xs?.length ? (
        <ul className="schlagworte">
          {xs.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      ) : (
        <p className="hinweis">{leer}</p>
      )}
    </div>
  )
  return (
    <section className="steckbrief">
      {s.zitat && <blockquote className="steckbrief-zitat">„{s.zitat}“</blockquote>}
      <div className="steckbrief-raster">
        <div>
          <h3>Grunddaten</h3>
          <dl className="steckbrief-daten">
            {daten.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd className={v ? '' : 'hinweis'}>{v || leer}</dd>
              </div>
            ))}
          </dl>
          {f?.beschreibung && <p className="hinweis">{f.beschreibung}</p>}
        </div>
        <div>
          <h3>Geschichte</h3>
          {s.geschichte?.length ? (
            <ol className="zeitleiste">
              {s.geschichte.map((g, i) => (
                <li key={i}>
                  <span className="wann">{g.wann}</span>
                  <span>{g.text}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="hinweis">{leer}</p>
          )}
        </div>
        <div className="steckbrief-vorlieben">
          {liste('Mag', s.mag)}
          {liste('Mag nicht', s.magNicht)}
          {liste('Interessen', s.interessen)}
        </div>
      </div>
    </section>
  )
}

// ── Seite 5: Wichtige Gegenstände ────────────────────────────────────────────

function Wichtiges({ c, e }: { c: Content; e: EinheitState }) {
  const f = e.quelle.kind === 'figur' ? c.figuren.get(e.quelle.id) : undefined
  const imSpiel = inventarVon(c, e).flatMap((id) => {
    const g = c.gegenstaende.get(id)
    return g && (g.art === 'talisman' || g.art === 'schluessel') ? [{ name: g.name, text: g.beschreibung, spiel: true }] : []
  })
  const story = (f?.steckbrief?.wichtig ?? []).filter((w) => !imSpiel.some((t) => t.name === w.name)).map((w) => ({ ...w, spiel: false }))
  const alle = [...imSpiel, ...story]
  return (
    <section className="wichtiges">
      <h3>Wichtige Gegenstände</h3>
      {alle.length ? (
        <ul className="wichtig-gitter">
          {alle.map((w) => (
            <li key={w.name}>
              <Symbol name={w.spiel ? 'stern' : 'buch'} />
              <div>
                <strong>{w.name}</strong>
                {w.spiel && <span className="abzeichen">wirkt im Spiel</span>}
                {w.text && <p className="hinweis">{w.text}</p>}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hinweis">Keine.</p>
      )}
    </section>
  )
}

function wirkungZeile(w: Wirkung) {
  return (
    <li key={w.name + w.text} title={w.tooltip}>
      <strong className={w.gut ? 'gut' : 'schlecht'}>{w.name}</strong>
      {w.dauer && <span className="abzeichen">{w.dauer}</span>}
      <span className="hinweis">{w.text}</span>
      {w.stufen && (
        <ol className="stufen-liste">
          {w.stufen.map((s) => (
            <li key={s.text} className={s.aktiv ? 'aktiv' : ''}>
              {s.text}
            </li>
          ))}
        </ol>
      )}
    </li>
  )
}
