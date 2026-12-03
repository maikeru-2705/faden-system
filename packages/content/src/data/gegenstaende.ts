/**
 * Gegenstände ohne Waffe (03 §7): Verbrauch, Schlüssel, Dietrich, Talisman. Belegen je einen der 5 Inventarplätze.
 */
import type { z } from 'zod'
import type { GegenstandSchema } from '../schemas.ts'

type In = z.input<typeof GegenstandSchema>

export const gegenstaende: In[] = [
  { id: 'heiltrank', name: 'Heiltrank', art: 'verbrauch', ladungen: 3, wirkung: { heilen: 10 }, beschreibung: '+10 HP. Auch für eine benachbarte Einheit am Boden (sie steht auf).' },
  { id: 'starker_heiltrank', name: 'Starker Heiltrank', art: 'verbrauch', ladungen: 3, wirkung: { heilen: 20 }, beschreibung: '+20 HP.' },
  { id: 'elixier', name: 'Elixier', art: 'verbrauch', ladungen: 1, wirkung: { heilen: 'voll' }, beschreibung: 'Volle HP.' },
  { id: 'glutwasser', name: 'Glutwasser', art: 'verbrauch', ladungen: 2, wirkung: { erstarrung: 1 }, beschreibung: 'Wasser aus der Ewigen Flamme: −1 Erstarrung (auch bei einer benachbarten Einheit).' },
  { id: 'dietrich', name: 'Dietrich', art: 'dietrich', ladungen: 3, beschreibung: 'Öffnet verschlossene Türen und Truhen. Eine Ladung je Schloss.' },
  { id: 'tuerschluessel', name: 'Türschlüssel', art: 'schluessel', ladungen: 1, schluessel: 'tuer', beschreibung: 'Öffnet eine verschlossene Tür.' },
  { id: 'laterne', name: 'Laterne der Ewigen Flamme', art: 'talisman', ladungen: 1, faehigkeit: 'laterne_der_ewigen_flamme', beschreibung: 'Die letzte Glut von Korth. Wer sie trägt, und seine Nachbarn: Zustandschancen −20, nicht handlungsunfähig zu machen (E-95).' },
  { id: 'truhenschluessel', name: 'Truhenschlüssel', art: 'schluessel', ladungen: 1, schluessel: 'truhe', beschreibung: 'Öffnet eine verschlossene Truhe.' },
]
