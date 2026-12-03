/**
 * Fähigkeiten – docs/specs/03-waffen-gegenstaende-faehigkeiten.md §6 (E-117).
 * Quellen: klasse (gilt in der Klasse), meisterung (gelernt, bleibt), waffenrang, persoenlich, lore, gegner.
 * Klassen-, Meisterungs-, Waffenrang- und persönliche Fähigkeiten folgen 1:1 Fire Emblem: Fortune's Weave (FW);
 * `herkunft` nennt das Vorbild. Namen: offizielle deutsche Fassung, sonst 3H, sonst übersetzt.
 * „Nur Text“: Die Wirkung kann die Plattform noch nicht auswerten; die SL handhabt sie.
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
/** Fähigkeit mit FW-Vorbild (englischer Name) und Namensquelle. */
const fw = (en: string, name: 'übersetzt' | '3H' | 'FW' = 'übersetzt') => (s: In): In => ({ ...s, herkunft: `FW (${en}), Name ${name}` })
const kampf = (bonus: Bonus, bedingung?: Bed): Fx => ({ typ: 'kampf', bonus, ...(bedingung ? { bedingung } : {}) })
const mit = (...waffenart: WeaponType[]) => ({ waffenart })
const ANGRIFF = { initiiert: true }
const VERTEIDIGT = { initiiert: false }
const MAGIE: WeaponType[] = ['wunschmagie', 'willensmagie']
const K = 'klasse'
const M = 'meisterung'

