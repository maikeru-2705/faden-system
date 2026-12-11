/**
 * Waffen – docs/specs/03-waffen-gegenstaende-faehigkeiten.md (eigene Startwerte).
 * Stufen je Art: Bronze (E) → Eisen (E) → Stahl (D) → Silber (B) → Meister (A), dazu Sonderwaffen.
 * Haltbarkeit (hb) zählt nur für Kampfkünste (E-13). Magie sind Zauber (E-121): gelernt über den Rang,
 * hb = Nutzungen je Begegnung, jeder Angriff oder jede Heilung kostet eine.
 */
import type { z } from 'zod'
import type { WeaponSchema } from '../schemas.ts'

type In = z.input<typeof WeaponSchema>
type Line = [id: string, name: string, mt: number, hit: number, crit: number, wt: number, hb: number, rankValue: In['rank']]

const row = (kind: In['kind'], base: Omit<In, 'id' | 'name' | 'kind' | 'mt' | 'hit' | 'crit' | 'wt' | 'uses' | 'rank'>, lines: Line[]): In[] =>
  lines.map(([id, name, mt, hit, crit, wt, hb, rankValue]) => ({ id, name, kind: kind, mt, hit, crit: crit, wt, uses: hb, rank: rankValue, ...base }))

const phys1 = { range: [1, 1] as [number, number], damageType: 'physical' as const }
const mag12 = { range: [1, 2] as [number, number], damageType: 'magical' as const }
const zauber12 = { ...mag12, spell: true }

