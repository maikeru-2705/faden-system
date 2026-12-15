# Glossar: Spielbegriffe → Code-Bezeichner

> **Zweck:** Der Code (Bezeichner, Dateinamen, Kommentare, gespeicherte JSON-Schlüssel, Ereignis- und Befehlstypen, Tabellen) ist englisch; die Oberfläche, die Inhalte und die Doku bleiben deutsch. Diese Tabelle legt fest, welcher englische Bezeichner zu welchem Spielbegriff gehört, damit derselbe Begriff überall gleich heißt.
>
> **Status:** Umgesetzt für Bezeichner, gespeicherte Daten, Ereignisse, Befehle und Tabellen (Phase 3, Stufe B). Ebenso Routen, Cookie, Browser-Speicher, Laufzeitordner und Umgebungsvariablen (Stufe C). Noch deutsch: CSS-Klassen, Quelldateinamen und Kommentare.

## Regeln

- **Schreibweise:** `camelCase` für Felder und Variablen, `PascalCase` für Typen und Komponenten, `snake_case` für Werte von Aufzählungen (Zustände, Wirkungen), `SCREAMING_CASE` für Konstanten.
- **Ereignistypen** heißen `bereich/partizip`: `unit/moved`, `encounter/started`, `character/leveled_up`.
- **Befehlstypen** heißen `verb_objekt`: `move`, `attack`, `start_encounter`, `end_phase`.
- **Bezeichnungen in der Oberfläche** kommen aus `packages/content/src/labels.de.ts`, nie aus dem Schlüssel selbst (`sword` → „Schwert“).
- **Abkürzungen** nur, wenn sie im Genre üblich sind (`hp`, `str`, `mag`, `crit`); sonst ausschreiben (`rw` → `range`).
- Eigennamen (Lio, Jorin, Elyndra, Durnmark) und der Projektname (`@faden/…`) bleiben.
- **IDs bleiben deutsch:** IDs von Inhalten (Fähigkeiten, Aktionen, Klassen, Waffen, Gegenstände, Gelände, Herkünfte, Kategorien, Karten, Figuren …) sind Daten, keine Bezeichner: `eisenschwert`, `lied`, `treppe`, `rang_schwert_b`. Umbenannt sind nur Feldnamen und Aufzählungswerte. Manche Wörter sind beides (`heilung` ist eine Waffe, `healing` die Wirkung); die Migration kennt sie (`AMBIGUOUS` in `migrations/index.ts`).
- **Tags** (`tags`, `targetTags`, `effectiveAgainst` …) sind einfache Texte. Ein Test prüft, dass jeder Tag, nach dem eine Fähigkeit oder Waffe fragt, an einer Einheit vorkommen kann.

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
| Weiße / Schwarze Magie (in Faden: Wunschmagie / Willensmagie) | `white_magic` / `black_magic` |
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
| Heilung (Wirkung, Ereignis) / heilen (Aktion, Klang) | `healing` / `heal` |
| Wachrütteln | `rouse` |
| Tiergestalt | `beastForm` |

## Lore

| Deutsch | Code |
|---|---|
| Erstarrung (Zähler des Plugins Faden) | Zähler `torpor` |
| Tiefe Erstarrung | `deep_torpor` |
| Stille / Stille-Zone | `silence` / `silenceZone` |
| Kristallwolke | `crystalCloud` |
| Riss | `rift` |
| Fäden / Faden | `threads` / `thread` |
| Todespunkt | `deathPoint` |
| Benennen | `naming` (Befehl `name_target`) |
| Wunschlose / Willenlose | `wishless` / `willless` |
| Stille Hände / Traumfresser / Geschriebene (Familien des Plugins Faden) | `silent_hands` / `dream_eater` / `written` |
| Tags: geschrieben, gebrochen, leer, erstarrt | `written`, `broken`, `hollow`, `torpid` (`torpid` bekommt eine Einheit im Spiel ab 1 Stufe Erstarrung) |
| Ungeschriebene / Geschriebene | `unwritten` / `written` |
| Einklang (Leiste, Angriff) | `harmony` |
| Gleichtakt | `lockstep` |

## Plattform

