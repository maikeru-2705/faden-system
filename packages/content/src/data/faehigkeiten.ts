/**
 * Fähigkeiten – docs/specs/03-waffen-gegenstaende-faehigkeiten.md §6.
 * Quellen: klasse (gilt in der Klasse), meisterung (gelernt, bleibt), waffenrang, persoenlich, lore, gegner.
 * Effekte ohne Kampfauswertung (aura, phase, bewegung, aktion …) setzt die Plattform in Phase 4 um.
 */
import type { z } from 'zod'
import type { FaehigkeitSchema } from '../schemas.ts'
import type { WeaponType } from '@faden/rules'

type In = z.input<typeof FaehigkeitSchema>
type Fx = NonNullable<In['effekte']>[number]
type Bonus = Extract<Fx, { typ: 'kampf' }>['bonus']
type Bed = Extract<Fx, { typ: 'kampf' }>['bedingung']

const f = (id: string, name: string, quelle: In['quelle'], beschreibung: string, ...effekte: Fx[]): In => ({
  id, name, quelle, beschreibung, effekte,
})
const kampf = (bonus: Bonus, bedingung?: Bed): Fx => ({ typ: 'kampf', bonus, ...(bedingung ? { bedingung } : {}) })
const mit = (...waffenart: WeaponType[]) => ({ waffenart })
const ANGRIFF = { initiiert: true }
const VERTEIDIGT = { initiiert: false }
const MAGIE: WeaponType[] = ['wunschmagie', 'willensmagie']

