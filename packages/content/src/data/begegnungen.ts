/**
 * Begegnungen des One-Shots „Die letzte Seite“ (Phase 3).
 * Gruppenkraft: 4 Erben auf Stufe 38. Budget nach 08 §5 (siehe begegnungsBudget in encounters.ts).
 */
import type { z } from 'zod'
import type { BegegnungSchema } from '../schemas.ts'

type In = z.input<typeof BegegnungSchema>

export const begegnungen: In[] = [
  {
    id: 'oneshot_akt1_geschriebene',
    name: 'Die Geschriebenen',
    ort: 'One-Shot, Akt 1, Szene 2',
    karte: 'traeumergaerten',
    schwierigkeit: 'mittel',
    startzonen: ['brueckenkopf_west', 'brueckenkopf_ost', 'luke_sued'],
    gegner: [
      { vorlage: 'vollstrecker', stufe: 40, feld: [10, 3], verhalten: 'halten', notiz: 'Auf der gläsernen Treppe. Verlässt sie erst, wenn jemand am Treppenfuß steht.' },
      { vorlage: 'geschriebener_brecher', stufe: 36, feld: [10, 6] },
      { vorlage: 'geschriebener_soldat', stufe: 35, feld: [9, 4] },
      { vorlage: 'geschriebener_soldat', stufe: 35, feld: [11, 4] },
      { vorlage: 'geschriebener_soldat', stufe: 35, feld: [6, 9], name: 'Osric', notiz: 'Wächter aus Korth, diente unter Jorin.' },
    ],
    siegbedingung: 'Alle Geschriebenen sind besiegt oder erstarrt (Osric zählt, wenn er stehen bleibt).',
    regeln: [
      'Wege: Glasbrücken → Lichtbrücke West, Wandelviertel → Lichtbrücke Ost, Schächte → Luke im Süden (die Gegner bemerken die Erben dann erst in Runde 2).',
      'Osric: Nennt Bram ihn beim Namen (Aktion „Reden“, benachbart oder bis 3 Felder), verliert Osric seinen nächsten Zug. Greift Bram ihn bis zuletzt nicht an, bleibt Osric am Ende stehen, die Hand am Gürtel, und erstarrt.',
      '„Das Drehbuch kennt dich“ gilt für alle Geschriebenen. Sag es den Spielern in Runde 1.',
      'Der Brecher ist das Gegenstück zu Bram: Sein Kristallhammer ist effektiv gegen Gepanzerte.',
    ],
    alt5e: '6 Geschriebene Soldaten + 1 Vollstrecker (≈ 7.100 EP, Moderate)',
  },
  {
    id: 'oneshot_akt2_herold',
    name: 'Der Herold der Stille',
    ort: 'One-Shot, Akt 2, Szene 6 (Weg über die Brücke)',
    karte: 'mittelbogen_oneshot',
    schwierigkeit: 'boss',
    startzonen: ['lichtufer'],
    gegner: [
      { vorlage: 'herold_der_stille', stufe: 43, feld: [16, 6], verhalten: 'halten', notiz: 'Zielt auf Erstarrung, nicht auf Schaden – bis jemand zu Kael hinab will.' },
      { vorlage: 'gewissheitswaechter', stufe: 41, feld: [14, 5], notiz: 'Stößt Erben zu den Löchern hin.' },
      { vorlage: 'geschriebener_soldat', stufe: 35, feld: [18, 5] },
      { vorlage: 'geschriebener_soldat', stufe: 35, feld: [18, 8] },
      { vorlage: 'geschriebener_soldat', stufe: 35, feld: [20, 6] },
    ],
    siegbedingung: 'Der Herold fällt auf 0 HP (er stirbt nicht; die Prozession trägt ihn fort). Danach zerfallen die übrigen Geschriebenen nicht – sie folgen der Prozession.',
    regeln: [
      'Vor dem Kampf: das Gespräch ausspielen (Nima: „Kleine. Du bist groß geworden.“).',
      '„Ich vergebe dir“: Wer in seinem Zug mit dem Herold spricht, gegen den gilt dessen Schutz +10 nicht. Sprechen kostet keine Aktion – ein echter Satz an ihn vor dem Angriff genügt.',
      'Die Prozession zieht mitten durch den Kampf nach Westen. Ihre Felder kosten doppelte Bewegung. Flächeneffekte treffen die Singenden.',
      'Löcher zum Riss: Wer hineingestoßen wird, macht eine Spd-Probe (Schwer), sonst ist er zeitverloren (04 §10).',
      'Fällt ein Erbe auf 0 HP, kniet der Herold sich zu ihm und betet, statt weiterzukämpfen (Gegner ignorieren Einheiten am Boden ohnehin).',
    ],
    alt5e: 'Herold + Gewissheitswächter + 4 Geschriebene Soldaten (≈ 11.700 EP, High)',
  },
  {
    id: 'oneshot_akt2_unterbruecke',
    name: 'Der Herold der Stille (unter der Brücke)',
    ort: 'One-Shot, Akt 2, Szene 6 (Weg 2: unter der Brücke an den Hängestegen)',
    karte: 'kammer_unterbruecke',
    schwierigkeit: 'boss',
    startzonen: ['plattform_b'],
    gegner: [
      { vorlage: 'gewissheitswaechter', stufe: 41, feld: [12, 10], verhalten: 'halten', notiz: 'Am Abstieg zu Kael.' },
      { vorlage: 'geschriebener_soldat', stufe: 35, feld: [11, 4] },
      { vorlage: 'geschriebener_soldat', stufe: 35, feld: [12, 5] },
    ],
    verstaerkung: [
      { runde: 2, vorlage: 'herold_der_stille', stufe: 43, felder: [[2, 2]], bedingung: 'Wenn es kracht: Er steigt durch den Schacht herab.' },
      { runde: 2, vorlage: 'geschriebener_soldat', stufe: 35, felder: [[2, 3]] },
    ],
    siegbedingung: 'Plattform C erreichen und absteigen – oder der Herold fällt auf 0 HP.',
    regeln: [
      'Hängestege sind schmal (schwieriges Gelände, für Beritten nicht passierbar). Wer dort verschoben wird, stürzt (Spd-Probe, sonst zeitverloren).',
      'Der Sims am Südrand der Lagerkammer ist eine Bruchkante: verschoben → Sturzprobe.',
      'Sonst gelten die Regeln des Brückenkampfs (Gespräch, „Ich vergebe dir“).',
    ],
  },
  {
    id: 'oneshot_akt3_omnis',
    name: 'Die letzte Seite',
    ort: 'One-Shot, Akt 3',
    karte: 'momentinseln',
    schwierigkeit: 'besonders',
    startzonen: ['insel_2'],
    verstaerkung: [
      {
        runde: 1,
        vorlage: 'geschriebener_soldat',
        stufe: 35,
        anzahl: 2,
        zone: 'insel_3',
        bedingung: 'Omnis’ Seite „Die Geschriebenen kommen“: auf einer Insel nach Wahl der SL (nach der Wende zwischen den Erben und Insel 5). Höchstens 4 gleichzeitig.',
      },
    ],
    siegbedingung: 'Alle Erben stehen bis zum Ende von Runde 6 auf Insel 5. Wer es nicht schafft, den trägt sein Echo (beginnt die Kampagne mit 2 Fäden). Omnis kann nicht besiegt werden.',
    regeln: [
      'Omnis ist keine Einheit mit HP: Er steht an der Naht und überall zugleich. Angriffe auf ihn werden vorhergesagt und gewürfelt, bewirken aber nichts (Schaden zerfällt zu goldenen Buchstaben).',
      'Omnis blättert zweimal pro Runde eine Seite um (zu Beginn der Spielerphase und zu Beginn der Gegnerphase), siehe One-Shot-Text.',
      'Springen zur Nachbarinsel: kostet die ganze Bewegung, Spd- oder Str-Probe (Normal; je Drift-Stufe eine Stufe schwerer). Misserfolg: Sturz → zeitverloren (taucht auf Insel 1–4 wieder auf, nie auf Insel 5). Flieger und Tiergestalten werden vom Sog gezogen: Wille-Probe (Normal).',
      'Drift: Am Ende jeder Runde wächst eine Lücke (W10 wie im One-Shot-Text); höchstens zwei Stufen.',
      'Die Wende, die Echos, die Sätze, Kaels Atemzüge, Tavis Erkenntnis: siehe One-Shot-Text.',
    ],
    alt5e: 'Omnis (unbesiegbar) + Geschriebene über „Die Geschriebenen kommen“',
  },
]
