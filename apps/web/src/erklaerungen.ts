/**
 * Kurze Erklärungen für Tooltips: Werte, Kampfwerte mit Formel, mentale Werte, Erstarrungsstufen.
 * Formeln wie in packages/rules/src/derive.ts und combat.ts; Werte wie in Spec 01 §1, Erstarrung wie in 04 §1.
 */

/** Grundwerte (Schlüssel wie STAT_KEYS, dazu mov). */
export const STAT_EXPLANATION: Record<string, string> = {
  hp: 'Lebenspunkte: so viel Schaden verträgt die Figur. Bei 0 geht sie zu Boden.',
  str: 'Stärke: Angriff mit Schwert, Lanze, Axt, Bogen und Faust. Bestimmt auch die Statur (Str ÷ 5).',
  mag: 'Magie: Angriff mit Magie. Stäbe heilen um ihre Macht + Mag ÷ 3.',
  spd: 'Tempo: ergibt das Angriffstempo (AT). Davon hängen Ausweichen und Nachsetzen ab.',
  dex: 'Geschick: Treffer mit Waffen. Zusammen mit Glück: Treffer mit Magie und Krit.',
  def: 'Verteidigung: wird von physischem Schaden abgezogen (Schutz).',
  res: 'Widerstand: wird von magischem Schaden abgezogen (Abwehr). Senkt auch die Chance gegnerischer Zustände wie Erstarrung.',
  lck: 'Glück: Krit-Ausweichen; die Hälfte zählt zum Ausweichen. Zusammen mit Geschick: Treffer mit Magie und Krit.',
  cha: 'Charisma: soziale Proben, Überzeugen, Führen. Grundlage für Wunsch.',
  mov: 'Bewegung: so viele Felder pro Zug. Schweres Gelände kostet mehr.',
}

/** Kampfwerte – Schlüssel sind die angezeigten Namen (Statusbild und Figurenbogen). */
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

/** Mentale Werte (für Proben außerhalb des Kampfs). */
export const MENTAL_EXPLANATION: Record<string, string> = {
  Wissen: 'Wissen = Anlage + Klasse + (Mag + Dex) ÷ 3. Für Lore, Nachforschen, Rätsel und Erinnern.',
  Weisheit: 'Weisheit = Anlage + Klasse + (Res + Lck) ÷ 3. Für Wahrnehmung und Menschenkenntnis, und gegen Erstarrung.',
  Wille: 'Wille = Anlage + Klasse + (Def + Str) ÷ 3. Für Standhalten, Durchhalten und Einschüchtern, und gegen Zwang.',
  Wunsch: 'Wunsch = Anlage + Klasse + (Cha + Lck) ÷ 3. Für Hoffnung, Inspiration und Vorstellungskraft, und gegen Leere.',
}

/** Erklärung zu einem angezeigten Namen (Kampf- oder mentaler Wert), sonst undefined. */
export const explanation = (name: string): string | undefined => COMBAT_EXPLANATION[name] ?? MENTAL_EXPLANATION[name]

/** Erstarrung (04 §1): Stufen 1–4, die Wirkungen addieren sich. */
export const TORPOR_LEVELS: ReadonlyArray<{ level: number; short: string; text: string }> = [
  { level: 1, short: 'Treffer −10', text: 'Treffer −10 und −20 auf alle Proben (die SL rechnet es ein). Manche Gegner treffen Erstarrte härter.' },
  { level: 2, short: 'Mov halbiert', text: 'Bewegung halbiert (abgerundet).' },
  { level: 3, short: 'kein Gegenangriff', text: 'Kein Gegenangriff mehr, wenn die Figur angegriffen wird.' },
  { level: 4, short: 'handlungsunfähig', text: 'Ganz erstarrt: kein Zug mehr, bis die Erstarrung sinkt.' },
]

export const TORPOR_REMOVAL =
  'Weg damit: Wachrütteln (Aktion einer benachbarten Figur, −1), ein Lied, das Erstarrung senkt, Benennen (−1 für alle Beteiligten), ein echtes Gefühl (−1, vergibt die SL) und nach dem Kampf bzw. im Lager. Heilung und Stäbe helfen nicht.'

/** Was Erstarrung auf dieser Stufe bewirkt (alle Stufen bis dahin). */
export function torporEffect(level: number): string {
  return TORPOR_LEVELS.filter((s) => s.level <= level)
    .map((s) => s.short)
    .join(', ')
}

/** Tooltip-Text: aktuelle Stufe, ihre Wirkung, alle Stufen im Überblick, wie man sie loswird. */
export function torporTooltip(level: number): string {
  const head = level > 0 ? `Erstarrung ${level} von 4: ${torporEffect(level)}.` : 'Keine Erstarrung.'
  const list = TORPOR_LEVELS.map((s) => `${s.level === level ? '▶' : '  '} Stufe ${s.level}: ${s.text}`).join('\n')
  return `${head}\nDie Wirkungen addieren sich:\n${list}\n${TORPOR_REMOVAL}`
}
