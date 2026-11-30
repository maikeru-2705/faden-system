# Balance-Bericht

> Erzeugt mit `npm run balance` am 2026-11-30. **Nicht von Hand bearbeiten.**
> Durchschnittsfiguren (Erwartungswert des Wachstums, ohne Fähigkeiten und Kampfkünste) gegen Standard-Gegner derselben Stufe auf Ebene.

## Annahmen

- **Stufe je Klassenstufe:** grund Lv 1 · anfaenger Lv 10 · spezialist Lv 25 · fortgeschritten Lv 38 · meister Lv 45
- **Persönliche Werte:** physische Klassen {"hp":22,"str":7,"mag":4,"spd":7,"dex":6,"def":6,"res":4,"lck":4,"cha":4}, magische {"hp":20,"str":4,"mag":8,"spd":6,"dex":5,"def":4,"res":7,"lck":5,"cha":4}
- **Persönliches Wachstum (260 %):** physisch {"hp":60,"str":40,"mag":5,"spd":35,"dex":35,"def":30,"res":15,"lck":25,"cha":15}, magisch {"hp":45,"str":5,"mag":45,"spd":30,"dex":30,"def":15,"res":35,"lck":30,"cha":25}, plus Klassenwachstum
- **Waffen:** Eisen unter Lv 20, Stahl ab Lv 20, Silber ab Lv 35 (erste Waffenart der Klasse mit Angriff)
- **Gegner:** soldat, soeldner, kaempfer, bogenschuetze, ritter, flieger, wunschmagier, willensmagier (je auf derselben Stufe; nur Gegner, die es auf dieser Stufe schon gibt – Ritter und Flieger ab Lv 5). Helden und Gegner tragen ihre Klassenfähigkeit, Gegner zusätzlich ihre Vorlagen-Fähigkeiten; Meisterungen und Kampfkünste nicht.
- **Tausche** = Schlagabtausche bis zum Sieg, wenn alles trifft und nichts kritisch trifft. FE-Ziel: Held besiegt Standard-Gegner in **1–2**, Gegner braucht gegen den Helden **3–5**.

## Klassen gegen Standard-Gegner

