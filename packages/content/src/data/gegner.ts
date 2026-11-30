/**
 * Gegnervorlagen – docs/specs/02 §9, 03 §8, 08 §3.
 * Wert auf Stufe L = Basis + ⌊(L − 1) × Wachstum / 100⌋ + Klassenmodifikator der Klasse aus `linie`.
 * Menschliche Gegner wachsen etwas schwächer als Spielerfiguren (FE: viele, einzeln schwächere Gegner).
 */
import type { z } from 'zod'
import type { GegnerSchema } from '../schemas.ts'

type In = z.input<typeof GegnerSchema>
type S = In['basis']

const st = (hp: number, str: number, mag: number, spd: number, dex: number, def: number, res: number, lck: number, cha: number): S => ({
  hp, str, mag, spd, dex, def, res, lck, cha,
})

// Grundprofile für menschliche Gegner (Summe Wachstum ≈ 205 %)
const PHYS_BASIS = st(20, 6, 1, 5, 5, 4, 1, 2, 2)
const PHYS_WACHSTUM = st(55, 35, 5, 25, 30, 25, 10, 15, 5)
const MAG_BASIS = st(17, 1, 6, 5, 5, 2, 4, 3, 3)
const MAG_WACHSTUM = st(45, 5, 35, 25, 25, 10, 30, 20, 10)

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
    id: 'soeldner', name: 'Söldner', familie: 'mensch', rolle: 'standard', basis: PHYS_BASIS, wachstum: { ...PHYS_WACHSTUM, spd: 35, def: 20 },
    linie: [
      { abStufe: 1, klasse: 'rekrut', waffe: 'eisenschwert' },
      { abStufe: 5, klasse: 'klingenlaeufer', waffe: 'eisenschwert' },
      { abStufe: 20, klasse: 'klingentaenzer', waffe: 'stahlschwert' },
      { abStufe: 35, klasse: 'schwertmeister', waffe: 'silberschwert' },
    ],
    alt5e: 'Bandit / Thug / Warrior Veteran', beschreibung: 'Schneller Schwertkämpfer.',
  },
  {
    id: 'kaempfer', name: 'Kämpfer', familie: 'mensch', rolle: 'standard', basis: { ...PHYS_BASIS, hp: 23, str: 7 }, wachstum: { ...PHYS_WACHSTUM, hp: 70, str: 40, spd: 20, def: 20 },
    linie: [
      { abStufe: 1, klasse: 'rekrut', waffe: 'eisenaxt' },
      { abStufe: 5, klasse: 'axtkaempfer', waffe: 'eisenaxt' },
      { abStufe: 20, klasse: 'sturmbrecher', waffe: 'stahlaxt' },
      { abStufe: 35, klasse: 'kriegsherr', waffe: 'silberaxt' },
    ],
    alt5e: 'Thug / Berserker', beschreibung: 'Viel HP, harte Axt.',
  },
  {
    id: 'bogenschuetze', name: 'Bogenschütze', familie: 'mensch', rolle: 'standard', basis: PHYS_BASIS, wachstum: { ...PHYS_WACHSTUM, dex: 40, def: 15 },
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
    id: 'flieger', name: 'Flieger', familie: 'mensch', rolle: 'standard', basis: PHYS_BASIS, wachstum: { ...PHYS_WACHSTUM, spd: 35, def: 15, res: 25 },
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
    id: 'willensmagier', name: 'Willensmagier', familie: 'mensch', rolle: 'standard', basis: MAG_BASIS, wachstum: { ...MAG_WACHSTUM, def: 15, res: 25 },
    linie: [
      { abStufe: 1, klasse: 'novize', waffe: 'glut' },
      { abStufe: 5, klasse: 'willenslehrling', waffe: 'glut' },
      { abStufe: 20, klasse: 'flammenrufer', waffe: 'flamme' },
      { abStufe: 35, klasse: 'willensschmied', waffe: 'lohe' },
    ],
    alt5e: 'Priest / Mage (Orden)', beschreibung: 'Magier aus Durnmark.',
  },
  {
    id: 'feldheiler', name: 'Feldheiler', familie: 'mensch', rolle: 'fussvolk', basis: MAG_BASIS, wachstum: { ...MAG_WACHSTUM, mag: 30, res: 35 },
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
    basis: st(22, 5, 0, 2, 4, 2, 0, 0, 0), wachstum: st(70, 30, 0, 10, 20, 15, 5, 0, 0),
    linie: [{ abStufe: 1, klasse: 'lore_wunschlos', waffe: 'leere_haende' }],
    faehigkeiten: ['Erstarrung bei Treffer (Weisheit-Probe, Normal)', '„Der Name dringt durch“ wirkt'],
    alt5e: 'Treibender (HG ½)', beschreibung: 'Langsam, zäh, viele. Jeder ein Mensch, den man zurückholen könnte.',
  },
  {
    id: 'zehrer', name: 'Zehrer', familie: 'wunschlose', rolle: 'standard',
    basis: st(24, 7, 0, 4, 5, 3, 1, 0, 0), wachstum: st(70, 35, 0, 15, 25, 20, 10, 0, 0),
    linie: [{ abStufe: 1, klasse: 'lore_wunschlos', waffe: 'leere_haende' }],
    faehigkeiten: ['Erstarrung bei Treffer (Weisheit-Probe, Normal)', 'Zehren: heilt sich um den verursachten Schaden'],
    alt5e: 'Zehrer (HG 3)', beschreibung: 'Zehrt an fremden Wünschen.',
  },
  {
    id: 'hohlgaenger', name: 'Hohlgänger', familie: 'wunschlose', rolle: 'elite',
    basis: st(28, 8, 4, 5, 6, 4, 3, 0, 0), wachstum: st(75, 35, 20, 20, 25, 25, 15, 0, 0),
    linie: [{ abStufe: 1, klasse: 'lore_wunschlos', waffe: 'sog' }],
    faehigkeiten: ['Erstarrung bei Treffer (Weisheit-Probe, Schwer)', 'Hohl: −2 Mov für benachbarte Gegner'],
    alt5e: 'Hohlgänger (HG 6)', beschreibung: 'Leere, die geht.',
  },
  {
    id: 'wunschbrunnen', name: 'Wunschbrunnen', familie: 'wunschlose', rolle: 'boss',
    basis: st(40, 4, 8, 2, 6, 5, 6, 0, 0), wachstum: st(100, 20, 35, 10, 25, 25, 25, 0, 0),
    linie: [{ abStufe: 1, klasse: 'lore_wunschlos', waffe: 'sog' }],
    faehigkeiten: ['Sog-Aura: Erstarrungsprobe für alle im Umkreis von 2 Feldern zu Beginn der Gegnerphase', 'Ruft 1–2 Treibende pro Runde'],
    alt5e: 'Wunschbrunnen (HG 9)', beschreibung: 'Ein Brunnen aus geraubten Wünschen.',
  },

  // ── Willenlose (alt: Rekrut → Vollzieher → Eiserner → Gefäß) ──────────────
  {
    id: 'willenloser_rekrut', name: 'Willenloser Rekrut', familie: 'willenlose', rolle: 'fussvolk',
    basis: st(20, 6, 0, 4, 5, 4, 0, 0, 0), wachstum: st(55, 35, 0, 20, 30, 25, 5, 0, 0),
    linie: [{ abStufe: 1, klasse: 'lore_willenlos', waffe: 'eisenlanze' }],
    faehigkeiten: ['Gehorsam: handelt nur auf Befehl; ohne Befehlshaber: Drittpartei', 'Kann befehligt werden (Cha-/Wille-Probe)'],
    alt5e: 'Willenloser Rekrut', beschreibung: 'Marschiert, weil es ihm gesagt wurde.',
  },
  {
    id: 'vollzieher', name: 'Vollzieher', familie: 'willenlose', rolle: 'standard',
    basis: st(23, 7, 0, 5, 6, 5, 0, 0, 0), wachstum: st(60, 40, 0, 20, 30, 30, 5, 0, 0),
    linie: [
      { abStufe: 1, klasse: 'lore_willenlos', waffe: 'eisenaxt' },
      { abStufe: 20, klasse: 'lore_willenlos', waffe: 'stahlaxt' },
      { abStufe: 35, klasse: 'lore_willenlos', waffe: 'silberaxt' },
    ],
    faehigkeiten: ['Gehorsam', 'Kann befehligt werden'],
    alt5e: 'Vollzieher', beschreibung: 'Führt aus, ohne zu zögern.',
  },
  {
    id: 'eiserner', name: 'Eiserner', familie: 'willenlose', rolle: 'elite',
    basis: st(26, 8, 0, 2, 5, 9, 0, 0, 0), wachstum: st(75, 40, 0, 10, 25, 45, 5, 0, 0),
    linie: [
      { abStufe: 1, klasse: 'lore_willenlos_gepanzert', waffe: 'eisenlanze' },
      { abStufe: 20, klasse: 'lore_willenlos_gepanzert', waffe: 'stahllanze' },
      { abStufe: 35, klasse: 'lore_willenlos_gepanzert', waffe: 'silberlanze' },
    ],
    tags: ['gepanzert'],
    faehigkeiten: ['Gehorsam', 'Kann befehligt werden (Schwer)'],
    alt5e: 'Eiserner', beschreibung: 'Gepanzerter Gehorsam. Hammer und Panzerbrecher helfen.',
  },
  {
    id: 'gefaess', name: 'Gefäß', familie: 'willenlose', rolle: 'boss',
    basis: st(38, 9, 0, 4, 6, 8, 2, 0, 0), wachstum: st(100, 45, 0, 15, 30, 40, 10, 0, 0),
    linie: [
      { abStufe: 1, klasse: 'lore_willenlos', waffe: 'eisenaxt' },
      { abStufe: 20, klasse: 'lore_willenlos', waffe: 'stahlaxt' },
      { abStufe: 35, klasse: 'lore_willenlos', waffe: 'silberaxt' },
    ],
    faehigkeiten: ['Befehlsträger: alle Willenlosen im Umkreis 3 bekommen +10 Treffer', 'Fällt das Gefäß, werden nahe Willenlose zur Drittpartei'],
    alt5e: 'Gefäß', beschreibung: 'Ein Mensch, durch den ein fremder Wille spricht.',
  },

  // ── Stille Hände (Kult) ────────────────────────────────────────────────────
  {
    id: 'stille_hand', name: 'Stille Hand', familie: 'stille_haende', rolle: 'standard',
    basis: st(17, 5, 2, 7, 7, 2, 2, 3, 0), wachstum: st(45, 30, 10, 35, 35, 15, 15, 20, 0),
    linie: [{ abStufe: 1, klasse: 'lore_stille_hand', waffe: 'stiller_dolch' }],
    faehigkeiten: ['Kristallwolke zünden (Aktion, 1× pro Kampf)'],
    alt5e: 'Stille Hand (HG ½, Session 1)', beschreibung: 'Unauffällig, schnell, tödlich.',
  },
  {
    id: 'erfahrene_stille_hand', name: 'Erfahrene Stille Hand', familie: 'stille_haende', rolle: 'elite',
    basis: st(20, 6, 3, 8, 8, 3, 3, 4, 0), wachstum: st(50, 35, 15, 40, 40, 20, 20, 25, 0),
    linie: [
      { abStufe: 1, klasse: 'lore_stille_hand', waffe: 'stiller_dolch' },
      { abStufe: 20, klasse: 'lore_stille_hand', waffe: 'killerschwert' },
    ],
    faehigkeiten: ['Kristallwolke zünden', 'Verschwinden: nach dem Angriff 2 Felder Restbewegung'],
    alt5e: 'Erfahrene Stille Hand (HG 4)', beschreibung: 'Veteranin des Kults.',
  },
  {
    id: 'verhuellter_mund', name: 'Verhüllter Mund', familie: 'stille_haende', rolle: 'boss',
    basis: st(24, 2, 8, 6, 7, 3, 7, 5, 4), wachstum: st(60, 10, 40, 25, 30, 15, 35, 25, 15),
    linie: [
      { abStufe: 1, klasse: 'lore_stille_hand', waffe: 'flamme' },
      { abStufe: 35, klasse: 'lore_stille_hand', waffe: 'lohe' },
    ],
    faehigkeiten: ['Stille Predigt: Erstarrungsprobe (Schwer) für alle im Umkreis 3, 1× pro Runde', 'Kristallwolke zünden'],
    alt5e: 'Verhüllter Mund (HG 8)', beschreibung: 'Stimme des Kults; spricht, damit andere verstummen.',
  },

  // ── Geschriebene (One-Shot; „Das Drehbuch kennt dich“) ────────────────────
  {
    id: 'geschriebener_soldat', name: 'Geschriebener Soldat', familie: 'geschriebene', rolle: 'standard',
    basis: st(22, 7, 0, 5, 8, 5, 2, 0, 0), wachstum: st(55, 35, 0, 25, 40, 25, 10, 0, 0),
    linie: [{ abStufe: 1, klasse: 'lore_geschrieben', waffe: 'drehbuchklinge' }],
    faehigkeiten: ['Das Drehbuch kennt dich (+30 Treffer, +10 Krit gegen Vorhersehbare)', 'Gleichtakt'],
    alt5e: 'Geschriebener Soldat (CR 3)', beschreibung: 'Marionette mit einer Rolle.',
  },
  {
    id: 'vollstrecker', name: 'Vollstrecker', familie: 'geschriebene', rolle: 'elite',
    basis: st(26, 9, 0, 6, 9, 6, 3, 0, 0), wachstum: st(65, 40, 0, 25, 40, 30, 15, 0, 0),
    linie: [
      { abStufe: 1, klasse: 'lore_geschrieben', waffe: 'stahllanze' },
      { abStufe: 35, klasse: 'lore_geschrieben', waffe: 'silberlanze' },
    ],
    faehigkeiten: ['Das Drehbuch kennt dich', 'Urteil: kein Gegenangriff möglich, wenn das Ziel vorhersehbar ist'],
    alt5e: 'Vollstrecker (CR 7)', beschreibung: 'Vollstreckt, was geschrieben steht.',
  },
  {
    id: 'gewissheitswaechter', name: 'Gewissheitswächter', familie: 'geschriebene', rolle: 'boss',
    basis: st(34, 9, 0, 3, 8, 10, 5, 0, 0), wachstum: st(90, 40, 0, 10, 35, 45, 20, 0, 0),
    linie: [
      { abStufe: 1, klasse: 'lore_geschrieben_gepanzert', waffe: 'stahllanze' },
      { abStufe: 35, klasse: 'lore_geschrieben_gepanzert', waffe: 'silberlanze' },
    ],
    tags: ['gepanzert'],
    faehigkeiten: ['Das Drehbuch kennt dich', 'Gewissheit: Gegner im Umkreis 2 haben −2 Mov'],
    alt5e: 'Gewissheitswächter (CR 8)', beschreibung: 'Bewacht die eine wahre Geschichte.',
  },

  // ── Traumfresser (alt: Shadow) ─────────────────────────────────────────────
  {
    id: 'traumfresser', name: 'Traumfresser', familie: 'traumfresser', rolle: 'standard',
    basis: st(16, 0, 6, 7, 6, 1, 6, 2, 0), wachstum: st(40, 0, 35, 30, 30, 5, 35, 15, 0),
    linie: [{ abStufe: 1, klasse: 'lore_traumfresser', waffe: 'sog' }],
    faehigkeiten: ['Bei Treffer: Weisheit-Probe (Normal), sonst +1 Erstarrung', 'Körperlos: −50 % physischer Schaden durch nicht-magische Waffen'],
    alt5e: 'Shadow (umgefärbt)', beschreibung: 'Ein Schatten, der Träume frisst.',
  },
]
