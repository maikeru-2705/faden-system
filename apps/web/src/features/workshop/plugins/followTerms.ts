/** Names when the switched-on plugins change: what the GM did not change follows the plugins. */
import { MENTAL_KEYS, WEAPON_TYPES } from '@faden/rules'
import { pluginTerms, resolveTerms, type Plugin, type Terms } from '@faden/content'

export function followTerms(t: Terms, packs: readonly string[], next: readonly string[], own: readonly Plugin[]): Terms {
  const before = resolveTerms(...pluginTerms(packs, own))
  const after = resolveTerms(...pluginTerms(next, own))
  return {
    weaponTypes: Object.fromEntries(
      WEAPON_TYPES.map((k) => [k, t.weaponTypes[k] === before.weaponTypes[k] ? after.weaponTypes[k] : t.weaponTypes[k]]),
    ) as Terms['weaponTypes'],
    mental: Object.fromEntries(MENTAL_KEYS.map((k) => [k, t.mental[k] === before.mental[k] ? after.mental[k] : t.mental[k]])) as Terms['mental'],
    heir: t.heir.one === before.heir.one && t.heir.many === before.heir.many ? after.heir : t.heir,
    companion: t.companion.one === before.companion.one && t.companion.many === before.companion.many ? after.companion : t.companion,
    classes: t.classes,
    // Families of the new plugins, plus those the GM named or added
    families: { ...after.families, ...Object.fromEntries(Object.entries(t.families).filter(([id, n]) => before.families[id] !== n)) },
    expCurve: t.expCurve.base === before.expCurve.base && t.expCurve.step === before.expCurve.step ? after.expCurve : t.expCurve,
  }
}