// ── Klassenfähigkeiten (K) und Meisterungen (M) ──────────────────────────────
const klasse: In[] = [
  // Grund
  f('waffenschule', 'Waffenschule', 'klasse', 'Treffer +5.', kampf({ hit: 5 })),
  f('zaehigkeit', 'Zähigkeit', 'meisterung', 'HP +3.', { typ: 'werte', werte: { hp: 3 } }),
  f('gelehrsamkeit', 'Gelehrsamkeit', 'klasse', 'Wissen +2.', { typ: 'mental', werte: { wissen: 2 } }),
  f('magiegespuer', 'Magiegespür', 'meisterung', 'Mit Magie: Treffer +5.', kampf({ hit: 5 }, mit(...MAGIE))),
  // Anfänger
  f('flinker_angriff', 'Flinker Angriff', 'klasse', 'Beim Angreifen: AT +3.', kampf({ as: 3 }, ANGRIFF)),
  f('schwertfokus', 'Schwertfokus', 'meisterung', 'Mit Schwert: Krit +5.', kampf({ crit: 5 }, mit('schwert'))),
  f('standhaft', 'Standhaft', 'klasse', 'Beim Verteidigen: Schutz/Abwehr +2.', kampf({ prot: 2 }, VERTEIDIGT)),
  f('lanzenfokus', 'Lanzenfokus', 'meisterung', 'Mit Lanze: Treffer +10.', kampf({ hit: 10 }, mit('lanze'))),
  f('wucht', 'Wucht', 'klasse', 'Beim Angreifen: Angriff +3.', kampf({ atk: 3 }, ANGRIFF)),
  f('axtfokus', 'Axtfokus', 'meisterung', 'Mit Axt: Treffer +10.', kampf({ hit: 10 }, mit('axt'))),
  f('fernsicht', 'Fernsicht', 'klasse', 'Auf 2 oder mehr Felder: Treffer +10.', kampf({ hit: 10 }, { entfernungMin: 2 })),
  f('bogenfokus', 'Bogenfokus', 'meisterung', 'Mit Bogen: Krit +5.', kampf({ crit: 5 }, mit('bogen'))),
  f('schlaghagel', 'Schlaghagel', 'klasse', 'Mit Faust: Nachsetzen schon ab 2 AT Vorsprung.', { typ: 'regel', regel: 'nachsetz_schwelle', wert: 2, bedingung: mit('faust') }),
  f('eiserne_haut', 'Eiserne Haut', 'meisterung', 'Def +2.', { typ: 'werte', werte: { def: 2 } }),
  f('hoffnungsfunke', 'Hoffnungsfunke', 'klasse', 'Mit Wunschmagie: Treffer +10.', kampf({ hit: 10 }, mit('wunschmagie'))),
  f('wunschschild', 'Wunschschild', 'meisterung', 'Res +2.', { typ: 'werte', werte: { res: 2 } }),
  f('entschlossenheit', 'Entschlossenheit', 'klasse', 'Unter 50 % HP: Angriff +3.', kampf({ atk: 3 }, { hpUnterProzent: 50 })),
  f('glutherz', 'Glutherz', 'meisterung', 'Mit Willensmagie: Angriff +2.', kampf({ atk: 2 }, mit('willensmagie'))),
  f('heilkunst', 'Heilkunst', 'klasse', 'Heilung +5.', { typ: 'heilung', plus: 5 }),
  f('fuersorge', 'Fürsorge', 'meisterung', 'Wer mit Stab oder Heilender Hand heilt, heilt sich um die Hälfte der Heilung mit.', { typ: 'heilung', plus: 0, selbstProzent: 50 }),
  f('lied', 'Lied', 'klasse', 'Befehl „Singen“: Eine benachbarte verbündete Einheit, die schon gehandelt hat, darf noch einmal ziehen und handeln (nicht auf andere Singende).', { typ: 'aktion', aktion: 'lied' }),
  f('ermutigen', 'Ermutigen', 'meisterung', 'Benachbarte Verbündete: Treffer +5.', { typ: 'aura', radius: 1, ziel: 'verbuendete', bonus: { hit: 5 } }),
  // Spezialist
  f('schwerttanz', 'Schwerttanz', 'klasse', 'Mit Schwert: Ausweichen +10.', kampf({ avoid: 10 }, mit('schwert'))),
  f('klingensturm', 'Klingensturm', 'meisterung', 'Mit Schwert, Chance Dex/2 %: zusätzlicher Schlag mit halbem Schaden.', { typ: 'ausloeser', chance: { wert: 'dex', faktor: 0.5 }, wirkung: 'zweiter_schlag', bedingung: mit('schwert') }),
  f('schloesser_oeffnen', 'Schlösser öffnen', 'klasse', 'Öffnet Türen und Truhen ohne Schlüssel.', { typ: 'aktion', aktion: 'schloss_oeffnen' }),
  f('spaehblick', 'Spähblick', 'meisterung', 'Weisheit +2, Treffer +5.', { typ: 'mental', werte: { weisheit: 2 } }, kampf({ hit: 5 })),
  f('schildwall', 'Schildwall', 'klasse', 'Benachbarte Verbündete: Schutz/Abwehr +2.', { typ: 'aura', radius: 1, ziel: 'verbuendete', bonus: { prot: 2 } }),
  f('standhalten', 'Standhalten', 'meisterung', 'Beim Verteidigen: Schutz/Abwehr +4.', kampf({ prot: 4 }, VERTEIDIGT)),
  f('sturmangriff', 'Sturmangriff', 'klasse', 'Nach mindestens 4 Feldern Bewegung beim Angreifen: Angriff +4.', kampf({ atk: 4 }, { initiiert: true, bewegtMin: 4 })),
  f('hufschutz', 'Hufschutz', 'meisterung', 'Hebt Effektivität gegen Beritten auf.', { typ: 'regel', regel: 'effektivitaetsschutz', tags: ['beritten'] }),
  f('zorn', 'Zorn', 'klasse', 'Unter 50 % HP: Krit +20.', kampf({ crit: 20 }, { hpUnterProzent: 50 })),
  f('vernichtung', 'Vernichtung', 'meisterung', 'Chance Str/2 %: Schaden ×1,5 (addiert zu anderen Multiplikatoren).', { typ: 'ausloeser', chance: { wert: 'str', faktor: 0.5 }, wirkung: 'schaden_plus_50' }),
  f('zielen', 'Zielen', 'klasse', 'Mit Bogen: Treffer +15.', kampf({ hit: 15 }, mit('bogen'))),
  f('weitblick', 'Weitblick', 'meisterung', 'Bogen-Reichweite +1.', { typ: 'reichweite', waffenart: ['bogen'], plus: 1 }),
  f('innere_ruhe', 'Innere Ruhe', 'klasse', 'Res +3.', { typ: 'werte', werte: { res: 3 } }),
  f('faustkunde', 'Faustkunde', 'meisterung', 'Mit Faust: Krit +10.', kampf({ crit: 10 }, mit('faust'))),
  f('ausweichflug', 'Ausweichflug', 'klasse', 'Ausweichen +10 (Ausgleich für fehlende Geländeboni).', kampf({ avoid: 10 })),
  f('pfeilschutz', 'Pfeilschutz', 'meisterung', 'Gegen Bögen: Schutz +5.', kampf({ prot: 5 }, { gegnerWaffenart: ['bogen'] })),
  f('wunschfokus', 'Wunschfokus', 'klasse', 'Mit Wunschmagie: Angriff +3.', kampf({ atk: 3 }, mit('wunschmagie'))),
  f('lichtschild', 'Lichtschild', 'meisterung', 'Res +3.', { typ: 'werte', werte: { res: 3 } }),
  f('flammenwille', 'Flammenwille', 'klasse', 'Mit Willensmagie: Angriff +3.', kampf({ atk: 3 }, mit('willensmagie'))),
  f('glutpanzer', 'Glutpanzer', 'meisterung', 'Def +2, Res +1.', { typ: 'werte', werte: { def: 2, res: 1 } }),
  f('starke_heilung', 'Starke Heilung', 'klasse', 'Heilung +10.', { typ: 'heilung', plus: 10 }),
  f('erneuerung', 'Erneuerung', 'meisterung', 'Zu Beginn der eigenen Phase: heilt 10 % der eigenen max HP.', { typ: 'phase', heilenProzent: 10 }),
  f('leitstern', 'Leitstern', 'meisterung', 'Verbündete im Umkreis von 2 Feldern: Treffer +5, Ausweichen +5.', { typ: 'aura', radius: 2, ziel: 'verbuendete', bonus: { hit: 5, avoid: 5 } }),
  f('vorahnung', 'Vorahnung', 'klasse', 'Beim Verteidigen: Ausweichen +15.', kampf({ avoid: 15 }, VERTEIDIGT)),
  f('sternenkunde', 'Sternenkunde', 'meisterung', 'Weisheit +2, Krit-Ausweichen +10.', { typ: 'mental', werte: { weisheit: 2 } }, kampf({ critAvoid: 10 })),
  // Fortgeschritten
  f('schwertmeisterschaft', 'Schwertmeisterschaft', 'klasse', 'Mit Schwert: Krit +15.', kampf({ crit: 15 }, mit('schwert'))),
  f('vergeltung', 'Vergeltung', 'meisterung', 'Beim Verteidigen: Krit +20.', kampf({ crit: 20 }, VERTEIDIGT)),
  f('gedankenklinge', 'Gedankenklinge', 'klasse', 'Mit Schwert: trifft gegen den niedrigeren Wert von Schutz und Abwehr.', { typ: 'regel', regel: 'gegen_abwehr', bedingung: mit('schwert') }),
  f('schatten', 'Schatten', 'meisterung', 'Beim Verteidigen: Ausweichen +15.', kampf({ avoid: 15 }, VERTEIDIGT)),
  f('panzerung', 'Panzerung', 'klasse', 'Krit-Ausweichen +20.', kampf({ critAvoid: 20 })),
  f('grosser_schild', 'Großer Schild', 'meisterung', 'Chance Def/2 %: erlittenen Schaden halbieren.', { typ: 'ausloeser', chance: { wert: 'def', faktor: 0.5 }, wirkung: 'schaden_halbieren' }),
  f('schutzeid', 'Schutzeid', 'klasse', 'Benachbarte Verbündete: Schutz/Abwehr +2.', { typ: 'aura', radius: 1, ziel: 'verbuendete', bonus: { prot: 2 } }),
  { ...f('heilende_hand', 'Heilende Hand', 'meisterung', 'Aktion: heilt eine benachbarte Einheit um 10 + ⌊Mag/3⌋, ohne Stab. 1× pro Begegnung.', { typ: 'aktion', aktion: 'heilende_hand' }), nutzung: { proBegegnung: 1 } },
  f('kriegsschrei', 'Kriegsschrei', 'klasse', 'Beim Angreifen: Angriff +5.', kampf({ atk: 5 }, ANGRIFF)),
  f('vernichtungsschlag', 'Vernichtungsschlag', 'meisterung', 'Chance Str/2 %: halbiert Schutz/Abwehr des Ziels.', { typ: 'ausloeser', chance: { wert: 'str', faktor: 0.5 }, wirkung: 'verteidigung_halbieren' }),
  f('todesschuss', 'Todesschuss', 'klasse', 'Mit Bogen auf 2 oder mehr Felder: Krit +20.', kampf({ crit: 20 }, { waffenart: ['bogen'], entfernungMin: 2 })),
  f('bogenmeister', 'Bogenmeister', 'meisterung', 'Mit Bogen: Angriff +3.', kampf({ atk: 3 }, mit('bogen'))),
  f('hundert_faeuste', 'Hundert Fäuste', 'klasse', 'Mit Faust: Nachsetzen garantiert.', { typ: 'regel', regel: 'nachsetzen_garantiert', bedingung: mit('faust') }),
  f('lebenskraft', 'Lebenskraft', 'meisterung', 'Nach jedem Kampf: heilt 20 % der max HP.', { typ: 'nach_kampf', heilenProzent: 20 }),
  f('sturzflug', 'Sturzflug', 'klasse', 'Beim Angreifen: Angriff +4.', kampf({ atk: 4 }, ANGRIFF)),
  f('windschild', 'Windschild', 'meisterung', 'Hebt Effektivität gegen Flieger auf.', { typ: 'regel', regel: 'effektivitaetsschutz', tags: ['flieger'] }),
  f('strahlende_hoffnung', 'Strahlende Hoffnung', 'klasse', 'Mit Wunschmagie: Treffer +10, Krit +10.', kampf({ hit: 10, crit: 10 }, mit('wunschmagie'))),
  f('zweiter_wunsch', 'Zweiter Wunsch', 'meisterung', 'Mit Wunschmagie, Chance Mag/3 %: zusätzlicher Schlag mit halbem Schaden.', { typ: 'ausloeser', chance: { wert: 'mag', faktor: 0.34 }, wirkung: 'zweiter_schlag', bedingung: mit('wunschmagie') }),
  f('geschmiedeter_wille', 'Geschmiedeter Wille', 'klasse', 'Def +3, Wille +3.', { typ: 'werte', werte: { def: 3 } }, { typ: 'mental', werte: { wille: 3 } }),
  f('flammenaxt', 'Flammenaxt', 'meisterung', 'Mit Axt: Angriff +3.', kampf({ atk: 3 }, mit('axt'))),
  f('fernheilung', 'Fernheilung', 'klasse', 'Stab-Reichweite +1.', { typ: 'reichweite', waffenart: ['stab'], plus: 1 }),
  f('lichtsegen', 'Lichtsegen', 'meisterung', 'Zu Beginn der eigenen Phase: benachbarte Verbündete heilen 10 % ihrer max HP.', { typ: 'phase', heilenProzent: 10, radius: 1 }),
  f('erstes_lied', 'Erstes Lied', 'meisterung', 'Zusatz zum Singen: Wer das Lied hört, ist bis zum Ende der Phase gestärkt (Angriff +3, AT +3).', { typ: 'lied', staerken: true }),
  f('vorsehung', 'Vorsehung', 'klasse', 'Beim Verteidigen: Ausweichen +20.', kampf({ avoid: 20 }, VERTEIDIGT)),
  f('sternbild', 'Sternbild', 'meisterung', 'Verbündete im Umkreis von 2 Feldern: Krit-Ausweichen +10.', { typ: 'aura', radius: 2, ziel: 'verbuendete', bonus: { critAvoid: 10 } }),
  // Meister
  f('klingenheilig', 'Klingenheilig', 'klasse', 'Mit Schwert: Ausweichen +20.', kampf({ avoid: 20 }, mit('schwert'))),
  f('letzter_schnitt', 'Letzter Schnitt', 'meisterung', 'Mit Schwert, Chance Dex/2 %: Krit garantiert.', { typ: 'ausloeser', chance: { wert: 'dex', faktor: 0.5 }, wirkung: 'krit_garantiert', bedingung: mit('schwert') }),
  f('ungesehen', 'Ungesehen', 'klasse', 'Angriffe mit dem Schwert können nicht gekontert werden.', { typ: 'regel', regel: 'kein_gegenangriff_gegner', bedingung: { initiiert: true, waffenart: ['schwert'] } }),
  f('schattenschritt', 'Schattenschritt', 'meisterung', 'Nach dem Angriff: 3 Felder Restbewegung.', { typ: 'bewegung', restbewegung: 3 }),
  f('unbeugsam', 'Unbeugsam', 'klasse', 'Bei vollen HP überlebt die Einheit einen tödlichen Schlag mit 1 HP (1× pro Kampf).', { typ: 'regel', regel: 'unverwuestlich' }),
  f('mauer_der_ersten', 'Mauer der Ersten', 'meisterung', 'Benachbarte Verbündete: Schutz/Abwehr +4.', { typ: 'aura', radius: 1, ziel: 'verbuendete', bonus: { prot: 4 } }),
  f('erster_schild', 'Erster Schild', 'klasse', 'Verbündete im Umkreis von 2 Feldern: Schutz/Abwehr +3.', { typ: 'aura', radius: 2, ziel: 'verbuendete', bonus: { prot: 3 } }),
  f('sturm_der_ersten', 'Sturm der Ersten', 'meisterung', 'Nach mindestens 4 Feldern Bewegung beim Angreifen: Angriff +6.', kampf({ atk: 6 }, { initiiert: true, bewegtMin: 4 })),
  f('sternenpfeil', 'Sternenpfeil', 'klasse', 'Mit Bogen: trifft gegen den niedrigeren Wert von Schutz und Abwehr.', { typ: 'regel', regel: 'gegen_abwehr', bedingung: mit('bogen') }),
  f('meteor', 'Meteor', 'meisterung', 'Mit Bogen: Krit +15.', kampf({ crit: 15 }, mit('bogen'))),
  f('himmelsblick', 'Himmelsblick', 'klasse', 'Treffer +15.', kampf({ hit: 15 })),
  f('windreiter', 'Windreiter', 'meisterung', 'Mov +1.', { typ: 'bewegung', mov: 1 }),
  f('weltenweben', 'Weltenweben', 'klasse', 'Wunschmagie-Reichweite +1.', { typ: 'reichweite', waffenart: ['wunschmagie'], plus: 1 }),
  f('neuer_faden', 'Neuer Faden', 'meisterung', 'Zu Beginn der eigenen Phase: Verbündete im Umkreis von 2 Feldern verlieren 1 Stufe Erstarrung.', { typ: 'phase', erstarrungMinus: 1, radius: 2 }),
  f('ewiges_feuer', 'Ewiges Feuer', 'klasse', 'Mit Willensmagie: Angriff +5.', kampf({ atk: 5 }, mit('willensmagie'))),
  f('glut_des_willens', 'Glut des Willens', 'meisterung', 'Unter 50 % HP: Schutz/Abwehr +5.', kampf({ prot: 5 }, { hpUnterProzent: 50 })),
]