| Klasse | Stufe | Lv | HP | Atk | AT | Treffer | Ausw. | Def/Res | Ø Treffer % | Ø Schaden | Ø Tausche bis Sieg | Ø Gegner-Treffer % | Ø Tausche bis Niederlage | Ungefährdet durch | ×2 gegen |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Rekrut | grund | 1 | 22 | 12 | 3 | 96 | 3 | 6/4 | 100 | 8.7 | 2.7 | 88 | 4.0 | – | – |
| Novize | grund | 1 | 20 | 12 | 3 | 95 | 3 | 4/7 | 94 | 10.0 | 2.5 | 88 | 3.8 | – | – |
| Klingenläufer | anfaenger | 10 | 28 | 15 | 10 | 100 | 10 | 8/5 | 97 | 8.5 | 2.3 | 83 | 3.6 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Speerträger | anfaenger | 10 | 29 | 17 | 5 | 90 | 5 | 11/5 | 87 | 10.5 | 3.1 | 88 | 8.9 | – | Kämpfer |
| Axtkämpfer | anfaenger | 10 | 31 | 22 | 0 | 80 | 0 | 9/5 | 77 | 18.5 | 1.8 | 91 | 3.8 | – | – |
| Jäger | anfaenger | 10 | 28 | 16 | 8 | 98 | 8 | 8/5 | 100 | 9.5 | 2.1 | 85 | 3.6 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Faustkämpfer | anfaenger | 10 | 29 | 15 | 12 | 105 | 12 | 8/5 | 100 | 8.5 | 2.3 | 81 | 3.8 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Wunschlehrling | anfaenger | 10 | 24 | 18 | 5 | 98 | 5 | 5/11 | 100 | 14.5 | 1.9 | 88 | 3.4 | – | Kämpfer |
| Willenslehrling | anfaenger | 10 | 24 | 19 | 4 | 92 | 4 | 6/11 | 89 | 15.5 | 1.9 | 88 | 3.4 | – | Kämpfer |
| Pfleger | anfaenger | 10 | – | – | – | – | – | – | – | – | – | – | – | – | (kein Angriff) |
| Sänger | anfaenger | 10 | 24 | 16 | 7 | 97 | 7 | 5/10 | 94 | 12.5 | 2.0 | 86 | 3.3 | – | Soldat, Kämpfer, Ritter, Flieger, Willensmagier |
| Klingentänzer | spezialist | 25 | 40 | 26 | 16 | 105 | 16 | 13/7 | 95 | 16.9 | 1.5 | 67 | 3.3 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Späher | spezialist | 25 | 39 | 25 | 13 | 105 | 13 | 13/7 | 95 | 15.9 | 1.9 | 80 | 2.9 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Wunschmagier, Willensmagier |
| Wächter | spezialist | 25 | 44 | 28 | 7 | 91 | 7 | 21/6 | 82 | 20.0 | 2.3 | 85 | 6.4 | – | Kämpfer |
| Reiter | spezialist | 25 | 41 | 29 | 13 | 91 | 13 | 16/7 | 82 | 21.0 | 1.5 | 80 | 3.4 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Wunschmagier, Willensmagier |
| Sturmbrecher | spezialist | 25 | 48 | 36 | 8 | 81 | 8 | 15/7 | 72 | 26.9 | 1.6 | 85 | 4.0 | – | Soldat, Kämpfer |
| Schütze | spezialist | 25 | 39 | 29 | 14 | 101 | 14 | 13/7 | 99 | 22.1 | 1.5 | 79 | 2.9 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Wunschmagier, Willensmagier |
| Mönch | spezialist | 25 | 40 | 26 | 21 | 105 | 21 | 15/12 | 95 | 16.9 | 1.5 | 72 | 3.9 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Schwingenreiter | spezialist | 25 | 39 | 26 | 15 | 92 | 15 | 11/14 | 83 | 18.0 | 1.5 | 68 | 2.8 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Wunschweber | spezialist | 25 | 32 | 34 | 9 | 99 | 9 | 7/18 | 90 | 30.6 | 1.6 | 84 | 2.3 | – | Soldat, Kämpfer, Willensmagier |
| Flammenrufer | spezialist | 25 | 33 | 35 | 8 | 92 | 8 | 11/17 | 83 | 31.6 | 1.8 | 85 | 2.8 | – | Soldat, Kämpfer |
| Heiler | spezialist | 25 | 32 | 31 | 9 | 97 | 9 | 7/22 | 88 | 24.6 | 1.6 | 84 | 2.5 | – | Soldat, Kämpfer, Willensmagier |
| Stimme | spezialist | 25 | 33 | 26 | 13 | 98 | 13 | 7/15 | 89 | 19.6 | 1.8 | 80 | 2.3 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Wunschmagier, Willensmagier |
| Sternendeuter | spezialist | 25 | 32 | 32 | 9 | 100 | 9 | 7/19 | 91 | 25.6 | 1.6 | 69 | 2.3 | – | Soldat, Kämpfer, Willensmagier |
| Schwertmeister | fortgeschritten | 38 | 51 | 37 | 30 | 108 | 30 | 17/9 | 96 | 23.3 | 1.4 | 64 | 2.5 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Schattenklinge | fortgeschritten | 38 | 49 | 36 | 29 | 104 | 29 | 17/9 | 92 | 26.8 | 1.1 | 65 | 2.5 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Bastion | fortgeschritten | 38 | 59 | 39 | 14 | 96 | 14 | 29/11 | 84 | 26.9 | 1.8 | 80 | 5.9 | – | Soldat, Kämpfer, Wunschmagier, Willensmagier |
| Eidritter | fortgeschritten | 38 | 55 | 39 | 19 | 96 | 19 | 25/14 | 84 | 26.9 | 1.4 | 75 | 3.9 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Kriegsherr | fortgeschritten | 38 | 61 | 51 | 16 | 86 | 16 | 21/9 | 74 | 42.3 | 1.4 | 78 | 3.8 | – | Soldat, Kämpfer, Wunschmagier, Willensmagier |
| Scharfschütze | fortgeschritten | 38 | 49 | 41 | 21 | 107 | 21 | 18/9 | 95 | 30.5 | 1.5 | 73 | 2.6 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Großmeister | fortgeschritten | 38 | 51 | 40 | 30 | 103 | 30 | 20/12 | 91 | 26.3 | 1.4 | 64 | 3.1 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Greifenreiter | fortgeschritten | 38 | 54 | 46 | 18 | 86 | 18 | 21/11 | 74 | 36.3 | 1.3 | 76 | 3.0 | – | Soldat, Kämpfer, Ritter, Flieger, Wunschmagier, Willensmagier |
| Wunschwirker | fortgeschritten | 38 | 40 | 50 | 11 | 98 | 11 | 9/27 | 96 | 40.8 | 1.6 | 83 | 2.1 | – | Wunschmagier, Willensmagier |
| Willensschmied | fortgeschritten | 38 | 42 | 48 | 10 | 91 | 10 | 21/22 | 79 | 38.8 | 2.0 | 84 | 2.4 | – | – |
| Lichtträger | fortgeschritten | 38 | 40 | 46 | 11 | 97 | 11 | 9/33 | 85 | 36.8 | 1.8 | 83 | 3.1 | – | Wunschmagier, Willensmagier |
| Erste Stimme | fortgeschritten | 38 | 41 | 38 | 17 | 97 | 17 | 9/19 | 85 | 28.8 | 1.5 | 77 | 2.0 | – | Soldat, Kämpfer, Ritter, Wunschmagier, Willensmagier |
| Sternenleser | fortgeschritten | 38 | 40 | 46 | 11 | 101 | 11 | 9/24 | 89 | 36.8 | 1.8 | 63 | 1.9 | – | Wunschmagier, Willensmagier |
| Klingenheilige | meister | 45 | 59 | 42 | 38 | 116 | 38 | 19/10 | 98 | 27.0 | 1.4 | 38 | 2.8 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Ungesehene | meister | 45 | 57 | 41 | 37 | 109 | 37 | 19/10 | 95 | 26.0 | 1.4 | 59 | 2.8 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Unbeugsamer | meister | 45 | 71 | 44 | 20 | 100 | 20 | 35/14 | 86 | 30.6 | 1.6 | 76 | 11.1 | – | Soldat, Kämpfer, Ritter, Wunschmagier, Willensmagier |
| Erster Ritter | meister | 45 | 67 | 44 | 24 | 100 | 24 | 31/20 | 86 | 30.6 | 1.4 | 72 | 5.8 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Sternenschütze | meister | 45 | 56 | 49 | 27 | 114 | 27 | 19/10 | 97 | 41.6 | 1.1 | 69 | 2.8 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Himmelswacht | meister | 45 | 58 | 49 | 32 | 100 | 32 | 24/17 | 98 | 35.6 | 1.1 | 64 | 3.3 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Weltenweber | meister | 45 | 45 | 57 | 13 | 102 | 13 | 10/34 | 88 | 46.4 | 1.4 | 83 | 2.9 | – | Kämpfer, Wunschmagier, Willensmagier |
| Flammenherz | meister | 45 | 48 | 57 | 13 | 93 | 13 | 22/26 | 79 | 51.4 | 1.1 | 83 | 2.6 | – | Kämpfer, Wunschmagier, Willensmagier |

