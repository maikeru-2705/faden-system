/**
 * Kampfkünste – docs/specs/03-waffen-gegenstaende-faehigkeiten.md §5.
 * Je Waffenart eine Kunst pro Rang D / C / B / A; gelernt beim Erreichen des Rangs.
 * Eine Kampfkunst ersetzt den normalen Angriff: kein Nachsetzen des Angreifers, kostet Haltbarkeit.
 */
import type { z } from 'zod'
import type { KampfkunstSchema } from '../schemas.ts'

type In = z.input<typeof KampfkunstSchema>

export const kampfkuenste: In[] = [
  // ── Schwert ─────────────────────────────────────────────────────────────────
  { id: 'schnellschnitt', name: 'Schnellschnitt', art: 'schwert', rang: 'D', hb: 2, mt: 1, hit: 20, beschreibung: 'Ein sauberer, schneller Schnitt. Trifft fast immer.' },
  { id: 'panzerspalter', name: 'Panzerspalter', art: 'schwert', rang: 'C', hb: 3, mt: 3, effektivGegen: ['gepanzert'], beschreibung: 'Findet die Fuge in der Rüstung. Effektiv gegen Gepanzerte.' },
  { id: 'doppelhieb', name: 'Doppelhieb', art: 'schwert', rang: 'B', hb: 4, mt: -2, mutig: true, beschreibung: 'Zwei Hiebe hintereinander.' },
  { id: 'klingenwirbel', name: 'Klingenwirbel', art: 'schwert', rang: 'A', hb: 5, mt: 6, krit: 20, beschreibung: 'Die Klinge wird zum Wirbel.' },

  // ── Lanze ───────────────────────────────────────────────────────────────────
  { id: 'stoss', name: 'Stoß', art: 'lanze', rang: 'D', hb: 2, mt: 3, hit: 10, beschreibung: 'Ein kräftiger, gerader Stoß.' },
  { id: 'schildbrecher', name: 'Schildbrecher', art: 'lanze', rang: 'C', hb: 3, mt: 2, keinGegenangriff: true, beschreibung: 'Schlägt die Deckung beiseite. Das Ziel kann nicht kontern.' },
  { id: 'weitstoss', name: 'Weitstoß', art: 'lanze', rang: 'B', hb: 3, mt: 2, rwPlus: 1, beschreibung: 'Reichweite +1.' },
  { id: 'durchbohren', name: 'Durchbohren', art: 'lanze', rang: 'A', hb: 5, mt: 5, verteidigungHalbieren: true, beschreibung: 'Durch Schild und Rüstung. Halbiert Schutz bzw. Abwehr des Ziels.' },

  // ── Axt ─────────────────────────────────────────────────────────────────────
  { id: 'wuchtschlag', name: 'Wuchtschlag', art: 'axt', rang: 'D', hb: 2, mt: 4, hit: -10, beschreibung: 'Mit ganzem Gewicht.' },
  { id: 'rammbock', name: 'Rammbock', art: 'axt', rang: 'C', hb: 3, mt: 3, zurueckstossen: 1, beschreibung: 'Stößt das Ziel 1 Feld zurück (Plattform).' },
  { id: 'spalten', name: 'Spalten', art: 'axt', rang: 'B', hb: 4, mt: 6, hit: -10, krit: 10, beschreibung: 'Ein Hieb, der Holz und Knochen spaltet.' },
  { id: 'weltenbrecher', name: 'Weltenbrecher', art: 'axt', rang: 'A', hb: 5, mt: 10, hit: -20, beschreibung: 'Alles auf einen Schlag.' },

  // ── Bogen ───────────────────────────────────────────────────────────────────
  { id: 'gezielter_schuss', name: 'Gezielter Schuss', art: 'bogen', rang: 'D', hb: 2, hit: 30, beschreibung: 'Ruhig zielen. Treffer +30.' },
  { id: 'weitschuss', name: 'Weitschuss', art: 'bogen', rang: 'C', hb: 3, mt: 1, rwPlus: 1, beschreibung: 'Reichweite +1.' },
  { id: 'doppelpfeil', name: 'Doppelpfeil', art: 'bogen', rang: 'B', hb: 4, mt: -2, mutig: true, beschreibung: 'Zwei Pfeile hintereinander.' },
  { id: 'sternfall', name: 'Sternfall', art: 'bogen', rang: 'A', hb: 5, mt: 7, rwPlus: 1, beschreibung: 'Ein Pfeil, der wie ein Stern fällt. Reichweite +1.' },

  // ── Faust ───────────────────────────────────────────────────────────────────
  { id: 'schlagfolge', name: 'Schlagfolge', art: 'faust', rang: 'D', hb: 2, mt: -1, mutig: true, beschreibung: 'Zwei schnelle Schläge.' },
  { id: 'stossfaust', name: 'Stoßfaust', art: 'faust', rang: 'C', hb: 3, mt: 3, zurueckstossen: 1, beschreibung: 'Stößt das Ziel 1 Feld zurück (Plattform).' },
  { id: 'kraftfaust', name: 'Kraftfaust', art: 'faust', rang: 'B', hb: 4, mt: 6, krit: 10, beschreibung: 'Alle Kraft in einen Schlag.' },
  { id: 'hundertfaust', name: 'Hundertfaust', art: 'faust', rang: 'A', hb: 5, mt: 2, krit: 15, mutig: true, beschreibung: 'Zwei Schläge, die sich wie hundert anfühlen.' },

  // ── Wunschmagie ─────────────────────────────────────────────────────────────
  { id: 'leuchtfunke', name: 'Leuchtfunke', art: 'wunschmagie', rang: 'D', hb: 2, mt: 1, hit: 20, beschreibung: 'Ein Funke, der sein Ziel findet.' },
  { id: 'lichtnetz', name: 'Lichtnetz', art: 'wunschmagie', rang: 'C', hb: 3, rwPlus: 1, beschreibung: 'Reichweite +1.' },
  { id: 'hoffnungsstrahl', name: 'Hoffnungsstrahl', art: 'wunschmagie', rang: 'B', hb: 4, mt: 3, heilenSchaden: true, beschreibung: 'Heilt den Anwender um den verursachten Schaden.' },
  { id: 'morgenroete', name: 'Morgenröte', art: 'wunschmagie', rang: 'A', hb: 5, mt: 8, effektivGegen: ['stille'], beschreibung: 'Das erste Licht des Tages. Auch effektiv gegen Wesen der Stille.' },

  // ── Willensmagie ────────────────────────────────────────────────────────────
  { id: 'flammenstoss', name: 'Flammenstoß', art: 'willensmagie', rang: 'D', hb: 2, mt: 3, beschreibung: 'Ein Stoß aus Flamme.' },
  { id: 'bannfeuer', name: 'Bannfeuer', art: 'willensmagie', rang: 'C', hb: 3, mt: 2, keinGegenangriff: true, beschreibung: 'Ein Feuerkreis bannt das Ziel. Es kann nicht kontern.' },
  { id: 'feuersaeule', name: 'Feuersäule', art: 'willensmagie', rang: 'B', hb: 4, mt: 6, hit: -10, beschreibung: 'Eine Säule aus Flammen.' },
  { id: 'ewige_glut', name: 'Ewige Glut', art: 'willensmagie', rang: 'A', hb: 5, mt: 9, krit: 10, beschreibung: 'Die Glut der Ewigen Flamme.' },
]