// ── Waffenrang-Fähigkeiten (Rang D, C, B, A, S; E-113) ───────────────────────
const ART_NAME: Record<WeaponType, string> = {
  schwert: 'Schwert', lanze: 'Lanze', axt: 'Axt', bogen: 'Bogen', faust: 'Faust',
  wunschmagie: 'Wunschmagie', willensmagie: 'Willensmagie', stab: 'Stab',
}
/** Wortstamm für Zusammensetzungen („Lanzen-Kunde“). */
const STAMM: Record<WeaponType, string> = { ...ART_NAME, lanze: 'Lanzen', wunschmagie: 'Wunschmagie', willensmagie: 'Willensmagie' }
/** Rang-S-Fähigkeit je Waffenart: Name, Text, Effekte. */
const RANG_S: Record<WeaponType, [string, string, Fx]> = {
  schwert: ['Klingenecho', 'Mit Schwert, Chance Spd/2 %: zusätzlicher Schlag mit halbem Schaden.', { typ: 'ausloeser', chance: { wert: 'spd', faktor: 0.5 }, wirkung: 'zweiter_schlag', bedingung: mit('schwert') }],
  lanze: ['Speerwall', 'Beim Verteidigen mit Lanze: Schutz/Abwehr +4, Treffer +10.', kampf({ prot: 4, hit: 10 }, { initiiert: false, waffenart: ['lanze'] })],
  axt: ['Axtsturm', 'Mit Axt, Chance Str/3 %: Schaden ×1,5.', { typ: 'ausloeser', chance: { wert: 'str', faktor: 0.34 }, wirkung: 'schaden_plus_50', bedingung: mit('axt') }],
  bogen: ['Bogensinn', 'Mit Bogen auf 2 oder mehr Felder: Angriff +4.', kampf({ atk: 4 }, { waffenart: ['bogen'], entfernungMin: 2 })],
  faust: ['Eisenhand', 'Mit Faust: Schutz/Abwehr +3, Krit +10.', kampf({ prot: 3, crit: 10 }, mit('faust'))],
  wunschmagie: ['Wunschecho', 'Mit Wunschmagie, Chance Mag/3 %: heilt sich um den verursachten Schaden.', { typ: 'ausloeser', chance: { wert: 'mag', faktor: 0.34 }, wirkung: 'heilen_schaden', bedingung: mit('wunschmagie') }],
  willensmagie: ['Willensglut', 'Mit Willensmagie, Chance Mag/3 %: halbiert Schutz/Abwehr des Ziels.', { typ: 'ausloeser', chance: { wert: 'mag', faktor: 0.34 }, wirkung: 'verteidigung_halbieren', bedingung: mit('willensmagie') }],
  stab: ['Stab-Heiligkeit', 'Stab-Reichweite +1.', { typ: 'reichweite', waffenart: ['stab'], plus: 1 }],
}
const rf = (art: WeaponType, rang: 'D' | 'C' | 'B' | 'A' | 'S', name: string, text: string, ...effekte: Fx[]): In => ({
  ...f(`rang_${art}_${rang.toLowerCase()}`, name, 'waffenrang', text, ...effekte),
  waffenrang: { art, rang },
})
const waffenrang: In[] = (Object.keys(ART_NAME) as WeaponType[]).flatMap((art): In[] => {
  const s = rf(art, 'S', RANG_S[art][0], RANG_S[art][1], RANG_S[art][2])
  if (art === 'stab')
    return [
      rf(art, 'D', 'Stab-Übung', 'Res +1.', { typ: 'werte', werte: { res: 1 } }),
      rf(art, 'C', 'Stab-Kunde', 'Heilung +3.', { typ: 'heilung', plus: 3 }),
      rf(art, 'B', 'Stab-Gespür', 'Res +2.', { typ: 'werte', werte: { res: 2 } }),
      rf(art, 'A', 'Stab-Meisterschaft', 'Heilung +5.', { typ: 'heilung', plus: 5 }),
      s,
    ]
  const n = ART_NAME[art]
  return [
    rf(art, 'D', `${STAMM[art]}-Übung`, `Mit ${n}: Ausweichen +5, Krit-Ausweichen +5.`, kampf({ avoid: 5, critAvoid: 5 }, mit(art))),
    rf(art, 'C', `${STAMM[art]}-Kunde`, `Mit ${n}: Treffer +5.`, kampf({ hit: 5 }, mit(art))),
    rf(art, 'B', `${STAMM[art]}-Gespür`, `Beim Angreifen mit ${n}: Angriff +2.`, kampf({ atk: 2 }, { initiiert: true, waffenart: [art] })),
    rf(art, 'A', `${STAMM[art]}-Meisterschaft`, `Mit ${n}: Krit +5.`, kampf({ crit: 5 }, mit(art))),
    s,
  ]
})