## Auffälligkeiten

- **Speerträger** (Lv 10) braucht im Schnitt 3.1 Tausche für einen Standard-Gegner (Ziel 1–2).
- **Wunschweber** (Lv 25) fällt im Schnitt nach 2.3 Tauschen (Ziel 3–5).
- **Stimme** (Lv 25) fällt im Schnitt nach 2.3 Tauschen (Ziel 3–5).
- **Sternendeuter** (Lv 25) fällt im Schnitt nach 2.3 Tauschen (Ziel 3–5).
- **Wunschwirker** (Lv 38) fällt im Schnitt nach 2.1 Tauschen (Ziel 3–5).
- **Willensschmied** (Lv 38) fällt im Schnitt nach 2.4 Tauschen (Ziel 3–5).
- **Erste Stimme** (Lv 38) fällt im Schnitt nach 2.0 Tauschen (Ziel 3–5).
- **Sternenleser** (Lv 38) fällt im Schnitt nach 1.9 Tauschen (Ziel 3–5).

## Gegner je Stufe

| Gegner | Lv | Klasse | Waffe | HP | Str | Mag | Spd | Dex | Def | Res | Lck | AT | Treffer | Krit |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Soldat | 1 | Rekrut | Eisenlanze | 20 | 6 | 1 | 5 | 5 | 4 | 1 | 2 | 0 | 85 | 3 |
| Soldat | 10 | Speerträger | Eisenlanze | 26 | 10 | 1 | 7 | 8 | 8 | 1 | 3 | 2 | 88 | 5 |
| Soldat | 25 | Wächter | Stahllanze | 39 | 17 | 2 | 9 | 14 | 16 | 2 | 5 | 4 | 89 | 9 |
| Soldat | 38 | Bastion | Silberlanze | 50 | 23 | 2 | 11 | 19 | 22 | 6 | 7 | 9 | 94 | 13 |
| Soldat | 45 | Bastion | Silberlanze | 54 | 26 | 3 | 13 | 21 | 24 | 7 | 8 | 12 | 96 | 14 |
| Söldner | 1 | Rekrut | Eisenschwert | 20 | 6 | 1 | 5 | 5 | 4 | 1 | 2 | 1 | 95 | 3 |
| Söldner | 10 | Klingenläufer | Eisenschwert | 25 | 9 | 1 | 10 | 8 | 5 | 1 | 4 | 6 | 98 | 6 |
| Söldner | 25 | Klingentänzer | Stahlschwert | 37 | 16 | 2 | 17 | 16 | 8 | 3 | 7 | 12 | 101 | 11 |
| Söldner | 38 | Schwertmeister | Silberschwert | 47 | 22 | 2 | 24 | 22 | 11 | 4 | 10 | 21 | 102 | 16 |
| Söldner | 45 | Schwertmeister | Silberschwert | 51 | 25 | 3 | 27 | 24 | 12 | 5 | 11 | 25 | 104 | 17 |
| Kämpfer | 1 | Rekrut | Eisenaxt | 23 | 7 | 1 | 5 | 5 | 4 | 1 | 2 | 0 | 75 | 3 |
| Kämpfer | 10 | Axtkämpfer | Eisenaxt | 32 | 13 | 1 | 5 | 8 | 6 | 1 | 3 | 0 | 78 | 5 |
| Kämpfer | 25 | Sturmbrecher | Stahlaxt | 47 | 22 | 2 | 10 | 14 | 10 | 3 | 5 | 1 | 79 | 9 |
| Kämpfer | 38 | Kriegsherr | Silberaxt | 60 | 30 | 2 | 14 | 19 | 15 | 4 | 8 | 8 | 84 | 13 |
| Kämpfer | 45 | Kriegsherr | Silberaxt | 65 | 33 | 3 | 15 | 21 | 16 | 5 | 9 | 9 | 86 | 15 |
| Bogenschütze | 1 | Rekrut | Eisenbogen | 20 | 6 | 1 | 5 | 5 | 4 | 1 | 2 | 1 | 90 | 3 |
| Bogenschütze | 10 | Jäger | Eisenbogen | 25 | 9 | 1 | 8 | 11 | 5 | 1 | 3 | 4 | 96 | 7 |
| Bogenschütze | 25 | Schütze | Stahlbogen | 36 | 17 | 2 | 13 | 19 | 7 | 3 | 6 | 9 | 99 | 12 |
| Bogenschütze | 38 | Scharfschütze | Silberbogen | 45 | 23 | 2 | 17 | 27 | 10 | 4 | 9 | 15 | 102 | 18 |
| Bogenschütze | 45 | Scharfschütze | Silberbogen | 49 | 26 | 3 | 19 | 30 | 11 | 5 | 10 | 18 | 105 | 20 |
| Ritter | 10 | Speerträger | Eisenlanze | 28 | 10 | 1 | 7 | 8 | 9 | 1 | 3 | 2 | 88 | 5 |
| Ritter | 25 | Reiter | Stahllanze | 39 | 17 | 2 | 14 | 14 | 14 | 3 | 5 | 7 | 89 | 9 |
| Ritter | 38 | Eidritter | Silberlanze | 50 | 23 | 2 | 18 | 19 | 19 | 7 | 7 | 13 | 94 | 13 |
| Ritter | 45 | Eidritter | Silberlanze | 54 | 26 | 3 | 20 | 21 | 21 | 8 | 8 | 16 | 96 | 14 |
| Flieger | 10 | Speerträger | Eisenlanze | 26 | 10 | 1 | 8 | 8 | 7 | 3 | 3 | 3 | 88 | 5 |
| Flieger | 25 | Schwingenreiter | Stahllanze | 36 | 15 | 2 | 18 | 15 | 6 | 11 | 5 | 11 | 90 | 10 |
| Flieger | 38 | Greifenreiter | Silberaxt | 47 | 24 | 2 | 22 | 19 | 13 | 12 | 7 | 14 | 84 | 13 |
| Flieger | 45 | Greifenreiter | Silberaxt | 51 | 27 | 3 | 25 | 21 | 14 | 14 | 8 | 18 | 86 | 14 |
| Wunschmagier | 1 | Novize | Funke | 17 | 1 | 6 | 5 | 5 | 2 | 4 | 3 | 2 | 94 | 4 |
| Wunschmagier | 10 | Wunschlehrling | Funke | 21 | 1 | 11 | 7 | 7 | 2 | 7 | 5 | 4 | 96 | 6 |
| Wunschmagier | 25 | Wunschweber | Lichtstrahl | 29 | 2 | 20 | 11 | 12 | 4 | 14 | 9 | 6 | 95 | 15 |
| Wunschmagier | 38 | Wunschwirker | Morgenlicht | 37 | 2 | 27 | 14 | 16 | 5 | 21 | 13 | 7 | 94 | 19 |
| Wunschmagier | 45 | Wunschwirker | Morgenlicht | 40 | 3 | 30 | 16 | 18 | 6 | 23 | 14 | 9 | 96 | 21 |
| Willensmagier | 1 | Novize | Glut | 17 | 1 | 6 | 5 | 5 | 2 | 4 | 3 | 1 | 89 | 4 |
| Willensmagier | 10 | Willenslehrling | Glut | 21 | 1 | 11 | 7 | 7 | 4 | 7 | 4 | 3 | 90 | 5 |
| Willensmagier | 25 | Flammenrufer | Flamme | 30 | 2 | 20 | 11 | 12 | 8 | 12 | 7 | 5 | 89 | 9 |
| Willensmagier | 38 | Willensschmied | Lohe | 39 | 6 | 26 | 14 | 14 | 15 | 16 | 10 | 7 | 87 | 17 |
| Willensmagier | 45 | Willensschmied | Lohe | 42 | 7 | 29 | 16 | 16 | 16 | 18 | 11 | 9 | 88 | 18 |
| Feldheiler | 1 | Novize | Heilstab | 17 | 1 | 6 | 5 | 5 | 2 | 4 | 3 | 3 | – | – |
| Feldheiler | 10 | Pfleger | Heilstab | 21 | 1 | 9 | 7 | 7 | 2 | 9 | 4 | 5 | – | – |
| Feldheiler | 25 | Heiler | Genesungsstab | 29 | 2 | 17 | 11 | 11 | 4 | 17 | 8 | 8 | – | – |
| Feldheiler | 38 | Lichtträger | Fernheilstab | 37 | 2 | 24 | 14 | 14 | 5 | 24 | 12 | 11 | – | – |
| Feldheiler | 45 | Lichtträger | Fernheilstab | 40 | 3 | 26 | 16 | 16 | 6 | 27 | 13 | 13 | – | – |
| Treibender | 1 | Wunschloser | Leere Hände | 22 | 5 | 0 | 2 | 4 | 2 | 0 | 0 | 2 | 84 | 2 |
| Treibender | 10 | Wunschloser | Leere Hände | 28 | 7 | 0 | 2 | 5 | 3 | 0 | 0 | 2 | 85 | 2 |
| Treibender | 25 | Wunschloser | Leere Hände | 38 | 12 | 0 | 4 | 8 | 5 | 1 | 0 | 4 | 88 | 4 |
| Treibender | 38 | Wunschloser | Leere Hände | 47 | 16 | 0 | 5 | 11 | 7 | 1 | 0 | 5 | 91 | 5 |
| Treibender | 45 | Wunschloser | Leere Hände | 52 | 18 | 0 | 6 | 12 | 8 | 2 | 0 | 6 | 92 | 6 |
| Zehrer | 1 | Wunschloser | Leere Hände | 24 | 7 | 0 | 4 | 5 | 3 | 1 | 0 | 4 | 85 | 2 |
| Zehrer | 10 | Wunschloser | Leere Hände | 30 | 10 | 0 | 5 | 7 | 4 | 1 | 0 | 5 | 87 | 3 |
| Zehrer | 25 | Wunschloser | Leere Hände | 40 | 15 | 0 | 7 | 11 | 7 | 3 | 0 | 7 | 91 | 5 |
| Zehrer | 38 | Wunschloser | Leere Hände | 49 | 19 | 0 | 9 | 14 | 10 | 4 | 0 | 9 | 94 | 7 |
| Zehrer | 45 | Wunschloser | Leere Hände | 54 | 22 | 0 | 10 | 16 | 11 | 5 | 0 | 10 | 96 | 8 |
| Hohlgänger | 1 | Wunschloser | Sog | 28 | 8 | 4 | 5 | 6 | 4 | 3 | 0 | 5 | 83 | 3 |
| Hohlgänger | 10 | Wunschloser | Sog | 34 | 11 | 5 | 6 | 8 | 6 | 4 | 0 | 6 | 84 | 4 |
| Hohlgänger | 25 | Wunschloser | Sog | 46 | 16 | 8 | 9 | 12 | 10 | 6 | 0 | 9 | 86 | 6 |
| Hohlgänger | 38 | Wunschloser | Sog | 55 | 20 | 11 | 12 | 15 | 13 | 8 | 0 | 12 | 87 | 7 |
| Hohlgänger | 45 | Wunschloser | Sog | 61 | 23 | 12 | 13 | 17 | 15 | 9 | 0 | 13 | 88 | 8 |
| Wunschbrunnen | 1 | Wunschloser | Sog | 40 | 4 | 8 | 2 | 6 | 5 | 6 | 0 | 2 | 83 | 3 |
| Wunschbrunnen | 10 | Wunschloser | Sog | 49 | 5 | 11 | 2 | 8 | 7 | 8 | 0 | 2 | 84 | 4 |
| Wunschbrunnen | 25 | Wunschloser | Sog | 64 | 8 | 16 | 4 | 12 | 11 | 12 | 0 | 4 | 86 | 6 |
| Wunschbrunnen | 38 | Wunschloser | Sog | 77 | 11 | 20 | 5 | 15 | 14 | 15 | 0 | 5 | 87 | 7 |
| Wunschbrunnen | 45 | Wunschloser | Sog | 84 | 12 | 23 | 6 | 17 | 16 | 17 | 0 | 6 | 88 | 8 |
| Willenloser Rekrut | 1 | Willenloser | Eisenlanze | 20 | 6 | 0 | 4 | 5 | 4 | 0 | 0 | 0 | 85 | 2 |
| Willenloser Rekrut | 10 | Willenloser | Eisenlanze | 24 | 9 | 0 | 5 | 7 | 6 | 0 | 0 | 0 | 87 | 3 |
| Willenloser Rekrut | 25 | Willenloser | Eisenlanze | 33 | 14 | 0 | 8 | 12 | 10 | 1 | 0 | 3 | 92 | 6 |
| Willenloser Rekrut | 38 | Willenloser | Eisenlanze | 40 | 18 | 0 | 11 | 16 | 13 | 1 | 0 | 7 | 96 | 8 |
| Willenloser Rekrut | 45 | Willenloser | Eisenlanze | 44 | 21 | 0 | 12 | 18 | 15 | 2 | 0 | 9 | 98 | 9 |
| Vollzieher | 1 | Willenloser | Eisenaxt | 23 | 7 | 0 | 5 | 6 | 5 | 0 | 0 | 0 | 76 | 3 |
| Vollzieher | 10 | Willenloser | Eisenaxt | 28 | 10 | 0 | 6 | 8 | 7 | 0 | 0 | 0 | 78 | 4 |
| Vollzieher | 25 | Willenloser | Stahlaxt | 37 | 16 | 0 | 9 | 13 | 12 | 1 | 0 | 0 | 78 | 6 |
| Vollzieher | 38 | Willenloser | Silberaxt | 45 | 21 | 0 | 12 | 17 | 16 | 1 | 0 | 4 | 82 | 8 |
| Vollzieher | 45 | Willenloser | Silberaxt | 49 | 24 | 0 | 13 | 19 | 18 | 2 | 0 | 5 | 84 | 9 |
| Eiserner | 1 | Eiserner Willenloser | Eisenlanze | 26 | 8 | 0 | 2 | 5 | 9 | 0 | 0 | 0 | 85 | 2 |
| Eiserner | 10 | Eiserner Willenloser | Eisenlanze | 32 | 11 | 0 | 2 | 7 | 13 | 0 | 0 | 0 | 87 | 3 |
| Eiserner | 25 | Eiserner Willenloser | Stahllanze | 44 | 17 | 0 | 4 | 11 | 19 | 1 | 0 | 0 | 86 | 5 |
| Eiserner | 38 | Eiserner Willenloser | Silberlanze | 53 | 22 | 0 | 5 | 14 | 25 | 1 | 0 | 2 | 89 | 7 |
| Eiserner | 45 | Eiserner Willenloser | Silberlanze | 59 | 25 | 0 | 6 | 16 | 28 | 2 | 0 | 4 | 91 | 8 |
| Gefäß | 1 | Willenloser | Eisenaxt | 38 | 9 | 0 | 4 | 6 | 8 | 2 | 0 | 0 | 76 | 3 |
| Gefäß | 10 | Willenloser | Eisenaxt | 47 | 13 | 0 | 5 | 8 | 11 | 2 | 0 | 0 | 78 | 4 |
| Gefäß | 25 | Willenloser | Stahlaxt | 62 | 19 | 0 | 7 | 13 | 17 | 4 | 0 | 0 | 78 | 6 |
| Gefäß | 38 | Willenloser | Silberaxt | 75 | 25 | 0 | 9 | 17 | 22 | 5 | 0 | 2 | 82 | 8 |
| Gefäß | 45 | Willenloser | Silberaxt | 82 | 28 | 0 | 10 | 19 | 25 | 6 | 0 | 3 | 84 | 9 |
| Stille Hand | 1 | Stille Hand | Stiller Dolch | 17 | 5 | 2 | 7 | 7 | 2 | 2 | 3 | 6 | 102 | 15 |
| Stille Hand | 10 | Stille Hand | Stiller Dolch | 21 | 7 | 2 | 10 | 10 | 3 | 3 | 4 | 9 | 105 | 17 |
| Stille Hand | 25 | Stille Hand | Stiller Dolch | 27 | 12 | 4 | 15 | 15 | 5 | 5 | 7 | 15 | 110 | 21 |
| Stille Hand | 38 | Stille Hand | Stiller Dolch | 33 | 16 | 5 | 19 | 19 | 7 | 7 | 10 | 19 | 114 | 24 |
| Stille Hand | 45 | Stille Hand | Stiller Dolch | 36 | 18 | 6 | 22 | 22 | 8 | 8 | 11 | 22 | 117 | 26 |
| Erfahrene Stille Hand | 1 | Stille Hand | Stiller Dolch | 20 | 6 | 3 | 8 | 8 | 3 | 3 | 4 | 7 | 103 | 16 |
| Erfahrene Stille Hand | 10 | Stille Hand | Stiller Dolch | 24 | 9 | 4 | 11 | 11 | 4 | 4 | 6 | 10 | 106 | 18 |
| Erfahrene Stille Hand | 25 | Stille Hand | Killerschwert | 32 | 14 | 6 | 17 | 17 | 7 | 7 | 10 | 13 | 97 | 43 |
| Erfahrene Stille Hand | 38 | Stille Hand | Killerschwert | 38 | 18 | 8 | 22 | 22 | 10 | 10 | 13 | 19 | 102 | 47 |
| Erfahrene Stille Hand | 45 | Stille Hand | Killerschwert | 42 | 21 | 9 | 25 | 25 | 11 | 11 | 15 | 23 | 105 | 50 |
| Verhüllter Mund | 1 | Stille Hand | Flamme | 24 | 2 | 8 | 6 | 7 | 3 | 7 | 5 | 0 | 86 | 6 |
| Verhüllter Mund | 10 | Stille Hand | Flamme | 29 | 2 | 11 | 8 | 9 | 4 | 10 | 7 | 2 | 88 | 8 |
| Verhüllter Mund | 25 | Stille Hand | Flamme | 38 | 4 | 17 | 12 | 14 | 6 | 15 | 11 | 6 | 92 | 12 |
| Verhüllter Mund | 38 | Stille Hand | Lohe | 46 | 5 | 22 | 15 | 18 | 8 | 19 | 14 | 8 | 91 | 21 |
| Verhüllter Mund | 45 | Stille Hand | Lohe | 50 | 6 | 25 | 17 | 20 | 9 | 22 | 16 | 10 | 93 | 23 |
| Geschriebener Soldat | 1 | Geschriebener | Drehbuchklinge | 22 | 7 | 0 | 5 | 8 | 5 | 2 | 0 | 1 | 98 | 4 |
| Geschriebener Soldat | 10 | Geschriebener | Drehbuchklinge | 26 | 10 | 0 | 7 | 11 | 7 | 2 | 0 | 4 | 101 | 5 |
| Geschriebener Soldat | 25 | Geschriebener | Drehbuchklinge | 35 | 15 | 0 | 11 | 17 | 11 | 4 | 0 | 9 | 107 | 8 |
| Geschriebener Soldat | 38 | Geschriebener | Drehbuchklinge | 42 | 19 | 0 | 14 | 22 | 14 | 5 | 0 | 12 | 112 | 11 |
| Geschriebener Soldat | 45 | Geschriebener | Drehbuchklinge | 46 | 22 | 0 | 16 | 25 | 16 | 6 | 0 | 15 | 115 | 12 |
| Vollstrecker | 1 | Geschriebener | Stahllanze | 26 | 9 | 0 | 6 | 9 | 6 | 3 | 0 | 0 | 84 | 4 |
| Vollstrecker | 10 | Geschriebener | Stahllanze | 31 | 12 | 0 | 8 | 12 | 8 | 4 | 0 | 0 | 87 | 6 |
| Vollstrecker | 25 | Geschriebener | Stahllanze | 41 | 18 | 0 | 12 | 18 | 13 | 6 | 0 | 5 | 93 | 9 |
| Vollstrecker | 38 | Geschriebener | Silberlanze | 50 | 23 | 0 | 15 | 23 | 17 | 8 | 0 | 10 | 98 | 11 |
| Vollstrecker | 45 | Geschriebener | Silberlanze | 54 | 26 | 0 | 17 | 26 | 19 | 9 | 0 | 13 | 101 | 13 |
| Gewissheitswächter | 1 | Gepanzerter Geschriebener | Stahllanze | 34 | 9 | 0 | 3 | 8 | 10 | 5 | 0 | 0 | 83 | 4 |
| Gewissheitswächter | 10 | Gepanzerter Geschriebener | Stahllanze | 42 | 12 | 0 | 3 | 11 | 14 | 6 | 0 | 0 | 86 | 5 |
| Gewissheitswächter | 25 | Gepanzerter Geschriebener | Stahllanze | 55 | 18 | 0 | 5 | 16 | 20 | 9 | 0 | 0 | 91 | 8 |
| Gewissheitswächter | 38 | Gepanzerter Geschriebener | Silberlanze | 67 | 23 | 0 | 6 | 20 | 26 | 12 | 0 | 3 | 95 | 10 |
| Gewissheitswächter | 45 | Gepanzerter Geschriebener | Silberlanze | 73 | 26 | 0 | 7 | 23 | 29 | 13 | 0 | 5 | 98 | 11 |
| Traumfresser | 1 | Traumfresser | Sog | 16 | 0 | 6 | 7 | 6 | 1 | 6 | 2 | 7 | 84 | 4 |
| Traumfresser | 10 | Traumfresser | Sog | 19 | 0 | 9 | 9 | 8 | 1 | 9 | 3 | 9 | 85 | 5 |
| Traumfresser | 25 | Traumfresser | Sog | 25 | 0 | 14 | 14 | 13 | 2 | 14 | 5 | 14 | 89 | 9 |
| Traumfresser | 38 | Traumfresser | Sog | 30 | 0 | 18 | 18 | 17 | 2 | 18 | 7 | 18 | 92 | 12 |
| Traumfresser | 45 | Traumfresser | Sog | 33 | 0 | 21 | 20 | 19 | 3 | 21 | 8 | 20 | 93 | 13 |