| Deutsch | Code |
|---|---|
| Werkstatt | `workshop` |
| Plugin (eingebaut: Faden; eigene: `eigen_…`) | `Plugin` (`packages/content/src/plugins/`); eingeschaltete: `packs` (Konfiguration `plugins`, früher `rule_packs`); eigene in der Tabelle `plugins` |
| Regeln eines Plugins (Skript) | `rules`; läuft in `PluginRunner` / `pluginWorker.mjs` (QuickJS) |
| Zeitpunkt (encounterStart …) | `hook` (`HookName`) |
| Plugin-Aktion | `plugin_action` (Befehl), `PluginActionInfo` |
| Wirkungen eines Plugins | `plugin/effects` (Ereignis), `PluginChange` |
| Oberfläche eines Plugins | `ui`, Plätze `slots` (`game`, `gm`); `PluginFrame`, `plugin-frame.html` |
| Zähler (Erstarrung, Moral …) | `counter` / `counters` (Inhaltsart; Einheit: `counters`) |
| Werkstatt › Plugins | `PluginsEditor`, Routen `PUT`/`DELETE /gm/plugins/:id` |
| Namen der Kampagne (Magie, mentale Werte, Erbe/Charakter, Klassen, Gegnerfamilien) | `terms` (`packages/content/src/terms.ts`; Konfiguration `terms` speichert nur die eigenen) |
| Gegnerfamilie | `family` (Grundregeln: `human`, `beast`, `undead`, `unique`) |
| Werkstatt › Kampagne | `RulesEditor`, Route `PUT /gm/rules` |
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
| Laufzeitordner `daten/` mit `musik/`, `bilder/`, `klaenge/`, `krit-animationen/` | `data/` mit `music/`, `images/`, `sounds/`, `crit-animations/`. Jeder alte Ordner wird weiter benutzt, solange es den neuen nicht gibt (`apps/server/src/dataPaths.ts`); umbenennen bei beendetem Server. |
| Umgebungsvariablen `FADEN_DATEN`, `FADEN_URSPRUNG`, `FADEN_INHALTE` | `FADEN_DB`, `FADEN_ORIGINS`, `FADEN_CONTENT_DIR` (die alten gelten weiter) |
| `npm run sl-passwort` | `npm run gm-password` (der alte Befehl geht weiter) |
| Routen `/api/sl/…`, `/api/bilder`, `/einladung/<token>` | `/api/gm/…`, `/api/images`, `/invite/<token>` (alte Einladungslinks gehen weiter) |
| Sitzungs-Cookie `faden_sitzung` | `faden_session` (das alte wird übernommen) |
| Austauschdatei `faden-inhalte-….json` | `faden-content-….json` (alte lassen sich importieren) |
| Klangnamen | `combat_start`, `objective`, `strike` (`strike_sword` …), `hit`, `crit`, `crit_callout`, `crit_charge`, `miss`, `fall`, `phase_player`, `phase_enemy`, `menu`, `select`, `back`, `step`, `heal`, `door`, `reinforcement`, `hint`, `level_up`, `victory`, `defeat` (`packages/shared/src/sounds.ts`; alte Dateinamen wie `treffer.ogg` gelten weiter) |
| Krit-Stile | `slash`, `thrust`, `quick`, `projectile`, `beam`, `explosion`, `arrow`, `punch` |
| Angriffseffekt der Kampfszene | `weapon`, `slash`, `thrust`, `arrow`, `magic`, `pulse`, `off` |
| Import-Vorschau: neu, vorhanden, gleich | `new`, `existing`, `same` (`ImportStatus` in `packages/shared`) |

## Datenbank

| Alt | Neu |
|---|---|
| `ereignisse` | `events` |
| `inhalte` | `content` |
| `spieler` | `players` |
| `sitzungen` | `sessions` |
| `konfig` | `config` |
| `musik` | `music_tracks` |
| Spalten `zeit`, `von`, `art`, `rolle`, `erstellt` … | `time`, `author`, `kind`, `role`, `created` … |
| Rollen `sl` / `spieler` (Sitzungen) | `gm` / `player` |
| Einstellungen `sl_passwort`, `musik_zustand`, `musik_vor_kampf`, `inhalte_umgezogen` | `gm_password`, `music_state`, `music_before_combat`, `content_migrated` |

Die Datenbank wird beim ersten Start einmalig umgeschrieben (Schema-Version 2, `apps/server/src/db/index.ts`): Tabellen, Spalten, Einstellungen, Inhalte und Ereignisse über die Umbenennungstabelle in `packages/content/src/migrations/`. Vorher legt der Server eine Kopie `faden-before-v2-<Zeit>.db` neben die Datenbank; zum Zurückgehen ersetzt man `faden.db` durch sie (mit dem alten Stand des Codes).

Ebenfalls hochgestuft werden: Exporte mit `version: 1` (Exporte tragen jetzt `version: 2`), alte Inhalte-Ordner mit deutschen Ordnernamen (`karten/` …), gespeicherte Krit-Animationen (`presets.json`) und Einstellungen im Browser (Kampfszene, Lautstärken).

Deutsche Beispieldaten für die Tests liegen in `packages/content/src/migrations/v1/`, darunter eine aufgezeichnete Sitzung (`session.json`): hochgestuft muss sie genau den Spielstand ergeben, den der heutige Code aus derselben Sitzung erzeugt.
