# Balance-Bericht

> Erzeugt mit `npm run balance` am 2026-12-07. **Nicht von Hand bearbeiten.**
> Durchschnittsfiguren (Erwartungswert des Wachstums, ohne Fähigkeiten und Kampfkünste) gegen Standard-Gegner derselben Stufe auf Ebene.

## Annahmen

- **Stufe je Klassenstufe:** grund Lv 1 · anfaenger Lv 10 · spezialist Lv 25 · fortgeschritten Lv 38 · meister Lv 45
- **Persönliche Werte:** physische Klassen {"hp":22,"str":7,"mag":4,"spd":7,"dex":6,"def":6,"res":4,"lck":4,"cha":4}, magische {"hp":20,"str":4,"mag":8,"spd":6,"dex":5,"def":4,"res":7,"lck":5,"cha":4}
- **Persönliches Wachstum (350 %):** physisch {"hp":80,"str":55,"mag":5,"spd":50,"dex":45,"def":40,"res":20,"lck":35,"cha":20}, magisch {"hp":60,"str":5,"mag":60,"spd":40,"dex":40,"def":20,"res":50,"lck":45,"cha":30}, plus Klassenwachstum
- **Waffen:** Eisen unter Lv 20, Stahl ab Lv 20, Silber ab Lv 35 (erste Waffenart der Klasse mit Angriff)
- **Gegner:** soldat, soeldner, kaempfer, bogenschuetze, ritter, flieger, wunschmagier, willensmagier (je auf derselben Stufe; nur Gegner, die es auf dieser Stufe schon gibt – Ritter und Flieger ab Lv 5). Helden und Gegner tragen ihre Klassenfähigkeit, Gegner zusätzlich ihre Vorlagen-Fähigkeiten; Meisterungen und Kampfkünste nicht.
- **Tausche** = Schlagabtausche bis zum Sieg, wenn alles trifft und nichts kritisch trifft. Ziel: Held besiegt Standard-Gegner in **1–2**, Gegner braucht gegen den Helden **3–5**.

## Klassen gegen Standard-Gegner

