/**
 * Fähigkeiten – docs/specs/03-waffen-gegenstaende-faehigkeiten.md §6 (E-117).
 * Quellen: klasse (gilt in der Klasse), meisterung (gelernt, bleibt), waffenrang, persoenlich, lore, gegner.
 * Klassen-, Meisterungs-, Waffenrang- und persönliche Fähigkeiten; `herkunft` nennt die Quelle.
 * „Nur Text“: Die Wirkung kann die Plattform noch nicht auswerten; die SL handhabt sie.
 */
import type { z } from 'zod'
import type { AbilitySchema } from '../schemas.ts'
import type { WeaponType } from '@faden/rules'

type In = z.input<typeof AbilitySchema>
type Fx = NonNullable<In['effekte']>[number]
type Bonus = Extract<Fx, { typ: 'kampf' }>['bonus']
type Cond = Extract<Fx, { typ: 'kampf' }>['bedingung']

const f = (id: string, name: string, source: In['quelle'], description: string, ...effects: Fx[]): In => ({
  id, name, quelle: source, beschreibung: description, effekte: effects,
})
/** Fähigkeit mit Vorbild und Namensquelle. */
const wpn = (en: string, name: 'übersetzt' | '3H' | 'FW' = 'übersetzt') => (s: In): In => ({ ...s, herkunft: `FW (${en}), Name ${name}` })
const combat = (bonus: Bonus, condition?: Cond): Fx => ({ typ: 'kampf', bonus, ...(condition ? { bedingung: condition } : {}) })
const withValue = (...weaponType: WeaponType[]) => ({ waffenart: weaponType })
const ATTACK = { initiiert: true }
const DEFENDED = { initiiert: false }
const MAGIC: WeaponType[] = ['wunschmagie', 'willensmagie']
const K = 'klasse'
const M = 'meisterung'

// ── Klassenfähigkeiten (gelten in der Klasse) ────────────────────────────
const classId: In[] = [
  wpn('Sword Crit +3')(f('schwert_krit_3', 'Schwert-Krit +3', K, 'Mit Schwert: Krit +3.', combat({ crit: 3 }, withValue('schwert')))),
  wpn('Sword Crit +5')(f('schwert_krit_5', 'Schwert-Krit +5', K, 'Mit Schwert: Krit +5.', combat({ crit: 5 }, withValue('schwert')))),
  wpn('Sword Crit +7')(f('schwert_krit_7', 'Schwert-Krit +7', K, 'Mit Schwert: Krit +7.', combat({ crit: 7 }, withValue('schwert')))),
  wpn('Axe Hit +3')(f('axt_treffer_3', 'Axt-Treffer +3', K, 'Mit Axt: Treffer +3.', combat({ hit: 3 }, withValue('axt')))),
  wpn('Axe Hit +5')(f('axt_treffer_5', 'Axt-Treffer +5', K, 'Mit Axt: Treffer +5.', combat({ hit: 5 }, withValue('axt')))),
  wpn('Brawl Hit +5')(f('faust_treffer_5', 'Faust-Treffer +5', K, 'Mit Faust: Treffer +5.', combat({ hit: 5 }, withValue('faust')))),
  wpn('Brawl Avo +3')(f('faust_ausweichen_3', 'Faust-Ausweichen +3', K, 'Mit Faust: Ausweichen +3.', combat({ avoid: 3 }, withValue('faust')))),
  wpn('Bow Hit +5')(f('bogen_treffer_5', 'Bogen-Treffer +5', K, 'Mit Bogen: Treffer +5.', combat({ hit: 5 }, withValue('bogen')))),
  wpn('Bow Hit +10')(f('bogen_treffer_10', 'Bogen-Treffer +10', K, 'Mit Bogen: Treffer +10.', combat({ hit: 10 }, withValue('bogen')))),
  wpn('Bow Hit +15')(f('bogen_treffer_15', 'Bogen-Treffer +15', K, 'Mit Bogen: Treffer +15.', combat({ hit: 15 }, withValue('bogen')))),
  wpn('Magic Hit +3')(f('magie_treffer_3', 'Magie-Treffer +3', K, 'Mit Magie: Treffer +3.', combat({ hit: 3 }, withValue(...MAGIC)))),
  wpn('Magic Hit +5')(f('magie_treffer_5', 'Magie-Treffer +5', K, 'Mit Magie: Treffer +5.', combat({ hit: 5 }, withValue(...MAGIC)))),
  wpn('Magic Hit +7')(f('magie_treffer_7', 'Magie-Treffer +7', K, 'Mit Magie: Treffer +7.', combat({ hit: 7 }, withValue(...MAGIC)))),
  wpn('Magic Heal +5')(f('heilung_5', 'Heilung +5', K, 'Heilung +5.', { typ: 'heilung', plus: 5 })),
  wpn('Magic Heal +10')(f('heilung_10', 'Heilung +10', K, 'Heilung +10.', { typ: 'heilung', plus: 10 })),
  wpn('Magic Heal +15')(f('heilung_15', 'Heilung +15', K, 'Heilung +15.', { typ: 'heilung', plus: 15 })),
  wpn('Strike-Last Def +3')(f('abwehrhaltung_3', 'Abwehrhaltung +3', K, 'Greift der Gegner zuerst an: Schutz/Abwehr +3.', combat({ prot: 3 }, DEFENDED))),
  wpn('Strike-Last Def +5')(f('abwehrhaltung_5', 'Abwehrhaltung +5', K, 'Greift der Gegner zuerst an: Schutz/Abwehr +5.', combat({ prot: 5 }, DEFENDED))),
  wpn('Strike-Last Def +7')(f('abwehrhaltung_7', 'Abwehrhaltung +7', K, 'Greift der Gegner zuerst an: Schutz/Abwehr +7.', combat({ prot: 7 }, DEFENDED))),
  wpn('Flying Avo +7')(f('flug_ausweichen_7', 'Flug-Ausweichen +7', K, 'Ausweichen +7.', combat({ avoid: 7 }))),
  wpn('Locktouch', '3H')(f('schloesser_oeffnen', 'Schlossknacker', K, 'Öffnet Türen und Truhen ohne Schlüssel.', { typ: 'aktion', aktion: 'schloss_oeffnen' })),
  wpn('Dance', '3H')(f('lied', 'Lied', K, 'Befehl „Singen“ (wie „Tanzen“): Eine benachbarte verbündete Einheit, die schon gehandelt hat, darf noch einmal ziehen und handeln (nicht auf andere Singende).', { typ: 'aktion', aktion: 'lied' })),
  {
    ...f('lied_der_ersten', 'Lied der Ersten', K, 'Wie „Lied“; wer das Lied hört, verliert zusätzlich 1 Stufe Erstarrung. Lios Wiegenlied gegen die Stille.', { typ: 'aktion', aktion: 'lied' }, { typ: 'lied', erstarrungMinus: 1 }),
    herkunft: 'FW (Dance) + eigen (Erstarrung, Story)',
  },
]