// ── Klassenfähigkeiten (FW: gelten in der Klasse) ────────────────────────────
const klasse: In[] = [
  fw('Sword Crit +3')(f('schwert_krit_3', 'Schwert-Krit +3', K, 'Mit Schwert: Krit +3.', kampf({ crit: 3 }, mit('schwert')))),
  fw('Sword Crit +5')(f('schwert_krit_5', 'Schwert-Krit +5', K, 'Mit Schwert: Krit +5.', kampf({ crit: 5 }, mit('schwert')))),
  fw('Sword Crit +7')(f('schwert_krit_7', 'Schwert-Krit +7', K, 'Mit Schwert: Krit +7.', kampf({ crit: 7 }, mit('schwert')))),
  fw('Axe Hit +3')(f('axt_treffer_3', 'Axt-Treffer +3', K, 'Mit Axt: Treffer +3.', kampf({ hit: 3 }, mit('axt')))),
  fw('Axe Hit +5')(f('axt_treffer_5', 'Axt-Treffer +5', K, 'Mit Axt: Treffer +5.', kampf({ hit: 5 }, mit('axt')))),
  fw('Brawl Hit +5')(f('faust_treffer_5', 'Faust-Treffer +5', K, 'Mit Faust: Treffer +5.', kampf({ hit: 5 }, mit('faust')))),
  fw('Brawl Avo +3')(f('faust_ausweichen_3', 'Faust-Ausweichen +3', K, 'Mit Faust: Ausweichen +3.', kampf({ avoid: 3 }, mit('faust')))),
  fw('Bow Hit +5')(f('bogen_treffer_5', 'Bogen-Treffer +5', K, 'Mit Bogen: Treffer +5.', kampf({ hit: 5 }, mit('bogen')))),
  fw('Bow Hit +10')(f('bogen_treffer_10', 'Bogen-Treffer +10', K, 'Mit Bogen: Treffer +10.', kampf({ hit: 10 }, mit('bogen')))),
  fw('Bow Hit +15')(f('bogen_treffer_15', 'Bogen-Treffer +15', K, 'Mit Bogen: Treffer +15.', kampf({ hit: 15 }, mit('bogen')))),
  fw('Magic Hit +3')(f('magie_treffer_3', 'Magie-Treffer +3', K, 'Mit Magie: Treffer +3.', kampf({ hit: 3 }, mit(...MAGIE)))),
  fw('Magic Hit +5')(f('magie_treffer_5', 'Magie-Treffer +5', K, 'Mit Magie: Treffer +5.', kampf({ hit: 5 }, mit(...MAGIE)))),
  fw('Magic Hit +7')(f('magie_treffer_7', 'Magie-Treffer +7', K, 'Mit Magie: Treffer +7.', kampf({ hit: 7 }, mit(...MAGIE)))),
  fw('Magic Heal +5')(f('heilung_5', 'Heilung +5', K, 'Heilung +5.', { typ: 'heilung', plus: 5 })),
  fw('Magic Heal +10')(f('heilung_10', 'Heilung +10', K, 'Heilung +10.', { typ: 'heilung', plus: 10 })),
  fw('Magic Heal +15')(f('heilung_15', 'Heilung +15', K, 'Heilung +15.', { typ: 'heilung', plus: 15 })),
  fw('Strike-Last Def +3')(f('abwehrhaltung_3', 'Abwehrhaltung +3', K, 'Greift der Gegner zuerst an: Schutz/Abwehr +3.', kampf({ prot: 3 }, VERTEIDIGT))),
  fw('Strike-Last Def +5')(f('abwehrhaltung_5', 'Abwehrhaltung +5', K, 'Greift der Gegner zuerst an: Schutz/Abwehr +5.', kampf({ prot: 5 }, VERTEIDIGT))),
  fw('Strike-Last Def +7')(f('abwehrhaltung_7', 'Abwehrhaltung +7', K, 'Greift der Gegner zuerst an: Schutz/Abwehr +7.', kampf({ prot: 7 }, VERTEIDIGT))),
  fw('Flying Avo +7')(f('flug_ausweichen_7', 'Flug-Ausweichen +7', K, 'Ausweichen +7.', kampf({ avoid: 7 }))),
  fw('Locktouch', '3H')(f('schloesser_oeffnen', 'Schlossknacker', K, 'Öffnet Türen und Truhen ohne Schlüssel.', { typ: 'aktion', aktion: 'schloss_oeffnen' })),
  fw('Dance', '3H')(f('lied', 'Lied', K, 'Befehl „Singen“ (wie „Tanzen“): Eine benachbarte verbündete Einheit, die schon gehandelt hat, darf noch einmal ziehen und handeln (nicht auf andere Singende).', { typ: 'aktion', aktion: 'lied' })),
  {
    ...f('lied_der_ersten', 'Lied der Ersten', K, 'Wie „Lied“; wer das Lied hört, verliert zusätzlich 1 Stufe Erstarrung. Lios Wiegenlied gegen die Stille.', { typ: 'aktion', aktion: 'lied' }, { typ: 'lied', erstarrungMinus: 1 }),
    herkunft: 'FW (Dance) + eigen (Erstarrung, Story)',
  },
  {
    ...f('tiergestalt', 'Tiergestalt', K, 'Aktion: verwandelt sich für 3 Runden in ein Tier – Str +5, Spd +3, Def +3, Mov +1, kämpft mit Krallen (keine Waffen, keine Magie, keine Stäbe). Danach 1 Runde Erholung, bevor es wieder geht.', { typ: 'aktion', aktion: 'tiergestalt' }),
    nutzung: { abklingen: 4 },
    herkunft: 'eigen (nach den Laguz aus Path of Radiance / Radiant Dawn; FW kennt keine Verwandlung)',
  },
]

