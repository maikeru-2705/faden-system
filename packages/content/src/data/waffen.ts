/**
 * Waffen – docs/specs/03-waffen-gegenstaende-faehigkeiten.md (eigene Startwerte).
 * Stufen je Art: Bronze (E) → Eisen (E) → Stahl (D) → Silber (B) → Meister (A), dazu Sonderwaffen.
 * Haltbarkeit (hb) zählt nur für Kampfkünste (E-13). Magie sind Zauber (E-121): gelernt über den Rang,
 * hb = Nutzungen je Begegnung, jeder Angriff oder jede Heilung kostet eine.
 */
import type { z } from 'zod'
import type { WeaponSchema } from '../schemas.ts'

type In = z.input<typeof WeaponSchema>
type Line = [id: string, name: string, mt: number, hit: number, crit: number, wt: number, hb: number, rankValue: In['rang']]

const row = (kind: In['art'], base: Omit<In, 'id' | 'name' | 'art' | 'mt' | 'hit' | 'krit' | 'wt' | 'hb' | 'rang'>, lines: Line[]): In[] =>
  lines.map(([id, name, mt, hit, crit, wt, hb, rankValue]) => ({ id, name, art: kind, mt, hit, krit: crit, wt, hb, rang: rankValue, ...base }))

const phys1 = { rw: [1, 1] as [number, number], schadensart: 'physisch' as const }
const mag12 = { rw: [1, 2] as [number, number], schadensart: 'magisch' as const }
const zauber12 = { ...mag12, zauber: true }