// ── Meisterungen (einmal gelernt, belegen einen Slot) ────────────────────
const mastery: In[] = [
  wpn('Combat Basics')(f('kampfgrundlagen', 'Kampfgrundlagen', M, 'Treffer +3, Ausweichen +3.', combat({ hit: 3, avoid: 3 }))),
  wpn('Attack Basics')(f('angriffsgrundlagen', 'Angriffsgrundlagen', M, 'Str +1.', { typ: 'werte', werte: { str: 1 } })),
  wpn('Defense Basics')(f('verteidigungsgrundlagen', 'Verteidigungsgrundlagen', M, 'Def +1.', { typ: 'werte', werte: { def: 1 } })),
  wpn('Hunting Basics')(f('jagdgrundlagen', 'Jagdgrundlagen', M, 'Dex +1, Spd +1.', { typ: 'werte', werte: { dex: 1, spd: 1 } })),
  wpn('Magic Basics')(f('magiegrundlagen', 'Magiegrundlagen', M, 'Mag +1, Res +1.', { typ: 'werte', werte: { mag: 1, res: 1 } })),
  wpn('Ravaging Arts')(f('verheerende_techniken', 'Verheerende Techniken', M, 'Kritischer Treffer: Schaden +6.', { typ: 'regel', regel: 'krit_schaden_plus', wert: 6 })),
  wpn('In Shadow')(f('im_schatten', 'Im Schatten', M, 'Nur Text: Nach einem Sieg im Kampf Ausweichen +10 bis zum Ende des nächsten Kampfes.')),
  wpn('Great Counter')(f('grosser_konter', 'Großer Konter', M, 'Greift der Gegner zuerst an: Angriff +3.', combat({ atk: 3 }, DEFENDED))),
  wpn('Bolster Health')(f('gestaerkte_gesundheit', 'Gestärkte Gesundheit', M, 'Max HP +3.', { typ: 'werte', werte: { hp: 3 } })),
  wpn('Regroup')(f('sammeln', 'Sammeln', M, 'Nur Text: Weicht der Gegner dem eigenen Angriff aus, Ausweichen +20 für den Rest des Kampfes.')),
  wpn('Crescendo')(f('crescendo', 'Crescendo', M, 'Nur Text: Nach jedem Sieg im Kampf Treffer +3 bis zum Ende der Karte (höchstens +30).')),
  wpn('Attack, Get Back')(f('zuschlagen_zurueckweichen', 'Zuschlagen, zurückweichen', M, 'Mit Kampftechnik: Ausweichen +10.', combat({ avoid: 10 }, { mitKunst: true }))),
  wpn('Protecting Wings')(f('schutzschwingen', 'Schutzschwingen', M, 'Res +3.', { typ: 'werte', werte: { res: 3 } })),
  wpn('Piety')(f('froemmigkeit', 'Frömmigkeit', M, 'Lck +3.', { typ: 'werte', werte: { lck: 3 } })),
  wpn('Bind Dexterity')(f('bindung_dex', 'Bindung: Dex', M, 'Benachbarte Gegner: Dex −3.', { typ: 'aura', radius: 1, ziel: 'gegner', werte: { dex: -3 } })),
  wpn('Bind Speed')(f('bindung_spd', 'Bindung: Spd', M, 'Benachbarte Gegner: Spd −3.', { typ: 'aura', radius: 1, ziel: 'gegner', werte: { spd: -3 } })),
  wpn('Bind Resistance')(f('bindung_res', 'Bindung: Res', M, 'Benachbarte Gegner: Res −3.', { typ: 'aura', radius: 1, ziel: 'gegner', werte: { res: -3 } })),
  {
    ...f('lied_des_mutes', 'Lied des Mutes', M, 'Benachbarte Verbündete: Dex +2, Spd +2.', { typ: 'aura', radius: 1, ziel: 'verbuendete', werte: { dex: 2, spd: 2 } }),
    herkunft: 'FW (Song of Courage), Name übersetzt; als ständige Aura auf Nachbarn statt Technik',
  },
  wpn('Ever Vigilant')(f('stete_wachsamkeit', 'Stete Wachsamkeit', M, 'Nur Text: Nach einem Sieg durch kritischen Treffer heilt die Einheit etwas HP (SL: 10 %).')),
  wpn('Dark Moon')(f('dunkler_mond', 'Dunkler Mond', M, 'Beim Angreifen, Chance 10 %: halbiert Schutz/Abwehr des Ziels.', { typ: 'ausloeser', chance: { fest: 10 }, wirkung: 'verteidigung_halbieren', bedingung: ATTACK })),
  wpn('Focused Counter')(f('gezielter_konter', 'Gezielter Konter', M, 'Greift der Gegner zuerst an: Treffer +10.', combat({ hit: 10 }, DEFENDED))),
  wpn('Brace')(f('wappnen', 'Wappnen', M, 'Nur Text: Nach einem Sieg im Kampf Schutz +3 bis zur nächsten eigenen Phase.')),
  wpn('Practiced Art')(f('geuebte_technik', 'Geübte Technik', M, 'Mit Kampftechnik: Treffer +10.', combat({ hit: 10 }, { mitKunst: true }))),
  wpn('Marksmanship')(f('treffsicherheit', 'Treffsicherheit', M, 'Mit Bogen: Treffer +15.', combat({ hit: 15 }, withValue('bogen')))),
  wpn('Besieger')(f('belagerer', 'Belagerer', M, 'Nur Text: Steht der Gegner auf günstigem Gelände, Treffer +20.')),
  wpn('Barrier')(f('barriere', 'Barriere', M, 'Benachbarte Verbündete: Res +3.', { typ: 'aura', radius: 1, ziel: 'verbuendete', werte: { res: 3 } })),
  wpn('Makeshift')(f('notbehelf', 'Notbehelf', M, 'Nur Text: Chance 10 %: Die Kampftechnik kostet keine Haltbarkeit.')),
  wpn('Special Dance')(f('besonderes_lied', 'Besonderes Lied', M, 'Zusatz zum Singen: Wer das Lied hört, hat bis zum Ende der Phase Dex +3 und Spd +3.', { typ: 'lied', staerken: true })),
  wpn('Intercept')(f('abfangen', 'Abfangen', M, 'Wird die Einheit angegriffen: Schutz/Abwehr +5.', combat({ prot: 5 }, DEFENDED))),
  wpn('Fierce Shield')(f('grimmiger_schild', 'Grimmiger Schild', M, 'Beim Angreifen, Chance 50 %: erlittenen Schaden halbieren.', { typ: 'ausloeser', chance: { fest: 50 }, wirkung: 'schaden_halbieren', bedingung: ATTACK })),
  wpn('Sky Hunter')(f('himmelsjaeger', 'Himmelsjäger', M, 'Gegen Flieger: Treffer +50.', combat({ hit: 50 }, { zielTags: ['flieger'] }))),
  wpn('Dropshadow Blade')(f('schattenfall', 'Schattenfall', M, 'Ignoriert die Geländeboni des Gegners.', { typ: 'regel', regel: 'gelaende_ignorieren' })),
  wpn('Lightning Reflexes')(f('blitzreflexe', 'Blitzreflexe', M, 'Nur Text: Greift die Einheit an und ist ihr AT um 10 höher, setzt sie vor dem Gegenangriff nach.')),
  wpn('Dominate Magic')(f('magie_beherrschen', 'Magie beherrschen', M, 'Nur Text: Chance 10 %: Magiewirker können nicht kontern.')),
]

