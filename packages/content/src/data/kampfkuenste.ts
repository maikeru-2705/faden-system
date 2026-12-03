/**
 * Kampfkünste – docs/specs/03-waffen-gegenstaende-faehigkeiten.md §5.
 * Je Waffenart mindestens eine Kunst pro Rang D / C / B / A, dazu zweite Künste auf C und A und eine Rang-S-Kunst (E-113);
 * gelernt beim Erreichen des Rangs. Klassenkünste (`klasse`) nur, solange die Figur diese Klasse hat.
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
  { id: 'gegenschnitt', name: 'Gegenschnitt', art: 'schwert', rang: 'C', hb: 3, mt: 2, krit: 15, beschreibung: 'Ein Schnitt in die Lücke der Deckung.' },
  { id: 'sturmklinge', name: 'Sturmklinge', art: 'schwert', rang: 'A', hb: 4, mt: 4, hit: 10, keinGegenangriff: true, beschreibung: 'So schnell, dass das Ziel nicht kontern kann.' },
  { id: 'himmelsschnitt', name: 'Himmelsschnitt', art: 'schwert', rang: 'S', hb: 5, mt: 8, hit: 20, krit: 25, beschreibung: 'Ein Schnitt, der den Himmel teilt.' },

  // ── Lanze ───────────────────────────────────────────────────────────────────
  { id: 'stoss', name: 'Stoß', art: 'lanze', rang: 'D', hb: 2, mt: 3, hit: 10, beschreibung: 'Ein kräftiger, gerader Stoß.' },
  { id: 'schildbrecher', name: 'Schildbrecher', art: 'lanze', rang: 'C', hb: 3, mt: 2, keinGegenangriff: true, beschreibung: 'Schlägt die Deckung beiseite. Das Ziel kann nicht kontern.' },
  { id: 'weitstoss', name: 'Weitstoß', art: 'lanze', rang: 'B', hb: 3, mt: 2, rwPlus: 1, beschreibung: 'Reichweite +1.' },
  { id: 'durchbohren', name: 'Durchbohren', art: 'lanze', rang: 'A', hb: 5, mt: 5, verteidigungHalbieren: true, beschreibung: 'Durch Schild und Rüstung. Halbiert Schutz bzw. Abwehr des Ziels.' },
  { id: 'reiterbrecher', name: 'Reiterbrecher', art: 'lanze', rang: 'C', hb: 3, mt: 3, effektivGegen: ['beritten'], beschreibung: 'Holt Reiter aus dem Sattel. Effektiv gegen Berittene.' },
  { id: 'wirbellanze', name: 'Wirbellanze', art: 'lanze', rang: 'A', hb: 4, mt: 4, zurueckstossen: 1, beschreibung: 'Ein Schwung mit dem Schaft. Stößt das Ziel 1 Feld zurück.' },
  { id: 'sternenstoss', name: 'Sternenstoß', art: 'lanze', rang: 'S', hb: 5, mt: 9, hit: 20, krit: 10, rwPlus: 1, beschreibung: 'Ein Stoß bis zu den Sternen. Reichweite +1.' },

  // ── Axt ─────────────────────────────────────────────────────────────────────
  { id: 'wuchtschlag', name: 'Wuchtschlag', art: 'axt', rang: 'D', hb: 2, mt: 4, hit: -10, beschreibung: 'Mit ganzem Gewicht.' },
  { id: 'rammbock', name: 'Rammbock', art: 'axt', rang: 'C', hb: 3, mt: 3, zurueckstossen: 1, beschreibung: 'Stößt das Ziel 1 Feld zurück (Plattform).' },
  { id: 'spalten', name: 'Spalten', art: 'axt', rang: 'B', hb: 4, mt: 6, hit: -10, krit: 10, beschreibung: 'Ein Hieb, der Holz und Knochen spaltet.' },
  { id: 'weltenbrecher', name: 'Weltenbrecher', art: 'axt', rang: 'A', hb: 5, mt: 10, hit: -20, beschreibung: 'Alles auf einen Schlag.' },
  { id: 'ruestungsbrecher', name: 'Rüstungsbrecher', art: 'axt', rang: 'C', hb: 3, mt: 4, effektivGegen: ['gepanzert'], beschreibung: 'Bricht Platten auf. Effektiv gegen Gepanzerte.' },
  { id: 'wirbelaxt', name: 'Wirbelaxt', art: 'axt', rang: 'A', hb: 4, mt: 3, hit: -10, mutig: true, beschreibung: 'Zwei Hiebe im Wirbel.' },
  { id: 'bergspalter', name: 'Bergspalter', art: 'axt', rang: 'S', hb: 5, mt: 12, hit: -10, krit: 20, beschreibung: 'Ein Hieb, der Berge spaltet.' },

  // ── Bogen ───────────────────────────────────────────────────────────────────
  { id: 'gezielter_schuss', name: 'Gezielter Schuss', art: 'bogen', rang: 'D', hb: 2, hit: 30, beschreibung: 'Ruhig zielen. Treffer +30.' },
  { id: 'weitschuss', name: 'Weitschuss', art: 'bogen', rang: 'C', hb: 3, mt: 1, rwPlus: 1, beschreibung: 'Reichweite +1.' },
  { id: 'doppelpfeil', name: 'Doppelpfeil', art: 'bogen', rang: 'B', hb: 4, mt: -2, mutig: true, beschreibung: 'Zwei Pfeile hintereinander.' },
  { id: 'sternfall', name: 'Sternfall', art: 'bogen', rang: 'A', hb: 5, mt: 7, rwPlus: 1, beschreibung: 'Ein Pfeil, der wie ein Stern fällt. Reichweite +1.' },
  { id: 'bannpfeil', name: 'Bannpfeil', art: 'bogen', rang: 'C', hb: 3, mt: 2, keinGegenangriff: true, beschreibung: 'Nagelt das Ziel fest. Es kann nicht kontern.' },
  { id: 'durchschlag', name: 'Durchschlag', art: 'bogen', rang: 'A', hb: 4, mt: 4, verteidigungHalbieren: true, beschreibung: 'Durch jede Rüstung. Halbiert Schutz bzw. Abwehr des Ziels.' },
  { id: 'himmelspfeil', name: 'Himmelspfeil', art: 'bogen', rang: 'S', hb: 5, mt: 8, hit: 20, rwPlus: 2, beschreibung: 'Ein Pfeil aus dem Himmel. Reichweite +2.' },

  // ── Faust ───────────────────────────────────────────────────────────────────
  { id: 'schlagfolge', name: 'Schlagfolge', art: 'faust', rang: 'D', hb: 2, mt: -1, mutig: true, beschreibung: 'Zwei schnelle Schläge.' },
  { id: 'stossfaust', name: 'Stoßfaust', art: 'faust', rang: 'C', hb: 3, mt: 3, zurueckstossen: 1, beschreibung: 'Stößt das Ziel 1 Feld zurück (Plattform).' },
  { id: 'kraftfaust', name: 'Kraftfaust', art: 'faust', rang: 'B', hb: 4, mt: 6, krit: 10, beschreibung: 'Alle Kraft in einen Schlag.' },
  { id: 'hundertfaust', name: 'Hundertfaust', art: 'faust', rang: 'A', hb: 5, mt: 2, krit: 15, mutig: true, beschreibung: 'Zwei Schläge, die sich wie hundert anfühlen.' },
  { id: 'bollwerkfaust', name: 'Bollwerkfaust', art: 'faust', rang: 'C', hb: 3, mt: 2, effektivGegen: ['gepanzert'], beschreibung: 'Ein Schlag, der durch Platten geht. Effektiv gegen Gepanzerte.' },
  { id: 'sturmtritt', name: 'Sturmtritt', art: 'faust', rang: 'A', hb: 4, mt: 5, hit: 10, zurueckstossen: 1, beschreibung: 'Ein Tritt mit Anlauf. Stößt das Ziel 1 Feld zurück.' },
  { id: 'faust_der_ersten', name: 'Faust der Ersten', art: 'faust', rang: 'S', hb: 5, mt: 6, krit: 20, mutig: true, beschreibung: 'Zwei Schläge, wie die Ersten sie lehrten.' },

  // ── Wunschmagie ─────────────────────────────────────────────────────────────
  { id: 'leuchtfunke', name: 'Leuchtfunke', art: 'wunschmagie', rang: 'D', hb: 2, mt: 1, hit: 20, beschreibung: 'Ein Funke, der sein Ziel findet.' },
  { id: 'lichtnetz', name: 'Lichtnetz', art: 'wunschmagie', rang: 'C', hb: 3, rwPlus: 1, beschreibung: 'Reichweite +1.' },
  { id: 'hoffnungsstrahl', name: 'Hoffnungsstrahl', art: 'wunschmagie', rang: 'B', hb: 4, mt: 3, heilenSchaden: true, beschreibung: 'Heilt den Anwender um den verursachten Schaden.' },
  { id: 'morgenroete', name: 'Morgenröte', art: 'wunschmagie', rang: 'A', hb: 5, mt: 8, effektivGegen: ['stille'], beschreibung: 'Das erste Licht des Tages. Auch effektiv gegen Wesen der Stille.' },
  { id: 'trostlicht', name: 'Trostlicht', art: 'wunschmagie', rang: 'C', hb: 3, mt: 1, heilenSchaden: true, beschreibung: 'Ein warmes Licht. Heilt den Anwender um den verursachten Schaden.' },
  { id: 'lichtfessel', name: 'Lichtfessel', art: 'wunschmagie', rang: 'A', hb: 4, mt: 4, keinGegenangriff: true, beschreibung: 'Bänder aus Licht. Das Ziel kann nicht kontern.' },
  { id: 'erster_morgen', name: 'Erster Morgen', art: 'wunschmagie', rang: 'S', hb: 5, mt: 10, hit: 20, rwPlus: 1, beschreibung: 'Das Licht des allerersten Morgens. Reichweite +1.' },

  // ── Willensmagie ────────────────────────────────────────────────────────────
  { id: 'flammenstoss', name: 'Flammenstoß', art: 'willensmagie', rang: 'D', hb: 2, mt: 3, beschreibung: 'Ein Stoß aus Flamme.' },
  { id: 'bannfeuer', name: 'Bannfeuer', art: 'willensmagie', rang: 'C', hb: 3, mt: 2, keinGegenangriff: true, beschreibung: 'Ein Feuerkreis bannt das Ziel. Es kann nicht kontern.' },
  { id: 'feuersaeule', name: 'Feuersäule', art: 'willensmagie', rang: 'B', hb: 4, mt: 6, hit: -10, beschreibung: 'Eine Säule aus Flammen.' },
  { id: 'ewige_glut', name: 'Ewige Glut', art: 'willensmagie', rang: 'A', hb: 5, mt: 9, krit: 10, beschreibung: 'Die Glut der Ewigen Flamme.' },
  { id: 'glutpfeil', name: 'Glutpfeil', art: 'willensmagie', rang: 'C', hb: 3, mt: 2, rwPlus: 1, beschreibung: 'Ein Pfeil aus Glut. Reichweite +1.' },
  { id: 'schmelze', name: 'Schmelze', art: 'willensmagie', rang: 'A', hb: 4, mt: 5, verteidigungHalbieren: true, beschreibung: 'Lässt Rüstung schmelzen. Halbiert Schutz bzw. Abwehr des Ziels.' },
  { id: 'sonnenherz', name: 'Sonnenherz', art: 'willensmagie', rang: 'S', hb: 5, mt: 12, krit: 15, beschreibung: 'Ein Herz aus Sonnenfeuer.' },

  // ── Klassenkünste (E-113): nur in dieser Klasse ───────────────────────────────
  { id: 'sturmritt', name: 'Sturmritt', art: 'lanze', rang: 'C', klasse: 'reiter', hb: 3, mt: 5, beschreibung: 'Reiter: Anlauf mit gesenkter Lanze.' },
  { id: 'sturzlanze', name: 'Sturzlanze', art: 'lanze', rang: 'C', klasse: 'schwingenreiter', hb: 3, mt: 4, hit: 15, beschreibung: 'Schwingenreiter: aus dem Sturzflug.' },
  { id: 'schildstoss', name: 'Schildstoß', art: 'lanze', rang: 'C', klasse: 'waechter', hb: 3, mt: 1, hit: 10, zurueckstossen: 1, beschreibung: 'Wächter: Schild voran. Stößt das Ziel 1 Feld zurück.' },
  { id: 'innere_faust', name: 'Innere Faust', art: 'faust', rang: 'C', klasse: 'moench', hb: 3, mt: 4, heilenSchaden: true, beschreibung: 'Mönch: Ein Schlag aus der Ruhe. Heilt den Anwender um den verursachten Schaden.' },
  { id: 'festungsschlag', name: 'Festungsschlag', art: 'lanze', rang: 'B', klasse: 'bastion', hb: 4, mt: 5, keinGegenangriff: true, beschreibung: 'Bastion: Die Festung schlägt zurück. Das Ziel kann nicht kontern.' },
  { id: 'schattenstich', name: 'Schattenstich', art: 'schwert', rang: 'B', klasse: 'schattenklinge', hb: 4, mt: 3, krit: 30, beschreibung: 'Schattenklinge: aus dem toten Winkel.' },
  { id: 'fernschuss', name: 'Fernschuss', art: 'bogen', rang: 'B', klasse: 'scharfschuetze', hb: 4, mt: 3, rwPlus: 2, beschreibung: 'Scharfschütze: Reichweite +2.' },
  { id: 'kriegshammer', name: 'Kriegshammer', art: 'axt', rang: 'B', klasse: 'kriegsherr', hb: 4, mt: 5, verteidigungHalbieren: true, beschreibung: 'Kriegsherr: Halbiert Schutz bzw. Abwehr des Ziels.' },
  { id: 'greifenhieb', name: 'Greifenhieb', art: 'axt', rang: 'B', klasse: 'greifenreiter', hb: 4, mt: 2, mutig: true, beschreibung: 'Greifenreiter: Zwei Hiebe im Vorbeiflug.' },
]