export const weapons: In[] = [
  // ── Schwert: genau, leicht; Nachsetzen ×1,2 ──────────────────────────────
  ...row('schwert', phys1, [
    ['bronzeschwert', 'Bronzeschwert', 3, 100, 0, 3, 30, 'E'],
    ['eisenschwert', 'Eisenschwert', 5, 90, 0, 5, 25, 'E'],
    ['stahlschwert', 'Stahlschwert', 8, 85, 0, 8, 20, 'D'],
    ['silberschwert', 'Silberschwert', 12, 80, 0, 7, 15, 'B'],
    ['meisterschwert', 'Meisterschwert', 14, 85, 10, 8, 15, 'A'],
    ['killerschwert', 'Killerschwert', 7, 80, 30, 6, 15, 'C'],
  ]),
  { id: 'panzerbrecher', name: 'Panzerbrecher', art: 'schwert', mt: 7, hit: 75, krit: 0, wt: 9, hb: 15, rang: 'D', ...phys1, effektivGegen: ['gepanzert'] },

  // ── Lanze: ausgewogen; effektiv gegen Beritten ───────────────────────────
  ...row('lanze', { ...phys1, effektivGegen: ['beritten'] }, [
    ['bronzelanze', 'Bronzelanze', 4, 90, 0, 5, 30, 'E'],
    ['eisenlanze', 'Eisenlanze', 6, 80, 0, 7, 25, 'E'],
    ['stahllanze', 'Stahllanze', 9, 75, 0, 10, 20, 'D'],
    ['silberlanze', 'Silberlanze', 13, 75, 0, 9, 15, 'B'],
    ['meisterlanze', 'Meisterlanze', 15, 80, 10, 10, 15, 'A'],
    ['killerlanze', 'Killerlanze', 8, 75, 30, 8, 15, 'C'],
  ]),
  { id: 'wurfspeer', name: 'Wurfspeer', art: 'lanze', mt: 5, hit: 70, krit: 0, wt: 9, hb: 15, rang: 'D', rw: [1, 2], schadensart: 'physisch', effektivGegen: ['beritten'] },

  // ── Axt: schwer, wuchtig; Treffer macht mindestens 5 Schaden ────────────
  ...row('axt', phys1, [
    ['bronzeaxt', 'Bronzeaxt', 6, 75, 0, 7, 30, 'E'],
    ['eisenaxt', 'Eisenaxt', 8, 70, 0, 10, 25, 'E'],
    ['stahlaxt', 'Stahlaxt', 11, 65, 0, 13, 20, 'D'],
    ['silberaxt', 'Silberaxt', 15, 65, 0, 12, 15, 'B'],
    ['meisteraxt', 'Meisteraxt', 17, 70, 10, 13, 15, 'A'],
  ]),
  { id: 'handaxt', name: 'Handaxt', art: 'axt', mt: 7, hit: 60, krit: 0, wt: 11, hb: 15, rang: 'D', rw: [1, 2], schadensart: 'physisch' },
  { id: 'hammer', name: 'Hammer', art: 'axt', mt: 10, hit: 60, krit: 0, wt: 13, hb: 15, rang: 'D', ...phys1, effektivGegen: ['gepanzert'] },

  // ── Bogen: Fernkampf; super-effektiv (×3) gegen Flieger ─────────────────
  ...row('bogen', { rw: [2, 2], schadensart: 'physisch', superEffektivGegen: ['flieger'] }, [
    ['bronzebogen', 'Bronzebogen', 4, 90, 0, 3, 30, 'E'],
    ['eisenbogen', 'Eisenbogen', 6, 85, 0, 5, 25, 'E'],
    ['stahlbogen', 'Stahlbogen', 9, 80, 0, 7, 20, 'D'],
    ['silberbogen', 'Silberbogen', 13, 75, 0, 6, 15, 'B'],
    ['meisterbogen', 'Meisterbogen', 15, 80, 10, 7, 15, 'A'],
    ['killerbogen', 'Killerbogen', 8, 80, 30, 6, 15, 'C'],
  ]),
  { id: 'langbogen', name: 'Langbogen', art: 'bogen', mt: 8, hit: 65, krit: 0, wt: 9, hb: 15, rang: 'C', rw: [2, 3], schadensart: 'physisch', superEffektivGegen: ['flieger'] },

  // ── Faust: schnell, leicht, hohe Krit ────────────────────────────────────
  ...row('faust', phys1, [
    ['bronzefaust', 'Bronzefaust', 2, 100, 5, 1, 30, 'E'],
    ['eisenfaust', 'Eisenfaust', 3, 95, 10, 2, 25, 'E'],
    ['stahlfaust', 'Stahlfaust', 6, 90, 10, 4, 20, 'D'],
    ['silberfaust', 'Silberfaust', 9, 85, 15, 4, 15, 'B'],
    ['meisterfaust', 'Meisterfaust', 11, 90, 20, 4, 15, 'A'],
  ]),

  // ── Wunschmagie (Angriffsmagie, Zauber E-121): Licht, Bilder, Möglichkeit ─
  // hb = Nutzungen je Begegnung.
  // Nur die starken Zauber (ab Rang B) sind effektiv gegen Geschriebene (E-53).
  ...row('wunschmagie', zauber12, [
    ['funke', 'Funke', 4, 90, 0, 3, 12, 'E'],
    ['lichtstrahl', 'Lichtstrahl', 7, 85, 5, 5, 8, 'D'],
  ]),
  ...row('wunschmagie', { ...zauber12, effektivGegen: ['geschrieben'] }, [
    ['morgenlicht', 'Morgenlicht', 11, 80, 5, 7, 5, 'B'],
    ['erstes_licht', 'Erstes Licht', 14, 85, 10, 8, 3, 'A'],
  ]),

  // ── Willensmagie (Angriffsmagie, Zauber E-121): Feuer, Bann, Kraft ───────
  // Nur die starken Zauber (ab Rang B) sind effektiv gegen die Leere (E-53).
  ...row('willensmagie', zauber12, [
    ['glut', 'Glut', 5, 85, 0, 4, 12, 'E'],
    ['flamme', 'Flamme', 8, 80, 0, 6, 8, 'D'],
  ]),
  ...row('willensmagie', { ...zauber12, effektivGegen: ['leer'] }, [
    ['lohe', 'Lohe', 12, 75, 5, 8, 5, 'B'],
    ['ewige_flamme', 'Ewige Flamme', 15, 80, 10, 9, 3, 'A'],
  ]),

  // ── Beistehmagie (Heilzauber, E-121): Rang Stab; Heilung = Macht + ⌊Mag / 3⌋ ─
  // Heilen nur andere.
  { id: 'heilung', name: 'Heilung', art: 'stab', mt: 10, hit: 0, krit: 0, wt: 0, hb: 6, rang: 'E', rw: [1, 1], schadensart: 'magisch', zauber: true, herkunft: 'Heal (FE3H)', beschreibung: 'Heilt einen benachbarten Verbündeten.' },
  { id: 'genesung', name: 'Genesung', art: 'stab', mt: 20, hit: 0, krit: 0, wt: 0, hb: 3, rang: 'C', rw: [1, 1], schadensart: 'magisch', zauber: true, herkunft: 'Recover (FE3H)', beschreibung: 'Heilt einen benachbarten Verbündeten stark.' },
  { id: 'fernheilung', name: 'Fernheilung', art: 'stab', mt: 8, hit: 0, krit: 0, wt: 0, hb: 3, rang: 'B', rw: [1, 3], schadensart: 'magisch', zauber: true, herkunft: 'Physic (FE3H)', beschreibung: 'Heilt einen Verbündeten bis 3 Felder entfernt.' },

  // ── Stab: Heilung = Stab-Basis (mt) + ⌊Mag / 3⌋ ──────────────────────────
  { id: 'heilstab', name: 'Heilstab', art: 'stab', mt: 10, hit: 0, krit: 0, wt: 2, hb: 0, rang: 'E', rw: [1, 1], schadensart: 'magisch' },
  { id: 'genesungsstab', name: 'Genesungsstab', art: 'stab', mt: 20, hit: 0, krit: 0, wt: 3, hb: 0, rang: 'C', rw: [1, 1], schadensart: 'magisch' },
  { id: 'fernheilstab', name: 'Fernheilstab', art: 'stab', mt: 10, hit: 0, krit: 0, wt: 3, hb: 0, rang: 'B', rw: [1, 3], schadensart: 'magisch' },

  // ── Einzigartige Waffen (One-Shot-Erben) ─────────────────────────────────
  { id: 'jorins_grossschwert', name: 'Jorins Großschwert', art: 'schwert', mt: 13, hit: 75, krit: 5, wt: 12, hb: 20, rang: 'B', rw: [1, 1], schadensart: 'physisch', beschreibung: 'Jorins Schwert vom letzten Tor von Korth. Schwer, nur für Bram.' },
  { id: 'seelenklinge', name: 'Seelenklinge', art: 'schwert', mt: 10, hit: 95, krit: 15, wt: 1, hb: 25, rang: 'B', rw: [1, 2], schadensart: 'physisch', angriffswert: 'str_dex', beschreibung: 'Klinge aus purem Gedanken. Kann geworfen werden. Angriffswert ist der Schnitt aus Str und Dex. (Früher Nimas Waffe, bleibt für ältere Spielstände.)' },
  { id: 'seelenbogen', name: 'Seelenbogen', art: 'bogen', mt: 10, hit: 90, krit: 15, wt: 1, hb: 25, rang: 'B', rw: [2, 3], schadensart: 'physisch', angriffswert: 'str_dex', superEffektivGegen: ['flieger'], beschreibung: 'Nimas Bogen aus purem Gedanken; Sehne und Pfeil denkt sie sich. Angriffswert ist der Schnitt aus Str und Dex. Niemand schreibt vor, wohin die Pfeile fliegen.' },
  { id: 'dolchpaar', name: 'Dolchpaar', art: 'schwert', mt: 5, hit: 100, krit: 10, wt: 2, hb: 25, rang: 'C', rw: [1, 2], schadensart: 'physisch', beschreibung: 'Zwei leichte Dolche, auch zum Werfen.' },

  // ── Tiergestalt (Druidenlinie, E-119) ─────────────────────────────────────
  // ── Natürliche Waffen der Lore-Gegner ────────────────────────────────────
  { id: 'leere_haende', name: 'Leere Hände', art: 'faust', mt: 3, hit: 80, krit: 0, wt: 0, hb: 0, rang: 'E', ...phys1, natuerlich: true, beschreibung: 'Wunschlose greifen nach dem, was sie verloren haben.' },
  { id: 'sog', name: 'Sog', art: 'willensmagie', mt: 6, hit: 80, krit: 0, wt: 0, hb: 0, rang: 'E', ...mag12, natuerlich: true, beschreibung: 'Wunschbrunnen und Traumfresser ziehen Wünsche heraus.' },
  { id: 'stiller_dolch', name: 'Stiller Dolch', art: 'schwert', mt: 4, hit: 95, krit: 10, wt: 2, hb: 20, rang: 'E', rw: [1, 2], schadensart: 'physisch', natuerlich: true, beschreibung: 'Waffe der Stillen Hände, auch zum Werfen.' },
  { id: 'feder_des_erzaehlers', name: 'Feder des Erzählers', art: 'willensmagie', mt: 0, hit: 100, krit: 0, wt: 0, hb: 0, rang: 'E', rw: [1, 1], schadensart: 'magisch', natuerlich: true, beschreibung: 'Omnis greift nicht an. Er schreibt (seine Seiten, E-124).' },
  { id: 'beruehrung_der_stille', name: 'Berührung der Stille', art: 'willensmagie', mt: 10, hit: 90, krit: 0, wt: 0, hb: 0, rang: 'E', rw: [1, 1], schadensart: 'magisch', natuerlich: true, beschreibung: 'Der Herold berührt nur. Es fühlt sich an wie Müdigkeit.' },
  { id: 'kristallhieb', name: 'Kristallhieb', art: 'axt', mt: 13, hit: 75, krit: 0, wt: 0, hb: 0, rang: 'E', rw: [1, 1], schadensart: 'physisch', natuerlich: true, beschreibung: 'Die Faust des Gewissheitswächters, ein Block aus weißem Kristall.' },
  { id: 'kristallhammer', name: 'Kristallhammer', art: 'axt', mt: 14, hit: 65, krit: 0, wt: 0, hb: 0, rang: 'E', rw: [1, 1], schadensart: 'physisch', effektivGegen: ['gepanzert'], natuerlich: true, beschreibung: 'Ein Schmiedehammer, zu Kristall geworden. Effektiv gegen Gepanzerte.' },
  { id: 'vollstreckerklinge', name: 'Vollstreckerklinge', art: 'schwert', mt: 11, hit: 85, krit: 0, wt: 0, hb: 0, rang: 'E', rw: [1, 1], schadensart: 'physisch', natuerlich: true, beschreibung: 'Ein Großschwert, das schon weiß, wo es trifft.' },
  { id: 'drehbuchklinge', name: 'Drehbuchklinge', art: 'schwert', mt: 7, hit: 90, krit: 0, wt: 5, hb: 0, rang: 'E', ...phys1, natuerlich: true, beschreibung: 'Die Geschriebenen schlagen im Gleichtakt.' },
]