// ── Waffenrang-Fähigkeiten („Schwert Lv. 1–5“, gleich für jede Waffe) ─────
const KIND_NAME: Record<WeaponType, string> = {
  schwert: 'Schwert', lanze: 'Lanze', axt: 'Axt', bogen: 'Bogen', faust: 'Faust',
  wunschmagie: 'Wunschmagie', willensmagie: 'Willensmagie', stab: 'Stab',
}
const rf = (kind: WeaponType, rankValue: 'D' | 'C' | 'B' | 'A' | 'S', name: string, text: string, origin: string, ...effects: Fx[]): In => ({
  ...f(`rang_${kind}_${rankValue.toLowerCase()}`, name, 'waffenrang', text, ...effects),
  waffenrang: { art: kind, rang: rankValue },
  herkunft: origin,
})
const WEAPON_RANK: Array<['D' | 'C' | 'B' | 'A' | 'S', Bonus]> = [
  ['D', { hit: 3 }],
  ['C', { hit: 5 }],
  ['B', { hit: 5, avoid: 5 }],
  ['A', { hit: 7, avoid: 7 }],
  ['S', { hit: 10, avoid: 10, atk: 3 }],
]
const bonusText = (b: Bonus) =>
  [b.hit && `Treffer +${b.hit}`, b.avoid && `Ausweichen +${b.avoid}`, b.atk && `Angriff +${b.atk}`].filter(Boolean).join(', ')
