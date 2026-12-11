# Glossar: Spielbegriffe → Code-Bezeichner

> **Zweck:** Der Code (Bezeichner, Dateinamen, Kommentare, gespeicherte JSON-Schlüssel, Ereignis- und Befehlstypen, Tabellen) ist englisch; die Oberfläche, die Inhalte und die Doku bleiben deutsch. Diese Tabelle legt fest, welcher englische Bezeichner zu welchem Spielbegriff gehört, damit derselbe Begriff überall gleich heißt.
>
> **Status:** Entwurf für Phase 3 des Umbaus. Einträge mit sind noch nicht entschieden.

## Regeln

- **Schreibweise:** `camelCase` für Felder und Variablen, `PascalCase` für Typen und Komponenten, `snake_case` für Werte von Aufzählungen (Zustände, Wirkungen), `SCREAMING_CASE` für Konstanten.
- **Ereignistypen** heißen `bereich/partizip`: `unit/moved`, `encounter/started`, `character/leveled_up`.
- **Befehlstypen** heißen `verb_objekt`: `move`, `attack`, `start_encounter`, `end_phase`.
- **Bezeichnungen in der Oberfläche** kommen aus `packages/content/src/labels.de.ts`, nie aus dem Schlüssel selbst (`sword` → „Schwert“).
- **Abkürzungen** nur, wenn sie im Genre üblich sind (`hp`, `str`, `mag`, `crit`); sonst ausschreiben (`rw` → `range`).
- Eigennamen (Lio, Jorin, Elyndra, Durnmark) und der Projektname (`@faden/…`) bleiben.

## Rollen und Spiel

| Deutsch | Code |
|---|---|
| SL (Spielleitung) | `gm` |
| Spieler | `player` |
| Spielstand | `gameState` |
| Befehl | `command` |
| Ereignis | `event` |
| Protokoll | `log` |
| Zurücknehmen | `undo` |
| Runde / Phase / Zug | `round` / `phase` / `turn` |
| Spielerphase / Gegnerphase | `player` / `enemy` (Wert von `phase`) |
| Ausgang (Sieg, Niederlage …) | `outcome` |
| Siegbedingung / Niederlage | `victoryCondition` / `defeatCondition` |
| Vorhersage | `forecast` |
| Probe | `check` |
| Schwierigkeit | `difficulty` |
| Zuteilung | `assignment` |
| Ankündigung (Gambit) | `announcement` |

## Spielobjekte

| Deutsch | Code |
|---|---|
| Einheit | `unit` |
| Seite (Spieler/Gegner) | `side` |
| Figur | `character` |
| Erbe | `heir` |
| Schützling | `ward` |
| Begleiter | `companion` |
| Gegner | `enemy` |
| Kategorie / Familie | `category` / `family` |
| Klasse / Stufe | `class` (im Code `classId`, da `class` reserviert ist) / `level` |
| Begegnung | `encounter` |
| Karte | `map` |
| Feld / Gelände | `tile` / `terrain` |
| Zone / Startzone | `zone` / `startZone` |
| Marke (Markierung auf der Karte) | `marker` |
| Verstärkung | `reinforcement` |
| Auslöser | `trigger` |
| Objekt (Truhe, Tür) | `object` |
| Barriere / Kreis / versiegelt | `barrier` / `circle` / `sealed` |
| Lager | `camp` |
| Szene | `scene` |
| Gespräch | `dialogue` |
| Erkundung | `exploration` |
| Bereich (aufdecken) | `area` |

## Werte

| Deutsch | Code |
|---|---|
| Basiswerte | `stats` (`hp`, `str`, `mag`, `spd`, `dex`, `def`, `res`, `lck`, `cha`: bleiben) |
| Mentale Werte | `mentalStats` |
| Wissen / Weisheit / Wille / Wunsch | `knowledge` / `wisdom` / `will` / `wish` |
| Anlage(n) | `aptitude(s)` |
| Herkunft | `origin` |
| Wachstum | `growth` |
| Bewegung (Mov) | `mov` |
| Erfahrung (EP) | `exp` |
| Wunde | `wound` |
| Am Boden | `downed` |
| Rückzug | `retreat` |

