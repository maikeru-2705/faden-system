/** Settings › Ton: master volume and mute for the sound effects, then one slider per sound. Stored in this browser. */
import { SOUND_LABELS, type SoundName } from '@faden/shared'
import { SOUND_CHOICES, sfx, setSfx, useSfxSetting } from '../audio/sfx.ts'
import { Icon } from '../../components/Icon.tsx'

export const soundLabel = (name: string) => SOUND_LABELS[name as SoundName] ?? name

export function SoundSettings() {
  const s = useSfxSetting()
  return (
    <>
      <div className="setting-row">
        <span className="setting-label">Klangeffekte</span>
        <button
          className="symbol quiet"
          aria-label={s.muted ? 'Klangeffekte an' : 'Klangeffekte aus'}
          title={s.muted ? 'Klangeffekte an' : 'Klangeffekte aus'}
          onClick={() => setSfx({ muted: !s.muted })}
        >
          <Icon name={s.muted ? 'mute' : 'volume'} />
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={s.volume}
          aria-label="Lautstärke der Klangeffekte"
          onChange={(ev) => setSfx({ volume: Number(ev.target.value), muted: false })}
          onPointerUp={() => sfx('hit')}
        />
        <span className="muted setting-value">{Math.round(s.volume * 100)} %</span>
      </div>

      <h4 className="setting-subhead">Einzelne Klänge</h4>
      <ul className="sound-volumes">
        {SOUND_CHOICES.map((name) => {
          const volume = s.single[name] ?? 1
          return (
            <li key={name} className="setting-row">
              <span className="setting-label">{soundLabel(name)}</span>
              <button className="symbol quiet" aria-label={`${soundLabel(name)} probehören`} title="Probehören" onClick={() => sfx(name)}>
                <Icon name="play" size={14} />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                aria-label={`${soundLabel(name)} Lautstärke`}
                onChange={(ev) => setSfx({ single: { ...s.single, [name]: Number(ev.target.value) } })}
                onPointerUp={() => sfx(name)}
              />
              <span className="muted setting-value">{Math.round(volume * 100)} %</span>
            </li>
          )
        })}
      </ul>
    </>
  )
}
