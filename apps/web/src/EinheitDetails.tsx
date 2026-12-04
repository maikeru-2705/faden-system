/**
 * Statusbildschirm einer Einheit während der Begegnung (E-116), wie „Einheit ansehen“ in Fire Emblem:
 * Werte, Kampfwerte mit allem, was gerade wirkt (Gelände, Auren, Zustände), Stärkungen und Schwächungen,
 * Fähigkeiten, Kampftechniken und Inventar. Nur ansehen, nichts ändern. Esc und „R“ schließen (in Spiel.tsx).
 */
import { attackPower, attackSpeed, avoid, build, critAvoid, critRate, hitRate, manhattan, protection, STAT_KEYS, type CombatBonus, type CombatUnit } from '@faden/rules'
import { enemyUnit, figurEinheit, figurFaehigkeiten, terrainAt, type Content } from '@faden/content'
import { istVorhersehbar, inventarVon, kampfEinheit, kuensteVon, movVon, ZUSTAND_NAME, ZUSTAND_TEXT, type EinheitState, type Spielstand } from '@faden/game'
import { inhaltFuer } from './inhalt.ts'
import { ERSTARRUNG_LOESEN, ERSTARRUNG_STUFEN, erklaerung, erstarrungTooltip, erstarrungWirkung, WERT_ERKLAERUNG } from './erklaerungen.ts'
import { kunstInfo, WAFFENART_NAME, WERT_NAME } from './figuren/bogen.ts'
import { Symbol } from './Symbol.tsx'

const BONUS_NAME: Record<keyof CombatBonus, string> = { atk: 'Angriff', prot: 'Schutz/Abwehr', hit: 'Treffer', avoid: 'Ausweichen', crit: 'Krit', critAvoid: 'Krit-Ausweichen', as: 'AT' }
const QUELLE_NAME: Record<string, string> = { klasse: 'Klasse', meisterung: 'Meisterung', waffenrang: 'Waffenrang', persoenlich: 'Persönlich', lore: 'Lore', gegner: 'Gegner' }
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

function klasseUndStufe(c: Content, e: EinheitState): { klasse: string; stufe: number } {
  if (e.quelle.kind === 'figur') {
    const f = c.figuren.get(e.quelle.id)
    return { klasse: c.klassen.get(f?.pfad.at(-1) ?? '')?.name ?? '–', stufe: f?.stufe ?? 0 }
  }
  const q = e.quelle
  const g = c.gegner.get(q.vorlage)
  const step = g ? ([...g.linie].reverse().find((s) => s.abStufe <= q.stufe) ?? g.linie[0]!) : null
  return { klasse: (step && c.klassen.get(step.klasse)?.name) ?? '–', stufe: q.stufe }
}