## Waffen, Ränge, Bewegungsarten

| Deutsch | Code |
|---|---|
| Waffe / Waffenart | `weapon` / `weaponType` |
| Schwert, Lanze, Axt, Bogen, Faust, Stab | `sword`, `lance`, `axe`, `bow`, `fist`, `staff` |
| Wunschmagie / Willensmagie | `wish_magic` / `will_magic` |
| Zauber | `spell` |
| Mt (Macht) / Hit / Krit / Wt (Gewicht) | `might` / `hit` / `crit` / `weight` |
| Rw (Reichweite) | `range` |
| Hb (Haltbarkeit, Nutzungen) | `uses` |
| Rang | `rank` (`E`–`S`: bleiben) |
| Schadensart physisch / magisch | `damageType` `physical` / `magical` |
| effektiv gegen | `effectiveAgainst` |
| Mindestschaden | `minDamage` |
| Nachsetzen | `followUp` |
| Gegenangriff | `counter` |
| Infanterie, gepanzert, beritten, Flieger, Tier | `infantry`, `armored`, `cavalry`, `flier`, `beast` |
| Gegenstand / Inventar / ausgerüstet | `item` / `inventory` / `equipped` |

## Fähigkeiten und Zustände

| Deutsch | Code |
|---|---|
| Fähigkeit | `ability` |
| Kampfkunst | `combatArt` |
| Kunst-Slots | `artSlots` |
| Klassenfähigkeit / Meisterung | `classAbility` / `mastery` |
| Vorbild (Klassen-Vorlage, E-117) | `archetype` |
| Wirkung / Effekt | `effect` |
| Bedingung | `condition` (Voraussetzung) |
| Zustand | `status` (nicht `condition`, um die Verwechslung mit Bedingungen zu vermeiden) |
| Aura | `aura` |
| Gambit | `gambit` |
| Heilung / heilen | `heal` |
| Wachrütteln | `rouse` |
| Tiergestalt | `beastForm` |

## Lore

| Deutsch | Code |
|---|---|
| Erstarrung (Stufen, Zustand) | `torpor` |
| Tiefe Erstarrung | `deep_torpor` |
| Stille / Stille-Zone | `silence` / `silenceZone` |
| Kristallwolke | `crystalCloud` |
| Riss | `rift` |
| Fäden / Faden | `threads` / `thread` |
| Todespunkt | `deathPoint` |
| Benennen | `naming` (Befehl `name_target`) |
| Wunschlose / Willenlose | `wishless` / `willless` |
| Ungeschriebene / Geschriebene | `unwritten` / `written` |
| Einklang (Leiste, Angriff) | `harmony` |
| Gleichtakt | `lockstep` |

## Plattform

| Deutsch | Code |
|---|---|
| Werkstatt | `workshop` |
| Austausch (Import/Export) | `exchange` |
| Inhalte | `content` |
| Bild / Porträt / Ausschnitt | `image` / `portrait` / `crop` |
| Klang / Klänge | `sound` / `sounds` |
| Musik | `music` |
| Krit-Animation | `critAnimation` |
| Einstellungen | `settings` |
| Steckbrief | `profile` |
| Freigeben / Einreichen | `release` / `submit` |
| Sichern (Backup) / Umzug (Migration) | `backup` / `migration` |
| Laufzeitordner `daten/` | `data/` (`daten/` wird weiter gelesen, wenn `data/` fehlt) |

## Datenbank

| Alt | Neu |
|---|---|
| `ereignisse` | `events` |
| `inhalte` | `content` |
| `spieler` | `players` |
| `sitzungen` | `sessions` |
| `konfig` | `config` |
| `musik` | `music_tracks` |

Gespeicherte Inhalte und Ereignisse werden beim Start einmalig über die Umbenennungstabelle in `packages/content/src/migrations/` umgeschrieben (vorher automatisch gesichert). Exporte tragen `version: 2`; Dateien mit `version: 1` lassen sich weiter importieren.
