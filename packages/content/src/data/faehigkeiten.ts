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
type Fx = NonNullable<In['effects']>[number]
type Bonus = Extract<Fx, { type: 'combat' }>['bonus']
type Cond = Extract<Fx, { type: 'combat' }>['condition']

const f = (id: string, name: string, source: In['source'], description: string, ...effects: Fx[]): In => ({
  id, name, source: source, description: description, effects: effects,
})
/** Fähigkeit mit Vorbild und Namensquelle. */
const wpn = (en: string, name: 'übersetzt' | '3H' | 'FW' = 'übersetzt') => (s: In): In => ({ ...s, origin: `FW (${en}), Name ${name}` })
const combat = (bonus: Bonus, condition?: Cond): Fx => ({ type: 'combat', bonus, ...(condition ? { condition: condition } : {}) })
const withValue = (...weaponType: WeaponType[]) => ({ weaponType: weaponType })
const ATTACK = { initiated: true }
const DEFENDED = { initiated: false }
const MAGIC: WeaponType[] = ['wish_magic', 'will_magic']
const K = 'class'
const M = 'mastery'

// ── Klassenfähigkeiten (gelten in der Klasse) ────────────────────────────
const classId: In[] = [
  wpn('Sword Crit +3')(f('schwert_krit_3', 'Schwert-Krit +3', K, 'Mit Schwert: Krit +3.', combat({ crit: 3 }, withValue('sword')))),
  wpn('Sword Crit +5')(f('schwert_krit_5', 'Schwert-Krit +5', K, 'Mit Schwert: Krit +5.', combat({ crit: 5 }, withValue('sword')))),
  wpn('Sword Crit +7')(f('schwert_krit_7', 'Schwert-Krit +7', K, 'Mit Schwert: Krit +7.', combat({ crit: 7 }, withValue('sword')))),
  wpn('Axe Hit +3')(f('axt_treffer_3', 'Axt-Treffer +3', K, 'Mit Axt: Treffer +3.', combat({ hit: 3 }, withValue('axe')))),
  wpn('Axe Hit +5')(f('axt_treffer_5', 'Axt-Treffer +5', K, 'Mit Axt: Treffer +5.', combat({ hit: 5 }, withValue('axe')))),
  wpn('Brawl Hit +5')(f('faust_treffer_5', 'Faust-Treffer +5', K, 'Mit Faust: Treffer +5.', combat({ hit: 5 }, withValue('fist')))),
  wpn('Brawl Avo +3')(f('faust_ausweichen_3', 'Faust-Ausweichen +3', K, 'Mit Faust: Ausweichen +3.', combat({ avoid: 3 }, withValue('fist')))),
  wpn('Bow Hit +5')(f('bogen_treffer_5', 'Bogen-Treffer +5', K, 'Mit Bogen: Treffer +5.', combat({ hit: 5 }, withValue('bow')))),
  wpn('Bow Hit +10')(f('bogen_treffer_10', 'Bogen-Treffer +10', K, 'Mit Bogen: Treffer +10.', combat({ hit: 10 }, withValue('bow')))),
  wpn('Bow Hit +15')(f('bogen_treffer_15', 'Bogen-Treffer +15', K, 'Mit Bogen: Treffer +15.', combat({ hit: 15 }, withValue('bow')))),
  wpn('Magic Hit +3')(f('magie_treffer_3', 'Magie-Treffer +3', K, 'Mit Magie: Treffer +3.', combat({ hit: 3 }, withValue(...MAGIC)))),
  wpn('Magic Hit +5')(f('magie_treffer_5', 'Magie-Treffer +5', K, 'Mit Magie: Treffer +5.', combat({ hit: 5 }, withValue(...MAGIC)))),
  wpn('Magic Hit +7')(f('magie_treffer_7', 'Magie-Treffer +7', K, 'Mit Magie: Treffer +7.', combat({ hit: 7 }, withValue(...MAGIC)))),
  wpn('Magic Heal +5')(f('heilung_5', 'Heilung +5', K, 'Heilung +5.', { type: 'healing', plus: 5 })),
  wpn('Magic Heal +10')(f('heilung_10', 'Heilung +10', K, 'Heilung +10.', { type: 'healing', plus: 10 })),
  wpn('Magic Heal +15')(f('heilung_15', 'Heilung +15', K, 'Heilung +15.', { type: 'healing', plus: 15 })),
  wpn('Strike-Last Def +3')(f('abwehrhaltung_3', 'Abwehrhaltung +3', K, 'Greift der Gegner zuerst an: Schutz/Abwehr +3.', combat({ prot: 3 }, DEFENDED))),
  wpn('Strike-Last Def +5')(f('abwehrhaltung_5', 'Abwehrhaltung +5', K, 'Greift der Gegner zuerst an: Schutz/Abwehr +5.', combat({ prot: 5 }, DEFENDED))),
  wpn('Strike-Last Def +7')(f('abwehrhaltung_7', 'Abwehrhaltung +7', K, 'Greift der Gegner zuerst an: Schutz/Abwehr +7.', combat({ prot: 7 }, DEFENDED))),
  wpn('Flying Avo +7')(f('flug_ausweichen_7', 'Flug-Ausweichen +7', K, 'Ausweichen +7.', combat({ avoid: 7 }))),
  wpn('Locktouch', '3H')(f('schloesser_oeffnen', 'Schlossknacker', K, 'Öffnet Türen und Truhen ohne Schlüssel.', { type: 'action', action: 'schloss_oeffnen' })),
  wpn('Dance', '3H')(f('lied', 'Lied', K, 'Befehl „Singen“ (wie „Tanzen“): Eine benachbarte verbündete Einheit, die schon gehandelt hat, darf noch einmal ziehen und handeln (nicht auf andere Singende).', { type: 'action', action: 'lied' })),
  {
    ...f('lied_der_ersten', 'Lied der Ersten', K, 'Wie „Lied“; wer das Lied hört, verliert zusätzlich 1 Stufe Erstarrung. Lios Wiegenlied gegen die Stille.', { type: 'action', action: 'lied' }, { type: 'song', torporMinus: 1 }),
    origin: 'FW (Dance) + eigen (Erstarrung, Story)',
  },
]