/** Einheit ohne Spielzustand (ohne Gelände, Auren, Zustände) – Vergleichsbasis für die Boni. */
function grund(c: Content, e: EinheitState, waffe: string): CombatUnit {
  return e.quelle.kind === 'figur' ? figurEinheit(c, e.quelle.id, { waffe }) : enemyUnit(c, e.quelle.vorlage, e.quelle.stufe, { waffe })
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
        const teile = [boni(a.bonus), a.mov ? `Mov ${vz(a.mov)}` : '', a.schutz?.minus ? `Zustandschancen gegen sie −${a.schutz.minus}` : '', a.schutz?.immun?.length ? `geschützt vor: ${a.schutz.immun.map((z) => ZUSTAND_NAME[z as keyof typeof ZUSTAND_NAME] ?? z).join(', ')}` : ''].filter(Boolean)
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
  if (istVorhersehbar(e)) out.push({ name: 'Vorhersehbar', text: 'Zweimal hintereinander dasselbe genutzt: „Das Drehbuch kennt dich“ wirkt gegen sie (Treffer +30, Krit +10).', gut: false })
  if (e.traegt) out.push({ name: 'Trägt jemanden', text: `Spd und Dex halbiert (trägt ${stand.einheiten[e.traegt]?.name ?? '…'}).`, gut: false })
  if (stand.wolken?.some((w) => w.felder.includes(`${e.x},${e.y}`))) out.push({ name: 'In einer Kristallwolke', text: 'Treffer −10; zu Beginn der Phase droht Erstarrung.', gut: false })
  const karte = stand.karte ? c.karten.get(stand.karte) : undefined
  const g = karte ? terrainAt(c, karte, e.x, e.y) : undefined
  if (g && (g.bonus.ausweichen || g.bonus.def || g.bonus.res))
    out.push({
      name: `Gelände: ${g.name}`,
      text: [g.bonus.ausweichen && `Ausweichen ${vz(g.bonus.ausweichen)}`, g.bonus.def && `Def ${vz(g.bonus.def)}`, g.bonus.res && `Res ${vz(g.bonus.res)}`].filter(Boolean).join(', '),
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
  const c = inhaltFuer(stand)
  const jetzt = kampfEinheit(c, stand, e.id)
  // In Tiergestalt kämpft die Einheit mit den Krallen (E-119): Vergleich und Anzeige mit der Waffe, die gerade gilt
  const wid = jetzt.weapon?.id ?? e.waffe
  const basis = grund(c, e, wid)
  const { klasse, stufe } = klasseUndStufe(c, e)
  const fid = e.quelle.kind === 'figur' ? e.quelle.id : null
  const bild = fid ? bilder[`figur_${fid}`] : undefined
  const mov = movVon(c, e, stand)
  const movBasis = movVon(c, e)
  const waffe = c.waffen.get(wid)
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
  const liste = wirkungen(c, stand, e)
  const gut = liste.filter((w) => w.gut)
  const schlecht = liste.filter((w) => !w.gut)
  const faehigkeiten = faehigkeitenVon(c, e).flatMap((id) => {
    const x = c.faehigkeiten.get(id)
    if (!x) return []
    const n = e.nutzungen?.[id]
    const nutzung = x.nutzung?.proBegegnung ? `${Math.max(0, x.nutzung.proBegegnung - (n?.anzahl ?? 0))}/${x.nutzung.proBegegnung} übrig` : x.nutzung?.abklingen && n ? `zuletzt Runde ${n.runde}` : null
    return [{ id, name: x.name, quelle: QUELLE_NAME[x.quelle] ?? x.quelle, text: x.beschreibung, nutzung }]
  })
  const kuenste = kuensteVon(c, e).flatMap((id) => {
    const k = c.kampfkuenste.get(id)
    return k ? [{ id, name: k.name, art: k.art, rang: k.rang, text: kunstInfo(c, id), passt: k.art === waffe?.art }] : []
  })
  const inventar = inventarVon(c, e).map((id, i) => {
    const w = c.waffen.get(id)
    const g = c.gegenstaende.get(id)
    const info = w
      ? `${WAFFENART_NAME[w.art]} ${w.rang} · Mt ${w.mt} · Tr ${w.hit} · Kr ${w.krit} · Gw ${w.wt} · Rw ${w.rw.join('–')}${w.hb > 0 ? ` · Hb ${e.haltbarkeit[id] ?? w.hb}/${w.hb}` : ''}`
      : g
        ? `${e.ladungen?.[id] ?? g.ladungen}/${g.ladungen} Ladungen · ${g.beschreibung}`
        : ''
    return { key: `${id}${i}`, name: w?.name ?? g?.name ?? id, info, aktiv: id === wid }
  })

  return (
    <div className="details-hintergrund" onMouseDown={(ev) => ev.target === ev.currentTarget && schliessen()}>
      <div className="details" role="dialog" aria-modal="true" aria-label={`Status von ${e.name}`}>
        <header className="details-kopf">
          <div className={`details-bild ${e.seite}`}>{bild ? <img src={`/api/bilder/figur_${fid}?v=${bild}`} alt="" /> : <span>{e.kuerzel || e.name[0]}</span>}</div>
          <div className="wachsen">
            <h2 className={`einheit-name ${e.seite}`}>{e.name}</h2>
            <p className="hinweis">
              {klasse} · Stufe {stufe} · {e.seite === 'spieler' ? 'Verbündet' : 'Gegner'}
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
          </div>
          <button className="symbol leise" aria-label="Schließen" title="Schließen (Esc)" onClick={schliessen}>
            <Symbol name="schliessen" />
          </button>
        </header>

        <div className="details-raster">
          <section>
            <h3>Werte</h3>
            <dl className="details-werte">
              {STAT_KEYS.filter((s) => s !== 'hp').map((s) => {
                const d = jetzt.stats[s] - basis.stats[s]
                return (
                  <div key={s}>
                    <dt className="erklaert" title={WERT_ERKLAERUNG[s]}>
                      {WERT_NAME[s]}
                    </dt>
                    <dd>
                      {jetzt.stats[s]}
                      {d !== 0 && <span className={`delta ${d > 0 ? 'plus' : 'minus'}`}>{vz(d)}</span>}
                    </dd>
                  </div>
                )
              })}
            </dl>
            <h3>Kampf {waffe ? `· ${waffe.name}` : ''}</h3>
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
            <p className="hinweis klein">Farbige Zahlen: was gerade dazukommt oder fehlt (Gelände, Auren, Zustände).</p>
          </section>

          <section>
            <h3>Stärkungen</h3>
            {gut.length === 0 ? <p className="hinweis">Keine.</p> : <ul className="details-liste">{gut.map((w) => wirkungZeile(w))}</ul>}
            <h3>Schwächungen</h3>
            {schlecht.length === 0 ? <p className="hinweis">Keine.</p> : <ul className="details-liste">{schlecht.map((w) => wirkungZeile(w))}</ul>}
            <h3>Inventar</h3>
            <ul className="details-liste">
              {inventar.map((x) => (
                <li key={x.key} className={x.aktiv ? 'aktiv' : ''}>
                  <strong>{x.name}</strong>
                  {x.aktiv && <span className="abzeichen">ausgerüstet</span>}
                  <span className="hinweis">{x.info}</span>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3>Fähigkeiten</h3>
            {faehigkeiten.length === 0 ? (
              <p className="hinweis">Keine.</p>
            ) : (
              <ul className="details-liste">
                {faehigkeiten.map((x) => (
                  <li key={x.id}>
                    <strong>{x.name}</strong> <span className="abzeichen">{x.quelle}</span>
                    {x.nutzung && <span className="abzeichen">{x.nutzung}</span>}
                    <span className="hinweis">{x.text}</span>
                  </li>
                ))}
              </ul>
            )}
            <h3>Kampftechniken</h3>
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
          </section>
        </div>
      </div>
    </div>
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
