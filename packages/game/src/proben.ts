/**
 * Angeforderte Proben (E-103): Chance aus den Werten der Figur, gleich für Anzeige und Wurf.
 */
import { probeChance } from '@faden/rules'
import { FERTIGKEIT_BONUS, FERTIGKEITEN, figurEinheit, figurMental, type Content } from '@faden/content'
import { fertigkeitenVon } from './figuren.ts'
import type { ProbenAnfrage, Spielstand } from './state.ts'

export const WERT_NAMEN: Record<string, string> = {
  wissen: 'Wissen',
  weisheit: 'Weisheit',
  wille: 'Wille',
  wunsch: 'Wunsch',
  str: 'Str',
  spd: 'Spd',
  dex: 'Dex',
  cha: 'Cha',
}

export function angeforderteProbe(c: Content, stand: Spielstand, a: ProbenAnfrage) {
  const f = c.figuren.get(a.figur)!
  const m = figurMental(c, a.figur) as unknown as Record<string, number>
  const st = figurEinheit(c, a.figur).stats as unknown as Record<string, number>
  const zahl = m[a.wert] ?? st[a.wert] ?? 0
  const pc = stand.figuren[a.figur]
  const geuebt = !!a.fertigkeit && !!pc && fertigkeitenVon(pc.erschaffung).includes(a.fertigkeit)
  const chance = probeChance({ value: zahl, difficulty: a.schwierigkeit, skill: geuebt ? FERTIGKEIT_BONUS : 0, helpers: 0, bonus: a.bonus ?? 0 })
  const fertigkeit = a.fertigkeit ? FERTIGKEITEN.find((x) => x.id === a.fertigkeit)?.name : undefined
  const notiz = [fertigkeit ? `${fertigkeit}${geuebt ? ' (geübt)' : ''}` : '', a.notiz ?? ''].filter(Boolean).join(' · ')
  return { wer: f.name.split(' ')[0]!, wertName: WERT_NAMEN[a.wert] ?? a.wert, zahl, chance, geuebt, notiz }
}