// ── Persönliche Fähigkeiten (Auswahl bei der Erschaffung, 02 §2) ────────────
const persoenlich: In[] = [
  f('glueckskind', 'Glückskind', 'persoenlich', 'Lck +3, Krit-Ausweichen +10.', { typ: 'werte', werte: { lck: 3 } }, kampf({ critAvoid: 10 })),
  f('kaempferherz', 'Kämpferherz', 'persoenlich', 'Unter 50 % HP: Angriff +4.', kampf({ atk: 4 }, { hpUnterProzent: 50 })),
  f('ruhige_hand', 'Ruhige Hand', 'persoenlich', 'Treffer +10.', kampf({ hit: 10 })),
  f('leichtfuss', 'Leichtfuß', 'persoenlich', 'Ausweichen +10.', kampf({ avoid: 10 })),
  f('dickhaut', 'Dickhaut', 'persoenlich', 'HP +5.', { typ: 'werte', werte: { hp: 5 } }),
  f('lernbegierig', 'Lernbegierig', 'persoenlich', 'EP +20 %.', { typ: 'ep', prozent: 20 }),
  f('wortgewandt', 'Wortgewandt', 'persoenlich', 'Cha +3.', { typ: 'werte', werte: { cha: 3 } }),
  f('wachsam', 'Wachsam', 'persoenlich', 'Weisheit +3.', { typ: 'mental', werte: { weisheit: 3 } }),
  f('erster_schlag', 'Erster Schlag', 'persoenlich', 'Beim Angreifen: AT +4.', kampf({ as: 4 }, ANGRIFF)),
  f('gegenwehr', 'Gegenwehr', 'persoenlich', 'Beim Verteidigen: Angriff +4.', kampf({ atk: 4 }, VERTEIDIGT)),
  f('herdfeuer', 'Herdfeuer', 'persoenlich', 'Im Lager: Alle am Feuer haben im nächsten Kapitel +5 max HP.', { typ: 'aktion', aktion: 'herdfeuer' }),
  f('gelehrt', 'Gelehrt', 'persoenlich', 'Wissen +3.', { typ: 'mental', werte: { wissen: 3 } }),
  f('eigene', 'Eigene Fähigkeit', 'persoenlich', 'Mit der SL vereinbart (Text am Bogen). Die Wirkung handhabt die SL, bis sie eine Regel dafür festlegt.'),
  // Persönliche Fähigkeiten der One-Shot-Erben (Phase 3)
  f('mamas_lied', 'Mamas Lied', 'persoenlich', 'Ysolde: Zusatz zum Singen: Wer ihr Lied hört, verliert zusätzlich 1 Stufe Erstarrung. Lios Wiegenlied gegen die Stille.', { typ: 'lied', erstarrungMinus: 1 }),
  f('laterne_der_ewigen_flamme', 'Laterne der Ewigen Flamme', 'persoenlich', 'Bram: Er und benachbarte Verbündete: Zustandschancen gegen sie −20, nicht handlungsunfähig zu machen (E-95).', { typ: 'aura', radius: 1, ziel: 'verbuendete', bonus: {}, selbst: true, schutz: { minus: 20, immun: ['handlungsunfaehig'] } }),
  f('unberechenbar', 'Unberechenbar', 'persoenlich', 'Nima: Wenn sie selbst vorhersehbar ist, bekommt sie Ausweichen +20 und Krit-Ausweichen +10. „Das Drehbuch kennt dich“ bringt gegen sie also nur noch +10 Treffer und keinen Krit-Bonus.', kampf({ avoid: 20, critAvoid: 10 }, { selbstVorhersehbar: true })),
  { ...f('kein_drehbuch_fuer_katzen', 'Kein Drehbuch für Katzen', 'persoenlich', 'Tavi: Aktion – er wird zur Streunerkatze: Gegner greifen ihn nicht an und zielen nicht auf ihn; er greift nicht an; Mov +2. Zurückverwandeln ist eine Aktion. Höchstens 1 Wechsel je Runde.', { typ: 'aktion', aktion: 'katzengestalt' }), nutzung: { abklingen: 1 } },
]

