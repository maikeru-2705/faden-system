/**
 * Gegnervorlagen – docs/specs/02 §9, 03 §8, 08 §3.
 * Wert auf Stufe L = Basis + ⌊(L − 1) × Wachstum / 100⌋ + Klassenmodifikator der Klasse aus `linie`.
 * Menschliche Gegner wachsen etwas schwächer als Spielerfiguren (viele, einzeln schwächere Gegner).
 */
import type { z } from 'zod'
import type { GegnerSchema } from '../schemas.ts'

type In = z.input<typeof GegnerSchema>
type S = In['basis']

const st = (hp: number, str: number, mag: number, spd: number, dex: number, def: number, res: number, lck: number, cha: number): S => ({
  hp, str, mag, spd, dex, def, res, lck, cha,
})

// Grundprofile für menschliche Gegner (Summe Wachstum ≈ 275 %; skaliert mit E-51 von 205 %)
const PHYS_BASIS = st(20, 6, 1, 5, 5, 4, 1, 2, 2)
const PHYS_WACHSTUM = st(75, 45, 5, 35, 40, 35, 15, 20, 5)
const MAG_BASIS = st(17, 1, 6, 5, 5, 2, 4, 3, 3)
const MAG_WACHSTUM = st(60, 5, 45, 35, 35, 15, 40, 25, 15)