const weaponRank: In[] = (Object.keys(KIND_NAME) as WeaponType[]).flatMap((kind): In[] => {
  if (kind === 'stab')
    return [
      rf(kind, 'D', 'Stab Lv. 1', 'Res +1.', 'eigen (FW hat keine Stab-Linie)', { typ: 'werte', werte: { res: 1 } }),
      rf(kind, 'C', 'Stab Lv. 2', 'Heilung +3.', 'eigen (FW hat keine Stab-Linie)', { typ: 'heilung', plus: 3 }),
      rf(kind, 'B', 'Stab Lv. 3', 'Res +2.', 'eigen (FW hat keine Stab-Linie)', { typ: 'werte', werte: { res: 2 } }),
      rf(kind, 'A', 'Stab Lv. 4', 'Heilung +5.', 'eigen (FW hat keine Stab-Linie)', { typ: 'heilung', plus: 5 }),
      rf(kind, 'S', 'Stab Lv. 5', 'Stab-Reichweite +1.', 'eigen (FW hat keine Stab-Linie)', { typ: 'reichweite', waffenart: ['stab'], plus: 1 }),
    ]
  const n = KIND_NAME[kind]
  return WEAPON_RANK.map(([rankValue, b], i) =>
    rf(
      kind,
      rankValue,
      `${n} Lv. ${i + 1}`,
      `Mit ${n}: ${bonusText(b)}.`,
      rankValue === 'S' ? 'FW (Lv. 5 + „-faire“ von S+, zusammengelegt), Name 3H' : `FW (Lv. ${i + 1}), Name 3H`,
      combat(b, withValue(kind)),
    ),
  )
})

