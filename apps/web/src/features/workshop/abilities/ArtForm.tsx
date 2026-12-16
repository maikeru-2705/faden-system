/** Form for a custom combat art with weapon and rank, and its preview. */
import { WEAPON_TYPE_LABEL, type CombatArtDef, enemyUnit, toArt } from '@faden/content'
import { Select } from '../../../components/Select.tsx'
import { IconChoice } from '../../../components/IconChoice.tsx'
import { WEAPON_TYPE_ICON } from '../../../lib/gameIcons.ts'
import { type WeaponType, WEAPON_TYPES, LETTER_RANKS, STAT_KEYS, type LetterRank, forecast } from '@faden/rules'
import { content } from '../../../lib/content.ts'
import { STAT_LABEL } from '../../characters/sheetData.ts'

export function WeaponSelect({ value, withoutStaff, onChange }: { value: WeaponType; withoutStaff: boolean; onChange: (a: WeaponType) => void }) {
  return (
    <IconChoice
      label="Waffenart"
      value={value}
      onChange={onChange}
      options={WEAPON_TYPES.filter((a) => !withoutStaff || !['staff', 'white_magic', 'black_magic'].includes(a)).map((a) => ({
        value: a,
        label: WEAPON_TYPE_LABEL[a],
        icon: WEAPON_TYPE_ICON[a],
      }))}
    />
  )
}
/** Rank required by content (letters D–S). */
export function RankSelect({ value, onChange }: { value: LetterRank; onChange: (r: LetterRank) => void }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as LetterRank)} aria-label="Rang">
      {LETTER_RANKS.filter((r) => r !== 'E').map((r) => (
        <option key={r} value={r}>
          Rang {r}
        </option>
      ))}
    </Select>
  )
}
export function ArtForm({ k, setK }: { k: CombatArtDef; setK: (k: CombatArtDef) => void }) {
  const classes = [...content.classes.values()].filter((x) => x.playable && [...x.weapons.main, ...x.weapons.beside].includes(k.kind))
  const num = (tile: 'uses' | 'mt' | 'hit' | 'crit' | 'rangePlus' | 'knockback', label: string, min = -99) => (
    <label>
      {label}
      <input type="number" min={min} className="narrow" value={k[tile]} onChange={(e) => setK({ ...k, [tile]: Math.max(min, Number(e.target.value) || 0) })} />
    </label>
  )
  const combat = (tile: 'avoid' | 'prot' | 'as' | 'critAvoid', label: string) => (
    <label>
      {label}
      <input
        type="number"
        className="narrow"
        value={k.bonus?.[tile] ?? 0}
        onChange={(e) => setK({ ...k, bonus: { ...k.bonus, [tile]: Number(e.target.value) || 0 } })}
      />
    </label>
  )
  const toggle = (tile: 'brave' | 'noCounter' | 'halveDefense' | 'healDamage' | 'noFollowUp' | 'magical', label: string) => (
    <label className="line-row">
      <input type="checkbox" checked={k[tile]} onChange={(e) => setK({ ...k, [tile]: e.target.checked })} /> {label}
    </label>
  )
  return (
    <>
      <label>
        Name
        <input value={k.name} onChange={(e) => setK({ ...k, name: e.target.value })} />
      </label>
      <div className="line-row">
        <WeaponSelect value={k.kind} withoutStaff onChange={(a) => setK({ ...k, kind: a as CombatArtDef['kind'], classId: undefined })} />
        <RankSelect value={k.rank} onChange={(r) => setK({ ...k, rank: r })} />
        <Select value={k.classId ?? ''} onChange={(e) => setK({ ...k, classId: e.target.value || undefined })} aria-label="Klassenkunst">
          <option value="">für alle (Waffenrang)</option>
          {classes.map((x) => (
            <option key={x.id} value={x.id}>
              nur {x.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="line-row wrap">
        {num('uses', 'Hb', 1)}
        {num('mt', 'Mt')}
        {num('hit', 'Treffer')}
        {num('crit', 'Krit')}
        {num('rangePlus', 'Reichweite +', 0)}
        {num('knockback', 'Zurückstoßen', 0)}
        <label>
          Mindestschaden
          <input
            type="number"
            min={0}
            className="narrow"
            value={k.minDamage ?? 0}
            onChange={(e) => {
              const n = Math.max(0, Number(e.target.value) || 0)
              const { minDamage: _m, ...rest } = k
              setK(n ? { ...rest, minDamage: n } : rest)
            }}
          />
        </label>
      </div>
      <p className="hint">Im ganzen Kampf (auch beim Gegenangriff des Ziels):</p>
      <div className="line-row wrap">
        {combat('avoid', 'Ausweichen')}
        {combat('prot', 'Schutz/Abwehr')}
        {combat('as', 'AT')}
        {combat('critAvoid', 'Krit-Ausweichen')}
      </div>
      <div className="line-row wrap">
        <label>
          Schläge
          <input
            type="number"
            min={1}
            max={5}
            className="narrow"
            value={k.strikes?.count ?? 1}
            onChange={(e) => {
              const n = Math.min(5, Math.max(1, Number(e.target.value) || 1))
              const { strikes: _s, ...rest } = k
              setK(n > 1 ? { ...rest, strikes: { count: n, percent: k.strikes?.percent ?? 100 } } : rest)
            }}
          />
        </label>
        {k.strikes && (
          <label>
            Schaden je Schlag %
            <input
              type="number"
              min={1}
              max={100}
              className="narrow"
              value={k.strikes.percent}
              onChange={(e) => setK({ ...k, strikes: { count: k.strikes!.count, percent: Math.min(100, Math.max(1, Number(e.target.value) || 100)) } })}
            />
          </label>
        )}
        <label>
          Auslöser: Angriff +
          <input
            type="number"
            min={0}
            className="narrow"
            value={k.proc?.atk ?? 0}
            onChange={(e) => {
              const n = Math.max(0, Number(e.target.value) || 0)
              const { proc: _p, ...rest } = k
              setK(n ? { ...rest, proc: { value: k.proc?.value ?? 'str', divisor: k.proc?.divisor ?? 2, atk: n } } : rest)
            }}
          />
        </label>
        {k.proc && (
          <label>
            Chance = Wert / 2
            <Select
              value={k.proc.value}
              onChange={(e) => setK({ ...k, proc: { ...k.proc!, value: e.target.value as NonNullable<CombatArtDef['proc']>['value'] } })}
            >
              {STAT_KEYS.filter((s) => s !== 'hp').map((s) => (
                <option key={s} value={s}>
                  {STAT_LABEL[s]}
                </option>
              ))}
            </Select>
          </label>
        )}
      </div>
      <div className="line-row wrap">
        {toggle('brave', 'zwei Schläge')}
        {toggle('noCounter', 'kein Gegenangriff')}
        {toggle('halveDefense', 'halbiert Schutz/Abwehr')}
        {toggle('healDamage', 'heilt um den Schaden')}
        {toggle('noFollowUp', 'kein Nachsetzen')}
        {toggle('magical', 'magischer Angriff')}
      </div>
      <label>
        Effektiv gegen (Tags, mit Komma: cavalry, flier, armored …)
        <input
          value={k.effectiveAgainst.join(', ')}
          onChange={(e) =>
            setK({
              ...k,
              effectiveAgainst: e.target.value
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean),
            })
          }
        />
      </label>
      <label>
        Beschreibung
        <textarea rows={2} value={k.description} onChange={(e) => setK({ ...k, description: e.target.value })} />
      </label>
      <ArtPreview k={k} />
    </>
  )
}
/** Example calculation: level 20 mercenary with a weapon of the type against a level 20 soldier, without and with the art. */
function ArtPreview({ k }: { k: CombatArtDef }) {
  const weapon = [...content.weapons.values()].find((w) => w.kind === k.kind && !w.natural && (w.rank === 'E' || w.rank === 'D'))
  if (!weapon) return null
  try {
    const a = enemyUnit(content, 'soeldner', 20, { weapon: weapon.id })
    const d = enemyUnit(content, 'soldat', 20)
    const dist = Math.max(1, weapon.range[0]!)
    const without = forecast(a, d, dist)
    const withValue = forecast(a, d, dist, { kind: toArt({ ...k, id: k.id || 'vorschau' }) })
    const line = (n: string, f: typeof without) => (
      <tr>
        <th>{n}</th>
        <td className="number">
          {f.attacker.damage}
          {f.attacker.strikes === 2 ? ' ×2' : ''}
          {f.attacker.attacks === 2 ? ' (Nachsetzen)' : ''}
        </td>
        <td className="number">{f.attacker.hit} %</td>
        <td className="number">{f.attacker.crit} %</td>
        <td>{f.defender ? `${f.defender.damage} / ${f.defender.hit} %` : 'kein Gegenangriff'}</td>
      </tr>
    )
    return (
      <div className="art-preview">
        <p className="hint">
          Beispiel: Söldner Stufe 20 mit {weapon.name} gegen Soldat Stufe 20 (Entfernung {dist})
        </p>
        <table className="stats-table small">
          <thead>
            <tr>
              <th />
              <th>Schaden</th>
              <th>Treffer</th>
              <th>Krit</th>
              <th>Gegenangriff</th>
            </tr>
          </thead>
          <tbody>
            {line('normal', without)}
            {line(k.name || 'mit Technik', withValue)}
          </tbody>
        </table>
      </div>
    )
  } catch (err) {
    return <p className="hint">Vorschau nicht möglich: {(err as Error).message}</p>
  }
}