// ── Meisterungen (einmal gelernt, belegen einen Slot) ────────────────────
const mastery: In[] = [
  wpn('Combat Basics')(f('kampfgrundlagen', 'Kampfgrundlagen', M, 'Treffer +3, Ausweichen +3.', combat({ hit: 3, avoid: 3 }))),
  wpn('Attack Basics')(f('angriffsgrundlagen', 'Angriffsgrundlagen', M, 'Str +1.', { type: 'stats', stats: { str: 1 } })),
  wpn('Defense Basics')(f('verteidigungsgrundlagen', 'Verteidigungsgrundlagen', M, 'Def +1.', { type: 'stats', stats: { def: 1 } })),
  wpn('Hunting Basics')(f('jagdgrundlagen', 'Jagdgrundlagen', M, 'Dex +1, Spd +1.', { type: 'stats', stats: { dex: 1, spd: 1 } })),
  wpn('Magic Basics')(f('magiegrundlagen', 'Magiegrundlagen', M, 'Mag +1, Res +1.', { type: 'stats', stats: { mag: 1, res: 1 } })),
  wpn('Ravaging Arts')(f('verheerende_techniken', 'Verheerende Techniken', M, 'Kritischer Treffer: Schaden +6.', { type: 'rule', rule: 'crit_damage_plus', value: 6 })),
  wpn('In Shadow')(f('im_schatten', 'Im Schatten', M, 'Nur Text: Nach einem Sieg im Kampf Ausweichen +10 bis zum Ende des nächsten Kampfes.')),
  wpn('Great Counter')(f('grosser_konter', 'Großer Konter', M, 'Greift der Gegner zuerst an: Angriff +3.', combat({ atk: 3 }, DEFENDED))),
  wpn('Bolster Health')(f('gestaerkte_gesundheit', 'Gestärkte Gesundheit', M, 'Max HP +3.', { type: 'stats', stats: { hp: 3 } })),
  wpn('Regroup')(f('sammeln', 'Sammeln', M, 'Nur Text: Weicht der Gegner dem eigenen Angriff aus, Ausweichen +20 für den Rest des Kampfes.')),
  wpn('Crescendo')(f('crescendo', 'Crescendo', M, 'Nur Text: Nach jedem Sieg im Kampf Treffer +3 bis zum Ende der Karte (höchstens +30).')),
  wpn('Attack, Get Back')(f('zuschlagen_zurueckweichen', 'Zuschlagen, zurückweichen', M, 'Mit Kampftechnik: Ausweichen +10.', combat({ avoid: 10 }, { withArt: true }))),
  wpn('Protecting Wings')(f('schutzschwingen', 'Schutzschwingen', M, 'Res +3.', { type: 'stats', stats: { res: 3 } })),
  wpn('Piety')(f('froemmigkeit', 'Frömmigkeit', M, 'Lck +3.', { type: 'stats', stats: { lck: 3 } })),
  wpn('Bind Dexterity')(f('bindung_dex', 'Bindung: Dex', M, 'Benachbarte Gegner: Dex −3.', { type: 'aura', radius: 1, target: 'enemy', stats: { dex: -3 } })),
  wpn('Bind Speed')(f('bindung_spd', 'Bindung: Spd', M, 'Benachbarte Gegner: Spd −3.', { type: 'aura', radius: 1, target: 'enemy', stats: { spd: -3 } })),
  wpn('Bind Resistance')(f('bindung_res', 'Bindung: Res', M, 'Benachbarte Gegner: Res −3.', { type: 'aura', radius: 1, target: 'enemy', stats: { res: -3 } })),
  {
    ...f('lied_des_mutes', 'Lied des Mutes', M, 'Benachbarte Verbündete: Dex +2, Spd +2.', { type: 'aura', radius: 1, target: 'allies', stats: { dex: 2, spd: 2 } }),
    origin: 'FW (Song of Courage), Name übersetzt; als ständige Aura auf Nachbarn statt Technik',
  },
  wpn('Ever Vigilant')(f('stete_wachsamkeit', 'Stete Wachsamkeit', M, 'Nur Text: Nach einem Sieg durch kritischen Treffer heilt die Einheit etwas HP (SL: 10 %).')),
  wpn('Dark Moon')(f('dunkler_mond', 'Dunkler Mond', M, 'Beim Angreifen, Chance 10 %: halbiert Schutz/Abwehr des Ziels.', { type: 'trigger', chance: { fixed: 10 }, effect: 'halve_defense', condition: ATTACK })),
  wpn('Focused Counter')(f('gezielter_konter', 'Gezielter Konter', M, 'Greift der Gegner zuerst an: Treffer +10.', combat({ hit: 10 }, DEFENDED))),
  wpn('Brace')(f('wappnen', 'Wappnen', M, 'Nur Text: Nach einem Sieg im Kampf Schutz +3 bis zur nächsten eigenen Phase.')),
  wpn('Practiced Art')(f('geuebte_technik', 'Geübte Technik', M, 'Mit Kampftechnik: Treffer +10.', combat({ hit: 10 }, { withArt: true }))),
  wpn('Marksmanship')(f('treffsicherheit', 'Treffsicherheit', M, 'Mit Bogen: Treffer +15.', combat({ hit: 15 }, withValue('bow')))),
  wpn('Besieger')(f('belagerer', 'Belagerer', M, 'Nur Text: Steht der Gegner auf günstigem Gelände, Treffer +20.')),
  wpn('Barrier')(f('barriere', 'Barriere', M, 'Benachbarte Verbündete: Res +3.', { type: 'aura', radius: 1, target: 'allies', stats: { res: 3 } })),
  wpn('Makeshift')(f('notbehelf', 'Notbehelf', M, 'Nur Text: Chance 10 %: Die Kampftechnik kostet keine Haltbarkeit.')),
  wpn('Special Dance')(f('besonderes_lied', 'Besonderes Lied', M, 'Zusatz zum Singen: Wer das Lied hört, hat bis zum Ende der Phase Dex +3 und Spd +3.', { type: 'song', strengthen: true })),
  wpn('Intercept')(f('abfangen', 'Abfangen', M, 'Wird die Einheit angegriffen: Schutz/Abwehr +5.', combat({ prot: 5 }, DEFENDED))),
  wpn('Fierce Shield')(f('grimmiger_schild', 'Grimmiger Schild', M, 'Beim Angreifen, Chance 50 %: erlittenen Schaden halbieren.', { type: 'trigger', chance: { fixed: 50 }, effect: 'halve_damage', condition: ATTACK })),
  wpn('Sky Hunter')(f('himmelsjaeger', 'Himmelsjäger', M, 'Gegen Flieger: Treffer +50.', combat({ hit: 50 }, { targetTags: ['flier'] }))),
  wpn('Dropshadow Blade')(f('schattenfall', 'Schattenfall', M, 'Ignoriert die Geländeboni des Gegners.', { type: 'rule', rule: 'ignore_terrain' })),
  wpn('Lightning Reflexes')(f('blitzreflexe', 'Blitzreflexe', M, 'Nur Text: Greift die Einheit an und ist ihr AT um 10 höher, setzt sie vor dem Gegenangriff nach.')),
  wpn('Dominate Magic')(f('magie_beherrschen', 'Magie beherrschen', M, 'Nur Text: Chance 10 %: Magiewirker können nicht kontern.')),
]