// ── Persönliche Fähigkeiten (Auswahl bei der Erschaffung, 02 §2; Linien, E-123) ──
/** Stufenfähigkeit einer persönlichen Linie: ab Stufe 20 bzw. 35, kommt in die Slots. */
const startAt = (from: string, level: number) => (s: In): In => ({ ...s, stufe: { von: from, ab: level } })
/** Alte persönliche Fähigkeit: bleibt für bestehende Figuren, ist aber nicht mehr wählbar. */
const old = (s: In): In => ({ ...s, nichtWaehlbar: true })
const P = 'persoenlich'
const personal: In[] = [
  f('eigene', 'Eigene Fähigkeit', P, 'Mit der SL vereinbart (Text am Bogen). Die Wirkung handhabt die SL, bis sie eine Regel dafür festlegt.'),

  // Erben des One-Shots (E-123, ersetzt die neutralen Fähigkeiten aus E-118)
  wpn('Stage Directions, Dante')(f('regieanweisung', 'Regieanweisung', P, 'Verbündete bis 2 Felder entfernt: Krit-Ausweichen +10. Gewürfelt zu Beginn jeder eigenen Phase (Chance Cha ÷ 2 %); gelingt der Wurf, wirkt sie bis zum nächsten.', { typ: 'aura', radius: 2, ziel: 'verbuendete', bonus: { critAvoid: 10 }, chance: { wert: 'cha', faktor: 0.5 } })),
  startAt('regieanweisung', 20)(wpn('Dramatic Effect, Dante')(f('dramatischer_effekt', 'Dramatischer Effekt', P, 'Wirkt die Regieanweisung, bekommen dieselben Verbündeten zusätzlich Treffer +10.', { typ: 'aura', radius: 2, ziel: 'verbuendete', bonus: { hit: 10 }, chance: { wert: 'cha', faktor: 0.5 } }))),
  startAt('regieanweisung', 35)(wpn('Dramatic Effect+, Dante')(f('dramatischer_effekt_plus', 'Dramatischer Effekt+', P, 'Wirkt die Regieanweisung, bekommen dieselben Verbündeten zusätzlich Treffer +10 und Krit +10.', { typ: 'aura', radius: 2, ziel: 'verbuendete', bonus: { hit: 10, crit: 10 }, chance: { wert: 'cha', faktor: 0.5 } }))),
  wpn("Guardian's Duty, Buccar")(f('waechterpflicht', 'Wächterpflicht', P, 'Erlittener Schaden 90 %.', { typ: 'regel', regel: 'erlittener_schaden_prozent', wert: 90 })),
  startAt('waechterpflicht', 20)(wpn('Retaliatory Blow, Buccar')(f('vergeltungsschlag', 'Vergeltungsschlag', P, 'Greift der Gegner an: 5 % Chance je Treffer auf Schaden ×1,3.', { typ: 'ausloeser', chance: { fest: 5 }, wirkung: 'schaden_plus_30', bedingung: DEFENDED }))),
  startAt('waechterpflicht', 35)(wpn('Retaliatory Blow+, Buccar')(f('vergeltungsschlag_plus', 'Vergeltungsschlag+', P, 'Greift der Gegner an: 10 % Chance je Treffer auf Schaden ×1,3.', { typ: 'ausloeser', chance: { fest: 10 }, wirkung: 'schaden_plus_30', bedingung: DEFENDED }))),
  wpn('Racing Attack, Lysander')(f('rasanter_angriff', 'Rasanter Angriff', P, 'Beim Angreifen: Ausweichen +15.', combat({ avoid: 15 }, ATTACK))),
  startAt('rasanter_angriff', 20)(wpn('Accelerate, Lysander')(f('beschleunigen', 'Beschleunigen', P, 'Je besiegtem Gegner in dieser Begegnung: Spd +1 (höchstens +10).', { typ: 'pro_sieg', werte: { spd: 1 }, max: 10 }))),
  startAt('rasanter_angriff', 35)(wpn('Accelerate+, Lysander')(f('beschleunigen_plus', 'Beschleunigen+', P, 'Je besiegtem Gegner in dieser Begegnung: Spd +2 (höchstens +10).', { typ: 'pro_sieg', werte: { spd: 2 }, max: 10 }))),
  wpn('Graceful Light, Fianna')(f('gnadenlicht', 'Gnadenlicht', P, 'Heilzauber: Chance Lck %, dass er keine Nutzung verbraucht.', { typ: 'heilung', plus: 0, kostenlos: true, chance: { wert: 'lck', faktor: 1 } })),
  startAt('gnadenlicht', 20)(wpn('Gift of Faith, Fianna')(f('gabe_des_glaubens', 'Gabe des Glaubens', P, 'Beim Heilen: Chance Lck %, dass die Heilung +20 HP bringt.', { typ: 'heilung', plus: 20, chance: { wert: 'lck', faktor: 1 } }))),
  startAt('gnadenlicht', 35)(wpn('Gift of Faith+, Fianna')(f('gabe_des_glaubens_plus', 'Gabe des Glaubens+', P, 'Beim Heilen: Chance Lck %, dass die Heilung +30 HP bringt.', { typ: 'heilung', plus: 30, chance: { wert: 'lck', faktor: 1 } }))),

  // Auswahl für eigene Figuren (E-123): Linien, die die Plattform ganz auswertet
  wpn('Expert Counter, Jasmine')(f('meisterkonter', 'Meisterkonter', P, 'Greift der Gegner an: Treffer +20.', combat({ hit: 20 }, DEFENDED))),
  startAt('meisterkonter', 20)(wpn('Raging Counter, Jasmine')(f('wuetender_konter', 'Wütender Konter', P, 'Greift der Gegner an: Angriff +3.', combat({ atk: 3 }, DEFENDED)))),
  startAt('meisterkonter', 35)(wpn('Raging Counter+, Jasmine')(f('wuetender_konter_plus', 'Wütender Konter+', P, 'Greift der Gegner an: Angriff +3, Krit +10.', combat({ atk: 3, crit: 10 }, DEFENDED)))),
  wpn('Steadfast, Loretta')(f('standhaft', 'Standhaft', P, 'Ab 50 % HP: Ausweichen +10.', combat({ avoid: 10 }, { hpAbProzent: 50 }))),
  startAt('standhaft', 20)(wpn('Peak Form, Loretta')(f('bestform', 'Bestform', P, 'Bei vollen HP: Angriff +3.', combat({ atk: 3 }, { hpVoll: true })))),
  startAt('standhaft', 35)(wpn('Peak Form+, Loretta')(f('bestform_plus', 'Bestform+', P, 'Bei vollen HP: Angriff +3, Ausweichen +10.', combat({ atk: 3, avoid: 10 }, { hpVoll: true })))),
  wpn('Power Arts, Tobias')(f('kraftvolle_technik', 'Kraftvolle Technik', P, 'Mit Kampftechnik: Angriff +3.', combat({ atk: 3 }, { mitKunst: true }))),
  startAt('kraftvolle_technik', 20)(wpn('All-Out Attack, Tobias')(f('volle_wucht', 'Volle Wucht', P, 'Mit Kampftechnik: 30 % Chance je Treffer auf Schaden ×1,3.', { typ: 'ausloeser', chance: { fest: 30 }, wirkung: 'schaden_plus_30', bedingung: { mitKunst: true } }))),
  startAt('kraftvolle_technik', 35)(wpn('All-Out Attack+, Tobias')(f('volle_wucht_plus', 'Volle Wucht+', P, 'Mit Kampftechnik: 30 % Chance je Treffer auf Schaden ×1,5.', { typ: 'ausloeser', chance: { fest: 30 }, wirkung: 'schaden_plus_50', bedingung: { mitKunst: true } }))),
  wpn('Healing Knowledge, Sofia')(f('heilwissen', 'Heilwissen', P, 'Heilen: +10 HP.', { typ: 'heilung', plus: 10 })),
  startAt('heilwissen', 20)(wpn('Distant Healing, Sofia')(f('weite_heilung', 'Weite Heilung', P, 'Heilzauber und Stäbe: Reichweite +1.', { typ: 'reichweite', waffenart: ['stab'], plus: 1 }))),
  startAt('heilwissen', 35)(wpn('Distant Healing+, Sofia')(f('weite_heilung_plus', 'Weite Heilung+', P, 'Heilzauber und Stäbe: Reichweite +2.', { typ: 'reichweite', waffenart: ['stab'], plus: 2 }))),
  wpn('Sage Advice, Bonaventure')(f('weiser_rat', 'Weiser Rat', P, 'Benachbarte Verbündete: Dex +3.', { typ: 'aura', radius: 1, ziel: 'verbuendete', werte: { dex: 3 } })),
  startAt('weiser_rat', 20)(wpn('Additional Intel, Bonaventure')(f('wertvolle_hinweise', 'Wertvolle Hinweise', P, 'Benachbarte Verbündete: Treffer +10. Gewürfelt zu Beginn jeder eigenen Phase (30 %); gelingt der Wurf, wirkt es bis zum nächsten.', { typ: 'aura', radius: 1, ziel: 'verbuendete', bonus: { hit: 10 }, chance: { fest: 30 } }))),
  startAt('weiser_rat', 35)(wpn('Additional Intel+, Bonaventure')(f('wertvolle_hinweise_plus', 'Wertvolle Hinweise+', P, 'Benachbarte Verbündete: Treffer +20. Gewürfelt zu Beginn jeder eigenen Phase (30 %); gelingt der Wurf, wirkt es bis zum nächsten.', { typ: 'aura', radius: 1, ziel: 'verbuendete', bonus: { hit: 20 }, chance: { fest: 30 } }))),
  wpn('Close Call, Simon')(f('knapp_davon', 'Knapp davongekommen', P, 'Tödlicher Treffer: Chance Lck %, mit 1 HP zu überleben.', { typ: 'ausloeser', chance: { wert: 'lck', faktor: 1 }, wirkung: 'ueberleben' })),
  startAt('knapp_davon', 20)(wpn("Devil's Luck, Simon")(f('teufelsglueck', 'Teufelsglück', P, 'Je besiegtem Gegner in dieser Begegnung: Lck +1 (höchstens +10).', { typ: 'pro_sieg', werte: { lck: 1 }, max: 10 }))),
  startAt('knapp_davon', 35)(wpn("Devil's Luck+, Simon")(f('teufelsglueck_plus', 'Teufelsglück+', P, 'Je besiegtem Gegner in dieser Begegnung: Lck +2 (höchstens +10).', { typ: 'pro_sieg', werte: { lck: 2 }, max: 10 }))),
  wpn('Hellbent Axe, Majide')(f('axtwut', 'Axtwut', P, 'Mit Axt: Angriff +3.', combat({ atk: 3 }, withValue('axt')))),
  startAt('axtwut', 20)(wpn('Fear Nothing, Majide')(f('furchtlos', 'Furchtlos', P, 'Beim Angreifen: Angriff +3, Ausweichen −30.', combat({ atk: 3, avoid: -30 }, ATTACK)))),
  startAt('axtwut', 35)(wpn('Fear Nothing+, Majide')(f('furchtlos_plus', 'Furchtlos+', P, 'Beim Angreifen: Angriff +6, Ausweichen −30.', combat({ atk: 6, avoid: -30 }, ATTACK)))),
  wpn('Heavy-Bow User, Inyoni')(f('schwerer_bogen', 'Schwerer Bogen', P, 'Mit Bogen: Angriff +3.', combat({ atk: 3 }, withValue('bogen')))),
  startAt('schwerer_bogen', 20)(wpn('Pierce, Inyoni')(f('durchbohren', 'Durchbohren', P, 'Bogen-Kampftechniken: Angriff +2, Krit +5.', combat({ atk: 2, crit: 5 }, { waffenart: ['bogen'], mitKunst: true })))),
  startAt('schwerer_bogen', 35)(wpn('Pierce+, Inyoni')(f('durchbohren_plus', 'Durchbohren+', P, 'Bogen-Kampftechniken: Angriff +4, Krit +10.', combat({ atk: 4, crit: 10 }, { waffenart: ['bogen'], mitKunst: true })))),

  // Alte Fassung (vor E-123): bleibt für bestehende Figuren, nicht mehr wählbar
  ...[
    f('glueckskind', 'Glückskind', P, 'Lck +3, Krit-Ausweichen +10.', { typ: 'werte', werte: { lck: 3 } }, combat({ critAvoid: 10 })),
    f('kaempferherz', 'Kämpferherz', P, 'Unter 50 % HP: Angriff +4.', combat({ atk: 4 }, { hpUnterProzent: 50 })),
    f('ruhige_hand', 'Ruhige Hand', P, 'Treffer +10.', combat({ hit: 10 })),
    f('leichtfuss', 'Leichtfuß', P, 'Ausweichen +10.', combat({ avoid: 10 })),
    f('dickhaut', 'Dickhaut', P, 'HP +5.', { typ: 'werte', werte: { hp: 5 } }),
    f('lernbegierig', 'Lernbegierig', P, 'EP +20 %.', { typ: 'ep', prozent: 20 }),
    f('wortgewandt', 'Wortgewandt', P, 'Cha +3.', { typ: 'werte', werte: { cha: 3 } }),
    f('wachsam', 'Wachsam', P, 'Weisheit +3.', { typ: 'mental', werte: { weisheit: 3 } }),
    f('erster_schlag', 'Erster Schlag', P, 'Beim Angreifen: AT +4.', combat({ as: 4 }, ATTACK)),
    f('gegenwehr', 'Gegenwehr', P, 'Beim Verteidigen: Angriff +4.', combat({ atk: 4 }, DEFENDED)),
    f('herdfeuer', 'Herdfeuer', P, 'Im Lager: Alle am Feuer haben im nächsten Kapitel +5 max HP.', { typ: 'aktion', aktion: 'herdfeuer' }),
    f('gelehrt', 'Gelehrt', P, 'Wissen +3.', { typ: 'mental', werte: { wissen: 3 } }),
    wpn('Brave Assist')(f('mutiger_beistand', 'Mutiger Beistand', P, 'Benachbarte Verbündete: Def +3.', { typ: 'aura', radius: 1, ziel: 'verbuendete', werte: { def: 3 } })),
    wpn('Solid and Sturdy')(f('unerschuetterlich', 'Unerschütterlich', P, 'Def +5.', { typ: 'werte', werte: { def: 5 } })),
    wpn("Swashbuckler's Luck")(f('glueck_des_abenteurers', 'Glück des Abenteurers', P, 'Lck +3.', { typ: 'werte', werte: { lck: 3 } })),
  ].map(old),
]