| Klasse | Stufe | Lv | HP | Atk | AT | Treffer | Ausw. | Def/Res | Ø Treffer % | Ø Schaden | Ø Tausche bis Sieg | Ø Gegner-Treffer % | Ø Tausche bis Niederlage | Ungefährdet durch | ×2 gegen |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Rekrut | grund | 1 | 22 | 12 | 3 | 96 | 5 | 6/4 | 94 | 8.7 | 2.7 | 83 | 4.0 | – | – |
| Novize | grund | 1 | 20 | 12 | 3 | 95 | 5 | 4/7 | 93 | 10.0 | 2.5 | 83 | 3.8 | – | – |
| Klingenläufer | anfaenger | 10 | 30 | 16 | 11 | 101 | 15 | 9/5 | 95 | 9.6 | 2.0 | 76 | 3.9 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Speerträger | anfaenger | 10 | 31 | 18 | 6 | 91 | 9 | 12/5 | 85 | 11.6 | 2.9 | 82 | 6.3 | – | Kämpfer |
| Axtkämpfer | anfaenger | 10 | 33 | 23 | 3 | 81 | 6 | 10/5 | 75 | 16.6 | 2.3 | 85 | 4.3 | – | – |
| Jäger | anfaenger | 10 | 30 | 17 | 9 | 98 | 12 | 9/5 | 92 | 10.6 | 2.1 | 79 | 3.9 | – | Soldat, Kämpfer, Ritter, Flieger, Wunschmagier, Willensmagier |
| Faustkämpfer | anfaenger | 10 | 31 | 16 | 13 | 106 | 16 | 9/5 | 99 | 9.6 | 1.9 | 75 | 4.0 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Wunschlehrling | anfaenger | 10 | 25 | 19 | 6 | 99 | 11 | 5/12 | 93 | 15.3 | 1.9 | 80 | 3.6 | – | Kämpfer |
| Willenslehrling | anfaenger | 10 | 25 | 20 | 5 | 93 | 9 | 7/12 | 87 | 16.3 | 1.9 | 82 | 3.8 | – | Kämpfer |
| Pfleger | anfaenger | 10 | – | – | – | – | – | – | – | – | – | – | – | – | (kein Angriff) |
| Sänger | anfaenger | 10 | 25 | 17 | 8 | 99 | 13 | 5/11 | 93 | 13.3 | 1.9 | 78 | 3.4 | – | Soldat, Kämpfer, Ritter, Flieger, Willensmagier |
| Klingentänzer | spezialist | 25 | 45 | 30 | 21 | 108 | 28 | 15/8 | 95 | 18.8 | 1.6 | 67 | 3.9 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Späher | spezialist | 25 | 44 | 29 | 18 | 108 | 26 | 15/8 | 95 | 17.8 | 1.6 | 69 | 3.4 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Wächter | spezialist | 25 | 49 | 32 | 11 | 93 | 17 | 24/7 | 81 | 21.9 | 1.9 | 78 | 26.3 | Söldner, Flieger | Soldat, Kämpfer, Willensmagier |
| Reiter | spezialist | 25 | 46 | 33 | 17 | 93 | 23 | 18/8 | 81 | 22.9 | 1.4 | 72 | 3.6 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Sturmbrecher | spezialist | 25 | 52 | 39 | 12 | 83 | 18 | 17/8 | 74 | 27.8 | 1.6 | 77 | 4.5 | – | Soldat, Kämpfer, Wunschmagier, Willensmagier |
| Schütze | spezialist | 25 | 44 | 33 | 18 | 104 | 24 | 15/8 | 96 | 24.0 | 1.4 | 71 | 3.4 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Mönch | spezialist | 25 | 45 | 30 | 25 | 107 | 31 | 17/10 | 95 | 18.8 | 1.6 | 61 | 4.3 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Schwingenreiter | spezialist | 25 | 44 | 30 | 20 | 94 | 26 | 13/15 | 82 | 19.9 | 1.5 | 69 | 3.1 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Wunschweber | spezialist | 25 | 39 | 37 | 11 | 102 | 20 | 9/22 | 90 | 28.9 | 1.6 | 75 | 3.5 | – | Soldat, Kämpfer, Willensmagier |
| Flammenrufer | spezialist | 25 | 40 | 38 | 10 | 95 | 17 | 14/21 | 86 | 29.9 | 1.8 | 78 | 3.4 | – | Soldat, Kämpfer |
| Heiler | spezialist | 25 | 39 | 34 | 11 | 100 | 19 | 9/26 | 88 | 25.9 | 1.6 | 76 | 5.0 | – | Soldat, Kämpfer, Willensmagier |
| Stimme | spezialist | 25 | 40 | 30 | 15 | 101 | 24 | 9/19 | 89 | 21.9 | 1.8 | 71 | 3.1 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Wunschmagier, Willensmagier |
| Sternendeuter | spezialist | 25 | 39 | 35 | 11 | 103 | 22 | 9/23 | 94 | 26.9 | 1.6 | 73 | 3.8 | – | Soldat, Kämpfer, Willensmagier |
| Schwertmeister | fortgeschritten | 38 | 58 | 43 | 37 | 112 | 46 | 20/11 | 91 | 26.3 | 1.5 | 52 | 2.8 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Schattenklinge | fortgeschritten | 38 | 56 | 42 | 37 | 108 | 48 | 20/11 | 87 | 25.3 | 1.5 | 50 | 2.8 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Bastion | fortgeschritten | 38 | 67 | 45 | 20 | 100 | 28 | 33/13 | 79 | 29.9 | 1.8 | 70 | 18.3 | Söldner | Soldat, Kämpfer, Wunschmagier, Willensmagier |
| Eidritter | fortgeschritten | 38 | 63 | 45 | 26 | 100 | 34 | 29/16 | 79 | 29.9 | 1.4 | 64 | 4.1 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Kriegsherr | fortgeschritten | 38 | 69 | 56 | 23 | 90 | 31 | 24/11 | 74 | 39.3 | 1.3 | 67 | 4.1 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Scharfschütze | fortgeschritten | 38 | 56 | 47 | 28 | 111 | 37 | 21/11 | 98 | 33.5 | 1.5 | 61 | 2.8 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Großmeister | fortgeschritten | 38 | 58 | 46 | 36 | 107 | 44 | 23/14 | 91 | 29.3 | 1.4 | 54 | 3.5 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Greifenreiter | fortgeschritten | 38 | 62 | 52 | 25 | 90 | 33 | 24/13 | 69 | 35.3 | 1.3 | 65 | 3.5 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Wunschwirker | fortgeschritten | 38 | 50 | 55 | 14 | 102 | 26 | 13/33 | 81 | 42.8 | 1.8 | 72 | 2.6 | – | Wunschmagier, Willensmagier |
| Willensschmied | fortgeschritten | 38 | 52 | 53 | 13 | 95 | 23 | 22/28 | 74 | 40.8 | 2.0 | 75 | 2.6 | – | – |
| Lichtträger | fortgeschritten | 38 | 50 | 51 | 14 | 101 | 25 | 13/39 | 80 | 38.8 | 1.8 | 73 | 5.4 | – | Wunschmagier, Willensmagier |
| Erste Stimme | fortgeschritten | 38 | 51 | 44 | 21 | 101 | 33 | 13/25 | 80 | 31.8 | 1.5 | 65 | 2.3 | – | Soldat, Kämpfer, Ritter, Wunschmagier, Willensmagier |
| Sternenleser | fortgeschritten | 38 | 50 | 51 | 14 | 105 | 29 | 13/30 | 89 | 38.8 | 1.8 | 69 | 2.4 | – | Wunschmagier, Willensmagier |
| Klingenheilige | meister | 45 | 68 | 49 | 45 | 120 | 56 | 23/12 | 95 | 30.5 | 1.4 | 45 | 3.5 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Ungesehene | meister | 45 | 66 | 48 | 45 | 113 | 60 | 23/12 | 88 | 29.5 | 1.5 | 41 | 3.3 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Unbeugsamer | meister | 45 | 80 | 51 | 27 | 104 | 36 | 40/16 | 79 | 34.1 | 1.4 | 65 | 8.5 | Soldat, Söldner, Bogenschütze, Ritter | Soldat, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Erster Ritter | meister | 45 | 75 | 51 | 32 | 104 | 41 | 36/22 | 79 | 34.1 | 1.4 | 60 | 6.8 | – | Soldat, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Sternenschütze | meister | 45 | 65 | 55 | 34 | 118 | 45 | 23/12 | 100 | 39.8 | 1.4 | 56 | 3.3 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Himmelswacht | meister | 45 | 67 | 55 | 40 | 104 | 49 | 28/20 | 79 | 38.1 | 1.3 | 45 | 3.9 | – | Soldat, Söldner, Kämpfer, Bogenschütze, Ritter, Flieger, Wunschmagier, Willensmagier |
| Weltenweber | meister | 45 | 57 | 64 | 17 | 107 | 31 | 14/41 | 82 | 50.0 | 1.8 | 70 | 4.9 | – | Wunschmagier, Willensmagier |
| Flammenherz | meister | 45 | 60 | 64 | 17 | 98 | 29 | 26/33 | 80 | 50.0 | 1.8 | 72 | 3.1 | – | Wunschmagier, Willensmagier |