// ── Meisterungen (FW: einmal gelernt, belegen einen Slot) ────────────────────
const meisterung: In[] = [
  fw('Combat Basics')(f('kampfgrundlagen', 'Kampfgrundlagen', M, 'Treffer +3, Ausweichen +3.', kampf({ hit: 3, avoid: 3 }))),
  fw('Attack Basics')(f('angriffsgrundlagen', 'Angriffsgrundlagen', M, 'Str +1.', { typ: 'werte', werte: { str: 1 } })),
  fw('Defense Basics')(f('verteidigungsgrundlagen', 'Verteidigungsgrundlagen', M, 'Def +1.', { typ: 'werte', werte: { def: 1 } })),
  fw('Hunting Basics')(f('jagdgrundlagen', 'Jagdgrundlagen', M, 'Dex +1, Spd +1.', { typ: 'werte', werte: { dex: 1, spd: 1 } })),
  fw('Magic Basics')(f('magiegrundlagen', 'Magiegrundlagen', M, 'Mag +1, Res +1.', { typ: 'werte', werte: { mag: 1, res: 1 } })),
  fw('Ravaging Arts')(f('verheerende_techniken', 'Verheerende Techniken', M, 'Kritischer Treffer: Schaden +6.', { typ: 'regel', regel: 'krit_schaden_plus', wert: 6 })),
  fw('In Shadow')(f('im_schatten', 'Im Schatten', M, 'Nur Text: Nach einem Sieg im Kampf Ausweichen +10 bis zum Ende des nächsten Kampfes.')),
  fw('Great Counter')(f('grosser_konter', 'Großer Konter', M, 'Greift der Gegner zuerst an: Angriff +3.', kampf({ atk: 3 }, VERTEIDIGT))),
  fw('Bolster Health')(f('gestaerkte_gesundheit', 'Gestärkte Gesundheit', M, 'Max HP +3.', { typ: 'werte', werte: { hp: 3 } })),
  fw('Regroup')(f('sammeln', 'Sammeln', M, 'Nur Text: Weicht der Gegner dem eigenen Angriff aus, Ausweichen +20 für den Rest des Kampfes.')),
  fw('Crescendo')(f('crescendo', 'Crescendo', M, 'Nur Text: Nach jedem Sieg im Kampf Treffer +3 bis zum Ende der Karte (höchstens +30).')),
  fw('Attack, Get Back')(f('zuschlagen_zurueckweichen', 'Zuschlagen, zurückweichen', M, 'Mit Kampftechnik: Ausweichen +10.', kampf({ avoid: 10 }, { mitKunst: true }))),
  fw('Protecting Wings')(f('schutzschwingen', 'Schutzschwingen', M, 'Res +3.', { typ: 'werte', werte: { res: 3 } })),
  fw('Piety')(f('froemmigkeit', 'Frömmigkeit', M, 'Lck +3.', { typ: 'werte', werte: { lck: 3 } })),
  fw('Bind Dexterity')(f('bindung_dex', 'Bindung: Dex', M, 'Benachbarte Gegner: Dex −3.', { typ: 'aura', radius: 1, ziel: 'gegner', werte: { dex: -3 } })),
  fw('Bind Speed')(f('bindung_spd', 'Bindung: Spd', M, 'Benachbarte Gegner: Spd −3.', { typ: 'aura', radius: 1, ziel: 'gegner', werte: { spd: -3 } })),
  fw('Bind Resistance')(f('bindung_res', 'Bindung: Res', M, 'Benachbarte Gegner: Res −3.', { typ: 'aura', radius: 1, ziel: 'gegner', werte: { res: -3 } })),
  {
    ...f('lied_des_mutes', 'Lied des Mutes', M, 'Benachbarte Verbündete: Dex +2, Spd +2.', { typ: 'aura', radius: 1, ziel: 'verbuendete', werte: { dex: 2, spd: 2 } }),
    herkunft: 'FW (Song of Courage), Name übersetzt; als ständige Aura auf Nachbarn statt Technik',
  },
  fw('Ever Vigilant')(f('stete_wachsamkeit', 'Stete Wachsamkeit', M, 'Nur Text: Nach einem Sieg durch kritischen Treffer heilt die Einheit etwas HP (SL: 10 %).')),
  fw('Dark Moon')(f('dunkler_mond', 'Dunkler Mond', M, 'Beim Angreifen, Chance 10 %: halbiert Schutz/Abwehr des Ziels.', { typ: 'ausloeser', chance: { fest: 10 }, wirkung: 'verteidigung_halbieren', bedingung: ANGRIFF })),
  fw('Focused Counter')(f('gezielter_konter', 'Gezielter Konter', M, 'Greift der Gegner zuerst an: Treffer +10.', kampf({ hit: 10 }, VERTEIDIGT))),
  fw('Brace')(f('wappnen', 'Wappnen', M, 'Nur Text: Nach einem Sieg im Kampf Schutz +3 bis zur nächsten eigenen Phase.')),
  fw('Practiced Art')(f('geuebte_technik', 'Geübte Technik', M, 'Mit Kampftechnik: Treffer +10.', kampf({ hit: 10 }, { mitKunst: true }))),
  fw('Marksmanship')(f('treffsicherheit', 'Treffsicherheit', M, 'Mit Bogen: Treffer +15.', kampf({ hit: 15 }, mit('bogen')))),
  fw('Besieger')(f('belagerer', 'Belagerer', M, 'Nur Text: Steht der Gegner auf günstigem Gelände, Treffer +20.')),
  fw('Barrier')(f('barriere', 'Barriere', M, 'Benachbarte Verbündete: Res +3.', { typ: 'aura', radius: 1, ziel: 'verbuendete', werte: { res: 3 } })),
  fw('Makeshift')(f('notbehelf', 'Notbehelf', M, 'Nur Text: Chance 10 %: Die Kampftechnik kostet keine Haltbarkeit.')),
  fw('Special Dance')(f('besonderes_lied', 'Besonderes Lied', M, 'Zusatz zum Singen: Wer das Lied hört, hat bis zum Ende der Phase Dex +3 und Spd +3.', { typ: 'lied', staerken: true })),
  fw('Intercept')(f('abfangen', 'Abfangen', M, 'Wird die Einheit angegriffen: Schutz/Abwehr +5 (FW: Schaden −5).', kampf({ prot: 5 }, VERTEIDIGT))),
  fw('Fierce Shield')(f('grimmiger_schild', 'Grimmiger Schild', M, 'Beim Angreifen, Chance 50 %: erlittenen Schaden halbieren.', { typ: 'ausloeser', chance: { fest: 50 }, wirkung: 'schaden_halbieren', bedingung: ANGRIFF })),
  fw('Sky Hunter')(f('himmelsjaeger', 'Himmelsjäger', M, 'Gegen Flieger: Treffer +50.', kampf({ hit: 50 }, { zielTags: ['flieger'] }))),
  fw('Dropshadow Blade')(f('schattenfall', 'Schattenfall', M, 'Ignoriert die Geländeboni des Gegners.', { typ: 'regel', regel: 'gelaende_ignorieren' })),
  fw('Lightning Reflexes')(f('blitzreflexe', 'Blitzreflexe', M, 'Nur Text: Greift die Einheit an und ist ihr AT um 10 höher, setzt sie vor dem Gegenangriff nach.')),
  fw('Dominate Magic')(f('magie_beherrschen', 'Magie beherrschen', M, 'Nur Text: Chance 10 %: Magiewirker können nicht kontern.')),
]

