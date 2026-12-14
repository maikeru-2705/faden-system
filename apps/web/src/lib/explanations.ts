/**
 * Short explanations for tooltips: stats, combat stats with formula, mental stats, counter levels.
 * Formulas as in packages/rules/src/derive.ts and combat.ts; stats as in spec 01 §1; counters come from the campaign.
 */
import { MENTAL_LABEL } from '@faden/content'
import type { Counter } from '@faden/content'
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

/** What a counter does at this level (all levels up to it add up), e.g. "Treffer −10, Mov halbiert". */
export function counterEffect(def: Counter, level: number): string {
  return def.levels
    .filter((s) => s.at <= level)
    .map((s) => s.short)
    .filter(Boolean)
    .join(', ')
}

/** Tooltip text: current level, its effect, overview of all levels, how to get rid of it. */
export function counterTooltip(def: Counter, level: number): string {
  const head = level > 0 ? `${def.name} ${level} von ${def.max}: ${counterEffect(def, level)}.` : `Keine ${def.name}.`
  const list = def.levels.map((s) => `${s.at === level ? '▶' : '  '} Stufe ${s.at}: ${s.text}`).join('\n')
  return [head, def.levels.length ? `Die Wirkungen addieren sich:\n${list}` : '', def.description].filter(Boolean).join('\n')
}