## Auffälligkeiten

- **Erste Stimme** (Lv 38) fällt im Schnitt nach 2.3 Tauschen (Ziel 3–5).
- **Sternenleser** (Lv 38) fällt im Schnitt nach 2.4 Tauschen (Ziel 3–5).

## Erben (One-Shot) gegen die Gegner des One-Shots

Vorgefertigte Figuren (`packages/content/src/data/erben.ts`) mit allen Fähigkeiten, gegen die Gegner des One-Shots auf ihrer Begegnungsstufe. Erben sind nicht vorhersehbar (sonst wirkt „Das Drehbuch kennt dich“: +30 Treffer).

| Erbe | Klasse | HP | Str | Mag | Spd | Dex | Def | Res | Lck | Cha | AT | Ausw. | Wissen | Weisheit | Wille | Wunsch |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Ysolde | Erste Stimme | 49 | 5 | 28 | 27 | 20 | 11 | 22 | 20 | 45 | 21 | 31 | 20 | 18 | 7 | 31 |
| Bram | Bastion | 68 | 35 | 5 | 7 | 21 | 42 | 15 | 13 | 15 | 5 | 11 | 10 | 12 | 33 | 12 |
| Nima | Scharfschütze | 47 | 21 | 17 | 36 | 42 | 12 | 11 | 24 | 9 | 36 | 48 | 23 | 16 | 16 | 13 |
| Tavi | Sternenleser | 51 | 5 | 40 | 17 | 17 | 13 | 32 | 35 | 15 | 11 | 28 | 24 | 32 | 8 | 19 |

| Erbe | Waffe | Gegner | Treffer % | Schaden | ×2 | Tausche bis Sieg | Gegner-Treffer % | Tausche bis Niederlage |
|---|---|---|---|---|---|---|---|---|
| Ysolde | Morgenlicht | Geschriebener Soldat Lv 35 | 90 | 43 | ja | 1.0 | 80 | 3.0 |
| Ysolde | Morgenlicht | Geschriebener Brecher Lv 36 | 93 | 43 | ja | 1.0 | 53 | 2.0 |
| Ysolde | Morgenlicht | Vollstrecker Lv 40 | 86 | 40 | – | 2.0 | 79 | 2.0 |
| Ysolde | Morgenlicht | Gewissheitswächter Lv 41 | 96 | 35 | ja | 2.0 | 65 | 2.0 |
| Ysolde | Morgenlicht | Der Herold der Stille Lv 43 | 73 | 7 | – | 13.0 | 78 | 3.0 |
| Bram | Jorins Großschwert | Geschriebener Soldat Lv 35 | 86 | 32 | – | 2.0 | 100 | ∞ |
| Bram | Jorins Großschwert | Geschriebener Brecher Lv 36 | 89 | 31 | – | 2.0 | 73 | 4.0 |
| Bram | Jorins Großschwert | Vollstrecker Lv 40 | 82 | 27 | – | 3.0 | 99 | ∞ |
| Bram | Jorins Großschwert | Gewissheitswächter Lv 41 | 92 | 14 | – | 6.0 | 85 | 7.0 |
| Bram | Jorins Großschwert | Der Herold der Stille Lv 43 | 69 | 22 | – | 5.0 | 98 | 2.0 |
| Nima | Seelenbogen | Geschriebener Soldat Lv 35 | 100 | 25 | ja | 1.0 | 60 | 3.0 |
| Nima | Seelenbogen | Geschriebener Brecher Lv 36 | 100 | 24 | ja | 2.0 | 33 | 2.0 |
| Nima | Seelenbogen | Vollstrecker Lv 40 | 100 | 20 | ja | 2.0 | 59 | 2.0 |
| Nima | Seelenbogen | Gewissheitswächter Lv 41 | 100 | 7 | ja | 6.0 | 45 | 2.0 |
| Nima | Seelenbogen | Der Herold der Stille Lv 43 | 100 | 15 | ja | 3.0 | 58 | 2.0 |
| Tavi | Morgenlicht | Geschriebener Soldat Lv 35 | 100 | 55 | – | 1.0 | 83 | 2.0 |
| Tavi | Morgenlicht | Geschriebener Brecher Lv 36 | 100 | 55 | – | 1.0 | 56 | 2.0 |
| Tavi | Morgenlicht | Vollstrecker Lv 40 | 97 | 52 | – | 2.0 | 82 | 1.0 |
| Tavi | Morgenlicht | Gewissheitswächter Lv 41 | 100 | 47 | – | 2.0 | 68 | 2.0 |
| Tavi | Morgenlicht | Der Herold der Stille Lv 43 | 84 | 19 | – | 5.0 | 81 | 2.0 |

## Gegner je Stufe