// ── Waffenrang-Fähigkeiten (FW: „Schwert Lv. 1–5“, gleich für jede Waffe) ─────
const ART_NAME: Record<WeaponType, string> = {
  schwert: 'Schwert', lanze: 'Lanze', axt: 'Axt', bogen: 'Bogen', faust: 'Faust',
  wunschmagie: 'Wunschmagie', willensmagie: 'Willensmagie', stab: 'Stab',
}
const rf = (art: WeaponType, rang: 'D' | 'C' | 'B' | 'A' | 'S', name: string, text: string, herkunft: string, ...effekte: Fx[]): In => ({
  ...f(`rang_${art}_${rang.toLowerCase()}`, name, 'waffenrang', text, ...effekte),
  waffenrang: { art, rang },
  herkunft,
})
const FW_RANG: Array<['D' | 'C' | 'B' | 'A' | 'S', Bonus]> = [
  ['D', { hit: 3 }],
  ['C', { hit: 5 }],
  ['B', { hit: 5, avoid: 5 }],
  ['A', { hit: 7, avoid: 7 }],
  ['S', { hit: 10, avoid: 10, atk: 3 }],
]
const bonusText = (b: Bonus) =>
  [b.hit && `Treffer +${b.hit}`, b.avoid && `Ausweichen +${b.avoid}`, b.atk && `Angriff +${b.atk}`].filter(Boolean).join(', ')