// ── Lore (Spielerseite; gelten immer, belegen keinen Slot) ──────────────────
const lore: In[] = [
  f('ungeschrieben', 'Ungeschrieben', 'lore', 'Alle SCs ab Session 1: Zustandschancen gegen sie −20; +20 auf Proben gegen Erstarrung und gegen Kräfte von Omnis (04 §9, E-95).', { typ: 'zustandsschutz', minus: 20 }, { typ: 'probe', bonus: 20, gegen: 'erstarrung' }, { typ: 'probe', bonus: 20, gegen: 'omnis' }),
  f('halt_der_ersten', 'Halt der Ersten', 'lore', 'Lio und Jorin: halber Schaden durch Flächeneffekte (04 §8).'),
  f('laterne_der_ewigen_flamme', 'Laterne der Ewigen Flamme', 'lore', 'Wer die Laterne trägt und benachbarte Verbündete: Zustandschancen gegen sie −20, nicht handlungsunfähig zu machen (E-95). Wirkt, solange die Laterne im Inventar ist.', { typ: 'aura', radius: 1, ziel: 'verbuendete', bonus: {}, selbst: true, schutz: { minus: 20, immun: ['handlungsunfaehig'] } }),
  f('unberechenbar', 'Unberechenbar', 'lore', 'Nima: Wenn sie selbst vorhersehbar ist, bekommt sie Ausweichen +20 und Krit-Ausweichen +10. „Das Drehbuch kennt dich“ bringt gegen sie also nur noch +10 Treffer und keinen Krit-Bonus.', combat({ avoid: 20, critAvoid: 10 }, { selbstVorhersehbar: true })),
]