export const weapons: In[] = [
  // ── Schwert: genau, leicht; Nachsetzen ×1,2 ──────────────────────────────
  ...row('sword', phys1, [
    ['bronzeschwert', 'Bronzeschwert', 3, 100, 0, 3, 30, 'E'],
    ['eisenschwert', 'Eisenschwert', 5, 90, 0, 5, 25, 'E'],
    ['stahlschwert', 'Stahlschwert', 8, 85, 0, 8, 20, 'D'],
    ['silberschwert', 'Silberschwert', 12, 80, 0, 7, 15, 'B'],
    ['meisterschwert', 'Meisterschwert', 14, 85, 10, 8, 15, 'A'],
    ['killerschwert', 'Killerschwert', 7, 80, 30, 6, 15, 'C'],
  ]),
  { id: 'panzerbrecher', name: 'Panzerbrecher', kind: 'sword', mt: 7, hit: 75, crit: 0, wt: 9, uses: 15, rank: 'D', ...phys1, effectiveAgainst: ['armored'] },

  // ── Lanze: ausgewogen; effektiv gegen Beritten ───────────────────────────
  ...row('lance', { ...phys1, effectiveAgainst: ['cavalry'] }, [
    ['bronzelanze', 'Bronzelanze', 4, 90, 0, 5, 30, 'E'],
    ['eisenlanze', 'Eisenlanze', 6, 80, 0, 7, 25, 'E'],
    ['stahllanze', 'Stahllanze', 9, 75, 0, 10, 20, 'D'],
    ['silberlanze', 'Silberlanze', 13, 75, 0, 9, 15, 'B'],
    ['meisterlanze', 'Meisterlanze', 15, 80, 10, 10, 15, 'A'],
    ['killerlanze', 'Killerlanze', 8, 75, 30, 8, 15, 'C'],
  ]),
  { id: 'wurfspeer', name: 'Wurfspeer', kind: 'lance', mt: 5, hit: 70, crit: 0, wt: 9, uses: 15, rank: 'D', range: [1, 2], damageType: 'physical', effectiveAgainst: ['cavalry'] },

  // ── Axt: schwer, wuchtig; Treffer macht mindestens 5 Schaden ────────────
  ...row('axe', phys1, [
    ['bronzeaxt', 'Bronzeaxt', 6, 75, 0, 7, 30, 'E'],
    ['eisenaxt', 'Eisenaxt', 8, 70, 0, 10, 25, 'E'],
    ['stahlaxt', 'Stahlaxt', 11, 65, 0, 13, 20, 'D'],
    ['silberaxt', 'Silberaxt', 15, 65, 0, 12, 15, 'B'],
    ['meisteraxt', 'Meisteraxt', 17, 70, 10, 13, 15, 'A'],
  ]),
  { id: 'handaxt', name: 'Handaxt', kind: 'axe', mt: 7, hit: 60, crit: 0, wt: 11, uses: 15, rank: 'D', range: [1, 2], damageType: 'physical' },
  { id: 'hammer', name: 'Hammer', kind: 'axe', mt: 10, hit: 60, crit: 0, wt: 13, uses: 15, rank: 'D', ...phys1, effectiveAgainst: ['armored'] },

  // ── Bogen: Fernkampf; super-effektiv (×3) gegen Flieger ─────────────────
  ...row('bow', { range: [2, 2], damageType: 'physical', superEffectiveAgainst: ['flier'] }, [
    ['bronzebogen', 'Bronzebogen', 4, 90, 0, 3, 30, 'E'],
    ['eisenbogen', 'Eisenbogen', 6, 85, 0, 5, 25, 'E'],
    ['stahlbogen', 'Stahlbogen', 9, 80, 0, 7, 20, 'D'],
    ['silberbogen', 'Silberbogen', 13, 75, 0, 6, 15, 'B'],
    ['meisterbogen', 'Meisterbogen', 15, 80, 10, 7, 15, 'A'],
    ['killerbogen', 'Killerbogen', 8, 80, 30, 6, 15, 'C'],
  ]),
  { id: 'langbogen', name: 'Langbogen', kind: 'bow', mt: 8, hit: 65, crit: 0, wt: 9, uses: 15, rank: 'C', range: [2, 3], damageType: 'physical', superEffectiveAgainst: ['flier'] },

  // ── Faust: schnell, leicht, hohe Krit ────────────────────────────────────
  ...row('fist', phys1, [
    ['bronzefaust', 'Bronzefaust', 2, 100, 5, 1, 30, 'E'],
    ['eisenfaust', 'Eisenfaust', 3, 95, 10, 2, 25, 'E'],
    ['stahlfaust', 'Stahlfaust', 6, 90, 10, 4, 20, 'D'],
    ['silberfaust', 'Silberfaust', 9, 85, 15, 4, 15, 'B'],
    ['meisterfaust', 'Meisterfaust', 11, 90, 20, 4, 15, 'A'],
  ]),

  // ── Wunschmagie (Angriffsmagie, Zauber E-121): Licht, Bilder, Möglichkeit ─
  // hb = Nutzungen je Begegnung.
  // Nur die starken Zauber (ab Rang B) sind effektiv gegen Geschriebene (E-53).
  ...row('wish_magic', zauber12, [
    ['funke', 'Funke', 4, 90, 0, 3, 12, 'E'],
    ['lichtstrahl', 'Lichtstrahl', 7, 85, 5, 5, 8, 'D'],
  ]),
  ...row('wish_magic', { ...zauber12, effectiveAgainst: ['written'] }, [
    ['morgenlicht', 'Morgenlicht', 11, 80, 5, 7, 5, 'B'],
    ['erstes_licht', 'Erstes Licht', 14, 85, 10, 8, 3, 'A'],
  ]),

  // ── Willensmagie (Angriffsmagie, Zauber E-121): Feuer, Bann, Kraft ───────
  // Nur die starken Zauber (ab Rang B) sind effektiv gegen die Leere (E-53).
  ...row('will_magic', zauber12, [
    ['glut', 'Glut', 5, 85, 0, 4, 12, 'E'],
    ['flamme', 'Flamme', 8, 80, 0, 6, 8, 'D'],
  ]),
  ...row('will_magic', { ...zauber12, effectiveAgainst: ['hollow'] }, [
    ['lohe', 'Lohe', 12, 75, 5, 8, 5, 'B'],
    ['ewige_flamme', 'Ewige Flamme', 15, 80, 10, 9, 3, 'A'],
  ]),

  // ── Beistehmagie (Heilzauber, E-121): Rang Stab; Heilung = Macht + ⌊Mag / 3⌋ ─
  // Heilen nur andere.
  { id: 'heilung', name: 'Heilung', kind: 'staff', mt: 10, hit: 0, crit: 0, wt: 0, uses: 6, rank: 'E', range: [1, 1], damageType: 'magical', spell: true, origin: 'Heal (FE3H)', description: 'Heilt einen benachbarten Verbündeten.' },
  { id: 'genesung', name: 'Genesung', kind: 'staff', mt: 20, hit: 0, crit: 0, wt: 0, uses: 3, rank: 'C', range: [1, 1], damageType: 'magical', spell: true, origin: 'Recover (FE3H)', description: 'Heilt einen benachbarten Verbündeten stark.' },
  { id: 'fernheilung', name: 'Fernheilung', kind: 'staff', mt: 8, hit: 0, crit: 0, wt: 0, uses: 3, rank: 'B', range: [1, 3], damageType: 'magical', spell: true, origin: 'Physic (FE3H)', description: 'Heilt einen Verbündeten bis 3 Felder entfernt.' },

  // ── Stab: Heilung = Stab-Basis (mt) + ⌊Mag / 3⌋ ──────────────────────────
  { id: 'heilstab', name: 'Heilstab', kind: 'staff', mt: 10, hit: 0, crit: 0, wt: 2, uses: 0, rank: 'E', range: [1, 1], damageType: 'magical' },
  { id: 'genesungsstab', name: 'Genesungsstab', kind: 'staff', mt: 20, hit: 0, crit: 0, wt: 3, uses: 0, rank: 'C', range: [1, 1], damageType: 'magical' },
  { id: 'fernheilstab', name: 'Fernheilstab', kind: 'staff', mt: 10, hit: 0, crit: 0, wt: 3, uses: 0, rank: 'B', range: [1, 3], damageType: 'magical' },

  // ── Einzigartige Waffen (One-Shot-Erben) ─────────────────────────────────
  { id: 'jorins_grossschwert', name: 'Jorins Großschwert', kind: 'sword', mt: 13, hit: 75, crit: 5, wt: 12, uses: 20, rank: 'B', range: [1, 1], damageType: 'physical', description: 'Jorins Schwert vom letzten Tor von Korth. Schwer, nur für Bram.' },
  { id: 'seelenklinge', name: 'Seelenklinge', kind: 'sword', mt: 10, hit: 95, crit: 15, wt: 1, uses: 25, rank: 'B', range: [1, 2], damageType: 'physical', attackStat: 'str_dex', description: 'Klinge aus purem Gedanken. Kann geworfen werden. Angriffswert ist der Schnitt aus Str und Dex. (Früher Nimas Waffe, bleibt für ältere Spielstände.)' },
  { id: 'seelenbogen', name: 'Seelenbogen', kind: 'bow', mt: 10, hit: 90, crit: 15, wt: 1, uses: 25, rank: 'B', range: [2, 3], damageType: 'physical', attackStat: 'str_dex', superEffectiveAgainst: ['flier'], description: 'Nimas Bogen aus purem Gedanken; Sehne und Pfeil denkt sie sich. Angriffswert ist der Schnitt aus Str und Dex. Niemand schreibt vor, wohin die Pfeile fliegen.' },
  { id: 'dolchpaar', name: 'Dolchpaar', kind: 'sword', mt: 5, hit: 100, crit: 10, wt: 2, uses: 25, rank: 'C', range: [1, 2], damageType: 'physical', description: 'Zwei leichte Dolche, auch zum Werfen.' },

  // ── Tiergestalt (Druidenlinie, E-119) ─────────────────────────────────────
  // ── Natürliche Waffen der Lore-Gegner ────────────────────────────────────
  { id: 'leere_haende', name: 'Leere Hände', kind: 'fist', mt: 3, hit: 80, crit: 0, wt: 0, uses: 0, rank: 'E', ...phys1, natural: true, description: 'Wunschlose greifen nach dem, was sie verloren haben.' },
  { id: 'sog', name: 'Sog', kind: 'will_magic', mt: 6, hit: 80, crit: 0, wt: 0, uses: 0, rank: 'E', ...mag12, natural: true, description: 'Wunschbrunnen und Traumfresser ziehen Wünsche heraus.' },
  { id: 'stiller_dolch', name: 'Stiller Dolch', kind: 'sword', mt: 4, hit: 95, crit: 10, wt: 2, uses: 20, rank: 'E', range: [1, 2], damageType: 'physical', natural: true, description: 'Waffe der Stillen Hände, auch zum Werfen.' },
  { id: 'feder_des_erzaehlers', name: 'Feder des Erzählers', kind: 'will_magic', mt: 0, hit: 100, crit: 0, wt: 0, uses: 0, rank: 'E', range: [1, 1], damageType: 'magical', natural: true, description: 'Omnis greift nicht an. Er schreibt (seine Seiten, E-124).' },
  { id: 'beruehrung_der_stille', name: 'Berührung der Stille', kind: 'will_magic', mt: 10, hit: 90, crit: 0, wt: 0, uses: 0, rank: 'E', range: [1, 1], damageType: 'magical', natural: true, description: 'Der Herold berührt nur. Es fühlt sich an wie Müdigkeit.' },
  { id: 'kristallhieb', name: 'Kristallhieb', kind: 'axe', mt: 13, hit: 75, crit: 0, wt: 0, uses: 0, rank: 'E', range: [1, 1], damageType: 'physical', natural: true, description: 'Die Faust des Gewissheitswächters, ein Block aus weißem Kristall.' },
  { id: 'kristallhammer', name: 'Kristallhammer', kind: 'axe', mt: 14, hit: 65, crit: 0, wt: 0, uses: 0, rank: 'E', range: [1, 1], damageType: 'physical', effectiveAgainst: ['armored'], natural: true, description: 'Ein Schmiedehammer, zu Kristall geworden. Effektiv gegen Gepanzerte.' },
  { id: 'vollstreckerklinge', name: 'Vollstreckerklinge', kind: 'sword', mt: 11, hit: 85, crit: 0, wt: 0, uses: 0, rank: 'E', range: [1, 1], damageType: 'physical', natural: true, description: 'Ein Großschwert, das schon weiß, wo es trifft.' },
  { id: 'drehbuchklinge', name: 'Drehbuchklinge', kind: 'sword', mt: 7, hit: 90, crit: 0, wt: 5, uses: 0, rank: 'E', ...phys1, natural: true, description: 'Die Geschriebenen schlagen im Gleichtakt.' },
]
