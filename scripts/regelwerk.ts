/**
 * Erzeugt das lesbare Regelwerk aus den Spieldaten (E-21): docs/regelwerk/*.md
 * Aufruf: npm run regelwerk
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MOVEMENT_TYPES, STAT_KEYS, WEAPON_TYPES } from '@faden/rules'
import { classCap, KLASSENSTUFEN, loadCoreContent, RANG_ZUM_FREISCHALTEN, STUFE_AB, type Klasse } from '@faden/content'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dir = resolve(root, 'docs/regelwerk')
mkdirSync(dir, { recursive: true })
const c = loadCoreContent()

const HEADER = (title: string) =>
  `# ${title}\n\n> Erzeugt aus \`packages/content\` mit \`npm run regelwerk\`. **Nicht von Hand bearbeiten** – Änderungen in den Daten vornehmen.\n> Alle Namen sind Arbeitsnamen (O-02), alle Zahlen Startwerte (E-35).\n`

const STUFE_NAME: Record<Klasse['stufe'], string> = {
  grund: 'Grund',
  anfaenger: 'Anfänger',
  spezialist: 'Spezialist',
  fortgeschritten: 'Fortgeschritten',
  meister: 'Meister',
  lore: 'Lore',
}
const ART_NAME: Record<string, string> = {
  schwert: 'Schwert', lanze: 'Lanze', axt: 'Axt', bogen: 'Bogen', faust: 'Faust',
  wunschmagie: 'Wunschmagie', willensmagie: 'Willensmagie', stab: 'Stab',
  infanterie: 'Infanterie', gepanzert: 'Gepanzert', beritten: 'Beritten', flieger: 'Flieger', tier: 'Tier',
}
const STAT_NAME: Record<string, string> = { hp: 'HP', str: 'Str', mag: 'Mag', spd: 'Spd', dex: 'Dex', def: 'Def', res: 'Res', lck: 'Lck', cha: 'Cha' }
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`)
const statList = (rec: Partial<Record<string, number>>) =>
  STAT_KEYS.filter((k) => rec[k]).map((k) => `${STAT_NAME[k]} ${signed(rec[k]!)}`).join(', ') || '–'
const weaponsOf = (k: Klasse) =>
  k.waffen.haupt.map((a) => `**${ART_NAME[a]}**`).concat(k.waffen.neben.map((a) => ART_NAME[a]!)).join(', ')

// ── Klassen ──────────────────────────────────────────────────────────────────
{
  const out: string[] = [HEADER('Klassen')]
  out.push('Angezeigter Wert = persönlicher Wert + Klassenmodifikator (02 §1). Fett = Hauptwaffe (für das Freischalten maßgeblich).\n')
  out.push('## Übersicht\n')
  out.push('| Klasse | Klassenstufe | ab Lv | Freischalten | Bewegung | Mov | Waffen | aus |')
  out.push('|---|---|---|---|---|---|---|---|')
  for (const stufe of KLASSENSTUFEN.filter((s) => s !== 'lore')) {
    for (const k of [...c.klassen.values()].filter((k) => k.stufe === stufe && k.spielbar)) {
      const rang = RANG_ZUM_FREISCHALTEN[k.stufe]
      const arten = k.stufe === 'anfaenger' ? [...k.waffen.haupt, ...k.waffen.neben] : [k.waffen.haupt[0]!]
      const freischalten = rang
        ? `${rang} in ${arten.map((a) => ART_NAME[a]).join(' oder ')}${k.stufe === 'meister' ? ' + Story' : ''}`
        : '–'
      const von = k.von.map((v) => c.klassen.get(v)!.name).join(' / ') || '–'
      out.push(`| ${k.name} | ${STUFE_NAME[k.stufe]} | ${STUFE_AB[k.stufe]} | ${freischalten} | ${ART_NAME[k.bewegungsart]} | ${k.mov} | ${weaponsOf(k)} | ${von} |`)
    }
  }
  out.push('\n## Klassen im Detail\n')
  for (const stufe of KLASSENSTUFEN) {
    const list = [...c.klassen.values()].filter((k) => k.stufe === stufe)
    if (list.length === 0) continue
    out.push(`### ${STUFE_NAME[stufe]}${stufe === 'lore' ? ' (nicht spielbar)' : ` (ab Stufe ${STUFE_AB[stufe]})`}\n`)
    for (const k of list) {
      out.push(`#### ${k.name}\n`)
      out.push(`*${k.rolle}* – ${k.beschreibung}\n`)
      out.push(`- **Bewegung:** ${ART_NAME[k.bewegungsart]}, Mov ${k.mov}${k.bldBonus ? ` · Bld ${signed(k.bldBonus)}` : ''}`)
      out.push(`- **Waffen:** ${weaponsOf(k)}`)
      out.push(`- **Modifikatoren:** ${statList(k.modifikatoren)}`)
      out.push(`- **Wachstum:** ${statList(k.wachstum)}`)
      out.push(`- **Obergrenzen:** ${STAT_KEYS.map((s) => `${STAT_NAME[s]} ${classCap(k, s)}`).join(', ')}`)
      const mb = Object.entries(k.mentalbonus).filter(([, v]) => v).map(([m, v]) => `${m[0]!.toUpperCase()}${m.slice(1)} +${v}`)
      if (mb.length) out.push(`- **Mentalbonus:** ${mb.join(', ')}`)
      if (k.von.length) out.push(`- **Aufstieg aus:** ${k.von.map((v) => c.klassen.get(v)!.name).join(' oder ')}`)
      out.push('')
    }
  }
  writeFileSync(resolve(dir, 'klassen.md'), out.join('\n'), 'utf8')
}

// ── Waffen ───────────────────────────────────────────────────────────────────
{
  const out: string[] = [HEADER('Waffen')]
  out.push('Haltbarkeit (Hb) verbrauchen nur Kampfkünste (E-13). Eigenschaften der Arten: Schwert – Nachsetzen ×1,2; Axt – Treffer macht mindestens 5 Schaden.\n')
  for (const art of WEAPON_TYPES) {
    const list = [...c.waffen.values()].filter((w) => w.art === art && !w.natuerlich)
    if (list.length === 0) continue
    out.push(`## ${ART_NAME[art]}\n`)
    if (art === 'stab') {
      out.push('| Stab | Heilung (Basis) | Wt | Rw | Rang |')
      out.push('|---|---|---|---|---|')
      for (const w of list) out.push(`| ${w.name} | ${w.mt} + ⌊Mag/3⌋ | ${w.wt} | ${w.rw[0]}–${w.rw[1]} | ${w.rang} |`)
    } else {
      out.push('| Waffe | Mt | Hit | Krit | Wt | Rw | Hb | Rang | Effektiv gegen |')
      out.push('|---|---|---|---|---|---|---|---|---|')
      for (const w of list) {
        const eff = [...w.effektivGegen.map((t) => `${t} ×2`), ...w.superEffektivGegen.map((t) => `${t} ×3`)].join(', ') || '–'
        const rw = w.rw[0] === w.rw[1] ? `${w.rw[0]}` : `${w.rw[0]}–${w.rw[1]}`
        out.push(`| ${w.name} | ${w.mt} | ${w.hit} | ${w.krit} | ${w.wt} | ${rw} | ${w.hb} | ${w.rang} | ${eff} |`)
      }
    }
    out.push('')
  }
  const nat = [...c.waffen.values()].filter((w) => w.natuerlich)
  out.push('## Natürliche Waffen (nur Gegner)\n')
  out.push('| Waffe | Art | Mt | Hit | Krit | Rw | Beschreibung |')
  out.push('|---|---|---|---|---|---|---|')
  for (const w of nat) out.push(`| ${w.name} | ${ART_NAME[w.art]} | ${w.mt} | ${w.hit} | ${w.krit} | ${w.rw[0]}–${w.rw[1]} | ${w.beschreibung ?? ''} |`)
  writeFileSync(resolve(dir, 'waffen.md'), out.join('\n') + '\n', 'utf8')
}

// ── Gelände ──────────────────────────────────────────────────────────────────
{
  const out: string[] = [HEADER('Gelände')]
  out.push('1 Feld = 3 m (E-31). Kosten je Bewegungsart; – = nicht betretbar. Flieger bekommen keine Geländeboni.\n')
  out.push(`| Gelände | ${MOVEMENT_TYPES.map((m) => ART_NAME[m]).join(' | ')} | Ausweichen | Def | Res | Heilung | Hinweis |`)
  out.push(`|---|${MOVEMENT_TYPES.map(() => '---').join('|')}|---|---|---|---|---|`)
  for (const g of c.gelaende.values()) {
    const kosten = MOVEMENT_TYPES.map((m) => g.kosten[m] ?? '–').join(' | ')
    out.push(`| ${g.name} | ${kosten} | ${signed(g.bonus.ausweichen)} | ${signed(g.bonus.def)} | ${signed(g.bonus.res)} | ${g.heilungProzent ? `${g.heilungProzent} %` : '–'} | ${g.hinweis ?? ''} |`)
  }
  writeFileSync(resolve(dir, 'gelaende.md'), out.join('\n') + '\n', 'utf8')
}

// ── Gegner ───────────────────────────────────────────────────────────────────
{
  const out: string[] = [HEADER('Gegnervorlagen')]
  out.push('Wert auf Stufe L = Basis + ⌊(L − 1) × Wachstum / 100⌋ + Klassenmodifikator. Fertige Werte je Stufe: `docs/balance/bericht.md`.\n')
  const families = [...new Set([...c.gegner.values()].map((g) => g.familie))]
  for (const fam of families) {
    out.push(`## ${fam.replace('_', ' ').replace(/^./, (m) => m.toUpperCase())}\n`)
    for (const g of [...c.gegner.values()].filter((g) => g.familie === fam)) {
      out.push(`### ${g.name} (${g.rolle})\n`)
      out.push(`${g.beschreibung}${g.alt5e ? ` *Alt (5e): ${g.alt5e}.*` : ''}\n`)
      out.push(`- **Basis:** ${STAT_KEYS.map((s) => `${STAT_NAME[s]} ${g.basis[s]}`).join(', ')}`)
      out.push(`- **Wachstum:** ${STAT_KEYS.map((s) => `${STAT_NAME[s]} ${g.wachstum[s]} %`).join(', ')}`)
      out.push(`- **Linie:** ${g.linie.map((l) => `ab Lv ${l.abStufe}: ${c.klassen.get(l.klasse)!.name} mit ${c.waffen.get(l.waffe)!.name}`).join(' → ')}`)
      if (g.tags.length) out.push(`- **Tags:** ${g.tags.join(', ')}`)
      if (g.faehigkeiten.length) out.push(`- **Fähigkeiten:** ${g.faehigkeiten.join('; ')}`)
      out.push('')
    }
  }
  writeFileSync(resolve(dir, 'gegner.md'), out.join('\n'), 'utf8')
}

console.log(`Regelwerk geschrieben: ${dir}`)