// ── Gegner ───────────────────────────────────────────────────────────────────
const enemy: In[] = [
  f('drehbuch_kennt_dich', 'Das Drehbuch kennt dich', 'gegner', '+30 Treffer und +10 Krit gegen Ziele, die zweimal hintereinander dieselbe Waffe, Kampftechnik oder denselben Zauber genutzt haben (04 §3).', combat({ hit: 30, crit: 10 }, { zielVorhersehbar: true })),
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
  f('stille_beruehrt_erstarrte', 'Stille berührt Erstarrte', 'gegner', 'Gegen Ziele mit mindestens 1 Stufe Erstarrung: Angriff +8.', combat({ atk: 8 }, { zielTags: ['erstarrt'] })),
  f('wort_der_ruhe', 'Wort der Ruhe', 'gegner', 'Aktion: ein Ziel in 1–6 Feldern: Erstarrung +1, Chance 70 + (Mag − Res des Ziels) / 2.', { typ: 'aktion', aktion: 'wort_der_ruhe' }),
  {
    ...f('predigt_der_erloesung', 'Predigt der Erlösung', 'gegner', 'Aktion, 1× alle zwei Runden: Gambit im Kegel von 3 Feldern, Mt 10 magisch, Treffer 85; Treffer: bis zum Ende seiner nächsten Phase handlungsunfähig, lächelnd, Chance 40 + (Mag − Res) / 2. Brams Laterne schützt ihn und seine Nachbarn davor. Kein Gegenangriff.', { typ: 'aktion', aktion: 'predigt_der_erloesung' }, { typ: 'gambit', form: 'kegel', groesse: 3, mt: 10, hit: 85, schadensart: 'magisch', zustand: { zustand: 'handlungsunfaehig', basis: 40 } }),
    nutzung: { abklingen: 2 },
  },
  // Omnis im Herzen des Risses (E-124): Seiten werden eine Phase vorher angekündigt
  { ...f('satz_der_gewissheit', 'Satz der Gewissheit', 'gegner', 'Seite (wird angekündigt): ein Erbe irgendwo auf der Karte; das Feld und seine Nachbarn leuchten bis zur nächsten Gegnerphase. Wer dann dort steht: Mt 10 magisch, Treffer 100; Erstarrung +1, Chance 40 + (Mag − Res) / 2. Der Spieler hört einen wahren Satz über seine Figur.', { typ: 'aktion', aktion: 'satz_der_gewissheit' }, { typ: 'gambit', form: 'kreis', groesse: 1, um: 'ziel', reichweite: 99, mt: 10, hit: 100, schadensart: 'magisch', zustand: { zustand: 'erstarrung', basis: 40 } }), herkunft: 'eigen' },
  { ...f('ende_des_absatzes', 'Ende des Absatzes', 'gegner', 'Seite (wird angekündigt): um einen Erben herum 2 Felder; leuchten bis zur nächsten Gegnerphase. Wer dann dort steht: festgesetzt bis zum Ende seiner nächsten Phase, Chance 60 + (Mag − Res) / 2. Kein Schaden.', { typ: 'aktion', aktion: 'ende_des_absatzes' }, { typ: 'gambit', form: 'kreis', groesse: 2, um: 'ziel', reichweite: 99, hit: 100, schadensart: 'magisch', zustand: { zustand: 'festgesetzt', basis: 60 } }), herkunft: 'eigen' },
  f('die_geschriebenen_kommen', 'Die Geschriebenen kommen', 'gegner', 'Seite: Zwei Geschriebene Soldaten erscheinen auf freien Feldern nach Wahl der SL (Verstärkung „Jetzt“; im One-Shot Stufe 35 auf einer Insel, im Finale von Arc 3 auf der Stufe der Gruppe). Höchstens 4 gleichzeitig.', { typ: 'aktion', aktion: 'die_geschriebenen_kommen' }),
  f('kreise_aus_gold', 'Kreise aus Gold', 'gegner', 'Omnis verliert nie HP. Um ihn drehen sich Kreise (Barriere): Bis zur Wende sind sie versiegelt, nichts geschieht. Danach trifft Schaden den äußeren Kreis; ist er leer, zerbricht er. Ein gesprochener Satz zerbricht einen Kreis sofort. Sind alle gebrochen, öffnet sich die Naht.'),
  f('ueberall_zugleich', 'Überall zugleich', 'gegner', 'Omnis steht an der Naht und auf jeder Insel. Jeder kann ihn von jedem Feld aus angreifen (Reichweite egal). Er kontert nie.'),
  f('troestende_hand', 'Tröstende Hand', 'gegner', 'Aktion: ein Geschriebener in 1–3 Feldern heilt 15 HP. Wirkt nicht auf den Gewissheitswächter.', { typ: 'aktion', aktion: 'troestende_hand' }),
  f('ich_vergebe_dir', 'Ich vergebe dir', 'gegner', 'Beim Verteidigen: Schutz/Abwehr +10. Hat der Angreifer in diesem Zug mit ihm gesprochen, gilt es gegen ihn nicht (SL schaltet es ab).', combat({ prot: 10 }, { initiiert: false })),
  f('wir_sehen_uns_am_anfang', 'Wir sehen uns am Anfang', 'gegner', 'Bei 0 HP stirbt der Herold nicht. Er sinkt auf die Knie, und die Prozession trägt ihn nach Norden.'),
  f('die_maske', 'Die Maske', 'gegner', 'Sie lässt sich durch nichts lösen. Gefragt, wer er ist, schweigt er; er lügt nie.'),
  // Arc 3 (eigen, aus den 5e-Werten der Kampagne übertragen, 08 §3)
  f('aldeon_drei_phasen', 'Drei Phasen', 'gegner', 'Drei HP-Balken (Phase 1 und 2 je voll, Phase 3 halb). Fällt ein Balken auf 0, verfällt jeder weitere Schaden gegen ihn bis zum Ende dieser Spielerphase, und die nächste Phase beginnt. Phase 1 „Der Prediger“: Predigt der Erlösung höchstens einmal. Phase 2 „Der Herold“: Maske, er schwebt (bewegt sich wie ein Flieger), Predigt alle zwei Runden, und zu Beginn jeder Gegnerphase zusätzlich eine Seite (Ende des Absatzes, Die Geschriebenen kommen oder Die Seite füllt sich). Phase 3 „Der Mensch“: nur noch 1 Aktion, keine Predigt, keine Seiten.'),
  f('die_seite_fuellt_sich', 'Die Seite füllt sich', 'gegner', 'Seite (nur Phase 2): Jede gegnerische Einheit mit mindestens 1 Stufe Erstarrung erhält eine weitere.'),
  f('fenster_der_erloesung', 'Das Fenster der Erlösung', 'gegner', 'Phase 3, nur mit mindestens 4 Zweifeln: Wer ihn erreichen will, nutzt seine Aktion für einen Zweifel-Moment und eine Cha- oder Weisheit-Probe. 3 Erfolge in zwei Runden: Er lebt. Sonst spricht er die Letzte Predigt (Kampagne: Arc 3 – Gegner des Finales).'),
  f('feld_der_stille', 'Feld der Stille', 'gegner', 'Zu Beginn der Gegnerphase: jede gegnerische Einheit in 2 Feldern: Erstarrung +1, Chance 40 + (Mag − Res) / 2.', { typ: 'phase', wann: 'eigene', radius: 2, ziel: 'gegner', zustand: { zustand: 'erstarrung', basis: 40 } }),
  f('die_routine_ist_beendet', 'Die Routine ist beendet', 'gegner', 'Bekommt Torvek eine Wahl statt eines Urteils (Aldeons Ring oder ein Brief, Aktion neben ihm, keine Probe), befiehlt er es: Alle Willenlosen scheiden aus der Begegnung aus.'),
  f('benannt_werden', 'Goreth Vael', 'gegner', 'Benennt ihn seine Schwester (Aktion neben ihm), handelt er eine Runde nicht, gibt alle gestohlenen Träume frei und scheidet als gewöhnlicher Wunschloser aus.'),
  f('koerperlos', 'Körperlos', 'gegner', 'Physischer Schaden gegen ihn ist halbiert.', { typ: 'regel', regel: 'koerperlos' }),
]