// ── Waffenrang-Fähigkeiten („Schwert Lv. 1–5“, gleich für jede Waffe) ─────
const KIND_NAME: Record<WeaponType, string> = {
  sword: 'Schwert', lance: 'Lanze', axe: 'Axt', bow: 'Bogen', fist: 'Faust',
  wish_magic: 'Wunschmagie', will_magic: 'Willensmagie', staff: 'Stab',
}
/** The weapon type as it appears in rank ability IDs (`rang_schwert_b`); IDs are stored and stay as they are. */
const RANK_ID_PART: Record<WeaponType, string> = {
  sword: 'schwert', lance: 'lanze', axe: 'axt', bow: 'bogen', fist: 'faust',
  wish_magic: 'wunschmagie', will_magic: 'willensmagie', staff: 'stab',
}
const rf = (kind: WeaponType, rankValue: 'D' | 'C' | 'B' | 'A' | 'S', name: string, text: string, origin: string, ...effects: Fx[]): In => ({
  ...f(`rang_${RANK_ID_PART[kind]}_${rankValue.toLowerCase()}`, name, 'weapon_rank', text, ...effects),
  weaponRank: { kind: kind, rank: rankValue },
  origin: origin,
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
  if (kind === 'staff')
    return [
      rf(kind, 'D', 'Stab Lv. 1', 'Res +1.', 'eigen (FW hat keine Stab-Linie)', { type: 'stats', stats: { res: 1 } }),
      rf(kind, 'C', 'Stab Lv. 2', 'Heilung +3.', 'eigen (FW hat keine Stab-Linie)', { type: 'healing', plus: 3 }),
      rf(kind, 'B', 'Stab Lv. 3', 'Res +2.', 'eigen (FW hat keine Stab-Linie)', { type: 'stats', stats: { res: 2 } }),
      rf(kind, 'A', 'Stab Lv. 4', 'Heilung +5.', 'eigen (FW hat keine Stab-Linie)', { type: 'healing', plus: 5 }),
      rf(kind, 'S', 'Stab Lv. 5', 'Stab-Reichweite +1.', 'eigen (FW hat keine Stab-Linie)', { type: 'range', weaponType: ['staff'], plus: 1 }),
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
const startAt = (from: string, level: number) => (s: In): In => ({ ...s, level: { from: from, startAt: level } })
/** Alte persönliche Fähigkeit: bleibt für bestehende Figuren, ist aber nicht mehr wählbar. */
const old = (s: In): In => ({ ...s, notSelectable: true })
const P = 'personal'
const personal: In[] = [
  f('eigene', 'Eigene Fähigkeit', P, 'Mit der SL vereinbart (Text am Bogen). Die Wirkung handhabt die SL, bis sie eine Regel dafür festlegt.'),

  // Erben des One-Shots (E-123, ersetzt die neutralen Fähigkeiten aus E-118)
  wpn('Stage Directions, Dante')(f('regieanweisung', 'Regieanweisung', P, 'Verbündete bis 2 Felder entfernt: Krit-Ausweichen +10. Gewürfelt zu Beginn jeder eigenen Phase (Chance Cha ÷ 2 %); gelingt der Wurf, wirkt sie bis zum nächsten.', { type: 'aura', radius: 2, target: 'allies', bonus: { critAvoid: 10 }, chance: { value: 'cha', factor: 0.5 } })),
  startAt('regieanweisung', 20)(wpn('Dramatic Effect, Dante')(f('dramatischer_effekt', 'Dramatischer Effekt', P, 'Wirkt die Regieanweisung, bekommen dieselben Verbündeten zusätzlich Treffer +10.', { type: 'aura', radius: 2, target: 'allies', bonus: { hit: 10 }, chance: { value: 'cha', factor: 0.5 } }))),
  startAt('regieanweisung', 35)(wpn('Dramatic Effect+, Dante')(f('dramatischer_effekt_plus', 'Dramatischer Effekt+', P, 'Wirkt die Regieanweisung, bekommen dieselben Verbündeten zusätzlich Treffer +10 und Krit +10.', { type: 'aura', radius: 2, target: 'allies', bonus: { hit: 10, crit: 10 }, chance: { value: 'cha', factor: 0.5 } }))),
  wpn("Guardian's Duty, Buccar")(f('waechterpflicht', 'Wächterpflicht', P, 'Erlittener Schaden 90 %.', { type: 'rule', rule: 'damage_taken_percent', value: 90 })),
  startAt('waechterpflicht', 20)(wpn('Retaliatory Blow, Buccar')(f('vergeltungsschlag', 'Vergeltungsschlag', P, 'Greift der Gegner an: 5 % Chance je Treffer auf Schaden ×1,3.', { type: 'trigger', chance: { fixed: 5 }, effect: 'damage_plus_30', condition: DEFENDED }))),
  startAt('waechterpflicht', 35)(wpn('Retaliatory Blow+, Buccar')(f('vergeltungsschlag_plus', 'Vergeltungsschlag+', P, 'Greift der Gegner an: 10 % Chance je Treffer auf Schaden ×1,3.', { type: 'trigger', chance: { fixed: 10 }, effect: 'damage_plus_30', condition: DEFENDED }))),
  wpn('Racing Attack, Lysander')(f('rasanter_angriff', 'Rasanter Angriff', P, 'Beim Angreifen: Ausweichen +15.', combat({ avoid: 15 }, ATTACK))),
  startAt('rasanter_angriff', 20)(wpn('Accelerate, Lysander')(f('beschleunigen', 'Beschleunigen', P, 'Je besiegtem Gegner in dieser Begegnung: Spd +1 (höchstens +10).', { type: 'per_victory', stats: { spd: 1 }, max: 10 }))),
  startAt('rasanter_angriff', 35)(wpn('Accelerate+, Lysander')(f('beschleunigen_plus', 'Beschleunigen+', P, 'Je besiegtem Gegner in dieser Begegnung: Spd +2 (höchstens +10).', { type: 'per_victory', stats: { spd: 2 }, max: 10 }))),
  wpn('Graceful Light, Fianna')(f('gnadenlicht', 'Gnadenlicht', P, 'Heilzauber: Chance Lck %, dass er keine Nutzung verbraucht.', { type: 'healing', plus: 0, free: true, chance: { value: 'lck', factor: 1 } })),
  startAt('gnadenlicht', 20)(wpn('Gift of Faith, Fianna')(f('gabe_des_glaubens', 'Gabe des Glaubens', P, 'Beim Heilen: Chance Lck %, dass die Heilung +20 HP bringt.', { type: 'healing', plus: 20, chance: { value: 'lck', factor: 1 } }))),
  startAt('gnadenlicht', 35)(wpn('Gift of Faith+, Fianna')(f('gabe_des_glaubens_plus', 'Gabe des Glaubens+', P, 'Beim Heilen: Chance Lck %, dass die Heilung +30 HP bringt.', { type: 'healing', plus: 30, chance: { value: 'lck', factor: 1 } }))),

  // Auswahl für eigene Figuren (E-123): Linien, die die Plattform ganz auswertet
  wpn('Expert Counter, Jasmine')(f('meisterkonter', 'Meisterkonter', P, 'Greift der Gegner an: Treffer +20.', combat({ hit: 20 }, DEFENDED))),
  startAt('meisterkonter', 20)(wpn('Raging Counter, Jasmine')(f('wuetender_konter', 'Wütender Konter', P, 'Greift der Gegner an: Angriff +3.', combat({ atk: 3 }, DEFENDED)))),
  startAt('meisterkonter', 35)(wpn('Raging Counter+, Jasmine')(f('wuetender_konter_plus', 'Wütender Konter+', P, 'Greift der Gegner an: Angriff +3, Krit +10.', combat({ atk: 3, crit: 10 }, DEFENDED)))),
  wpn('Steadfast, Loretta')(f('standhaft', 'Standhaft', P, 'Ab 50 % HP: Ausweichen +10.', combat({ avoid: 10 }, { hpFromPercent: 50 }))),
  startAt('standhaft', 20)(wpn('Peak Form, Loretta')(f('bestform', 'Bestform', P, 'Bei vollen HP: Angriff +3.', combat({ atk: 3 }, { hpFull: true })))),
  startAt('standhaft', 35)(wpn('Peak Form+, Loretta')(f('bestform_plus', 'Bestform+', P, 'Bei vollen HP: Angriff +3, Ausweichen +10.', combat({ atk: 3, avoid: 10 }, { hpFull: true })))),
  wpn('Power Arts, Tobias')(f('kraftvolle_technik', 'Kraftvolle Technik', P, 'Mit Kampftechnik: Angriff +3.', combat({ atk: 3 }, { withArt: true }))),
  startAt('kraftvolle_technik', 20)(wpn('All-Out Attack, Tobias')(f('volle_wucht', 'Volle Wucht', P, 'Mit Kampftechnik: 30 % Chance je Treffer auf Schaden ×1,3.', { type: 'trigger', chance: { fixed: 30 }, effect: 'damage_plus_30', condition: { withArt: true } }))),
  startAt('kraftvolle_technik', 35)(wpn('All-Out Attack+, Tobias')(f('volle_wucht_plus', 'Volle Wucht+', P, 'Mit Kampftechnik: 30 % Chance je Treffer auf Schaden ×1,5.', { type: 'trigger', chance: { fixed: 30 }, effect: 'damage_plus_50', condition: { withArt: true } }))),
  wpn('Healing Knowledge, Sofia')(f('heilwissen', 'Heilwissen', P, 'Heilen: +10 HP.', { type: 'healing', plus: 10 })),
  startAt('heilwissen', 20)(wpn('Distant Healing, Sofia')(f('weite_heilung', 'Weite Heilung', P, 'Heilzauber und Stäbe: Reichweite +1.', { type: 'range', weaponType: ['staff'], plus: 1 }))),
  startAt('heilwissen', 35)(wpn('Distant Healing+, Sofia')(f('weite_heilung_plus', 'Weite Heilung+', P, 'Heilzauber und Stäbe: Reichweite +2.', { type: 'range', weaponType: ['staff'], plus: 2 }))),
  wpn('Sage Advice, Bonaventure')(f('weiser_rat', 'Weiser Rat', P, 'Benachbarte Verbündete: Dex +3.', { type: 'aura', radius: 1, target: 'allies', stats: { dex: 3 } })),
  startAt('weiser_rat', 20)(wpn('Additional Intel, Bonaventure')(f('wertvolle_hinweise', 'Wertvolle Hinweise', P, 'Benachbarte Verbündete: Treffer +10. Gewürfelt zu Beginn jeder eigenen Phase (30 %); gelingt der Wurf, wirkt es bis zum nächsten.', { type: 'aura', radius: 1, target: 'allies', bonus: { hit: 10 }, chance: { fixed: 30 } }))),
  startAt('weiser_rat', 35)(wpn('Additional Intel+, Bonaventure')(f('wertvolle_hinweise_plus', 'Wertvolle Hinweise+', P, 'Benachbarte Verbündete: Treffer +20. Gewürfelt zu Beginn jeder eigenen Phase (30 %); gelingt der Wurf, wirkt es bis zum nächsten.', { type: 'aura', radius: 1, target: 'allies', bonus: { hit: 20 }, chance: { fixed: 30 } }))),
  wpn('Close Call, Simon')(f('knapp_davon', 'Knapp davongekommen', P, 'Tödlicher Treffer: Chance Lck %, mit 1 HP zu überleben.', { type: 'trigger', chance: { value: 'lck', factor: 1 }, effect: 'survive' })),
  startAt('knapp_davon', 20)(wpn("Devil's Luck, Simon")(f('teufelsglueck', 'Teufelsglück', P, 'Je besiegtem Gegner in dieser Begegnung: Lck +1 (höchstens +10).', { type: 'per_victory', stats: { lck: 1 }, max: 10 }))),
  startAt('knapp_davon', 35)(wpn("Devil's Luck+, Simon")(f('teufelsglueck_plus', 'Teufelsglück+', P, 'Je besiegtem Gegner in dieser Begegnung: Lck +2 (höchstens +10).', { type: 'per_victory', stats: { lck: 2 }, max: 10 }))),
  wpn('Hellbent Axe, Majide')(f('axtwut', 'Axtwut', P, 'Mit Axt: Angriff +3.', combat({ atk: 3 }, withValue('axe')))),
  startAt('axtwut', 20)(wpn('Fear Nothing, Majide')(f('furchtlos', 'Furchtlos', P, 'Beim Angreifen: Angriff +3, Ausweichen −30.', combat({ atk: 3, avoid: -30 }, ATTACK)))),
  startAt('axtwut', 35)(wpn('Fear Nothing+, Majide')(f('furchtlos_plus', 'Furchtlos+', P, 'Beim Angreifen: Angriff +6, Ausweichen −30.', combat({ atk: 6, avoid: -30 }, ATTACK)))),
  wpn('Heavy-Bow User, Inyoni')(f('schwerer_bogen', 'Schwerer Bogen', P, 'Mit Bogen: Angriff +3.', combat({ atk: 3 }, withValue('bow')))),
  startAt('schwerer_bogen', 20)(wpn('Pierce, Inyoni')(f('durchbohren', 'Durchbohren', P, 'Bogen-Kampftechniken: Angriff +2, Krit +5.', combat({ atk: 2, crit: 5 }, { weaponType: ['bow'], withArt: true })))),
  startAt('schwerer_bogen', 35)(wpn('Pierce+, Inyoni')(f('durchbohren_plus', 'Durchbohren+', P, 'Bogen-Kampftechniken: Angriff +4, Krit +10.', combat({ atk: 4, crit: 10 }, { weaponType: ['bow'], withArt: true })))),

  // Alte Fassung (vor E-123): bleibt für bestehende Figuren, nicht mehr wählbar
  ...[
    f('glueckskind', 'Glückskind', P, 'Lck +3, Krit-Ausweichen +10.', { type: 'stats', stats: { lck: 3 } }, combat({ critAvoid: 10 })),
    f('kaempferherz', 'Kämpferherz', P, 'Unter 50 % HP: Angriff +4.', combat({ atk: 4 }, { hpBelowPercent: 50 })),
    f('ruhige_hand', 'Ruhige Hand', P, 'Treffer +10.', combat({ hit: 10 })),
    f('leichtfuss', 'Leichtfuß', P, 'Ausweichen +10.', combat({ avoid: 10 })),
    f('dickhaut', 'Dickhaut', P, 'HP +5.', { type: 'stats', stats: { hp: 5 } }),
    f('lernbegierig', 'Lernbegierig', P, 'EP +20 %.', { type: 'exp', percent: 20 }),
    f('wortgewandt', 'Wortgewandt', P, 'Cha +3.', { type: 'stats', stats: { cha: 3 } }),
    f('wachsam', 'Wachsam', P, 'Weisheit +3.', { type: 'mental', stats: { wisdom: 3 } }),
    f('erster_schlag', 'Erster Schlag', P, 'Beim Angreifen: AT +4.', combat({ as: 4 }, ATTACK)),
    f('gegenwehr', 'Gegenwehr', P, 'Beim Verteidigen: Angriff +4.', combat({ atk: 4 }, DEFENDED)),
    f('herdfeuer', 'Herdfeuer', P, 'Im Lager: Alle am Feuer haben im nächsten Kapitel +5 max HP.', { type: 'action', action: 'herdfeuer' }),
    f('gelehrt', 'Gelehrt', P, 'Wissen +3.', { type: 'mental', stats: { knowledge: 3 } }),
    wpn('Brave Assist')(f('mutiger_beistand', 'Mutiger Beistand', P, 'Benachbarte Verbündete: Def +3.', { type: 'aura', radius: 1, target: 'allies', stats: { def: 3 } })),
    wpn('Solid and Sturdy')(f('unerschuetterlich', 'Unerschütterlich', P, 'Def +5.', { type: 'stats', stats: { def: 5 } })),
    wpn("Swashbuckler's Luck")(f('glueck_des_abenteurers', 'Glück des Abenteurers', P, 'Lck +3.', { type: 'stats', stats: { lck: 3 } })),
  ].map(old),
]

// ── Lore (Spielerseite; gelten immer, belegen keinen Slot) ──────────────────
const lore: In[] = [
  f('ungeschrieben', 'Ungeschrieben', 'lore', 'Alle SCs ab Session 1: Zustandschancen gegen sie −20; +20 auf Proben gegen Erstarrung und gegen Kräfte von Omnis (04 §9, E-95).', { type: 'status_protection', minus: 20 }, { type: 'check', bonus: 20, against: 'torpor' }, { type: 'check', bonus: 20, against: 'omnis' }),
  f('halt_der_ersten', 'Halt der Ersten', 'lore', 'Lio und Jorin: halber Schaden durch Flächeneffekte (04 §8).'),
  f('laterne_der_ewigen_flamme', 'Laterne der Ewigen Flamme', 'lore', 'Wer die Laterne trägt und benachbarte Verbündete: Zustandschancen gegen sie −20, nicht handlungsunfähig zu machen (E-95). Wirkt, solange die Laterne im Inventar ist.', { type: 'aura', radius: 1, target: 'allies', bonus: {}, self: true, protection: { minus: 20, immune: ['incapacitated'] } }),
  f('unberechenbar', 'Unberechenbar', 'lore', 'Nima: Wenn sie selbst vorhersehbar ist, bekommt sie Ausweichen +20 und Krit-Ausweichen +10. „Das Drehbuch kennt dich“ bringt gegen sie also nur noch +10 Treffer und keinen Krit-Bonus.', combat({ avoid: 20, critAvoid: 10 }, { selfPredictable: true })),
]

// ── Gegner ───────────────────────────────────────────────────────────────────
const enemy: In[] = [
  f('drehbuch_kennt_dich', 'Das Drehbuch kennt dich', 'enemy', '+30 Treffer und +10 Krit gegen Ziele, die zweimal hintereinander dieselbe Waffe, Kampftechnik oder denselben Zauber genutzt haben (04 §3).', combat({ hit: 30, crit: 10 }, { targetPredictable: true })),
  f('gleichtakt', 'Gleichtakt', 'enemy', 'Benachbarte Geschriebene: Treffer +5.', { type: 'aura', radius: 1, target: 'allies', bonus: { hit: 5 }, targetTags: ['written'] }),
  f('urteil', 'Urteil', 'enemy', 'Vorhersehbare Ziele können nicht kontern.', { type: 'rule', rule: 'no_enemy_counter', condition: { targetPredictable: true } }),
  f('gewissheit', 'Gewissheit', 'enemy', 'Gegner im Umkreis von 2 Feldern: Mov −2.', { type: 'aura', radius: 2, target: 'enemy', bonus: {}, mov: -2 }),
  f('erstarrung_bei_treffer', 'Erstarrender Griff', 'enemy', 'Beim Treffer: Erstarrung +1, Chance 30 + (Mag − Res des Ziels) / 2 (E-95).', { type: 'on_hit', status: 'torpor', base: 30 }),
  f('erstarrung_bei_treffer_schwer', 'Tiefer Griff', 'enemy', 'Beim Treffer: Erstarrung +1, Chance 50 + (Mag − Res des Ziels) / 2 (E-95).', { type: 'on_hit', status: 'torpor', base: 50 }),
  f('zehren', 'Zehren', 'enemy', 'Heilt sich um den verursachten Schaden.', { type: 'trigger', chance: { fixed: 100 }, effect: 'heal_from_damage' }),
  f('hohl', 'Hohl', 'enemy', 'Benachbarte Gegner: Mov −2.', { type: 'aura', radius: 1, target: 'enemy', bonus: {}, mov: -2 }),
  f('sog_aura', 'Sog', 'enemy', 'Zu Beginn der Gegnerphase: jede gegnerische Einheit in 2 Feldern: Erstarrung +1, Chance 40 + (Mag − Res) / 2.', { type: 'phase', when: 'own', radius: 2, target: 'enemy', status: { status: 'torpor', base: 40 } }),
  f('ruft_treibende', 'Ruf der Leere', 'enemy', 'Zu Beginn jeder Gegnerphase erscheint 1 Treibender auf einem freien Feld in der Nähe, in geraden Runden 2.', { type: 'phase', summon: { template: 'treibender', count: 1, countEven: 2 } }),
  f('name_dringt_durch', 'Zurückholbar', 'enemy', '„Der Name dringt durch“ wirkt: Wer den Namen kennt, macht das Ziel mit einer Aktion bis zum Ende der nächsten Gegnerphase handlungsunfähig (04 §6).'),
  f('gehorsam', 'Gehorsam', 'enemy', 'Handelt nur auf Befehl. Ohne Befehlshaber: Drittpartei.'),
  f('befehligbar', 'Befehligbar', 'enemy', 'Kann mit Cha- oder Wille-Probe (Normal) befehligt werden (04 §6).'),
  f('befehligbar_schwer', 'Schwer befehligbar', 'enemy', 'Kann mit Cha- oder Wille-Probe (Schwer) befehligt werden (04 §6).'),
  f('befehlstraeger', 'Befehlsträger', 'enemy', 'Willenlose im Umkreis von 3 Feldern: Treffer +10.', { type: 'aura', radius: 3, target: 'allies', bonus: { hit: 10 }, targetTags: ['broken'] }),
  f('befehlstraeger_fall', 'Fallender Befehl', 'enemy', 'Fällt das Gefäß, werden nahe Willenlose zur Drittpartei.'),
  {
    ...f('kristallwolke_zuenden', 'Kristallwolke zünden', 'enemy', 'Aktion, 1× pro Begegnung, Reichweite 3: Kristallwolke auf 3×3 Feldern für 3 Runden. Wer darin eine Phase beginnt oder sie betritt: Erstarrung +1, Chance 40 + (Mag der Hand − Res) / 2. Treffer in der Wolke −10 (04 §2).', { type: 'action', action: 'kristallwolke' }, { type: 'gambit', form: 'square', size: 1, around: 'target', range: 3, hit: 100, damageType: 'magical', cloud: { rounds: 3, base: 40 } }),
    use: { perEncounter: 1 },
  },
  f('verschwinden', 'Verschwinden', 'enemy', 'Nach dem Angriff: 2 Felder Restbewegung.', { type: 'movement', remainingMove: 2 }),
  {
    ...f('stille_predigt', 'Stille Predigt', 'enemy', 'Aktion, 1× pro Runde: Gambit im Kreis von 3 Feldern um ihn, ohne Schaden: Erstarrung +1, Chance 50 + (Mag − Res) / 2.', { type: 'action', action: 'stille_predigt' }, { type: 'gambit', form: 'circle', size: 3, around: 'self', hit: 100, damageType: 'magical', status: { status: 'torpor', base: 50 } }),
    use: { cooldown: 1 },
  },
  f('kristallzerfall', 'Kristallzerfall', 'enemy', 'Bei 0 HP erstarrt der Geschriebene zu weißem Kristall und zerspringt.'),
  { ...f('vorbestimmter_schlag', 'Vorbestimmter Schlag', 'enemy', 'Aktion, 1× alle zwei Runden: markiert ein Ziel in 1–6 Feldern. Bewegt es sich in seiner nächsten Phase höchstens 1 Feld, nimmt es am Ende dieser Phase 30 % seiner max HP als Schaden. (Das Drehbuch hat erwartet, dass du stehen bleibst.)', { type: 'action', action: 'vorbestimmter_schlag' }), use: { cooldown: 2 } },
  f('unverrueckbar', 'Unverrückbar', 'enemy', 'Kann nicht zurückgestoßen oder festgesetzt werden.', { type: 'rule', rule: 'immovable' }),
  f('wegstossen', 'Wegstoßen', 'enemy', 'Beim Treffer: Ziel 1 Feld zurückstoßen, wenn das Feld frei ist. Dahinter Abgrund: Sturz (zu Boden, 04 §10).', { type: 'on_hit', status: 'knockback', base: 100, fixed: true }),
  {
    ...f('strahl_der_gewissheit', 'Strahl der Gewissheit', 'enemy', 'Aktion, 1× alle zwei Runden: Gambit in einer Linie von 6 Feldern, Mt 10 physisch, Treffer 80; Treffer: festgesetzt bis zum Ende seiner nächsten Phase, Chance 60 + (Mag − Res) / 2. Kein Gegenangriff.', { type: 'action', action: 'strahl_der_gewissheit' }, { type: 'gambit', form: 'line', size: 6, mt: 10, hit: 80, damageType: 'physical', status: { status: 'rooted', base: 60 } }),
    use: { cooldown: 2 },
  },
  f('gewicht_der_gewissheit', 'Gewicht der Gewissheit', 'enemy', 'Wer seine Phase neben dem Herold beginnt, ist bis zum Ende dieser Phase beschwert (halbe Mov, kein Gegenangriff), Chance 50 + (Mag − Res) / 2. („Setz dich doch. Du bist so müde.“)', { type: 'phase', when: 'opposing', radius: 1, target: 'enemy', status: { status: 'burdened', base: 50 } }),
  f('stille_beruehrt_erstarrte', 'Stille berührt Erstarrte', 'enemy', 'Gegen Ziele mit mindestens 1 Stufe Erstarrung: Angriff +8.', combat({ atk: 8 }, { targetTags: ['torpid'] })),
  f('wort_der_ruhe', 'Wort der Ruhe', 'enemy', 'Aktion: ein Ziel in 1–6 Feldern: Erstarrung +1, Chance 70 + (Mag − Res des Ziels) / 2.', { type: 'action', action: 'wort_der_ruhe' }),
  {
    ...f('predigt_der_erloesung', 'Predigt der Erlösung', 'enemy', 'Aktion, 1× alle zwei Runden: Gambit im Kegel von 3 Feldern, Mt 10 magisch, Treffer 85; Treffer: bis zum Ende seiner nächsten Phase handlungsunfähig, lächelnd, Chance 40 + (Mag − Res) / 2. Brams Laterne schützt ihn und seine Nachbarn davor. Kein Gegenangriff.', { type: 'action', action: 'predigt_der_erloesung' }, { type: 'gambit', form: 'cone', size: 3, mt: 10, hit: 85, damageType: 'magical', status: { status: 'incapacitated', base: 40 } }),
    use: { cooldown: 2 },
  },
  // Omnis im Herzen des Risses (E-124): Seiten werden eine Phase vorher angekündigt
  { ...f('satz_der_gewissheit', 'Satz der Gewissheit', 'enemy', 'Seite (wird angekündigt): ein Erbe irgendwo auf der Karte; das Feld und seine Nachbarn leuchten bis zur nächsten Gegnerphase. Wer dann dort steht: Mt 10 magisch, Treffer 100; Erstarrung +1, Chance 40 + (Mag − Res) / 2. Der Spieler hört einen wahren Satz über seine Figur.', { type: 'action', action: 'satz_der_gewissheit' }, { type: 'gambit', form: 'circle', size: 1, around: 'target', range: 99, mt: 10, hit: 100, damageType: 'magical', status: { status: 'torpor', base: 40 } }), origin: 'eigen' },
  { ...f('ende_des_absatzes', 'Ende des Absatzes', 'enemy', 'Seite (wird angekündigt): um einen Erben herum 2 Felder; leuchten bis zur nächsten Gegnerphase. Wer dann dort steht: festgesetzt bis zum Ende seiner nächsten Phase, Chance 60 + (Mag − Res) / 2. Kein Schaden.', { type: 'action', action: 'ende_des_absatzes' }, { type: 'gambit', form: 'circle', size: 2, around: 'target', range: 99, hit: 100, damageType: 'magical', status: { status: 'rooted', base: 60 } }), origin: 'eigen' },
  f('die_geschriebenen_kommen', 'Die Geschriebenen kommen', 'enemy', 'Seite: Zwei Geschriebene Soldaten erscheinen auf freien Feldern nach Wahl der SL (Verstärkung „Jetzt“; im One-Shot Stufe 35 auf einer Insel, im Finale von Arc 3 auf der Stufe der Gruppe). Höchstens 4 gleichzeitig.', { type: 'action', action: 'die_geschriebenen_kommen' }),
  f('kreise_aus_gold', 'Kreise aus Gold', 'enemy', 'Omnis verliert nie HP. Um ihn drehen sich Kreise (Barriere): Bis zur Wende sind sie versiegelt, nichts geschieht. Danach trifft Schaden den äußeren Kreis; ist er leer, zerbricht er. Ein gesprochener Satz zerbricht einen Kreis sofort. Sind alle gebrochen, öffnet sich die Naht.'),
  f('ueberall_zugleich', 'Überall zugleich', 'enemy', 'Omnis steht an der Naht und auf jeder Insel. Jeder kann ihn von jedem Feld aus angreifen (Reichweite egal). Er kontert nie.'),
  f('troestende_hand', 'Tröstende Hand', 'enemy', 'Aktion: ein Geschriebener in 1–3 Feldern heilt 15 HP. Wirkt nicht auf den Gewissheitswächter.', { type: 'action', action: 'troestende_hand' }),
  f('ich_vergebe_dir', 'Ich vergebe dir', 'enemy', 'Beim Verteidigen: Schutz/Abwehr +10. Hat der Angreifer in diesem Zug mit ihm gesprochen, gilt es gegen ihn nicht (SL schaltet es ab).', combat({ prot: 10 }, { initiated: false })),
  f('wir_sehen_uns_am_anfang', 'Wir sehen uns am Anfang', 'enemy', 'Bei 0 HP stirbt der Herold nicht. Er sinkt auf die Knie, und die Prozession trägt ihn nach Norden.'),
  f('die_maske', 'Die Maske', 'enemy', 'Sie lässt sich durch nichts lösen. Gefragt, wer er ist, schweigt er; er lügt nie.'),
  // Arc 3 (eigen, aus den 5e-Werten der Kampagne übertragen, 08 §3)
  f('aldeon_drei_phasen', 'Drei Phasen', 'enemy', 'Drei HP-Balken (Phase 1 und 2 je voll, Phase 3 halb). Fällt ein Balken auf 0, verfällt jeder weitere Schaden gegen ihn bis zum Ende dieser Spielerphase, und die nächste Phase beginnt. Phase 1 „Der Prediger“: Predigt der Erlösung höchstens einmal. Phase 2 „Der Herold“: Maske, er schwebt (bewegt sich wie ein Flieger), Predigt alle zwei Runden, und zu Beginn jeder Gegnerphase zusätzlich eine Seite (Ende des Absatzes, Die Geschriebenen kommen oder Die Seite füllt sich). Phase 3 „Der Mensch“: nur noch 1 Aktion, keine Predigt, keine Seiten.'),
  f('die_seite_fuellt_sich', 'Die Seite füllt sich', 'enemy', 'Seite (nur Phase 2): Jede gegnerische Einheit mit mindestens 1 Stufe Erstarrung erhält eine weitere.'),
  f('fenster_der_erloesung', 'Das Fenster der Erlösung', 'enemy', 'Phase 3, nur mit mindestens 4 Zweifeln: Wer ihn erreichen will, nutzt seine Aktion für einen Zweifel-Moment und eine Cha- oder Weisheit-Probe. 3 Erfolge in zwei Runden: Er lebt. Sonst spricht er die Letzte Predigt (Kampagne: Arc 3 – Gegner des Finales).'),
  f('feld_der_stille', 'Feld der Stille', 'enemy', 'Zu Beginn der Gegnerphase: jede gegnerische Einheit in 2 Feldern: Erstarrung +1, Chance 40 + (Mag − Res) / 2.', { type: 'phase', when: 'own', radius: 2, target: 'enemy', status: { status: 'torpor', base: 40 } }),
  f('die_routine_ist_beendet', 'Die Routine ist beendet', 'enemy', 'Bekommt Torvek eine Wahl statt eines Urteils (Aldeons Ring oder ein Brief, Aktion neben ihm, keine Probe), befiehlt er es: Alle Willenlosen scheiden aus der Begegnung aus.'),
  f('benannt_werden', 'Goreth Vael', 'enemy', 'Benennt ihn seine Schwester (Aktion neben ihm), handelt er eine Runde nicht, gibt alle gestohlenen Träume frei und scheidet als gewöhnlicher Wunschloser aus.'),
  f('koerperlos', 'Körperlos', 'enemy', 'Physischer Schaden gegen ihn ist halbiert.', { type: 'rule', rule: 'incorporeal' }),
]

export const abilities: In[] = [...classId, ...mastery, ...weaponRank, ...personal, ...lore, ...enemy]

/**
 * Klassen mit Vorbild (E-117): Klassenfähigkeit (Anfänger haben keine), Meisterung,
 * zusätzliche Kampftechnik-Slots („Kampftechniken +n“) und Meisterungs-Technik.
 */
export interface ClassWeapons {
  /** Vorbild-Klasse, deren Fähigkeiten übernommen sind. */
  wpn: string
  ability?: string
  mastery?: string
  artSlots?: number
  masterArt?: string
}
export const CLASS_ABILITIES: Record<string, ClassWeapons> = {
  // Grund
  rekrut: { wpn: 'Bürger (Commoner)', mastery: 'kampfgrundlagen' },
  novize: { wpn: 'Bürger (Commoner)', mastery: 'kampfgrundlagen' },
  // Anfänger
  klingenlaeufer: { wpn: 'Gladiator', mastery: 'angriffsgrundlagen' },
  axtkaempfer: { wpn: 'Gladiator', mastery: 'angriffsgrundlagen' },
  faustkaempfer: { wpn: 'Gladiator', mastery: 'angriffsgrundlagen' },
  speertraeger: { wpn: 'Soldat (Soldier)', mastery: 'verteidigungsgrundlagen' },
  jaeger: { wpn: 'Jäger (Hunter)', mastery: 'jagdgrundlagen' },
  wunschlehrling: { wpn: 'Kleriker (Diviner)', mastery: 'magiegrundlagen' },
  willenslehrling: { wpn: 'Kleriker (Diviner)', mastery: 'magiegrundlagen' },
  pfleger: { wpn: 'Kleriker (Diviner)', mastery: 'magiegrundlagen' },
  saenger: { wpn: 'Kleriker (Diviner) + Tanzen', ability: 'lied', mastery: 'magiegrundlagen' },
  // Spezialist
  klingentaenzer: { wpn: 'Myrmidone (Myrmidon)', ability: 'schwert_krit_3', mastery: 'verheerende_techniken', artSlots: 1 },
  spaeher: { wpn: 'Gauner (Rogue)', ability: 'schloesser_oeffnen', mastery: 'im_schatten', artSlots: 1 },
  waechter: { wpn: 'Ritter (Armored Knight)', ability: 'abwehrhaltung_3', mastery: 'grosser_konter', artSlots: 1 },
  reiter: { wpn: 'Light Cavalry', mastery: 'gestaerkte_gesundheit' },
  sturmbrecher: { wpn: 'Bandit (Brigand)', ability: 'axt_treffer_3', mastery: 'sammeln', artSlots: 1 },
  schuetze: { wpn: 'Schütze (Archer)', ability: 'bogen_treffer_5', mastery: 'crescendo', artSlots: 1 },
  moench: { wpn: 'Pugilist', ability: 'faust_ausweichen_3', mastery: 'zuschlagen_zurueckweichen', artSlots: 1 },
  schwingenreiter: { wpn: 'Wing Soldier', mastery: 'schutzschwingen' },
  wunschweber: { wpn: 'Priester (Priest)', ability: 'heilung_5', mastery: 'froemmigkeit' },
  heiler: { wpn: 'Priester (Priest)', ability: 'heilung_5', mastery: 'froemmigkeit' },
  flammenrufer: { wpn: 'Schamane (Shaman)', ability: 'magie_treffer_3', mastery: 'bindung_dex' },
  sternendeuter: { wpn: 'Schamane (Shaman)', ability: 'magie_treffer_3', mastery: 'bindung_dex' },
  stimme: { wpn: 'Troubadour + Tanzen', ability: 'lied', mastery: 'lied_des_mutes' },
  // Fortgeschritten
  schwertmeister: { wpn: 'Shido', ability: 'schwert_krit_5', mastery: 'stete_wachsamkeit', artSlots: 2 },
  schattenklinge: { wpn: 'Ranger / High Savant', ability: 'schloesser_oeffnen', mastery: 'dunkler_mond', artSlots: 2 },
  bastion: { wpn: 'Panzerschild (Dreadnought)', ability: 'abwehrhaltung_5', mastery: 'gezielter_konter', artSlots: 2 },
  eidritter: { wpn: 'Wächter (Guardian)', ability: 'heilung_10', mastery: 'wappnen', artSlots: 2 },
  kriegsherr: { wpn: 'Krieger (Warrior)', ability: 'axt_treffer_5', mastery: 'geuebte_technik', artSlots: 2 },
  grossmeister: { wpn: 'Krieger (Warrior)', ability: 'faust_treffer_5', mastery: 'geuebte_technik', artSlots: 2 },
  scharfschuetze: { wpn: 'Scharfschütze (Sniper)', ability: 'bogen_treffer_10', mastery: 'treffsicherheit', artSlots: 2 },
  greifenreiter: { wpn: 'Dragoon', mastery: 'belagerer', artSlots: 1 },
  wunschwirker: { wpn: 'Bischof (Bishop)', ability: 'heilung_10', mastery: 'barriere' },
  lichttraeger: { wpn: 'Bischof (Bishop)', ability: 'heilung_10', mastery: 'barriere' },
  willensschmied: { wpn: 'Schmied (Blacksmith)', ability: 'axt_treffer_5', mastery: 'notbehelf' },
  erste_stimme: { wpn: 'Tänzer (Dancer)', ability: 'lied_der_ersten', mastery: 'besonderes_lied', artSlots: 2 },
  sternenleser: { wpn: 'Ovate', ability: 'magie_treffer_5', mastery: 'bindung_spd' },
  // Meister
  klingenheilige: { wpn: 'Schwertmeister (Swordmaster)', ability: 'schwert_krit_7', masterArt: 'astra', artSlots: 3 },
  ungesehene: { wpn: 'Shadow Seeker', ability: 'schloesser_oeffnen', mastery: 'schattenfall', artSlots: 3 },
  unbeugsamer: { wpn: 'Schlossritter (Castle Knight)', ability: 'abwehrhaltung_7', mastery: 'abfangen', artSlots: 3 },
  erster_ritter: { wpn: 'Erzritter (Great Knight)', mastery: 'grimmiger_schild', artSlots: 2 },
  sternenschuetze: { wpn: 'Bogenexperte (Bow Adept)', ability: 'bogen_treffer_15', mastery: 'himmelsjaeger', artSlots: 3 },
  himmelswacht: { wpn: 'Celestial Trooper', ability: 'flug_ausweichen_7', mastery: 'blitzreflexe', artSlots: 1 },
  weltenweber: { wpn: 'Weissager (Wiseman)', ability: 'heilung_15', mastery: 'magie_beherrschen' },
  flammenherz: { wpn: 'Druide (Druid)', ability: 'magie_treffer_7', mastery: 'bindung_res' },
}
