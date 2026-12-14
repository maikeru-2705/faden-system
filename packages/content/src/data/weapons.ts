/**
 * Waffen – docs/specs/03-waffen-gegenstaende-faehigkeiten.md (eigene Startwerte).
 * Stufen je Art: Bronze (E) → Eisen (E) → Stahl (D) → Silber (B) → Meister (A), dazu Sonderwaffen.
 * Durability (hb) only counts for combat arts (E-13). Magic means spells (E-121): learned through rank,
 * hb = uses per encounter, each attack or heal costs one.
 */
import type { z } from 'zod'
import type { WeaponSchema } from '../schemas.ts'

type In = z.input<typeof WeaponSchema>
type Line = [id: string, name: string, mt: number, hit: number, crit: number, wt: number, hb: number, rankValue: In['rank']]

const row = (kind: In['kind'], base: Omit<In, 'id' | 'name' | 'kind' | 'mt' | 'hit' | 'crit' | 'wt' | 'uses' | 'rank'>, lines: Line[]): In[] =>
  lines.map(([id, name, mt, hit, crit, wt, hb, rankValue]) => ({ id, name, kind, mt, hit, crit, wt, uses: hb, rank: rankValue, ...base }))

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

  // ── Wish magic (attack magic, spells E-121): light, images, possibility ─
  // hb = Nutzungen je Begegnung.
  // The Faden pack makes the strong spells (from rank B) effective against its lore enemies (E-53).
  ...row('white_magic', zauber12, [
    ['funke', 'Funke', 4, 90, 0, 3, 12, 'E'],
    ['lichtstrahl', 'Lichtstrahl', 7, 85, 5, 5, 8, 'D'],
  ]),
  ...row('white_magic', zauber12, [
    ['morgenlicht', 'Morgenlicht', 11, 80, 5, 7, 5, 'B'],
    ['erstes_licht', 'Erstes Licht', 14, 85, 10, 8, 3, 'A'],
  ]),

  // ── Black magic (attack magic, spells E-121): fire, banishing, force ──────
  ...row('black_magic', zauber12, [
    ['glut', 'Glut', 5, 85, 0, 4, 12, 'E'],
    ['flamme', 'Flamme', 8, 80, 0, 6, 8, 'D'],
  ]),
  ...row('black_magic', zauber12, [
    ['lohe', 'Lohe', 12, 75, 5, 8, 5, 'B'],
    ['ewige_flamme', 'Höllenfeuer', 15, 80, 10, 9, 3, 'A'],
  ]),

  // ── Beistehmagie (Heilzauber, E-121): Rang Stab; Heilung = Macht + ⌊Mag / 3⌋ ─
  // Heal others only.
  { id: 'heilung', name: 'Heilung', kind: 'staff', mt: 10, hit: 0, crit: 0, wt: 0, uses: 6, rank: 'E', range: [1, 1], damageType: 'magical', spell: true, origin: 'Heal (FE3H)', description: 'Heilt einen benachbarten Verbündeten.' },
  { id: 'genesung', name: 'Genesung', kind: 'staff', mt: 20, hit: 0, crit: 0, wt: 0, uses: 3, rank: 'C', range: [1, 1], damageType: 'magical', spell: true, origin: 'Recover (FE3H)', description: 'Heilt einen benachbarten Verbündeten stark.' },
  { id: 'fernheilung', name: 'Fernheilung', kind: 'staff', mt: 8, hit: 0, crit: 0, wt: 0, uses: 3, rank: 'B', range: [1, 3], damageType: 'magical', spell: true, origin: 'Physic (FE3H)', description: 'Heilt einen Verbündeten bis 3 Felder entfernt.' },

  // ── Stab: Heilung = Stab-Basis (mt) + ⌊Mag / 3⌋ ──────────────────────────
  { id: 'heilstab', name: 'Heilstab', kind: 'staff', mt: 10, hit: 0, crit: 0, wt: 2, uses: 0, rank: 'E', range: [1, 1], damageType: 'magical' },
  { id: 'genesungsstab', name: 'Genesungsstab', kind: 'staff', mt: 20, hit: 0, crit: 0, wt: 3, uses: 0, rank: 'C', range: [1, 1], damageType: 'magical' },
  { id: 'fernheilstab', name: 'Fernheilstab', kind: 'staff', mt: 10, hit: 0, crit: 0, wt: 3, uses: 0, rank: 'B', range: [1, 3], damageType: 'magical' },

  // ── Special weapons ──────────────────────────────────────────────────────
  { id: 'dolchpaar', name: 'Dolchpaar', kind: 'sword', mt: 5, hit: 100, crit: 10, wt: 2, uses: 25, rank: 'C', range: [1, 2], damageType: 'physical', description: 'Zwei leichte Dolche, auch zum Werfen.' },

  // ── Tiergestalt (Druidenlinie, E-119) ─────────────────────────────────────
  // ── Natural weapons of the lore enemies ────────────────────────────────────
]
