/** Werte für den Figurenbogen und den Markdown-Export (rein, ohne React). */
import {
  attackPower,
  attackSpeed,
  avoid,
  build,
  critAvoid,
  critRate,
  hitRate,
  STAT_KEYS,
  WEAPON_TYPES,
  type Stats,
} from '@faden/rules'
import { classCap, FERTIGKEITEN, figurEinheit, figurFaehigkeiten, figurMental, HINTERGRUENDE, HERKUENFTE, RANG_EP, type Content } from '@faden/content'
import { fertigkeitenVon, rangVon, wachstumVon, type FigurState } from '@faden/game'

export const WERT_NAME: Record<(typeof STAT_KEYS)[number], string> = {
  hp: 'HP', str: 'Str', mag: 'Mag', spd: 'Spd', dex: 'Dex', def: 'Def', res: 'Res', lck: 'Lck', cha: 'Cha',
}
export const WAFFENART_NAME: Record<(typeof WEAPON_TYPES)[number], string> = {
  schwert: 'Schwert', lanze: 'Lanze', axt: 'Axt', bogen: 'Bogen', faust: 'Faust', wunschmagie: 'Wunschmagie', willensmagie: 'Willensmagie', stab: 'Stab',
}

export interface BogenDaten {
  name: string
  klasse: string
  stufe: number
  ep: number
  hintergrund: string
  herkunft: string
  werte: Array<{ k: (typeof STAT_KEYS)[number]; persoenlich: number; mod: number; gezeigt: number; grenze: number; wachstum: number }>
  kampf: Array<[string, number | string]>
  mental: Array<[string, number]>
  fertigkeiten: string[]
  raenge: Array<{ art: (typeof WEAPON_TYPES)[number]; rang: string; ep: number; naechste: number | null; talent: boolean }>
  faehigkeiten: Array<{ name: string; beschreibung: string }>
  inventar: Array<{ id: string; name: string; info: string }>
}

export function bogenDaten(c: Content, f: FigurState): BogenDaten {
  const k = c.klassen.get(f.klasse)!
  const u = figurEinheit(c, f.id)
  const wachstum = wachstumVon(c, f)
  const werte = STAT_KEYS.map((s) => ({
    k: s,
    persoenlich: f.werte[s],
    mod: k.modifikatoren[s] ?? 0,
    gezeigt: Math.min(f.werte[s] + (k.modifikatoren[s] ?? 0), classCap(k, s)),
    grenze: classCap(k, s),
    wachstum: wachstum[s],
  }))
  const w = u.weapon
  const kampf: Array<[string, number | string]> = [
    ['Waffe', w ? c.waffen.get(f.inventar[0]!)?.name ?? '–' : '–'],
    ['Angriff', w ? attackPower(u) : '–'],
    ['Angriffstempo', attackSpeed(u)],
    ['Treffer', w ? hitRate(u) : '–'],
    ['Ausweichen', avoid(u)],
    ['Krit', w ? critRate(u) : '–'],
    ['Krit-Ausweichen', critAvoid(u)],
    ['Bld', build(u)],
    ['Mov', k.mov],
  ]
  const m = figurMental(c, f.id)
  const mental: Array<[string, number]> = [
    ['Wissen', m.wissen], ['Weisheit', m.weisheit], ['Wille', m.wille], ['Wunsch', m.wunsch],
  ]
  const schwellen = Object.values(RANG_EP)
  const raenge = WEAPON_TYPES.map((art) => {
    const ep = f.rangEp[art] ?? 0
    return { art, rang: rangVon(ep), ep, naechste: schwellen.find((x) => x > ep) ?? null, talent: f.erschaffung.talente.includes(art) }
  })
  const faehigkeiten = figurFaehigkeiten(c, f.id).map((id) => {
    const x = c.faehigkeiten.get(id)
    const text = id === 'eigene' && f.erschaffung.persoenlichText ? f.erschaffung.persoenlichText : x?.beschreibung ?? ''
    return { name: x?.name ?? id, beschreibung: text }
  })
  if (k.faehigkeit) {
    const x = c.faehigkeiten.get(k.faehigkeit)
    if (x) faehigkeiten.push({ name: `${x.name} (Klasse)`, beschreibung: x.beschreibung })
  }
  const inventar = f.inventar.map((id) => {
    const g = c.gegenstaende.get(id)
    if (g) return { id, name: g.name, info: `${f.ladungen?.[id] ?? g.ladungen}/${g.ladungen} Ladungen · ${g.beschreibung}` }
    const x = c.waffen.get(id)
    return { id, name: x?.name ?? id, info: x ? `${WAFFENART_NAME[x.art]} ${x.rang} · Mt ${x.mt} · Tr ${x.hit} · Kr ${x.krit} · Gw ${x.wt} · Rw ${x.rw.join('–')}` : '' }
  })
  return {
    name: f.erschaffung.name,
    klasse: k.name,
    stufe: f.stufe,
    ep: f.ep,
    hintergrund: HINTERGRUENDE.find((h) => h.id === f.erschaffung.hintergrund)?.name ?? '',
    herkunft: HERKUENFTE.find((h) => h.id === f.erschaffung.herkunft)?.name ?? '',
    werte,
    kampf,
    mental,
    fertigkeiten: fertigkeitenVon(f.erschaffung).map((id) => FERTIGKEITEN.find((x) => x.id === id)?.name ?? id),
    raenge,
    faehigkeiten,
    inventar,
  }
}