const waffenrang: In[] = (Object.keys(ART_NAME) as WeaponType[]).flatMap((art): In[] => {
  if (art === 'stab')
    return [
      rf(art, 'D', 'Stab Lv. 1', 'Res +1.', 'eigen (FW hat keine Stab-Linie)', { typ: 'werte', werte: { res: 1 } }),
      rf(art, 'C', 'Stab Lv. 2', 'Heilung +3.', 'eigen (FW hat keine Stab-Linie)', { typ: 'heilung', plus: 3 }),
      rf(art, 'B', 'Stab Lv. 3', 'Res +2.', 'eigen (FW hat keine Stab-Linie)', { typ: 'werte', werte: { res: 2 } }),
      rf(art, 'A', 'Stab Lv. 4', 'Heilung +5.', 'eigen (FW hat keine Stab-Linie)', { typ: 'heilung', plus: 5 }),
      rf(art, 'S', 'Stab Lv. 5', 'Stab-Reichweite +1.', 'eigen (FW hat keine Stab-Linie)', { typ: 'reichweite', waffenart: ['stab'], plus: 1 }),
    ]
  const n = ART_NAME[art]
  return FW_RANG.map(([rang, b], i) =>
    rf(
      art,
      rang,
      `${n} Lv. ${i + 1}`,
      `Mit ${n}: ${bonusText(b)}.`,
      rang === 'S' ? 'FW (Lv. 5 + „-faire“ von S+, zusammengelegt), Name 3H' : `FW (Lv. ${i + 1}), Name 3H`,
      kampf(b, mit(art)),
    ),
  )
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
  // Neutrale persönliche Fähigkeiten nach FW-Vorbild (Erben des One-Shots, E-118)
  fw('Brave Assist')(f('mutiger_beistand', 'Mutiger Beistand', 'persoenlich', 'Benachbarte Verbündete: Def +3.', { typ: 'aura', radius: 1, ziel: 'verbuendete', werte: { def: 3 } })),
  fw('Solid and Sturdy')(f('unerschuetterlich', 'Unerschütterlich', 'persoenlich', 'Def +5.', { typ: 'werte', werte: { def: 5 } })),
  fw('Racing Attack')(f('rasanter_angriff', 'Rasanter Angriff', 'persoenlich', 'Beim Angreifen: Ausweichen +15.', kampf({ avoid: 15 }, ANGRIFF))),
  fw("Swashbuckler's Luck")(f('glueck_des_abenteurers', 'Glück des Abenteurers', 'persoenlich', 'Lck +3.', { typ: 'werte', werte: { lck: 3 } })),
]

// ── Lore (Spielerseite; gelten immer, belegen keinen Slot) ──────────────────
const lore: In[] = [
  f('ungeschrieben', 'Ungeschrieben', 'lore', 'Alle SCs ab Session 1: Zustandschancen gegen sie −20; +20 auf Proben gegen Erstarrung und gegen Kräfte von Omnis (04 §9, E-95).', { typ: 'zustandsschutz', minus: 20 }, { typ: 'probe', bonus: 20, gegen: 'erstarrung' }, { typ: 'probe', bonus: 20, gegen: 'omnis' }),
  f('halt_der_ersten', 'Halt der Ersten', 'lore', 'Lio und Jorin: halber Schaden durch Flächeneffekte (04 §8).'),
  f('laterne_der_ewigen_flamme', 'Laterne der Ewigen Flamme', 'lore', 'Wer die Laterne trägt und benachbarte Verbündete: Zustandschancen gegen sie −20, nicht handlungsunfähig zu machen (E-95). Wirkt, solange die Laterne im Inventar ist.', { typ: 'aura', radius: 1, ziel: 'verbuendete', bonus: {}, selbst: true, schutz: { minus: 20, immun: ['handlungsunfaehig'] } }),
  f('unberechenbar', 'Unberechenbar', 'lore', 'Nima: Wenn sie selbst vorhersehbar ist, bekommt sie Ausweichen +20 und Krit-Ausweichen +10. „Das Drehbuch kennt dich“ bringt gegen sie also nur noch +10 Treffer und keinen Krit-Bonus.', kampf({ avoid: 20, critAvoid: 10 }, { selbstVorhersehbar: true })),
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

export const faehigkeiten: In[] = [...klasse, ...meisterung, ...waffenrang, ...persoenlich, ...lore, ...gegner]

/**
 * Klassen nach FW-Vorbild (E-117): Klassenfähigkeit (FW-Anfänger haben keine), Meisterung,
 * zusätzliche Kampftechnik-Slots (FW „Kampftechniken +n“) und Meisterungs-Technik.
 */
export interface KlassenFw {
  /** FW-Klasse, deren Fähigkeiten übernommen sind. */
  fw: string
  faehigkeit?: string
  meisterung?: string
  kunstSlots?: number
  meisterKunst?: string
}
export const KLASSEN_FAEHIGKEITEN: Record<string, KlassenFw> = {
  // Grund
  rekrut: { fw: 'Bürger (Commoner)', meisterung: 'kampfgrundlagen' },
  novize: { fw: 'Bürger (Commoner)', meisterung: 'kampfgrundlagen' },
  // Anfänger
  klingenlaeufer: { fw: 'Gladiator', meisterung: 'angriffsgrundlagen' },
  axtkaempfer: { fw: 'Gladiator', meisterung: 'angriffsgrundlagen' },
  faustkaempfer: { fw: 'Gladiator', meisterung: 'angriffsgrundlagen' },
  speertraeger: { fw: 'Soldat (Soldier)', meisterung: 'verteidigungsgrundlagen' },
  jaeger: { fw: 'Jäger (Hunter)', meisterung: 'jagdgrundlagen' },
  wunschlehrling: { fw: 'Kleriker (Diviner)', meisterung: 'magiegrundlagen' },
  willenslehrling: { fw: 'Kleriker (Diviner)', meisterung: 'magiegrundlagen' },
  pfleger: { fw: 'Kleriker (Diviner)', meisterung: 'magiegrundlagen' },
  saenger: { fw: 'Kleriker (Diviner) + Tanzen', faehigkeit: 'lied', meisterung: 'magiegrundlagen' },
  wandler: { fw: 'eigen (Druidenlinie)', faehigkeit: 'tiergestalt', meisterung: 'jagdgrundlagen' },
  // Spezialist
  klingentaenzer: { fw: 'Myrmidone (Myrmidon)', faehigkeit: 'schwert_krit_3', meisterung: 'verheerende_techniken', kunstSlots: 1 },
  spaeher: { fw: 'Gauner (Rogue)', faehigkeit: 'schloesser_oeffnen', meisterung: 'im_schatten', kunstSlots: 1 },
  waechter: { fw: 'Ritter (Armored Knight)', faehigkeit: 'abwehrhaltung_3', meisterung: 'grosser_konter', kunstSlots: 1 },
  reiter: { fw: 'Light Cavalry', meisterung: 'gestaerkte_gesundheit' },
  sturmbrecher: { fw: 'Bandit (Brigand)', faehigkeit: 'axt_treffer_3', meisterung: 'sammeln', kunstSlots: 1 },
  schuetze: { fw: 'Schütze (Archer)', faehigkeit: 'bogen_treffer_5', meisterung: 'crescendo', kunstSlots: 1 },
  moench: { fw: 'Pugilist', faehigkeit: 'faust_ausweichen_3', meisterung: 'zuschlagen_zurueckweichen', kunstSlots: 1 },
  schwingenreiter: { fw: 'Wing Soldier', meisterung: 'schutzschwingen' },
  wunschweber: { fw: 'Priester (Priest)', faehigkeit: 'heilung_5', meisterung: 'froemmigkeit' },
  heiler: { fw: 'Priester (Priest)', faehigkeit: 'heilung_5', meisterung: 'froemmigkeit' },
  flammenrufer: { fw: 'Schamane (Shaman)', faehigkeit: 'magie_treffer_3', meisterung: 'bindung_dex' },
  sternendeuter: { fw: 'Schamane (Shaman)', faehigkeit: 'magie_treffer_3', meisterung: 'bindung_dex' },
  stimme: { fw: 'Troubadour + Tanzen', faehigkeit: 'lied', meisterung: 'lied_des_mutes' },
  druide: { fw: 'eigen (Druidenlinie)', faehigkeit: 'tiergestalt', meisterung: 'bindung_spd' },
  // Fortgeschritten
  schwertmeister: { fw: 'Shido', faehigkeit: 'schwert_krit_5', meisterung: 'stete_wachsamkeit', kunstSlots: 2 },
  schattenklinge: { fw: 'Ranger / High Savant', faehigkeit: 'schloesser_oeffnen', meisterung: 'dunkler_mond', kunstSlots: 2 },
  bastion: { fw: 'Panzerschild (Dreadnought)', faehigkeit: 'abwehrhaltung_5', meisterung: 'gezielter_konter', kunstSlots: 2 },
  eidritter: { fw: 'Wächter (Guardian)', faehigkeit: 'heilung_10', meisterung: 'wappnen', kunstSlots: 2 },
  kriegsherr: { fw: 'Krieger (Warrior)', faehigkeit: 'axt_treffer_5', meisterung: 'geuebte_technik', kunstSlots: 2 },
  grossmeister: { fw: 'Krieger (Warrior)', faehigkeit: 'faust_treffer_5', meisterung: 'geuebte_technik', kunstSlots: 2 },
  scharfschuetze: { fw: 'Scharfschütze (Sniper)', faehigkeit: 'bogen_treffer_10', meisterung: 'treffsicherheit', kunstSlots: 2 },
  greifenreiter: { fw: 'Dragoon', meisterung: 'belagerer', kunstSlots: 1 },
  wunschwirker: { fw: 'Bischof (Bishop)', faehigkeit: 'heilung_10', meisterung: 'barriere' },
  lichttraeger: { fw: 'Bischof (Bishop)', faehigkeit: 'heilung_10', meisterung: 'barriere' },
  willensschmied: { fw: 'Schmied (Blacksmith)', faehigkeit: 'axt_treffer_5', meisterung: 'notbehelf' },
  erste_stimme: { fw: 'Tänzer (Dancer)', faehigkeit: 'lied_der_ersten', meisterung: 'besonderes_lied', kunstSlots: 2 },
  sternenleser: { fw: 'Ovate', faehigkeit: 'magie_treffer_5', meisterung: 'bindung_spd' },
  erzdruide: { fw: 'eigen (Druidenlinie)', faehigkeit: 'tiergestalt', meisterung: 'barriere' },
  // Meister
  klingenheilige: { fw: 'Schwertmeister (Swordmaster)', faehigkeit: 'schwert_krit_7', meisterKunst: 'astra', kunstSlots: 3 },
  ungesehene: { fw: 'Shadow Seeker', faehigkeit: 'schloesser_oeffnen', meisterung: 'schattenfall', kunstSlots: 3 },
  unbeugsamer: { fw: 'Schlossritter (Castle Knight)', faehigkeit: 'abwehrhaltung_7', meisterung: 'abfangen', kunstSlots: 3 },
  erster_ritter: { fw: 'Erzritter (Great Knight)', meisterung: 'grimmiger_schild', kunstSlots: 2 },
  sternenschuetze: { fw: 'Bogenexperte (Bow Adept)', faehigkeit: 'bogen_treffer_15', meisterung: 'himmelsjaeger', kunstSlots: 3 },
  himmelswacht: { fw: 'Celestial Trooper', faehigkeit: 'flug_ausweichen_7', meisterung: 'blitzreflexe', kunstSlots: 1 },
  weltenweber: { fw: 'Weissager (Wiseman)', faehigkeit: 'heilung_15', meisterung: 'magie_beherrschen' },
  flammenherz: { fw: 'Druide (Druid)', faehigkeit: 'magie_treffer_7', meisterung: 'bindung_res' },
  urdruide: { fw: 'eigen (Druidenlinie)', faehigkeit: 'tiergestalt', meisterung: 'bindung_res' },
}
