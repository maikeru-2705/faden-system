/**
 * Erzeugt das lesbare Regelwerk aus den Spieldaten (E-21): docs/regelwerk/*.md
 * Aufruf: npm run regelwerk
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isBoardEffect, MOVEMENT_TYPES, RANKS, STAT_KEYS, WEAPON_TYPES } from '@faden/rules'
import {
  classCap,
  FAEHIGKEIT_QUELLEN,
  KLASSENSTUFEN,
  RANG_ZUM_FREISCHALTEN,
  STUFE_AB,
  toEffect,
  type Faehigkeit,
  type Klasse,
} from '@faden/content'
import { loadCoreContent } from '@faden/content/dateien'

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
/** Spielfeld-Effekte und reine Regeltexte (ohne Effekte) setzt die Plattform um. */
const isBoardSkill = (f: Faehigkeit) => f.effekte.length === 0 || f.effekte.map(toEffect).some(isBoardEffect)
const skillText = (fid: string) => {
  const f = c.faehigkeiten.get(fid)!
  return `**${f.name}** – ${f.beschreibung}${isBoardSkill(f) ? ' *(Plattform)*' : ''}`
}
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
      if (k.vorbild) out.push(`- **Vorbild (Fortune's Weave):** ${k.vorbild}`)
      if (k.faehigkeit) out.push(`- **Klassenfähigkeit:** ${skillText(k.faehigkeit)}`)
      if (k.kunstSlots) out.push(`- **Kampftechniken +${k.kunstSlots}** (${3 + k.kunstSlots} Slots)`)
      if (k.meisterung) out.push(`- **Meisterung:** ${skillText(k.meisterung)}`)
      if (k.meisterKunst) out.push(`- **Meisterung (Technik):** ${c.kampfkuenste.get(k.meisterKunst)?.name ?? k.meisterKunst}`)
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
      if (g.faehigkeiten.length) {
        out.push('- **Fähigkeiten:**')
        for (const fid of g.faehigkeiten) out.push(`  - ${skillText(fid)}`)
      }
      out.push('')
    }
  }
  writeFileSync(resolve(dir, 'gegner.md'), out.join('\n'), 'utf8')
}

// ── Fähigkeiten ──────────────────────────────────────────────────────────────
{
  const QUELLE: Record<Faehigkeit['quelle'], string> = {
    klasse: 'Klassenfähigkeiten',
    meisterung: 'Meisterungen',
    waffenrang: 'Waffenrang-Fähigkeiten',
    persoenlich: 'Persönliche Fähigkeiten (Auswahl bei der Erschaffung)',
    lore: 'Lore',
    gegner: 'Gegnerfähigkeiten',
  }
  const out: string[] = [HEADER('Fähigkeiten')]
  out.push(
    'Klassenfähigkeiten gelten, solange die Klasse aktiv ist. Meisterungen lernt man mit Klassen-EP; sie bleiben nach einem Klassenwechsel. Slots: 1 persönlich, 1 Klasse, 5 frei (02 §8).\n',
  )
  out.push('*(Plattform)* = wirkt auf dem Spielfeld oder außerhalb des Schlagabtauschs (Auren, Phasenbeginn, Bewegung, Befehle, Gambits); die Plattform rechnet es selbst (E-95 bis E-99). Lager-Fähigkeiten wie Herdfeuer kommen mit dem Kampagnenrahmen.\n')
  const userOf = new Map<string, string[]>()
  for (const k of c.klassen.values()) {
    for (const fid of [k.faehigkeit, k.meisterung]) if (fid) userOf.set(fid, [...(userOf.get(fid) ?? []), k.name])
  }
  for (const g of c.gegner.values()) {
    for (const fid of g.faehigkeiten) userOf.set(fid, [...(userOf.get(fid) ?? []), g.name])
  }
  for (const q of FAEHIGKEIT_QUELLEN) {
    const list = [...c.faehigkeiten.values()].filter((f) => f.quelle === q)
    out.push(`## ${QUELLE[q]}\n`)
    if (q === 'waffenrang') {
      out.push('| Fähigkeit | Waffenart | Rang | Wirkung | Herkunft |')
      out.push('|---|---|---|---|---|')
      for (const f of list) out.push(`| ${f.name} | ${ART_NAME[f.waffenrang!.art]} | ${f.waffenrang!.rang} | ${f.beschreibung} | ${f.herkunft ?? '–'} |`)
    } else {
      out.push(`| Fähigkeit | Wirkung | ${q === 'gegner' ? 'Gegner' : 'Klassen'} | Herkunft |`)
      out.push('|---|---|---|---|')
      for (const f of list) {
        const board = isBoardSkill(f) ? ' *(Plattform)*' : ''
        out.push(`| **${f.name}** | ${f.beschreibung}${board} | ${userOf.get(f.id)?.join(', ') ?? '–'} | ${f.herkunft ?? '–'} |`)
      }
    }
    out.push('')
  }
  writeFileSync(resolve(dir, 'faehigkeiten.md'), out.join('\n'), 'utf8')
}