// ── Lore (Spielerseite) ──────────────────────────────────────────────────────
const lore: In[] = [
  f('ungeschrieben', 'Ungeschrieben', 'lore', 'Alle SCs ab Session 1: Zustandschancen gegen sie −20; +20 auf Proben gegen Erstarrung und gegen Kräfte von Omnis (04 §9, E-95).', { typ: 'zustandsschutz', minus: 20 }, { typ: 'probe', bonus: 20, gegen: 'erstarrung' }, { typ: 'probe', bonus: 20, gegen: 'omnis' }),
  f('halt_der_ersten', 'Halt der Ersten', 'lore', 'Lio und Jorin: halber Schaden durch Flächeneffekte (04 §8).'),
]

// ── Gegner ───────────────────────────────────────────────────────────────────
const gegner: In[] = [
  f('drehbuch_kennt_dich', 'Das Drehbuch kennt dich', 'gegner', '+30 Treffer und +10 Krit gegen Ziele, die zweimal hintereinander dieselbe Waffe, Kunst oder denselben Zauber genutzt haben (04 §3).', kampf({ hit: 30, crit: 10 }, { zielVorhersehbar: true })),
  f('gleichtakt', 'Gleichtakt', 'gegner', 'Benachbarte Geschriebene: Treffer +5.', { typ: 'aura', radius: 1, ziel: 'verbuendete', bonus: { hit: 5 }, zielTags: ['geschrieben'] }),
  f('urteil', 'Urteil', 'gegner', 'Vorhersehbare Ziele können nicht kontern.', { typ: 'regel', regel: 'kein_gegenangriff_gegner', bedingung: { zielVorhersehbar: true } }),
  f('gewissheit', 'Gewissheit', 'gegner', 'Gegner im Umkreis von 2 Feldern: Mov −2.', { typ: 'aura', radius: 2, ziel: 'gegner', bonus: {}, mov: -2 }),
  f('erstarrung_bei_treffer', 'Erstarrender Griff', 'gegner', 'Beim Treffer: Erstarrung +1, Chance 30 + (Mag − Res des Ziels) / 2 (E-95).', { typ: 'beim_treffer', zustand: 'erstarrung', basis: 30 }),
  f('erstarrung_bei_treffer_schwer', 'Tiefer Griff', 'gegner', 'Beim Treffer: Erstarrung +1, Chance 50 + (Mag − Res des Ziels) / 2 (E-95).', { typ: 'beim_treffer', zustand: 'erstarrung', basis: 50 }),
  f('zehren', 'Zehren', 'gegner', 'Heilt sich um den verursachten Schaden.', { typ: 'ausloeser', chance: { fest: 100 }, wirkung: 'heilen_schaden' }),
  f('hohl', 'Hohl', 'gegner', 'Benachbarte Gegner: Mov −2.', { typ: 'aura', radius: 1, ziel: 'gegner', bonus: {}, mov: -2 }),
  f('sog_aura', 'Sog', 'gegner', 'Zu Beginn der Gegnerphase: jede gegnerische Einheit in 2 Feldern: Erstarrung +1, Chance 40 + (Mag − Res) / 2.', { typ: 'phase', wann: 'eigene', radius: 2, ziel: 'gegner', zustand: { zustand: 'erstarrung', basis: 40 } }),
  f('ruft_treibende', 'Ruf der Leere', 'gegner', 'Zu Beginn jeder Gegnerphase erscheint 1 Treibender auf einem freien Feld in der Nähe, in geraden Runden 2.', { typ: 'phase', beschwoeren: { vorlage: 'treibender', anzahl: 1, anzahlGerade: 2 } }),
  f('name_dringt_durch', 'Zurückholbar', 'gegner', '„Der Name dringt durch“ wirkt: Wer den Namen kennt, macht das Ziel mit einer Aktion bis zum Ende der nächsten Gegnerphase handlungsunfähig (04 §6).'),
  f('gehorsam', 'Gehorsam', 'gegner', 'Handelt nur auf Befehl. Ohne Befehlshaber: Drittpartei.'),
  f('befehligbar', 'Befehligbar', 'gegner', 'Kann mit Cha- oder Wille-Probe (Normal) befehligt werden (04 §6).'),
  f('befehligbar_schwer', 'Schwer befehligbar', 'gegner', 'Kann mit Cha- oder Wille-Probe (Schwer) befehligt werden (04 §6).'),
  f('befehlstraeger', 'Befehlsträger', 'gegner', 'Willenlose im Umkreis von 3 Feldern: Treffer +10.', { typ: 'aura', radius: 3, ziel: 'verbuendete', bonus: { hit: 10 }, zielTags: ['gebrochen'] }),
  f('befehlstraeger_fall', 'Fallender Befehl', 'gegner', 'Fällt das Gefäß, werden nahe Willenlose zur Drittpartei.'),
  {
    ...f('kristallwolke_zuenden', 'Kristallwolke zünden', 'gegner', 'Aktion, 1× pro Begegnung, Reichweite 3: Kristallwolke auf 3×3 Feldern für 3 Runden. Wer darin eine Phase beginnt oder sie betritt: Erstarrung +1, Chance 40 + (Mag der Hand − Res) / 2. Treffer in der Wolke −10 (04 §2).', { typ: 'aktion', aktion: 'kristallwolke' }, { typ: 'gambit', form: 'quadrat', groesse: 1, um: 'ziel', reichweite: 3, hit: 100, schadensart: 'magisch', wolke: { runden: 3, basis: 40 } }),
    nutzung: { proBegegnung: 1 },
  },
  f('verschwinden', 'Verschwinden', 'gegner', 'Nach dem Angriff: 2 Felder Restbewegung.', { typ: 'bewegung', restbewegung: 2 }),
  {
    ...f('stille_predigt', 'Stille Predigt', 'gegner', 'Aktion, 1× pro Runde: Gambit im Kreis von 3 Feldern um ihn, ohne Schaden: Erstarrung +1, Chance 50 + (Mag − Res) / 2.', { typ: 'aktion', aktion: 'stille_predigt' }, { typ: 'gambit', form: 'kreis', groesse: 3, um: 'selbst', hit: 100, schadensart: 'magisch', zustand: { zustand: 'erstarrung', basis: 50 } }),
    nutzung: { abklingen: 1 },
  },
  f('kristallzerfall', 'Kristallzerfall', 'gegner', 'Bei 0 HP erstarrt der Geschriebene zu weißem Kristall und zerspringt.'),
  { ...f('vorbestimmter_schlag', 'Vorbestimmter Schlag', 'gegner', 'Aktion, 1× alle zwei Runden: markiert ein Ziel in 1–6 Feldern. Bewegt es sich in seiner nächsten Phase höchstens 1 Feld, nimmt es am Ende dieser Phase 30 % seiner max HP als Schaden. (Das Drehbuch hat erwartet, dass du stehen bleibst.)', { typ: 'aktion', aktion: 'vorbestimmter_schlag' }), nutzung: { abklingen: 2 } },
  f('unverrueckbar', 'Unverrückbar', 'gegner', 'Kann nicht zurückgestoßen oder festgesetzt werden.', { typ: 'regel', regel: 'unverrueckbar' }),
  f('wegstossen', 'Wegstoßen', 'gegner', 'Beim Treffer: Ziel 1 Feld zurückstoßen, wenn das Feld frei ist. Dahinter Abgrund: Sturz (zu Boden, 04 §10).', { typ: 'beim_treffer', zustand: 'zurueckstossen', basis: 100, fest: true }),
  {
    ...f('strahl_der_gewissheit', 'Strahl der Gewissheit', 'gegner', 'Aktion, 1× alle zwei Runden: Gambit in einer Linie von 6 Feldern, Mt 10 physisch, Treffer 80; Treffer: festgesetzt bis zum Ende seiner nächsten Phase, Chance 60 + (Mag − Res) / 2. Kein Gegenangriff.', { typ: 'aktion', aktion: 'strahl_der_gewissheit' }, { typ: 'gambit', form: 'linie', groesse: 6, mt: 10, hit: 80, schadensart: 'physisch', zustand: { zustand: 'festgesetzt', basis: 60 } }),
    nutzung: { abklingen: 2 },
  },
  f('gewicht_der_gewissheit', 'Gewicht der Gewissheit', 'gegner', 'Wer seine Phase neben dem Herold beginnt, ist bis zum Ende dieser Phase beschwert (halbe Mov, kein Gegenangriff), Chance 50 + (Mag − Res) / 2. („Setz dich doch. Du bist so müde.“)', { typ: 'phase', wann: 'gegnerische', radius: 1, ziel: 'gegner', zustand: { zustand: 'beschwert', basis: 50 } }),
  f('stille_beruehrt_erstarrte', 'Stille berührt Erstarrte', 'gegner', 'Gegen Ziele mit mindestens 1 Stufe Erstarrung: Angriff +8.', kampf({ atk: 8 }, { zielTags: ['erstarrt'] })),
  f('wort_der_ruhe', 'Wort der Ruhe', 'gegner', 'Aktion: ein Ziel in 1–6 Feldern: Erstarrung +1, Chance 70 + (Mag − Res des Ziels) / 2.', { typ: 'aktion', aktion: 'wort_der_ruhe' }),
  {
    ...f('predigt_der_erloesung', 'Predigt der Erlösung', 'gegner', 'Aktion, 1× alle zwei Runden: Gambit im Kegel von 3 Feldern, Mt 10 magisch, Treffer 85; Treffer: bis zum Ende seiner nächsten Phase handlungsunfähig, lächelnd, Chance 40 + (Mag − Res) / 2. Brams Laterne schützt ihn und seine Nachbarn davor. Kein Gegenangriff.', { typ: 'aktion', aktion: 'predigt_der_erloesung' }, { typ: 'gambit', form: 'kegel', groesse: 3, mt: 10, hit: 85, schadensart: 'magisch', zustand: { zustand: 'handlungsunfaehig', basis: 40 } }),
    nutzung: { abklingen: 2 },
  },
  f('troestende_hand', 'Tröstende Hand', 'gegner', 'Aktion: ein Geschriebener in 1–3 Feldern heilt 15 HP. Wirkt nicht auf den Gewissheitswächter.', { typ: 'aktion', aktion: 'troestende_hand' }),
  f('ich_vergebe_dir', 'Ich vergebe dir', 'gegner', 'Beim Verteidigen: Schutz/Abwehr +10. Hat der Angreifer in diesem Zug mit ihm gesprochen, gilt es gegen ihn nicht (SL schaltet es ab).', kampf({ prot: 10 }, { initiiert: false })),
  f('wir_sehen_uns_am_anfang', 'Wir sehen uns am Anfang', 'gegner', 'Bei 0 HP stirbt der Herold nicht. Er sinkt auf die Knie, und die Prozession trägt ihn nach Norden.'),
  f('die_maske', 'Die Maske', 'gegner', 'Sie lässt sich durch nichts lösen. Gefragt, wer er ist, schweigt er; er lügt nie.'),
  f('koerperlos', 'Körperlos', 'gegner', 'Physischer Schaden gegen ihn ist halbiert.', { typ: 'regel', regel: 'koerperlos' }),
]