| Gegner | Lv | Klasse | Waffe | HP | Str | Mag | Spd | Dex | Def | Res | Lck | AT | Treffer | Krit |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Soldat | 1 | Rekrut | Eisenlanze | 20 | 6 | 1 | 5 | 5 | 4 | 1 | 2 | 0 | 85 | 3 |
| Soldat | 10 | Speerträger | Eisenlanze | 28 | 11 | 1 | 8 | 9 | 9 | 2 | 3 | 3 | 89 | 6 |
| Soldat | 25 | Wächter | Stahllanze | 44 | 19 | 2 | 11 | 16 | 18 | 3 | 6 | 6 | 91 | 11 |
| Soldat | 38 | Bastion | Silberlanze | 57 | 27 | 2 | 14 | 22 | 25 | 8 | 9 | 13 | 97 | 15 |
| Soldat | 45 | Bastion | Silberlanze | 63 | 30 | 3 | 17 | 25 | 28 | 9 | 10 | 17 | 100 | 17 |
| Söldner | 1 | Rekrut | Eisenschwert | 20 | 6 | 1 | 5 | 5 | 4 | 1 | 2 | 1 | 95 | 3 |
| Söldner | 10 | Klingenläufer | Eisenschwert | 27 | 10 | 1 | 11 | 9 | 6 | 2 | 4 | 8 | 99 | 6 |
| Söldner | 25 | Klingentänzer | Stahlschwert | 42 | 18 | 2 | 19 | 18 | 10 | 4 | 8 | 14 | 103 | 13 |
| Söldner | 38 | Schwertmeister | Silberschwert | 54 | 26 | 2 | 28 | 25 | 13 | 6 | 12 | 26 | 105 | 18 |
| Söldner | 45 | Schwertmeister | Silberschwert | 60 | 29 | 3 | 31 | 28 | 15 | 7 | 13 | 29 | 108 | 20 |
| Kämpfer | 1 | Rekrut | Eisenaxt | 23 | 7 | 1 | 5 | 5 | 4 | 1 | 2 | 0 | 75 | 3 |
| Kämpfer | 10 | Axtkämpfer | Eisenaxt | 34 | 14 | 1 | 6 | 9 | 7 | 2 | 3 | 0 | 79 | 6 |
| Kämpfer | 25 | Sturmbrecher | Stahlaxt | 53 | 26 | 2 | 12 | 16 | 12 | 4 | 6 | 4 | 81 | 11 |
| Kämpfer | 38 | Kriegsherr | Silberaxt | 70 | 36 | 2 | 16 | 22 | 17 | 6 | 10 | 11 | 87 | 16 |
| Kämpfer | 45 | Kriegsherr | Silberaxt | 76 | 40 | 3 | 18 | 25 | 19 | 7 | 11 | 14 | 90 | 18 |
| Bogenschütze | 1 | Rekrut | Eisenbogen | 20 | 6 | 1 | 5 | 5 | 4 | 1 | 2 | 1 | 90 | 3 |
| Bogenschütze | 10 | Jäger | Eisenbogen | 27 | 10 | 1 | 9 | 12 | 5 | 2 | 3 | 6 | 97 | 7 |
| Bogenschütze | 25 | Schütze | Stahlbogen | 41 | 19 | 2 | 15 | 23 | 8 | 4 | 7 | 11 | 103 | 15 |
| Bogenschütze | 38 | Scharfschütze | Silberbogen | 52 | 27 | 2 | 20 | 33 | 12 | 6 | 11 | 19 | 108 | 22 |
| Bogenschütze | 45 | Scharfschütze | Silberbogen | 58 | 30 | 3 | 23 | 37 | 13 | 7 | 12 | 23 | 112 | 24 |
| Ritter | 10 | Speerträger | Eisenlanze | 30 | 11 | 1 | 8 | 9 | 10 | 2 | 3 | 3 | 89 | 6 |
| Ritter | 25 | Reiter | Stahllanze | 44 | 19 | 2 | 16 | 16 | 16 | 4 | 6 | 9 | 91 | 11 |
| Ritter | 38 | Eidritter | Silberlanze | 57 | 27 | 2 | 21 | 22 | 22 | 9 | 9 | 17 | 97 | 15 |
| Ritter | 45 | Eidritter | Silberlanze | 63 | 30 | 3 | 24 | 25 | 25 | 10 | 10 | 21 | 100 | 17 |
| Flieger | 10 | Speerträger | Eisenlanze | 28 | 11 | 1 | 9 | 9 | 7 | 4 | 3 | 4 | 89 | 6 |
| Flieger | 25 | Schwingenreiter | Stahllanze | 41 | 17 | 2 | 20 | 17 | 7 | 13 | 6 | 13 | 92 | 11 |
| Flieger | 38 | Greifenreiter | Silberaxt | 54 | 28 | 2 | 26 | 22 | 15 | 15 | 9 | 19 | 87 | 15 |
| Flieger | 45 | Greifenreiter | Silberaxt | 60 | 31 | 3 | 29 | 25 | 16 | 18 | 10 | 23 | 90 | 17 |
| Wunschmagier | 1 | Novize | Funke | 17 | 1 | 6 | 5 | 5 | 2 | 4 | 3 | 2 | 94 | 4 |
| Wunschmagier | 10 | Wunschlehrling | Funke | 22 | 1 | 12 | 8 | 8 | 3 | 8 | 6 | 5 | 97 | 7 |
| Wunschmagier | 25 | Wunschweber | Lichtstrahl | 36 | 2 | 22 | 13 | 14 | 6 | 16 | 11 | 8 | 97 | 17 |
| Wunschmagier | 38 | Wunschwirker | Morgenlicht | 47 | 2 | 31 | 17 | 19 | 9 | 24 | 15 | 10 | 97 | 22 |
| Wunschmagier | 45 | Wunschwirker | Morgenlicht | 51 | 3 | 34 | 20 | 22 | 10 | 27 | 17 | 13 | 99 | 24 |
| Willensmagier | 1 | Novize | Glut | 17 | 1 | 6 | 5 | 5 | 2 | 4 | 3 | 1 | 89 | 4 |
| Willensmagier | 10 | Willenslehrling | Glut | 22 | 1 | 12 | 8 | 8 | 4 | 8 | 5 | 4 | 91 | 6 |
| Willensmagier | 25 | Flammenrufer | Flamme | 37 | 2 | 22 | 13 | 14 | 10 | 14 | 9 | 7 | 91 | 11 |
| Willensmagier | 38 | Willensschmied | Lohe | 49 | 6 | 30 | 17 | 17 | 16 | 19 | 12 | 10 | 89 | 19 |
| Willensmagier | 45 | Willensschmied | Lohe | 53 | 7 | 33 | 20 | 20 | 17 | 22 | 14 | 13 | 92 | 22 |
| Feldheiler | 1 | Novize | Heilstab | 17 | 1 | 6 | 5 | 5 | 2 | 4 | 3 | 3 | – | – |
| Feldheiler | 10 | Pfleger | Heilstab | 22 | 1 | 10 | 8 | 8 | 3 | 10 | 5 | 6 | – | – |
| Feldheiler | 25 | Heiler | Genesungsstab | 36 | 2 | 19 | 13 | 13 | 6 | 19 | 10 | 10 | – | – |
| Feldheiler | 38 | Lichtträger | Fernheilstab | 47 | 2 | 27 | 17 | 17 | 9 | 28 | 14 | 14 | – | – |
| Feldheiler | 45 | Lichtträger | Fernheilstab | 51 | 3 | 30 | 20 | 20 | 10 | 31 | 16 | 17 | – | – |
| Treibender | 1 | Wunschloser | Leere Hände | 22 | 5 | 0 | 2 | 4 | 2 | 0 | 0 | 2 | 84 | 2 |
| Treibender | 10 | Wunschloser | Leere Hände | 30 | 8 | 0 | 3 | 6 | 3 | 0 | 0 | 3 | 86 | 3 |
| Treibender | 25 | Wunschloser | Leere Hände | 44 | 14 | 0 | 5 | 10 | 6 | 1 | 0 | 5 | 90 | 5 |
| Treibender | 38 | Wunschloser | Leere Hände | 57 | 19 | 0 | 7 | 13 | 9 | 1 | 0 | 7 | 93 | 6 |
| Treibender | 45 | Wunschloser | Leere Hände | 63 | 22 | 0 | 8 | 15 | 10 | 2 | 0 | 8 | 95 | 7 |
| Zehrer | 1 | Wunschloser | Leere Hände | 24 | 7 | 0 | 4 | 5 | 3 | 1 | 0 | 4 | 85 | 2 |
| Zehrer | 10 | Wunschloser | Leere Hände | 32 | 11 | 0 | 5 | 8 | 5 | 2 | 0 | 5 | 88 | 4 |
| Zehrer | 25 | Wunschloser | Leere Hände | 46 | 17 | 0 | 8 | 13 | 9 | 4 | 0 | 8 | 93 | 6 |
| Zehrer | 38 | Wunschloser | Leere Hände | 59 | 23 | 0 | 11 | 17 | 12 | 6 | 0 | 11 | 97 | 8 |
| Zehrer | 45 | Wunschloser | Leere Hände | 65 | 26 | 0 | 12 | 20 | 14 | 7 | 0 | 12 | 100 | 10 |
| Hohlgänger | 1 | Wunschloser | Sog | 28 | 8 | 4 | 5 | 6 | 4 | 3 | 0 | 5 | 83 | 3 |
| Hohlgänger | 10 | Wunschloser | Sog | 37 | 12 | 6 | 7 | 9 | 7 | 4 | 0 | 7 | 84 | 4 |
| Hohlgänger | 25 | Wunschloser | Sog | 52 | 18 | 10 | 11 | 14 | 12 | 7 | 0 | 11 | 87 | 7 |
| Hohlgänger | 38 | Wunschloser | Sog | 65 | 24 | 13 | 14 | 18 | 16 | 10 | 0 | 14 | 89 | 9 |
| Hohlgänger | 45 | Wunschloser | Sog | 72 | 27 | 15 | 16 | 21 | 19 | 11 | 0 | 16 | 90 | 10 |
| Wunschbrunnen | 1 | Wunschloser | Sog | 40 | 4 | 8 | 2 | 6 | 5 | 6 | 0 | 2 | 83 | 3 |
| Wunschbrunnen | 10 | Wunschloser | Sog | 52 | 6 | 12 | 3 | 9 | 8 | 9 | 0 | 3 | 84 | 4 |
| Wunschbrunnen | 25 | Wunschloser | Sog | 72 | 10 | 18 | 5 | 14 | 13 | 14 | 0 | 5 | 87 | 7 |
| Wunschbrunnen | 38 | Wunschloser | Sog | 89 | 13 | 24 | 7 | 18 | 17 | 18 | 0 | 7 | 89 | 9 |
| Wunschbrunnen | 45 | Wunschloser | Sog | 99 | 15 | 27 | 8 | 21 | 20 | 21 | 0 | 8 | 90 | 10 |
| Willenloser Rekrut | 1 | Willenloser | Eisenlanze | 20 | 6 | 0 | 4 | 5 | 4 | 0 | 0 | 0 | 85 | 2 |
| Willenloser Rekrut | 10 | Willenloser | Eisenlanze | 26 | 10 | 0 | 6 | 8 | 7 | 0 | 0 | 1 | 88 | 4 |
| Willenloser Rekrut | 25 | Willenloser | Eisenlanze | 38 | 16 | 0 | 10 | 14 | 12 | 1 | 0 | 6 | 94 | 7 |
| Willenloser Rekrut | 38 | Willenloser | Eisenlanze | 47 | 22 | 0 | 13 | 19 | 16 | 1 | 0 | 10 | 99 | 9 |
| Willenloser Rekrut | 45 | Willenloser | Eisenlanze | 53 | 25 | 0 | 15 | 22 | 19 | 2 | 0 | 13 | 102 | 11 |
| Vollzieher | 1 | Willenloser | Eisenaxt | 23 | 7 | 0 | 5 | 6 | 5 | 0 | 0 | 0 | 76 | 3 |
| Vollzieher | 10 | Willenloser | Eisenaxt | 30 | 11 | 0 | 7 | 9 | 8 | 0 | 0 | 0 | 79 | 4 |
| Vollzieher | 25 | Willenloser | Stahlaxt | 42 | 20 | 0 | 11 | 15 | 14 | 1 | 0 | 2 | 80 | 7 |
| Vollzieher | 38 | Willenloser | Silberaxt | 52 | 27 | 0 | 14 | 20 | 19 | 1 | 0 | 7 | 85 | 10 |
| Vollzieher | 45 | Willenloser | Silberaxt | 58 | 31 | 0 | 16 | 23 | 22 | 2 | 0 | 10 | 88 | 11 |
| Eiserner | 1 | Eiserner Willenloser | Eisenlanze | 26 | 8 | 0 | 2 | 5 | 9 | 0 | 0 | 0 | 85 | 2 |
| Eiserner | 10 | Eiserner Willenloser | Eisenlanze | 35 | 12 | 0 | 3 | 8 | 14 | 0 | 0 | 0 | 88 | 4 |
| Eiserner | 25 | Eiserner Willenloser | Stahllanze | 50 | 21 | 0 | 5 | 13 | 23 | 1 | 0 | 1 | 88 | 6 |
| Eiserner | 38 | Eiserner Willenloser | Silberlanze | 63 | 28 | 0 | 7 | 17 | 31 | 1 | 0 | 5 | 92 | 8 |
| Eiserner | 45 | Eiserner Willenloser | Silberlanze | 70 | 32 | 0 | 8 | 20 | 35 | 2 | 0 | 7 | 95 | 10 |
| Gefäß | 1 | Willenloser | Eisenaxt | 38 | 9 | 0 | 4 | 6 | 8 | 2 | 0 | 0 | 76 | 3 |
| Gefäß | 10 | Willenloser | Eisenaxt | 50 | 14 | 0 | 5 | 9 | 12 | 3 | 0 | 0 | 79 | 4 |
| Gefäß | 25 | Willenloser | Stahlaxt | 70 | 23 | 0 | 8 | 15 | 21 | 5 | 0 | 0 | 80 | 7 |
| Gefäß | 38 | Willenloser | Silberaxt | 87 | 31 | 0 | 11 | 20 | 28 | 7 | 0 | 5 | 85 | 10 |
| Gefäß | 45 | Willenloser | Silberaxt | 97 | 35 | 0 | 12 | 23 | 32 | 8 | 0 | 7 | 88 | 11 |
| Stille Hand | 1 | Stille Hand | Stiller Dolch | 17 | 5 | 2 | 7 | 7 | 2 | 2 | 3 | 6 | 102 | 15 |
| Stille Hand | 10 | Stille Hand | Stiller Dolch | 22 | 8 | 3 | 11 | 11 | 3 | 3 | 5 | 10 | 106 | 18 |
| Stille Hand | 25 | Stille Hand | Stiller Dolch | 31 | 14 | 5 | 17 | 17 | 6 | 6 | 9 | 17 | 112 | 23 |
| Stille Hand | 38 | Stille Hand | Stiller Dolch | 39 | 19 | 7 | 23 | 23 | 9 | 9 | 12 | 23 | 118 | 27 |
| Stille Hand | 45 | Stille Hand | Stiller Dolch | 43 | 22 | 8 | 26 | 26 | 10 | 10 | 14 | 26 | 121 | 30 |
| Erfahrene Stille Hand | 1 | Stille Hand | Stiller Dolch | 20 | 6 | 3 | 8 | 8 | 3 | 3 | 4 | 7 | 103 | 16 |
| Erfahrene Stille Hand | 10 | Stille Hand | Stiller Dolch | 25 | 10 | 4 | 12 | 12 | 5 | 5 | 7 | 12 | 107 | 19 |
| Erfahrene Stille Hand | 25 | Stille Hand | Killerschwert | 35 | 16 | 7 | 21 | 21 | 9 | 9 | 12 | 18 | 101 | 46 |
| Erfahrene Stille Hand | 38 | Stille Hand | Killerschwert | 44 | 22 | 10 | 28 | 28 | 12 | 12 | 16 | 26 | 108 | 52 |
| Erfahrene Stille Hand | 45 | Stille Hand | Killerschwert | 48 | 25 | 11 | 32 | 32 | 14 | 14 | 19 | 31 | 112 | 55 |
| Verhüllter Mund | 1 | Stille Hand | Flamme | 24 | 2 | 8 | 6 | 7 | 3 | 7 | 5 | 0 | 86 | 6 |
| Verhüllter Mund | 10 | Stille Hand | Flamme | 31 | 3 | 12 | 9 | 10 | 4 | 11 | 8 | 3 | 89 | 9 |
| Verhüllter Mund | 25 | Stille Hand | Flamme | 43 | 5 | 21 | 14 | 16 | 7 | 17 | 13 | 9 | 94 | 14 |
| Verhüllter Mund | 38 | Stille Hand | Lohe | 53 | 7 | 28 | 18 | 21 | 10 | 23 | 17 | 11 | 94 | 24 |
| Verhüllter Mund | 45 | Stille Hand | Lohe | 59 | 8 | 32 | 21 | 24 | 11 | 26 | 20 | 14 | 97 | 27 |
| Eiferer | 1 | Stille Hand | Glut | 20 | 3 | 6 | 6 | 6 | 2 | 5 | 4 | 2 | 90 | 5 |
| Eiferer | 10 | Stille Hand | Glut | 26 | 4 | 10 | 9 | 9 | 3 | 8 | 6 | 5 | 92 | 7 |
| Eiferer | 25 | Stille Hand | Flamme | 36 | 7 | 16 | 15 | 15 | 6 | 13 | 11 | 10 | 93 | 13 |
| Eiferer | 38 | Stille Hand | Lohe | 45 | 10 | 22 | 20 | 20 | 9 | 17 | 15 | 14 | 92 | 22 |
| Eiferer | 45 | Stille Hand | Lohe | 50 | 11 | 25 | 23 | 23 | 10 | 20 | 17 | 17 | 95 | 25 |
| Riss-Echo | 1 | Traumfresser | Sog | 18 | 0 | 7 | 6 | 6 | 2 | 5 | 1 | 6 | 83 | 3 |
| Riss-Echo | 10 | Traumfresser | Sog | 23 | 0 | 11 | 9 | 9 | 2 | 8 | 1 | 9 | 85 | 5 |
| Riss-Echo | 25 | Traumfresser | Sog | 32 | 0 | 19 | 15 | 15 | 4 | 14 | 3 | 15 | 89 | 9 |
| Riss-Echo | 38 | Traumfresser | Sog | 40 | 0 | 25 | 20 | 20 | 5 | 19 | 4 | 20 | 92 | 12 |
| Riss-Echo | 45 | Traumfresser | Sog | 44 | 0 | 29 | 23 | 23 | 6 | 22 | 5 | 23 | 94 | 14 |
| Fundament-Wächter | 25 | Bastion | Stahllanze | 66 | 28 | 0 | 1 | 14 | 34 | 9 | 0 | 0 | 89 | 7 |
| Fundament-Wächter | 38 | Unbeugsamer | Silberlanze | 84 | 38 | 0 | 3 | 19 | 46 | 14 | 0 | 3 | 94 | 9 |
| Fundament-Wächter | 45 | Unbeugsamer | Silberlanze | 92 | 42 | 0 | 4 | 21 | 50 | 15 | 0 | 4 | 96 | 10 |
| Geschriebener Soldat | 1 | Geschriebener | Drehbuchklinge | 22 | 7 | 0 | 5 | 8 | 5 | 2 | 0 | 1 | 98 | 4 |
| Geschriebener Soldat | 10 | Geschriebener | Drehbuchklinge | 28 | 11 | 0 | 8 | 12 | 8 | 3 | 0 | 5 | 102 | 6 |
| Geschriebener Soldat | 25 | Geschriebener | Drehbuchklinge | 40 | 17 | 0 | 13 | 21 | 13 | 5 | 0 | 11 | 111 | 10 |
| Geschriebener Soldat | 38 | Geschriebener | Drehbuchklinge | 49 | 23 | 0 | 17 | 28 | 17 | 7 | 0 | 16 | 118 | 14 |
| Geschriebener Soldat | 45 | Geschriebener | Drehbuchklinge | 55 | 26 | 0 | 20 | 32 | 20 | 8 | 0 | 20 | 122 | 16 |
| Vollstrecker | 1 | Geschriebener | Vollstreckerklinge | 26 | 9 | 0 | 6 | 9 | 6 | 3 | 0 | 6 | 94 | 4 |
| Vollstrecker | 10 | Geschriebener | Vollstreckerklinge | 34 | 13 | 0 | 9 | 13 | 9 | 4 | 0 | 9 | 98 | 6 |
| Vollstrecker | 25 | Geschriebener | Vollstreckerklinge | 47 | 22 | 0 | 14 | 22 | 15 | 7 | 0 | 14 | 107 | 11 |
| Vollstrecker | 38 | Geschriebener | Vollstreckerklinge | 59 | 29 | 0 | 18 | 29 | 20 | 10 | 0 | 18 | 114 | 14 |
| Vollstrecker | 45 | Geschriebener | Vollstreckerklinge | 65 | 33 | 0 | 21 | 33 | 23 | 11 | 0 | 21 | 118 | 16 |
| Gewissheitswächter | 1 | Gepanzerter Geschriebener | Kristallhieb | 34 | 9 | 0 | 3 | 8 | 10 | 5 | 0 | 3 | 83 | 4 |
| Gewissheitswächter | 10 | Gepanzerter Geschriebener | Kristallhieb | 44 | 13 | 0 | 4 | 12 | 15 | 7 | 0 | 4 | 87 | 6 |
| Gewissheitswächter | 25 | Gepanzerter Geschriebener | Kristallhieb | 62 | 22 | 0 | 6 | 18 | 24 | 11 | 0 | 6 | 93 | 9 |
| Gewissheitswächter | 38 | Gepanzerter Geschriebener | Kristallhieb | 78 | 29 | 0 | 8 | 24 | 32 | 14 | 0 | 8 | 99 | 12 |
| Gewissheitswächter | 45 | Gepanzerter Geschriebener | Kristallhieb | 86 | 33 | 0 | 9 | 27 | 36 | 16 | 0 | 9 | 102 | 13 |
| Traumfresser | 1 | Traumfresser | Sog | 16 | 0 | 6 | 7 | 6 | 1 | 6 | 2 | 7 | 84 | 4 |
| Traumfresser | 10 | Traumfresser | Sog | 20 | 0 | 10 | 10 | 9 | 1 | 10 | 3 | 10 | 86 | 6 |
| Traumfresser | 25 | Traumfresser | Sog | 29 | 0 | 16 | 16 | 15 | 2 | 16 | 6 | 16 | 90 | 10 |
| Traumfresser | 38 | Traumfresser | Sog | 36 | 0 | 22 | 21 | 20 | 2 | 22 | 9 | 21 | 94 | 14 |
| Traumfresser | 45 | Traumfresser | Sog | 40 | 0 | 25 | 24 | 23 | 3 | 25 | 10 | 24 | 96 | 16 |
| Geschriebener Brecher | 1 | Geschriebener | Hammer | 24 | 8 | 0 | 4 | 7 | 5 | 2 | 0 | 0 | 67 | 3 |
| Geschriebener Brecher | 10 | Geschriebener | Hammer | 31 | 13 | 0 | 6 | 11 | 8 | 3 | 0 | 0 | 71 | 5 |
| Geschriebener Brecher | 25 | Geschriebener | Hammer | 43 | 23 | 0 | 10 | 19 | 13 | 5 | 0 | 1 | 79 | 9 |
| Geschriebener Brecher | 38 | Geschriebener | Kristallhammer | 53 | 32 | 0 | 13 | 25 | 17 | 7 | 0 | 13 | 90 | 12 |
| Geschriebener Brecher | 45 | Geschriebener | Kristallhammer | 59 | 36 | 0 | 15 | 29 | 20 | 8 | 0 | 15 | 94 | 14 |
| Der Herold der Stille | 1 | Herold | Berührung der Stille | 25 | 2 | 8 | 6 | 6 | 4 | 6 | 6 | 6 | 96 | 6 |
| Der Herold der Stille | 10 | Herold | Berührung der Stille | 38 | 2 | 13 | 9 | 10 | 6 | 9 | 10 | 9 | 100 | 10 |
| Der Herold der Stille | 25 | Herold | Berührung der Stille | 62 | 4 | 23 | 14 | 16 | 11 | 15 | 16 | 14 | 106 | 16 |
| Der Herold der Stille | 38 | Herold | Berührung der Stille | 82 | 5 | 32 | 18 | 22 | 15 | 20 | 22 | 18 | 112 | 22 |
| Der Herold der Stille | 45 | Herold | Berührung der Stille | 93 | 6 | 36 | 21 | 25 | 17 | 23 | 25 | 21 | 115 | 25 |
| Aldeon, Stimme der Herkunft | 1 | Herold | Berührung der Stille | 27 | 2 | 9 | 6 | 6 | 4 | 7 | 6 | 6 | 96 | 6 |
| Aldeon, Stimme der Herkunft | 10 | Herold | Berührung der Stille | 41 | 2 | 15 | 9 | 10 | 7 | 11 | 10 | 9 | 100 | 10 |
| Aldeon, Stimme der Herkunft | 25 | Herold | Berührung der Stille | 66 | 4 | 25 | 15 | 16 | 12 | 17 | 16 | 15 | 106 | 16 |
| Aldeon, Stimme der Herkunft | 38 | Herold | Berührung der Stille | 88 | 5 | 34 | 20 | 22 | 16 | 23 | 22 | 20 | 112 | 22 |
| Aldeon, Stimme der Herkunft | 45 | Herold | Berührung der Stille | 99 | 6 | 39 | 23 | 25 | 19 | 26 | 25 | 23 | 115 | 25 |
| Fürst Vael'goreth | 1 | Traumfresser | Sog | 22 | 1 | 8 | 7 | 7 | 3 | 7 | 4 | 7 | 85 | 5 |
| Fürst Vael'goreth | 10 | Traumfresser | Sog | 29 | 1 | 13 | 11 | 11 | 4 | 11 | 6 | 11 | 88 | 8 |
| Fürst Vael'goreth | 25 | Traumfresser | Sog | 41 | 2 | 22 | 17 | 17 | 7 | 19 | 11 | 17 | 94 | 14 |
| Fürst Vael'goreth | 38 | Traumfresser | Sog | 51 | 2 | 30 | 23 | 23 | 10 | 25 | 15 | 23 | 99 | 19 |
| Fürst Vael'goreth | 45 | Traumfresser | Sog | 57 | 3 | 34 | 26 | 26 | 11 | 29 | 17 | 26 | 101 | 21 |
| Richter Torvek | 1 | Novize | Glut | 17 | 1 | 6 | 5 | 5 | 2 | 4 | 3 | 1 | 89 | 4 |
| Richter Torvek | 10 | Willenslehrling | Glut | 22 | 1 | 12 | 8 | 8 | 5 | 9 | 5 | 4 | 91 | 6 |
| Richter Torvek | 25 | Flammenrufer | Flamme | 37 | 2 | 22 | 13 | 14 | 12 | 16 | 9 | 7 | 91 | 11 |
| Richter Torvek | 38 | Willensschmied | Lohe | 49 | 6 | 30 | 17 | 17 | 18 | 23 | 12 | 10 | 89 | 19 |
| Richter Torvek | 45 | Willensschmied | Lohe | 53 | 7 | 33 | 20 | 20 | 20 | 26 | 14 | 13 | 92 | 22 |
| Omnis | 1 | Die Herkunft | Feder des Erzählers | 99 | 0 | 40 | 12 | 30 | 30 | 30 | 30 | 12 | 130 | 30 |
| Omnis | 10 | Die Herkunft | Feder des Erzählers | 99 | 0 | 40 | 12 | 30 | 30 | 30 | 30 | 12 | 130 | 30 |
| Omnis | 25 | Die Herkunft | Feder des Erzählers | 99 | 0 | 40 | 12 | 30 | 30 | 30 | 30 | 12 | 130 | 30 |
| Omnis | 38 | Die Herkunft | Feder des Erzählers | 99 | 0 | 40 | 12 | 30 | 30 | 30 | 30 | 12 | 130 | 30 |
| Omnis | 45 | Die Herkunft | Feder des Erzählers | 99 | 0 | 40 | 12 | 30 | 30 | 30 | 30 | 12 | 130 | 30 |
