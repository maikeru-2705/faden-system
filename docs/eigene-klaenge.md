# Eigene Klangeffekte

> Entscheidung E-92 in [00](specs/00-vision-und-entscheidungen.md). Kurzfassung steht auch in der [Anleitung](anleitung-plattform.md), Abschnitt 7.

Die Plattform erzeugt alle Klangeffekte selbst im Browser (synthetisch). Jeden davon kannst du durch eine eigene Datei ersetzen. Was keine Datei hat, klingt weiter synthetisch. Du musst also nicht alles auf einmal machen.

## So geht's

Die Spielleitung verwaltet Klänge in **Einstellungen** (oben rechts → Einstellungen). Dort kann sie für jeden Klang eine Audiodatei hochladen, ersetzen, probehören oder zur Synthese zurückkehren. Die hochgeladene Datei gilt für alle Spieler und wird neben der Datenbank unter `data/sounds/` gespeichert.

Jeder Spieler stellt dort Gesamtlautstärke und Lautstärke **für jeden einzelnen Effekt** individuell ein; die Werte werden nur im jeweiligen Browser gespeichert. Die Einzellautstärke-Regler lassen sich direkt probehören. Ersetzte Klänge werden bei bereits geöffneten Seiten automatisch neu geladen.

### Varianten
Mehrere Dateien für denselben Klang lassen sich weiterhin direkt im Datenordner ablegen und werden zufällig abgewechselt:

```
hit.ogg
hit-2.ogg
hit-3.ogg
```

### Eine Datei für alle Waffen
`strike.ogg` gilt für jede Waffenart, die keine eigene `strike_<waffe>`-Datei hat. Du kannst also mit einem allgemeinen Schwung anfangen und später einzelne Waffen ersetzen.

### Austauschen und Entfernen
- **Über die Einstellungen:** pro Klang wird eine Datei verwaltet; Hochladen ersetzt vorhandene Varianten.
- **Direkt im Datenordner:** Datei überschreiben oder löschen; bereits geöffnete Seiten müssen danach neu geladen werden.
- **Zurück zur Synthese:** in den Einstellungen **Zur Synthese zurück** wählen oder die Datei(en) löschen.

## Alle Klangnamen

Dateien mit den früheren deutschen Namen (`treffer.ogg` …) gelten weiter.

| Dateiname | Wann es klingt | Länge (Richtwert) |
|---|---|---|
| `combat_start` (früher `kampf_start`) | Kampfszene öffnet sich | 1–3 s |
| `objective` (früher `zielansage`) | Zielansage zu Begegnungsbeginn öffnet sich; auch jede Zeile eines Kampfgesprächs | ~1 s |
| `strike` (früher `schlag`) | Schwung jeder Waffe ohne eigene Datei | < 0,5 s |
| `strike_sword` (früher `schlag_schwert`) | Schwung mit dem Schwert | < 0,5 s |
| `strike_lance` (früher `schlag_lanze`) | Lanzenstoß | < 0,5 s |
| `strike_axe` (früher `schlag_axt`) | Axthieb | < 0,6 s |
| `strike_bow` (früher `schlag_bogen`) | Bogensehne, Pfeil | < 0,6 s |
| `strike_fist` (früher `schlag_faust`) | Faustschlag | < 0,4 s |
| `strike_white_magic` (früher `schlag_wunschmagie`) | Wunschmagie (hell, funkelnd) | < 1 s |
| `strike_black_magic` (früher `schlag_willensmagie`) | Willensmagie (Feuer, Wucht) | < 1 s |
| `strike_staff` (früher `schlag_stab`) | Stab (Heilmagie) | < 1 s |
| `hit` (früher `treffer`) | Einschlag eines Treffers | < 0,6 s |
| `crit` (früher `krit`) | Kritischer Treffer | < 1,5 s |
| `crit_callout` (früher `krit_ansage`) | Einblendung „Kritisch!“ vor dem Treffer (Schriftzug knallt nach ~0,4 s herein) | ~1,1 s |
| `crit_charge` (früher `krit_aufladen`) | Angreifer lädt nach der Einblendung auf (Aura, Glanz) | ~0,5 s |
| `miss` (früher `verfehlt`) | Angriff geht daneben | < 0,5 s |
| `fall` (früher `faellt`) | Eine Einheit fällt im Kampf | 1–2 s |
| `phase_player` (früher `phase_spieler`) | Spielerphase beginnt (mit dem Banner) | 1–3 s |
| `phase_enemy` (früher `phase_gegner`) | Gegnerphase beginnt (mit dem Banner) | 1–3 s |
| `menu` (früher `menue`) | Befehlsmenü geht auf | < 0,2 s |
| `select` (früher `waehlen`) | Eintrag im Befehlsmenü gewählt | < 0,2 s |
| `back` (früher `zurueck`) | Zurück im Befehlsmenü | < 0,2 s |
| `step` (früher `schritt`) | Eine Einheit zieht | < 0,4 s |
| `heal` (früher `heilen`) | Heilen, Heilgegenstand, Wachrütteln | < 1,5 s |
| `door` (früher `tuer`) | Tür, Truhe, Hebel | < 1 s |
| `reinforcement` (früher `verstaerkung`) | Verstärkung trifft ein | 1–2 s |
| `hint` (früher `hinweis`) | Chat, Probe, Fähigkeit angesagt | < 0,5 s |
| `level_up` (früher `aufstieg`) | Stufenaufstieg | 1–2 s |
| `victory` (früher `sieg`) | Begegnung beendet | 2–4 s |