/** Bogen als Markdown (für den Vault). */
export function bogenMarkdown(c: Content, f: FigurState): string {
  const d = bogenDaten(c, f)
  const z: string[] = []
  z.push(`# ${d.name}`, '', `${d.klasse} · Stufe ${d.stufe} · ${d.ep} EP · ${d.hintergrund} · ${d.herkunft}`, '')
  if (f.erschaffung.beschreibung) z.push(f.erschaffung.beschreibung, '')
  z.push('## Werte', '', `| | ${d.werte.map((w) => WERT_NAME[w.k]).join(' | ')} |`, `|---|${d.werte.map(() => '---').join('|')}|`)
  z.push(`| Wert | ${d.werte.map((w) => w.gezeigt).join(' | ')} |`)
  z.push(`| Grenze | ${d.werte.map((w) => w.grenze).join(' | ')} |`)
  z.push(`| Wachstum | ${d.werte.map((w) => `${w.wachstum} %`).join(' | ')} |`, '')
  z.push('## Kampf', '', ...d.kampf.map(([k, v]) => `- **${k}:** ${v}`), '')
  z.push('## Mentale Werte', '', d.mental.map(([k, v]) => `${k} ${v}`).join(' · '), '')
  z.push('## Fertigkeiten', '', d.fertigkeiten.join(', ') || '–', '')
  z.push('## Ränge', '', d.raenge.filter((r) => r.ep > 0 || r.talent).map((r) => `${WAFFENART_NAME[r.art]} ${r.rang} (${r.ep} Rang-EP${r.talent ? ', Talent' : ''})`).join(' · ') || '–', '')
  z.push('## Fähigkeiten', '', ...d.faehigkeiten.map((x) => `- **${x.name}:** ${x.beschreibung}`), '')
  z.push('## Inventar', '', ...d.inventar.map((x, i) => `- ${x.name}${i === 0 ? ' (ausgerüstet)' : ''} – ${x.info}`), '')
  z.push(`*Export aus dem Faden-System, ${new Date().toLocaleDateString('de-DE')}.*`, '')
  return z.join('\n')
}

/** Erwartete persönliche Werte nach `stufen` Aufstiegen (grob: ohne Obergrenzen und Klassenwechsel). */
export function erwartet(start: Stats, wachstum: Stats, stufen: number): Stats {
  const out = {} as Stats
  for (const s of STAT_KEYS) out[s] = start[s] + Math.floor((Math.max(0, wachstum[s]) * stufen) / 100)
  return out
}
