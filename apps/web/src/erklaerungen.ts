/**
 * Kurze Erklärungen für Tooltips: Werte, Kampfwerte mit Formel, mentale Werte, Erstarrungsstufen.
 * Formeln wie in packages/rules/src/derive.ts und combat.ts; Werte wie in Spec 01 §1, Erstarrung wie in 04 §1.
 */

/** Grundwerte (Schlüssel wie STAT_KEYS, dazu mov). */
export const WERT_ERKLAERUNG: Record<string, string> = {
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
const KAMPF: Record<string, string> = {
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
  Mov: WERT_ERKLAERUNG.mov!,
  Waffe: 'Die ausgerüstete Waffe. Wechseln ist frei, vor der Aktion.',
}
KAMPF.Angriffstempo = KAMPF.AT!
KAMPF['Krit-Ausw.'] = KAMPF['Krit-Ausweichen']!
KAMPF.Statur = KAMPF.Bld!
export const KAMPF_ERKLAERUNG: Readonly<Record<string, string>> = KAMPF

/** Mentale Werte (für Proben außerhalb des Kampfs). */
export const MENTAL_ERKLAERUNG: Record<string, string> = {
  Wissen: 'Wissen = Anlage + Klasse + (Mag + Dex) ÷ 3. Für Lore, Nachforschen, Rätsel und Erinnern.',
  Weisheit: 'Weisheit = Anlage + Klasse + (Res + Lck) ÷ 3. Für Wahrnehmung und Menschenkenntnis, und gegen Erstarrung.',
  Wille: 'Wille = Anlage + Klasse + (Def + Str) ÷ 3. Für Standhalten, Durchhalten und Einschüchtern, und gegen Zwang.',
  Wunsch: 'Wunsch = Anlage + Klasse + (Cha + Lck) ÷ 3. Für Hoffnung, Inspiration und Vorstellungskraft, und gegen Leere.',
}

/** Erklärung zu einem angezeigten Namen (Kampf- oder mentaler Wert), sonst undefined. */
export const erklaerung = (name: string): string | undefined => KAMPF_ERKLAERUNG[name] ?? MENTAL_ERKLAERUNG[name]

/** Erstarrung (04 §1): Stufen 1–4, die Wirkungen addieren sich. */
export const ERSTARRUNG_STUFEN: ReadonlyArray<{ stufe: number; kurz: string; text: string }> = [
  { stufe: 1, kurz: 'Treffer −10', text: 'Treffer −10 und −20 auf alle Proben (die SL rechnet es ein). Manche Gegner treffen Erstarrte härter.' },
  { stufe: 2, kurz: 'Mov halbiert', text: 'Bewegung halbiert (abgerundet).' },
  { stufe: 3, kurz: 'kein Gegenangriff', text: 'Kein Gegenangriff mehr, wenn die Figur angegriffen wird.' },
  { stufe: 4, kurz: 'handlungsunfähig', text: 'Ganz erstarrt: kein Zug mehr, bis die Erstarrung sinkt.' },
]

export const ERSTARRUNG_LOESEN =
  'Weg damit: Wachrütteln (Aktion einer benachbarten Figur, −1), ein Lied, das Erstarrung senkt, Benennen (−1 für alle Beteiligten), ein echtes Gefühl (−1, vergibt die SL) und nach dem Kampf bzw. im Lager. Heilung und Stäbe helfen nicht.'

/** Was Erstarrung auf dieser Stufe bewirkt (alle Stufen bis dahin). */
export function erstarrungWirkung(stufe: number): string {
  return ERSTARRUNG_STUFEN.filter((s) => s.stufe <= stufe)
    .map((s) => s.kurz)
    .join(', ')
}

/** Tooltip-Text: aktuelle Stufe, ihre Wirkung, alle Stufen im Überblick, wie man sie loswird. */
export function erstarrungTooltip(stufe: number): string {
  const kopf = stufe > 0 ? `Erstarrung ${stufe} von 4: ${erstarrungWirkung(stufe)}.` : 'Keine Erstarrung.'
  const liste = ERSTARRUNG_STUFEN.map((s) => `${s.stufe === stufe ? '▶' : '  '} Stufe ${s.stufe}: ${s.text}`).join('\n')
  return `${kopf}\nDie Wirkungen addieren sich:\n${liste}\n${ERSTARRUNG_LOESEN}`
}
