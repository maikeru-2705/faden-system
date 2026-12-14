/**
 * Status screen of a unit during the encounter (E-116), split into pages:
 * 1 overview (stats with total value, combat stats, equipped and inventory, ability level, abilities, status),
 * 2 techniques and magic (combat arts, offensive magic, support magic), 3 class overview, 4 profile, 5 key items.
 * View only, no changes. ← → (or 1–5) to page; Esc and "R" close (in Game.tsx).
 */
import { useImages } from '../../../lib/gameContext.tsx'
import { useState } from 'react'
import { ENEMY_FAMILY_LABEL, ENEMY_ROLE_LABEL } from '@faden/content'
import { combatUnit, type UnitState, type GameState } from '@faden/game'
import { contentFor } from '../../../lib/content.ts'
import { Icon } from '../../../components/Icon.tsx'
import { inFormField, useKeyLayer } from '../../../hooks/useKeyLayer.ts'
import { characterImageKey } from '@faden/shared'
import { SIDES, reason, classAndLevel, MOVEMENT, TAG_NAME } from './model.ts'
import { Overview } from './Overview.tsx'
import { TechniqueAndMagic } from './TechniqueAndMagic.tsx'
import { Classes } from './Classes.tsx'
import { ProfilePage } from './ProfilePage.tsx'
import { Essentials } from './Essentials.tsx'
import { inCampaign } from '../../../lib/api.ts'

interface Props {
  state: GameState
  e: UnitState
  close: () => void
}

export function UnitDetails({ state: gameState, e, close }: Props) {
  const images = useImages()
  const [side, setSide] = useState(0)
  // Side panel: uses arrows and 1–5, everything else (Esc, R) goes on to the game screen
  useKeyLayer(
    (ev) => {
      if (inFormField(ev)) return false
      if (ev.key === 'ArrowRight') setSide((s) => (s + 1) % SIDES.length)
      else if (ev.key === 'ArrowLeft') setSide((s) => (s + SIDES.length - 1) % SIDES.length)
      else if (/^[1-5]$/.test(ev.key)) setSide(Number(ev.key) - 1)
      else return false
      return true
    },
    { level: 'panel' },
  )

  const c = contentFor(gameState)
  const now = combatUnit(c, gameState, e.id)
  const base = reason(c, e, e.weapon)
  const { classId, level } = classAndLevel(c, e)
  const fid = e.source.kind === 'character' ? e.source.id : null
  const image = fid ? images[characterImageKey(fid)] : undefined
  const movement = MOVEMENT[now.movement]
  const armored = now.movement === 'armored' || now.tags.includes('armored')
  const enemy = e.source.kind === 'enemy' ? c.enemies.get(e.source.template) : undefined
  // Kind of unit (tags), without duplicates of movement, armor and family
  const family = enemy ? (ENEMY_FAMILY_LABEL[enemy.family] ?? enemy.family).slice(0, 6) : ''
  const kinds = [...new Set(now.tags.filter((t) => TAG_NAME[t] && t !== 'armored' && t !== now.movement && (!family || !TAG_NAME[t]!.startsWith(family))))]

  return (
    <div className="details-backdrop" onMouseDown={(ev) => ev.target === ev.currentTarget && close()}>
      <div className="details" role="dialog" aria-modal="true" aria-label={`Status von ${e.name}`}>
        <header className="details-header">
          <div className="details-image-column">
            <div className={`details-image ${e.side}`}>
              {image ? <img src={inCampaign(`/images/${characterImageKey(fid!)}?v=${image}`)} alt="" /> : <span>{e.abbreviation || e.name[0]}</span>}
            </div>
            <ul className="details-markers" aria-label="Einheitentyp">
              <li title={`${movement.name}: ${movement.text}`}>
                <Icon name={movement.symbol} size={16} /> {movement.name}
              </li>
              <li
                className={armored ? '' : 'quiet'}
                title={armored ? 'Gepanzert: hoher Schutz, aber anfällig für Panzerbrecher und Hammer.' : 'Keine schwere Rüstung.'}
              >
                <Icon name={armored ? 'armored' : 'unarmored'} size={16} /> {armored ? 'Rüstung' : 'Ohne Rüstung'}
              </li>
              {enemy && (
                <li title={`Familie: ${ENEMY_FAMILY_LABEL[enemy.family] ?? enemy.family}`}>
                  <Icon name="person" size={16} /> {ENEMY_FAMILY_LABEL[enemy.family] ?? enemy.family}
                </li>
              )}
              {kinds.map((t) => (
                <li key={t}>
                  <Icon name="star" size={16} /> {TAG_NAME[t]}
                </li>
              ))}
            </ul>
          </div>
          <div className="grow">
            <h2 className={`unit-name ${e.side}`}>{e.name}</h2>
            <p className="hint">
              {classId?.name ?? '–'} · Stufe {level} · {e.side === 'player' ? 'Verbündet' : `Gegner${enemy ? ` (${ENEMY_ROLE_LABEL[enemy.role]})` : ''}`}
              {e.hasActed ? ' · hat gehandelt' : ''}
            </p>
            <div className="details-hp" role="meter" aria-label="HP" aria-valuemin={0} aria-valuemax={e.maxHp} aria-valuenow={e.hp}>
              <span>
                HP <strong>{e.hp}</strong>/{e.maxHp}
              </span>
              <span className="xp-bar">
                <div style={{ width: `${Math.max(0, Math.min(100, (e.hp / e.maxHp) * 100))}%` }} />
              </span>
            </div>
            <nav className="details-sides" role="tablist" aria-label="Seiten">
              {SIDES.map((s, i) => (
                <button
                  key={s}
                  role="tab"
                  aria-selected={i === side}
                  className={i === side ? 'selected' : 'quiet'}
                  onClick={() => setSide(i)}
                  title={`Seite ${i + 1} (Taste ${i + 1}, ← →)`}
                >
                  <span className="sides-nr">{i + 1}</span> {s}
                </button>
              ))}
            </nav>
          </div>
          <button className="symbol quiet" aria-label="Schließen" title="Schließen (Esc)" onClick={close}>
            <Icon name="close" />
          </button>
        </header>

        {side === 0 && <Overview c={c} state={gameState} e={e} now={now} base={base} classId={classId} />}
        {side === 1 && <TechniqueAndMagic c={c} e={e} now={now} />}
        {side === 2 && <Classes c={c} state={gameState} e={e} classId={classId} />}
        {side === 3 && <ProfilePage c={c} state={gameState} e={e} />}
        {side === 4 && <Essentials c={c} e={e} />}
        <p className="hint small details-footer">
          Seite {side + 1} von {SIDES.length} · ← → oder 1–5 zum Blättern · Esc schließt
        </p>
      </div>
    </div>
  )
}