export const abilities: In[] = [...classId, ...mastery, ...weaponRank, ...personal, ...lore, ...enemy]

/**
 * Klassen mit Vorbild (E-117): Klassenfähigkeit (Anfänger haben keine), Meisterung,
 * zusätzliche Kampftechnik-Slots („Kampftechniken +n“) und Meisterungs-Technik.
 */
export interface ClassWeapons {
  /** Vorbild-Klasse, deren Fähigkeiten übernommen sind. */
  fw: string
  faehigkeit?: string
  meisterung?: string
  kunstSlots?: number
  meisterKunst?: string
}
export const CLASS_ABILITIES: Record<string, ClassWeapons> = {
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
  // Meister
  klingenheilige: { fw: 'Schwertmeister (Swordmaster)', faehigkeit: 'schwert_krit_7', meisterKunst: 'astra', kunstSlots: 3 },
  ungesehene: { fw: 'Shadow Seeker', faehigkeit: 'schloesser_oeffnen', meisterung: 'schattenfall', kunstSlots: 3 },
  unbeugsamer: { fw: 'Schlossritter (Castle Knight)', faehigkeit: 'abwehrhaltung_7', meisterung: 'abfangen', kunstSlots: 3 },
  erster_ritter: { fw: 'Erzritter (Great Knight)', meisterung: 'grimmiger_schild', kunstSlots: 2 },
  sternenschuetze: { fw: 'Bogenexperte (Bow Adept)', faehigkeit: 'bogen_treffer_15', meisterung: 'himmelsjaeger', kunstSlots: 3 },
  himmelswacht: { fw: 'Celestial Trooper', faehigkeit: 'flug_ausweichen_7', meisterung: 'blitzreflexe', kunstSlots: 1 },
  weltenweber: { fw: 'Weissager (Wiseman)', faehigkeit: 'heilung_15', meisterung: 'magie_beherrschen' },
  flammenherz: { fw: 'Druide (Druid)', faehigkeit: 'magie_treffer_7', meisterung: 'bindung_res' },
}