export const gegner: In[] = [
  // ── Menschen (Soldaten, Söldner, Kult-Wachen …) ───────────────────────────
  {
    id: 'soldat', name: 'Soldat', familie: 'mensch', rolle: 'standard', basis: PHYS_BASIS, wachstum: PHYS_WACHSTUM,
    linie: [
      { abStufe: 1, klasse: 'rekrut', waffe: 'eisenlanze' },
      { abStufe: 5, klasse: 'speertraeger', waffe: 'eisenlanze' },
      { abStufe: 20, klasse: 'waechter', waffe: 'stahllanze' },
      { abStufe: 35, klasse: 'bastion', waffe: 'silberlanze' },
    ],
    alt5e: 'Guard / Knight', beschreibung: 'Lanzenträger; ab Stufe 20 gepanzert.',
  },
  {
    id: 'soeldner', name: 'Söldner', familie: 'mensch', rolle: 'standard', basis: PHYS_BASIS, wachstum: { ...PHYS_WACHSTUM, spd: 45, def: 25 },
    linie: [
      { abStufe: 1, klasse: 'rekrut', waffe: 'eisenschwert' },
      { abStufe: 5, klasse: 'klingenlaeufer', waffe: 'eisenschwert' },
      { abStufe: 20, klasse: 'klingentaenzer', waffe: 'stahlschwert' },
      { abStufe: 35, klasse: 'schwertmeister', waffe: 'silberschwert' },
    ],
    alt5e: 'Bandit / Thug / Warrior Veteran', beschreibung: 'Schneller Schwertkämpfer.',
  },
  {
    id: 'kaempfer', name: 'Kämpfer', familie: 'mensch', rolle: 'standard', basis: { ...PHYS_BASIS, hp: 23, str: 7 }, wachstum: { ...PHYS_WACHSTUM, hp: 95, str: 55, spd: 25, def: 25 },
    linie: [
      { abStufe: 1, klasse: 'rekrut', waffe: 'eisenaxt' },
      { abStufe: 5, klasse: 'axtkaempfer', waffe: 'eisenaxt' },
      { abStufe: 20, klasse: 'sturmbrecher', waffe: 'stahlaxt' },
      { abStufe: 35, klasse: 'kriegsherr', waffe: 'silberaxt' },
    ],
    alt5e: 'Thug / Berserker', beschreibung: 'Viel HP, harte Axt.',
  },
  {
    id: 'bogenschuetze', name: 'Bogenschütze', familie: 'mensch', rolle: 'standard', basis: PHYS_BASIS, wachstum: { ...PHYS_WACHSTUM, dex: 55, def: 20 },
    linie: [
      { abStufe: 1, klasse: 'rekrut', waffe: 'eisenbogen' },
      { abStufe: 5, klasse: 'jaeger', waffe: 'eisenbogen' },
      { abStufe: 20, klasse: 'schuetze', waffe: 'stahlbogen' },
      { abStufe: 35, klasse: 'scharfschuetze', waffe: 'silberbogen' },
    ],
    alt5e: 'Scout', beschreibung: 'Fernkampf, Gefahr für Flieger.',
  },
  {
    id: 'ritter', name: 'Ritter', familie: 'mensch', rolle: 'elite', basis: { ...PHYS_BASIS, hp: 22, def: 5 }, wachstum: PHYS_WACHSTUM,
    linie: [
      { abStufe: 5, klasse: 'speertraeger', waffe: 'eisenlanze' },
      { abStufe: 20, klasse: 'reiter', waffe: 'stahllanze' },
      { abStufe: 35, klasse: 'eidritter', waffe: 'silberlanze' },
    ],
    alt5e: 'Knight (beritten)', beschreibung: 'Berittener Lanzenträger; schwach gegen Lanzen.',
  },
  {
    id: 'flieger', name: 'Flieger', familie: 'mensch', rolle: 'standard', basis: PHYS_BASIS, wachstum: { ...PHYS_WACHSTUM, spd: 45, def: 20, res: 35 },
    linie: [
      { abStufe: 5, klasse: 'speertraeger', waffe: 'eisenlanze' },
      { abStufe: 20, klasse: 'schwingenreiter', waffe: 'stahllanze' },
      { abStufe: 35, klasse: 'greifenreiter', waffe: 'silberaxt' },
    ],
    beschreibung: 'Ignoriert Gelände; Bögen sind tödlich.',
  },
  {
    id: 'wunschmagier', name: 'Wunschmagier', familie: 'mensch', rolle: 'standard', basis: MAG_BASIS, wachstum: MAG_WACHSTUM,
    linie: [
      { abStufe: 1, klasse: 'novize', waffe: 'funke' },
      { abStufe: 5, klasse: 'wunschlehrling', waffe: 'funke' },
      { abStufe: 20, klasse: 'wunschweber', waffe: 'lichtstrahl' },
      { abStufe: 35, klasse: 'wunschwirker', waffe: 'morgenlicht' },
    ],
    alt5e: 'Mage (Gilde)', beschreibung: 'Magier aus Elyndra.',
  },
  {
    id: 'willensmagier', name: 'Willensmagier', familie: 'mensch', rolle: 'standard', basis: MAG_BASIS, wachstum: { ...MAG_WACHSTUM, def: 20, res: 35 },
    linie: [
      { abStufe: 1, klasse: 'novize', waffe: 'glut' },
      { abStufe: 5, klasse: 'willenslehrling', waffe: 'glut' },
      { abStufe: 20, klasse: 'flammenrufer', waffe: 'flamme' },
      { abStufe: 35, klasse: 'willensschmied', waffe: 'lohe' },
    ],
    alt5e: 'Priest / Mage (Orden)', beschreibung: 'Magier aus Durnmark.',
  },
  {
    id: 'feldheiler', name: 'Feldheiler', familie: 'mensch', rolle: 'fussvolk', basis: MAG_BASIS, wachstum: { ...MAG_WACHSTUM, mag: 40, res: 45 },
    linie: [
      { abStufe: 1, klasse: 'novize', waffe: 'heilstab' },
      { abStufe: 5, klasse: 'pfleger', waffe: 'heilstab' },
      { abStufe: 20, klasse: 'heiler', waffe: 'genesungsstab' },
      { abStufe: 35, klasse: 'lichttraeger', waffe: 'fernheilstab' },
    ],
    alt5e: 'Acolyte / Priest', beschreibung: 'Heilt andere Gegner. Zuerst ausschalten.',
  },

  // ── Wunschlose (alt: Treibender HG ½ → Zehrer 3 → Hohlgänger 6 → Wunschbrunnen 9) ──
  {
    id: 'treibender', name: 'Treibender', familie: 'wunschlose', rolle: 'fussvolk',
    basis: st(22, 5, 0, 2, 4, 2, 0, 0, 0), wachstum: st(95, 40, 0, 15, 25, 20, 5, 0, 0),
    linie: [{ abStufe: 1, klasse: 'lore_wunschlos', waffe: 'leere_haende' }],
    faehigkeiten: ['erstarrung_bei_treffer', 'name_dringt_durch'],
    alt5e: 'Treibender (HG ½)', beschreibung: 'Langsam, zäh, viele. Jeder ein Mensch, den man zurückholen könnte.',
  },
  {
    id: 'zehrer', name: 'Zehrer', familie: 'wunschlose', rolle: 'standard',
    basis: st(24, 7, 0, 4, 5, 3, 1, 0, 0), wachstum: st(95, 45, 0, 20, 35, 25, 15, 0, 0),
    linie: [{ abStufe: 1, klasse: 'lore_wunschlos', waffe: 'leere_haende' }],
    faehigkeiten: ['erstarrung_bei_treffer', 'zehren', 'name_dringt_durch'],
    alt5e: 'Zehrer (HG 3)', beschreibung: 'Zehrt an fremden Wünschen.',
  },
  {
    id: 'hohlgaenger', name: 'Hohlgänger', familie: 'wunschlose', rolle: 'elite',
    basis: st(28, 8, 4, 5, 6, 4, 3, 0, 0), wachstum: st(100, 45, 25, 25, 35, 35, 20, 0, 0),
    linie: [{ abStufe: 1, klasse: 'lore_wunschlos', waffe: 'sog' }],
    faehigkeiten: ['erstarrung_bei_treffer_schwer', 'hohl', 'name_dringt_durch'],
    alt5e: 'Hohlgänger (HG 6)', beschreibung: 'Leere, die geht.',
  },
  {
    id: 'wunschbrunnen', name: 'Wunschbrunnen', familie: 'wunschlose', rolle: 'boss',
    basis: st(40, 4, 8, 2, 6, 5, 6, 0, 0), wachstum: st(135, 25, 45, 15, 35, 35, 35, 0, 0),
    linie: [{ abStufe: 1, klasse: 'lore_wunschlos', waffe: 'sog' }],
    faehigkeiten: ['sog_aura', 'ruft_treibende'],
    alt5e: 'Wunschbrunnen (HG 9)', beschreibung: 'Ein Brunnen aus geraubten Wünschen.',
  },

  // ── Willenlose (alt: Rekrut → Vollzieher → Eiserner → Gefäß) ──────────────
  {
    id: 'willenloser_rekrut', name: 'Willenloser Rekrut', familie: 'willenlose', rolle: 'fussvolk',
    basis: st(20, 6, 0, 4, 5, 4, 0, 0, 0), wachstum: st(75, 45, 0, 25, 40, 35, 5, 0, 0),
    linie: [{ abStufe: 1, klasse: 'lore_willenlos', waffe: 'eisenlanze' }],
    faehigkeiten: ['gehorsam', 'befehligbar', 'name_dringt_durch'],
    alt5e: 'Willenloser Rekrut', beschreibung: 'Marschiert, weil es ihm gesagt wurde.',
  },
  {
    id: 'vollzieher', name: 'Vollzieher', familie: 'willenlose', rolle: 'standard',
    basis: st(23, 7, 0, 5, 6, 5, 0, 0, 0), wachstum: st(80, 55, 0, 25, 40, 40, 5, 0, 0),
    linie: [
      { abStufe: 1, klasse: 'lore_willenlos', waffe: 'eisenaxt' },
      { abStufe: 20, klasse: 'lore_willenlos', waffe: 'stahlaxt' },
      { abStufe: 35, klasse: 'lore_willenlos', waffe: 'silberaxt' },
    ],
    faehigkeiten: ['gehorsam', 'befehligbar', 'name_dringt_durch'],
    alt5e: 'Vollzieher', beschreibung: 'Führt aus, ohne zu zögern.',
  },
  {
    id: 'eiserner', name: 'Eiserner', familie: 'willenlose', rolle: 'elite',
    basis: st(26, 8, 0, 2, 5, 9, 0, 0, 0), wachstum: st(100, 55, 0, 15, 35, 60, 5, 0, 0),
    linie: [
      { abStufe: 1, klasse: 'lore_willenlos_gepanzert', waffe: 'eisenlanze' },
      { abStufe: 20, klasse: 'lore_willenlos_gepanzert', waffe: 'stahllanze' },
      { abStufe: 35, klasse: 'lore_willenlos_gepanzert', waffe: 'silberlanze' },
    ],
    tags: ['gepanzert'],
    faehigkeiten: ['gehorsam', 'befehligbar_schwer', 'name_dringt_durch'],
    alt5e: 'Eiserner', beschreibung: 'Gepanzerter Gehorsam. Hammer und Panzerbrecher helfen.',
  },
  {
    id: 'gefaess', name: 'Gefäß', familie: 'willenlose', rolle: 'boss',
    basis: st(38, 9, 0, 4, 6, 8, 2, 0, 0), wachstum: st(135, 60, 0, 20, 40, 55, 15, 0, 0),
    linie: [
      { abStufe: 1, klasse: 'lore_willenlos', waffe: 'eisenaxt' },
      { abStufe: 20, klasse: 'lore_willenlos', waffe: 'stahlaxt' },
      { abStufe: 35, klasse: 'lore_willenlos', waffe: 'silberaxt' },
    ],
    faehigkeiten: ['befehlstraeger', 'befehlstraeger_fall'],
    alt5e: 'Gefäß', beschreibung: 'Ein Mensch, durch den ein fremder Wille spricht.',
  },

  // ── Stille Hände (Kult) ────────────────────────────────────────────────────
  {
    id: 'stille_hand', name: 'Stille Hand', familie: 'stille_haende', rolle: 'standard',
    basis: st(17, 5, 2, 7, 7, 2, 2, 3, 0), wachstum: st(60, 40, 15, 45, 45, 20, 20, 25, 0),
    linie: [{ abStufe: 1, klasse: 'lore_stille_hand', waffe: 'stiller_dolch' }],
    faehigkeiten: ['kristallwolke_zuenden'],
    alt5e: 'Stille Hand (HG ½, Session 1)', beschreibung: 'Unauffällig, schnell, tödlich.',
  },
  {
    id: 'erfahrene_stille_hand', name: 'Erfahrene Stille Hand', familie: 'stille_haende', rolle: 'elite',
    basis: st(20, 6, 3, 8, 8, 3, 3, 4, 0), wachstum: st(65, 45, 20, 55, 55, 25, 25, 35, 0),
    linie: [
      { abStufe: 1, klasse: 'lore_stille_hand', waffe: 'stiller_dolch' },
      { abStufe: 20, klasse: 'lore_stille_hand', waffe: 'killerschwert' },
    ],
    faehigkeiten: ['kristallwolke_zuenden', 'verschwinden'],
    alt5e: 'Erfahrene Stille Hand (HG 4)', beschreibung: 'Veteranin des Kults.',
  },
  {
    id: 'verhuellter_mund', name: 'Verhüllter Mund', familie: 'stille_haende', rolle: 'boss',
    basis: st(24, 2, 8, 6, 7, 3, 7, 5, 4), wachstum: st(80, 15, 55, 35, 40, 20, 45, 35, 20),
    linie: [
      { abStufe: 1, klasse: 'lore_stille_hand', waffe: 'flamme' },
      { abStufe: 35, klasse: 'lore_stille_hand', waffe: 'lohe' },
    ],
    faehigkeiten: ['stille_predigt', 'kristallwolke_zuenden'],
    alt5e: 'Verhüllter Mund (HG 8)', beschreibung: 'Stimme des Kults; spricht, damit andere verstummen.',
  },
  {
    // Eigen (E-130): Seher und Zellenführer des Kults in Arc 1 (Seher Ennor, Veyra Lunn).
    id: 'eiferer', name: 'Eiferer', familie: 'stille_haende', rolle: 'elite',
    basis: st(20, 3, 6, 6, 6, 2, 5, 4, 3), wachstum: st(70, 20, 45, 40, 40, 20, 35, 30, 20),
    linie: [
      { abStufe: 1, klasse: 'lore_stille_hand', waffe: 'glut' },
      { abStufe: 20, klasse: 'lore_stille_hand', waffe: 'flamme' },
      { abStufe: 35, klasse: 'lore_stille_hand', waffe: 'lohe' },
    ],
    faehigkeiten: ['kristallwolke_zuenden'],
    alt5e: 'Cultist Fanatic (HG 2)', beschreibung: 'Seher und Prediger des Kults: lesen im Drehbuch, kämpfen ungern.',
  },
  // ── Kampagne Arc 2 (E-131, eigen) ─────────────────────────────────────────
  {
    id: 'riss_echo', name: 'Riss-Echo', familie: 'einzigartig', rolle: 'standard',
    basis: st(18, 0, 7, 6, 6, 2, 5, 1, 0), wachstum: st(60, 0, 50, 40, 40, 10, 40, 10, 0),
    linie: [{ abStufe: 1, klasse: 'lore_traumfresser', waffe: 'sog' }],
    faehigkeiten: ['koerperlos'],
    alt5e: 'Wraith / Specter (umgefärbt)', beschreibung: 'Das Echo eines Kriegers, der vor Jahrhunderten im Riss fiel. Schwebt, zieht Kraft, kennt nur seine letzte Schlacht.',
  },
  {
    id: 'fundamentwaechter', name: 'Fundament-Wächter', familie: 'einzigartig', rolle: 'elite',
    basis: st(30, 9, 0, 2, 4, 10, 3, 0, 0), wachstum: st(110, 60, 0, 10, 30, 65, 20, 0, 0),
    linie: [
      { abStufe: 20, klasse: 'bastion', waffe: 'stahllanze' },
      { abStufe: 35, klasse: 'unbeugsamer', waffe: 'silberlanze' },
    ],
    tags: ['gepanzert'],
    alt5e: 'Stone Golem / Helmed Horror', beschreibung: 'Uraltes Konstrukt der Erbauer von Vireth-Korth. Greift nur an, wer den Boden der versiegelten Stadt betritt.',
  },


  // ── Geschriebene (One-Shot; „Das Drehbuch kennt dich“) ────────────────────
  {
    id: 'geschriebener_soldat', name: 'Geschriebener Soldat', familie: 'geschriebene', rolle: 'standard',
    basis: st(22, 7, 0, 5, 8, 5, 2, 0, 0), wachstum: st(75, 45, 0, 35, 55, 35, 15, 0, 0),
    linie: [{ abStufe: 1, klasse: 'lore_geschrieben', waffe: 'drehbuchklinge' }],
    faehigkeiten: ['drehbuch_kennt_dich', 'gleichtakt', 'kristallzerfall'],
    alt5e: 'Geschriebener Soldat (CR 3)', beschreibung: 'Marionette mit einer Rolle.',
  },
  {
    id: 'vollstrecker', name: 'Vollstrecker', familie: 'geschriebene', rolle: 'elite',
    basis: st(26, 9, 0, 6, 9, 6, 3, 0, 0), wachstum: st(90, 55, 0, 35, 55, 40, 20, 0, 0),
    linie: [
      { abStufe: 1, klasse: 'lore_geschrieben', waffe: 'vollstreckerklinge' },
    ],
    faehigkeiten: ['drehbuch_kennt_dich', 'urteil', 'vorbestimmter_schlag', 'kristallzerfall'],
    alt5e: 'Vollstrecker (CR 7)', beschreibung: 'Vollstreckt, was geschrieben steht.',
  },
  {
    id: 'gewissheitswaechter', name: 'Gewissheitswächter', familie: 'geschriebene', rolle: 'elite',
    basis: st(34, 9, 0, 3, 8, 10, 5, 0, 0), wachstum: st(120, 55, 0, 15, 45, 60, 25, 0, 0),
    linie: [
      { abStufe: 1, klasse: 'lore_geschrieben_gepanzert', waffe: 'kristallhieb' },
    ],
    tags: ['gepanzert'],
    faehigkeiten: ['drehbuch_kennt_dich', 'gewissheit', 'unverrueckbar', 'wegstossen', 'strahl_der_gewissheit'],
    alt5e: 'Gewissheitswächter (CR 8)', beschreibung: 'Bewacht die eine wahre Geschichte.',
  },

  // ── Traumfresser (alt: Shadow) ─────────────────────────────────────────────
  {
    id: 'traumfresser', name: 'Traumfresser', familie: 'traumfresser', rolle: 'standard',
    basis: st(16, 0, 6, 7, 6, 1, 6, 2, 0), wachstum: st(55, 0, 45, 40, 40, 5, 45, 20, 0),
    linie: [{ abStufe: 1, klasse: 'lore_traumfresser', waffe: 'sog' }],
    faehigkeiten: ['erstarrung_bei_treffer', 'koerperlos'],
    alt5e: 'Shadow (umgefärbt)', beschreibung: 'Ein Schatten, der Träume frisst.',
  },

  // ── One-Shot „Die letzte Seite“ (Phase 3) ─────────────────────────────────
  {
    id: 'geschriebener_brecher', name: 'Geschriebener Brecher', familie: 'geschriebene', rolle: 'standard',
    basis: st(24, 8, 0, 4, 7, 5, 2, 0, 0), wachstum: st(80, 65, 0, 25, 50, 35, 15, 0, 0),
    linie: [
      { abStufe: 1, klasse: 'lore_geschrieben', waffe: 'hammer' },
      { abStufe: 30, klasse: 'lore_geschrieben', waffe: 'kristallhammer' },
    ],
    faehigkeiten: ['drehbuch_kennt_dich', 'gleichtakt', 'kristallzerfall'],
    beschreibung: 'Ein Schmied, umgeschrieben zum Brecher. Sein Hammer ist effektiv gegen Gepanzerte – das Gegenstück zu Bram.',
  },
  {
    id: 'herold_der_stille', name: 'Der Herold der Stille', familie: 'einzigartig', rolle: 'boss', aktionenProPhase: 2,
    basis: st(25, 2, 8, 6, 6, 4, 6, 6, 10), wachstum: st(155, 10, 65, 35, 45, 30, 40, 45, 70),
    linie: [{ abStufe: 1, klasse: 'lore_herold', waffe: 'beruehrung_der_stille' }],
    tags: ['stille'],
    faehigkeiten: ['gewicht_der_gewissheit', 'stille_beruehrt_erstarrte', 'wort_der_ruhe', 'predigt_der_erloesung', 'troestende_hand', 'ich_vergebe_dir', 'wir_sehen_uns_am_anfang', 'die_maske'],
    alt5e: 'Der Herold der Stille (CR 9)',
    beschreibung: 'Weiße Robe, Maske aus weißem Kristall, ein goldener Kreis auf der Stirn. Er will niemanden töten, er will aufhalten. Zielt auf Erstarrung, nicht auf Schaden.',
  },
  // ── Kampagne, Arc 3 (eigen; Stufen nach 08 §3, Werte im Spiel eichen) ──────
  {
    id: 'aldeon', name: 'Aldeon, Stimme der Herkunft', familie: 'einzigartig', rolle: 'boss', aktionenProPhase: 2,
    basis: st(27, 2, 9, 6, 6, 4, 7, 6, 11), wachstum: st(165, 10, 70, 40, 45, 35, 45, 45, 75),
    linie: [{ abStufe: 1, klasse: 'lore_herold', waffe: 'beruehrung_der_stille' }],
    tags: ['stille'],
    faehigkeiten: ['aldeon_drei_phasen', 'gewicht_der_gewissheit', 'stille_beruehrt_erstarrte', 'wort_der_ruhe', 'predigt_der_erloesung', 'troestende_hand', 'ich_vergebe_dir', 'drehbuch_kennt_dich', 'ende_des_absatzes', 'die_geschriebenen_kommen', 'die_seite_fuellt_sich', 'fenster_der_erloesung'],
    alt5e: 'Aldeon, Stimme der Herkunft (HG 17)',
    beschreibung: 'Der Herold aus dem One-Shot, dreißig Jahre früher und ohne Maske: ein alter Heiler, der traurig kämpft und die Erben beim Namen nennt. Zielt auf Erstarrung, nicht auf Schaden.',
  },
  {
    id: 'vaelgoreth', name: "Fürst Vael'goreth", familie: 'traumfresser', rolle: 'elite',
    basis: st(22, 1, 8, 7, 7, 3, 7, 4, 5), wachstum: st(80, 5, 60, 45, 45, 20, 50, 30, 30),
    linie: [{ abStufe: 1, klasse: 'lore_traumfresser', waffe: 'sog' }],
    faehigkeiten: ['erstarrung_bei_treffer_schwer', 'zehren', 'benannt_werden'],
    alt5e: 'Night Hag, umgefärbt',
    beschreibung: 'Sennayas Bruder, der Fürst der Traumfresser. Lacht zu laut, frisst die letzten Träume.',
  },
  {
    id: 'richter_torvek', name: 'Richter Torvek', familie: 'mensch', rolle: 'elite', basis: MAG_BASIS, wachstum: { ...MAG_WACHSTUM, def: 25, res: 45 },
    linie: [
      { abStufe: 1, klasse: 'novize', waffe: 'glut' },
      { abStufe: 5, klasse: 'willenslehrling', waffe: 'glut' },
      { abStufe: 20, klasse: 'flammenrufer', waffe: 'flamme' },
      { abStufe: 35, klasse: 'willensschmied', waffe: 'lohe' },
    ],
    faehigkeiten: ['feld_der_stille', 'befehlstraeger', 'die_routine_ist_beendet'],
    alt5e: 'War Priest / Priest, umgefärbt',
    beschreibung: 'Richter der Willensbrecher. Flieht nie vor einem Urteil, und ein Kampf ist keins.',
  },
  {
    id: 'omnis', name: 'Omnis', familie: 'einzigartig', rolle: 'boss', aktionenProPhase: 2,
    basis: st(99, 0, 40, 12, 30, 30, 30, 30, 60), wachstum: st(0, 0, 0, 0, 0, 0, 0, 0, 0),
    linie: [{ abStufe: 1, klasse: 'lore_omnis', waffe: 'feder_des_erzaehlers' }],
    tags: ['omnis'],
    // Ein Kreis je Erbe und zwei dazu; bei 3 Erben bricht die SL zu Beginn einen (E-124)
    barriere: { kreise: 6, punkte: 30, versiegelt: true },
    ueberall: true,
    faehigkeiten: ['kreise_aus_gold', 'ueberall_zugleich', 'satz_der_gewissheit', 'ende_des_absatzes', 'die_geschriebenen_kommen', 'drehbuch_kennt_dich'],
    alt5e: 'Omnis, die Hand des Erzählers (keine Einheit)',
    beschreibung: 'Wo ein Gesicht sein sollte, ist eine leere Seite. Um ihn drehen sich Kreise aus Gold, und in jedem Kreis steht ein Satz, und jeder Satz ist wahr. Kann nicht besiegt werden; seine Kreise schon.',
  },
]