// ── Kampftechniken (E-117) ───────────────────────────────────────────────────
{
  const out: string[] = [HEADER('Kampftechniken')]
  out.push(
    'Werte 1:1 aus **Fire Emblem: Fortune\'s Weave** (FW), Namen nach der deutschen FW- bzw. Three-Houses-Fassung (3H), sonst übersetzt (Spalte Herkunft). Man lernt sie beim Erreichen des Waffenrangs; Astra nur mit der Meisterung der Klingenheiligen. Eine Kampftechnik ersetzt den normalen Angriff und kostet Haltbarkeit (Hb). **Ihr Bonus gilt nur für den ersten Schlag**; setzt der Angreifer nach, ist das ein normaler Schlag (außer „kein Nachsetzen“). **3 Slots + Klassenbonus** (FW „Kampftechniken +1 bis +3“), im Lager frei zu belegen (E-111). Stäbe und Magie haben keine Kampftechniken.\n',
  )
  for (const art of ['schwert', 'lanze', 'axt', 'bogen', 'faust'] as const) {
    out.push(`## ${ART_NAME[art]}\n`)
    out.push('| Rang | Technik | Hb | Mt | Hit | Krit | Rw | Besonderes | Herkunft |')
    out.push('|---|---|---|---|---|---|---|---|---|')
    const list = [...c.kampfkuenste.values()]
      .filter((k) => k.art === art && !k.klasse)
      .sort((a, b) => RANKS.indexOf(a.rang) - RANKS.indexOf(b.rang))
    for (const k of list) {
      const b = k.bonus ?? {}
      const extra =
        [
          k.schlaege && `${k.schlaege.anzahl} Schl${k.schlaege.anzahl > 1 ? 'äge' : 'ag'} à ${k.schlaege.prozent} %`,
          k.mutig && 'zwei Schläge',
          k.magisch && 'magisch',
          k.minSchaden && `mindestens ${k.minSchaden} Schaden`,
          k.proc && `Auslöser ${STAT_NAME[k.proc.wert]}/${k.proc.teiler} %: Angriff +${k.proc.atk}`,
          b.avoid && `Ausweichen +${b.avoid}`,
          b.prot && `Schutz/Abwehr +${b.prot}`,
          b.as && `AT +${b.as}`,
          k.keinNachsetzen && 'kein Nachsetzen',
          k.keinGegenangriff && 'kein Gegenangriff',
          k.verteidigungHalbieren && 'halbiert Schutz/Abwehr',
          k.heilenSchaden && 'heilt um den Schaden',
          k.zurueckstossen > 0 && `stößt ${k.zurueckstossen} Feld zurück`,
          k.effektivGegen.length > 0 && `effektiv gegen ${k.effektivGegen.join(', ')}`,
          k.nurMeisterung && 'nur über Meisterung',
        ]
          .filter(Boolean)
          .join(', ') || '–'
      out.push(
        `| ${k.rang} | **${k.name}** | ${k.hb} | ${signed(k.mt)} | ${signed(k.hit)} | ${signed(k.krit)} | ${k.rwPlus ? `+${k.rwPlus}` : '–'} | ${extra} | ${k.herkunft ?? '–'} |`,
      )
    }
    out.push('')
  }
  const klassenTechniken = [...c.kampfkuenste.values()].filter((k) => k.klasse)
  if (klassenTechniken.length) {
    out.push('## Klassentechniken (eigene)\n')
    out.push('| Klasse | Technik | Art | Rang | Hb | Mt | Hit | Krit | Rw | Beschreibung |')
    out.push('|---|---|---|---|---|---|---|---|---|---|')
    for (const k of klassenTechniken) {
      out.push(
        `| ${c.klassen.get(k.klasse!)?.name ?? k.klasse} | **${k.name}** | ${ART_NAME[k.art]} | ${k.rang} | ${k.hb} | ${signed(k.mt)} | ${signed(k.hit)} | ${signed(k.krit)} | ${k.rwPlus ? `+${k.rwPlus}` : '–'} | ${k.beschreibung} |`,
      )
    }
    out.push('')
  }
  writeFileSync(resolve(dir, 'kampfkuenste.md'), out.join('\n'), 'utf8')
}

console.log(`Regelwerk geschrieben: ${dir}`)