**Zeitpunkte in der Kampfszene:**
- `strike_…` setzt ein, wenn die Figur nach dem Ausholen losstürmt.
- Etwa 0,15 s später kommt `hit`, `crit` oder `miss`, genau beim Einschlag.
- Ein Schwung mit langem Anlauf kommt also zu spät. Die Datei sollte sofort beginnen, ohne Stille am Anfang.

## Formate und Tipps
- **Formate:**
  - OGG, MP3, WAV, M4A, FLAC oder WebM.
  - OGG oder MP3 sind klein und laden schnell, denn jeder Spieler lädt die Dateien über das Netz.
- **Lautstärke:**
  - Alle Dateien etwa gleich laut abmischen.
  - Die Plattform gleicht nichts an, nur der Regler jedes Spielers wirkt.
  - Leise Dinge (`menu`, `step`) dürfen leiser sein als `crit` oder `phase_enemy`.
- **Stille am Anfang abschneiden** (z. B. mit Audacity: „Stille kürzen“), damit der Klang genau auf den Moment fällt.
- **Quellen:**
  - freesound.org, opengameart.org, Sonniss-GDC-Pakete (jährlich kostenlos).
  - Am einfachsten sind CC0-Klänge; bei CC-BY den Urheber in einer Notiz festhalten.
- **Sichern:** `data/` gehört nicht ins Git-Repo. Den Ordner `data/sounds/` beim Sichern mitkopieren (Anleitung, Abschnitt „Sichern“).

## Technisches
- Der Server listet die Dateien unter `GET /api/sounds` und liefert sie unter `GET /api/sounds/<datei>`. Beides geht nur für angemeldete Spieler. Upload und Löschen unter `/api/sl/klaenge/<klang>` sind der SL vorbehalten.
- Namensmuster: `name(_teil)*` aus Buchstaben, optional `-<zahl>`, dann die Endung.
- Code: [`apps/server/src/services/sounds.ts`](../apps/server/src/services/sounds.ts) (Server) und [`apps/web/src/features/audio/sfx.ts`](../apps/web/src/features/audio/sfx.ts) (Wiedergabe, Synthese, Liste der Namen).
- Ein neuer Klangname braucht dort einen Eintrag in `Klang` und `KLAENGE` und einen Aufruf von `sfx('…')` an der passenden Stelle.
