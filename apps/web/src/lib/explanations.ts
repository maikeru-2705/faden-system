/**
 * Short explanations for tooltips: stats, combat stats with formula, mental stats, torpor levels.
 * Formulas as in packages/rules/src/derive.ts and combat.ts; stats as in spec 01 §1, torpor as in 04 §1.
 */
import { MENTAL_LABEL } from '@faden/content'
import { MENTAL_KEYS, type MentalKey } from '@faden/rules'

/** Base stats (keys like STAT_KEYS, plus mov). */
export const STAT_EXPLANATION: Record<string, string> = {
  hp: 'Lebenspunkte: so viel Schaden verträgt die Figur. Bei 0 geht sie zu Boden.',
  str: 'Stärke: Angriff mit Schwert, Lanze, Axt, Bogen und Faust. Bestimmt auch die Statur (Str ÷ 5).',
  mag: 'Magie: Angriff mit Magie. Stäbe heilen um ihre Macht + Mag ÷ 3.',
  spd: 'Tempo: ergibt das Angriffstempo (AT). Davon hängen Ausweichen und Nachsetzen ab.',
  dex: 'Geschick: Treffer mit Waffen. Zusammen mit Glück: Treffer mit Magie und Krit.',
  def: 'Verteidigung: wird von physischem Schaden abgezogen (Schutz).',
  res: 'Widerstand: wird von magischem Schaden abgezogen (Abwehr). Senkt auch die Chance gegnerischer Zustände wie Erstarrung.',
  lck: 'Glück: Krit-Ausweichen; die Hälfte zählt zum Ausweichen. Zusammen mit Geschick: Treffer mit Magie und Krit.',
  cha: 'Charisma: soziale Proben, Überzeugen, Führen.',
  mov: 'Bewegung: so viele Felder pro Zug. Schweres Gelände kostet mehr.',
}

/** Combat stats – keys are the displayed names (status screen and character sheet). */
const COMBAT: Record<string, string> = {
  Angriff:
    'Angriff = Str (bei Magie Mag) + Macht der Waffe + Boni. Effektive Waffen zählen ihre Macht doppelt (super-effektiv dreifach).\nSchaden = Angriff − Schutz (bzw. Abwehr) des Ziels.',
  AT: 'Angriffstempo = Spd − Übergewicht der Waffe (Gewicht über der Statur) + Boni.\nWer 4 AT mehr hat als der Gegner, schlägt zweimal (Nachsetzen).',
  Treffer: 'Treffer = Treffer der Waffe + Dex (bei Magie (Dex + Lck) ÷ 2) + Boni.\nTrefferchance = Treffer − Ausweichen des Ziels.',
  Ausweichen: 'Ausweichen = AT + Lck ÷ 2 + Gelände + Boni.',
  Krit: 'Krit = Krit der Waffe + (Dex + Lck) ÷ 2 + Boni.\nKrit-Chance = Krit − Krit-Ausweichen des Ziels. Ein kritischer Treffer macht dreifachen Schaden.',
  'Krit-Ausweichen': 'Krit-Ausweichen = Lck + Boni. Senkt die Krit-Chance des Gegners.',
  Schutz: 'Schutz = Def + Gelände + Boni. Wird von physischem Schaden abgezogen.',
  Abwehr: 'Abwehr = Res + Gelände + Boni. Wird von magischem Schaden abgezogen.',
  Bld: 'Statur = Str ÷ 5 (+ Klassenbonus). Wiegt die Waffe mehr als die Statur, kostet jeder Punkt darüber 1 AT.',
  Mov: STAT_EXPLANATION.mov!,
  Waffe: 'Die ausgerüstete Waffe. Wechseln ist frei, vor der Aktion.',
}
COMBAT.Angriffstempo = COMBAT.AT!
COMBAT['Krit-Ausw.'] = COMBAT['Krit-Ausweichen']!
COMBAT.Statur = COMBAT.Bld!
export const COMBAT_EXPLANATION: Readonly<Record<string, string>> = COMBAT

/** Mental stats (for checks outside combat), by key: the name is the campaign's (MENTAL_LABEL). */
const MENTAL_FORMULA: Record<MentalKey, [string, string]> = {
  knowledge: ['(Mag + Dex) ÷ 3', 'Für Sagenkunde, Nachforschen, Rätsel und Erinnern.'],
  wisdom: ['(Res + Lck) ÷ 3', 'Für Wahrnehmung und Menschenkenntnis.'],
  will: ['(Def + Str) ÷ 3', 'Für Standhalten, Durchhalten und Einschüchtern, und gegen Zwang.'],
  wish: ['(Cha + Lck) ÷ 3', 'Für Hoffnung, Inspiration und Vorstellungskraft.'],
}
const mentalExplanation = (name: string): string | undefined => {
  const k = MENTAL_KEYS.find((x) => MENTAL_LABEL[x] === name)
  return k ? `${name} = Anlage + Klasse + ${MENTAL_FORMULA[k][0]}. ${MENTAL_FORMULA[k][1]}` : undefined
}

/** Explanation for a displayed name (combat or mental stat), otherwise undefined. */
export const explanation = (name: string): string | undefined => COMBAT_EXPLANATION[name] ?? mentalExplanation(name)

/** Torpor (04 §1): levels 1–4, the effects add up. */
export const TORPOR_LEVELS: ReadonlyArray<{ level: number; short: string; text: string }> = [
  { level: 1, short: 'Treffer −10', text: 'Treffer −10 und −20 auf alle Proben (die SL rechnet es ein). Manche Gegner treffen Erstarrte härter.' },
  { level: 2, short: 'Mov halbiert', text: 'Bewegung halbiert (abgerundet).' },
  { level: 3, short: 'kein Gegenangriff', text: 'Kein Gegenangriff mehr, wenn die Figur angegriffen wird.' },
  { level: 4, short: 'handlungsunfähig', text: 'Ganz erstarrt: kein Zug mehr, bis die Erstarrung sinkt.' },
]

export const TORPOR_REMOVAL =
  'Weg damit: Wachrütteln (Aktion einer benachbarten Figur, −1), ein Lied, das Erstarrung senkt, Benennen (−1 für alle Beteiligten), ein echtes Gefühl (−1, vergibt die SL) und nach dem Kampf bzw. im Lager. Heilung und Stäbe helfen nicht.'

/** What torpor does at this level (all levels up to it). */
export function torporEffect(level: number): string {
  return TORPOR_LEVELS.filter((s) => s.level <= level)
    .map((s) => s.short)
    .join(', ')
}

/** Tooltip text: current level, its effect, overview of all levels, how to get rid of it. */
export function torporTooltip(level: number): string {
  const head = level > 0 ? `Erstarrung ${level} von 4: ${torporEffect(level)}.` : 'Keine Erstarrung.'
  const list = TORPOR_LEVELS.map((s) => `${s.level === level ? '▶' : '  '} Stufe ${s.level}: ${s.text}`).join('\n')
  return `${head}\nDie Wirkungen addieren sich:\n${list}\n${TORPOR_REMOVAL}`
}