export const faehigkeiten: In[] = [...klasse, ...waffenrang, ...persoenlich, ...lore, ...gegner]

/** Klassenfähigkeit und Meisterung je Klasse. */
export const KLASSEN_FAEHIGKEITEN: Record<string, [klasse: string, meisterung: string]> = {
  rekrut: ['waffenschule', 'zaehigkeit'],
  novize: ['gelehrsamkeit', 'magiegespuer'],
  klingenlaeufer: ['flinker_angriff', 'schwertfokus'],
  speertraeger: ['standhaft', 'lanzenfokus'],
  axtkaempfer: ['wucht', 'axtfokus'],
  jaeger: ['fernsicht', 'bogenfokus'],
  faustkaempfer: ['schlaghagel', 'eiserne_haut'],
  wunschlehrling: ['hoffnungsfunke', 'wunschschild'],
  willenslehrling: ['entschlossenheit', 'glutherz'],
  pfleger: ['heilkunst', 'fuersorge'],
  saenger: ['lied', 'ermutigen'],
  klingentaenzer: ['schwerttanz', 'klingensturm'],
  spaeher: ['schloesser_oeffnen', 'spaehblick'],
  waechter: ['schildwall', 'standhalten'],
  reiter: ['sturmangriff', 'hufschutz'],
  sturmbrecher: ['zorn', 'vernichtung'],
  schuetze: ['zielen', 'weitblick'],
  moench: ['innere_ruhe', 'faustkunde'],
  schwingenreiter: ['ausweichflug', 'pfeilschutz'],
  wunschweber: ['wunschfokus', 'lichtschild'],
  flammenrufer: ['flammenwille', 'glutpanzer'],
  heiler: ['starke_heilung', 'erneuerung'],
  stimme: ['lied', 'leitstern'],
  sternendeuter: ['vorahnung', 'sternenkunde'],
  schwertmeister: ['schwertmeisterschaft', 'vergeltung'],
  schattenklinge: ['gedankenklinge', 'schatten'],
  bastion: ['panzerung', 'grosser_schild'],
  eidritter: ['schutzeid', 'heilende_hand'],
  kriegsherr: ['kriegsschrei', 'vernichtungsschlag'],
  scharfschuetze: ['todesschuss', 'bogenmeister'],
  grossmeister: ['hundert_faeuste', 'lebenskraft'],
  greifenreiter: ['sturzflug', 'windschild'],
  wunschwirker: ['strahlende_hoffnung', 'zweiter_wunsch'],
  willensschmied: ['geschmiedeter_wille', 'flammenaxt'],
  lichttraeger: ['fernheilung', 'lichtsegen'],
  erste_stimme: ['lied', 'erstes_lied'],
  sternenleser: ['vorsehung', 'sternbild'],
  klingenheilige: ['klingenheilig', 'letzter_schnitt'],
  ungesehene: ['ungesehen', 'schattenschritt'],
  unbeugsamer: ['unbeugsam', 'mauer_der_ersten'],
  erster_ritter: ['erster_schild', 'sturm_der_ersten'],
  sternenschuetze: ['sternenpfeil', 'meteor'],
  himmelswacht: ['himmelsblick', 'windreiter'],
  weltenweber: ['weltenweben', 'neuer_faden'],
  flammenherz: ['ewiges_feuer', 'glut_des_willens'],
}
