/**
 * Kampfkarten als Textraster (E-24, E-31: 1 Feld = 3 m) – docs/specs/07-karten-tile-editor.md.
 * Vorlage: Vault `Handouts/Kampfkarten.md` (Bauanleitungen) und `Art/Karten/Kampfkarten/*.svg`.
 * Koordinaten [x, y]: x = Spalte von links, y = Zeile von oben, beide ab 0.
 *
 * Legende (STANDARD_LEGENDE): . Ebene · , Beet · : Trümmer · S Deckung (Säule, Schläfer, Kristalltote, Kisten)
 * F Festung/Tor · T Treppe · - Hängesteg · ~ Abgrund/Leere · # Mauer/Fels · r Riss-Rand/Klippe · n Die Naht
 */
import type { z } from 'zod'
import { STANDARD_LEGENDE, type KarteSchema } from '../schemas.ts'

type In = z.input<typeof KarteSchema>

export const karten: In[] = [
  {
    id: 'traeumergaerten',
    name: 'Die Träumergärten am Fuß des Herzlichts',
    vorlage: 'Art/Karten/Kampfkarten/Träumergärten am Fuß des Herzlichts.svg',
    legende: STANDARD_LEGENDE,
    zeilen: [
      '~~~~~~~~~FFF~~~~~~~~~',
      '~~~~~~~~~~T~~~~~~~~~~',
      '~~~~~~~~~~T~~~~~~~~~~',
      '~~~~~~~~~~T~~~~~~~~~~',
      '~~~~~~~~~...~~~~~~~~~',
      '~~~~~~~.,,.,,.~~~~~~~',
      '~~~~~~.,,...,,.~~~~~~',
      '~~~~~~,,.SSS.,,~~~~~~',
      '~~~~~.,.S...S.,.~~~~~',
      '.....................',
      '~~~~~.,.S...S.,.~~~~~',
      '~~~~~~,,.S.S.,,~~~~~~',
      '~~~~~~.,,.S.,,.~~~~~~',
      '~~~~~~~.,,.,,.~~~~~~~',
      '~~~~~~~~~...~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~',
    ],
    objekte: [
      { name: 'Turmtor', feld: [10, 0], art: 'tuer', hinweis: 'Weg zur Spitze des Herzlichts (Szene 3).' },
      { name: 'Luke (Kanalweg)', feld: [10, 14], art: 'luke', hinweis: 'Weg 3 aus den Schächten.' },
      { name: 'Traumkreis', feld: [10, 9], art: 'markierung' },
    ],
    zonen: [
      { id: 'brueckenkopf_west', name: 'Lichtbrücke West (Weg 1: Glasbrücken)', art: 'start', felder: [[0, 9], [1, 9], [2, 9], [3, 9]] },
      { id: 'brueckenkopf_ost', name: 'Lichtbrücke Ost (Weg 2: Wandelviertel)', art: 'start', felder: [[17, 9], [18, 9], [19, 9], [20, 9]] },
      { id: 'luke_sued', name: 'Luke im Süden (Weg 3: Schächte)', art: 'start', felder: [[9, 14], [10, 14], [11, 14], [10, 13]] },
      { id: 'turmtor', name: 'Turmtor', art: 'ziel', felder: [[9, 0], [10, 0], [11, 0]] },
    ],
    beschreibung:
      'Runde Platzinsel im Himmel (Ø 30 m). Zwei gläserne Lichtbrücken (Engstellen, 1 Feld breit), die gläserne Treppe nach Norden zum Turmtor, graue Beete (schwieriges Gelände) im äußeren Ring, erstarrte Schläfer (Deckung) im inneren Ring.',
  },
  {
    id: 'mittelbogen_oneshot',
    name: 'Der Mittelbogen von Saumbrück (One-Shot)',
    vorlage: 'Art/Karten/Kampfkarten/Mittelbogen von Saumbrück.svg',
    legende: STANDARD_LEGENDE,
    zeilen: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~#####~~~~~~~~~~~',
      '~~~~~~~~~~~#...#~~~~~~~~~~~',
      '~~~~~~~~~~~#...#~~~~~~~~~~~',
      '~~~~~~~~~~~#.#.#~~~~~~~~~~~',
      '...........S...............',
      '......~...S.~~........~....',
      '............~~..S..~.......',
      '...........T...S...........',
      '~~~~~~~~~~~~..~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    objekte: [
      { name: 'Messinglinie', feld: [13, 5], art: 'linie', hinweis: 'Quer über die Brücke in Spalte 13 (Halle, Bogen, Erker).' },
      { name: 'Verbogene Bronzeschale', feld: [12, 8], art: 'gegenstand', hinweis: 'Hängt am Rand des Einsturzlochs.' },
      { name: 'Treppe zur Unterbrücke', feld: [11, 8], art: 'treppe', hinweis: 'Weiter auf Karte „Kammer in der Unterbrücke“.' },
      { name: 'Halle des Saums', feld: [13, 2], art: 'markierung' },
      { name: 'Ilkas Erker', feld: [12, 9], art: 'markierung' },
    ],
    zonen: [
      { id: 'lichtufer', name: 'Lichtufer-Ruinen (Erben)', art: 'start', felder: [[24, 5], [25, 5], [26, 5], [24, 6], [25, 6], [26, 6], [24, 7], [25, 7], [24, 8], [25, 8], [26, 8]] },
      { id: 'prozession', name: 'Die Prozession', art: 'notiz', felder: [[0, 5], [5, 5], [10, 5], [15, 5], [20, 5], [26, 5]], hinweis: 'Zieht entlang der Nordseite nach Westen; auf ihren Feldern doppelte Bewegungskosten. Die Singenden kämpfen nicht.' },
      { id: 'loecher', name: 'Löcher zum Riss', art: 'riss', felder: [[12, 6], [13, 6], [12, 7], [13, 7], [6, 6], [19, 7], [22, 6]], hinweis: 'Wer hineingestoßen wird: Spd-Probe (Schwer), sonst zeitverloren (04 §10).' },
    ],
    beschreibung:
      'Die Brücke 78 × 12 m über dem Riss. In der Mitte das Einsturzloch vom Massaker (2 × 2), daneben schmale Stege an den Geländern, drei Kriegslöcher, Kristalltote an der Messinglinie als Deckung. Im Norden die Halle des Saums, im Süden Ilkas Erker.',
  },
  {
    id: 'kammer_unterbruecke',
    name: 'Die Kammer in der Unterbrücke (One-Shot, Weg 2)',
    vorlage: 'Art/Karten/Kampfkarten/Kammer in der Unterbrücke.svg',
    legende: STANDARD_LEGENDE,
    zeilen: [
      '##T########~~~~~~',
      '##T########~~..~~',
      '##.########~~..~~',
      '##.########~~-~~~',
      '#.S....#..#..-~~~',
      '#....S.......~~~~',
      '#......####-~~~~~',
      '#rrrrrr####-~~~~~',
      '#~~~~~~####-~~~~~',
      '###########..~~~~',
      '###########..~~~~',
      '###########~~~~~~',
      '###########~~~~~~',
    ],
    objekte: [
      { name: 'Schacht nach oben', feld: [2, 0], art: 'treppe', hinweis: 'Zur Pfeilerhalle West der Unterbrücke.' },
      { name: 'Pult mit Hauptbuch', feld: [9, 4], art: 'gegenstand', hinweis: 'Selms Kammer.' },
      { name: 'Abstieg zu Kael', feld: [12, 10], art: 'markierung', hinweis: 'Seile und Ketten hinab zum Riss (Szene 7).' },
    ],
    zonen: [
      { id: 'plattform_b', name: 'Plattform B (Kettenleiter von oben)', art: 'start', felder: [[13, 1], [14, 1], [13, 2], [14, 2]] },
      { id: 'plattform_a', name: 'Plattform A', art: 'notiz', felder: [[11, 4], [12, 4], [11, 5], [12, 5]] },
      { id: 'plattform_c', name: 'Plattform C – Abstieg zu Kael', art: 'ziel', felder: [[11, 9], [12, 9], [11, 10], [12, 10]] },
      { id: 'sims', name: 'Sims über der Bruchkante', art: 'riss', felder: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]], hinweis: 'Wer verschoben wird: Spd-Probe, sonst Sturz (zeitverloren).' },
    ],
    beschreibung:
      'Weg „Unter der Brücke an den Hängestegen“: Lagerkammer mit Kisten (Deckung) und Sims, Selms Kammer, drei Hängeplattformen über dem Abgrund, verbunden durch schmale Hängestege (Beritten nicht passierbar). Von Plattform C geht es hinab zu Kael.',
  },
  {
    id: 'momentinseln',
    name: 'Die Momentinseln im Herzen des Risses',
    vorlage: 'Art/Karten/Kampfkarten/Momentinseln im Herzen des Risses.svg',
    legende: { ...STANDARD_LEGENDE, n: 'abgrund' },
    zeilen: [
      '~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~..~~~~~~~~~',
      '~~~~~~~~~..~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~',
      '~~~~#.~~~~~~~~..~~~~',
      '~~~~..~~~~~~~~S.~~~~',
      '~~~~~~~~~nn~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~..~~~~.S~~~~~~',
      '~~~~~~.S~~~~..~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~',
    ],
    objekte: [
      { name: 'Die Naht', feld: [9, 7], art: 'markierung', hinweis: 'Nur von Insel 5 führt ein Weg hinein, erst nach der Wende.' },
    ],
    zonen: [
      { id: 'insel_1', name: 'Insel 1 – Die Wiege', art: 'notiz', felder: [[4, 5], [5, 5], [4, 6], [5, 6]], hinweis: 'Wandstück (volle Deckung).' },
      { id: 'insel_2', name: 'Insel 2 – Die Schlacht des Bruchs (Ankunft)', art: 'start', felder: [[6, 11], [7, 11], [6, 12], [7, 12]] },
      { id: 'insel_3', name: 'Insel 3 – Ein fremder Markttag', art: 'notiz', felder: [[12, 11], [13, 11], [12, 12], [13, 12]] },
      { id: 'insel_4', name: 'Insel 4 – Das Massaker am Tag der Brücke', art: 'notiz', felder: [[14, 5], [15, 5], [14, 6], [15, 6]], hinweis: 'Hier stehen die verschwommenen Gestalten.' },
      { id: 'insel_5', name: 'Insel 5 – Ein leerer, weißer Moment', art: 'ziel', felder: [[9, 1], [10, 1], [9, 2], [10, 2]] },
      { id: 'naht', name: 'Die Naht', art: 'riss', felder: [[9, 7], [10, 7]] },
    ],
    beschreibung:
      'Fünf Inseln (je 2 × 2) im Ring um die Naht, Reihenfolge 1–2–3–4–5–1. Zwischen Nachbarinseln liegt Leere; man springt (Sonderregel der Begegnung), statt zu gehen. Die genauen Abstände auf dem Raster sind egal, es zählt „Nachbarinsel“.',
  },
]
