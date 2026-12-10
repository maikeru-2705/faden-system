import { useEffect, useRef, useState } from 'react'
import { WEAPON_TYPES, type WeaponType } from '@faden/rules'
import {
  KRIT_BILD_LAGE_GRENZEN,
  KRIT_BILD_LAGE_STANDARD,
  KRIT_STANDARD,
  KRIT_STILE,
  type KritAnimationen,
  type KritAnimationsBild,
  type KritBildLage,
  type KritPreset,
  type KritStil,
} from '@faden/shared'
import { api } from '../api.ts'
import { content } from '../inhalt.ts'
import { WAFFENART_NAME } from '../figuren/bogen.ts'
import { KritVorschau, wirdGeworfen } from './KritAnimationEffekt.tsx'

const STIL_NAME: Record<KritStil, string> = {
  schlag: 'Schlag / Klingenschwung',
  stoss: 'Stoß / Lanzenhieb',
  schnell: 'Schnellserie',
  projektil: 'Magie-Projektil',
  strahl: 'Magie-Strahl',
  explosion: 'Magie-Explosion',
  pfeil: 'Pfeilschuss',
  faustschlag: 'Faustschlag',
}

const LAGE_NAME: Record<keyof KritBildLage, [string, string]> = {
  drehung: ['Drehung', '°'],
  x: ['Vor / zurück', '%'],
  y: ['Runter / hoch', '%'],
  groesse: ['Größe', '%'],
}

const LEER: KritAnimationen = { typen: {}, waffen: {} }
const dateiId = () => `waffe-${crypto.randomUUID().replaceAll('-', '').slice(0, 20)}`

export function KritAnimationenEditor() {
  const [daten, setDaten] = useState<KritAnimationen>(LEER)
  const [bilder, setBilder] = useState<KritAnimationsBild[]>([])
  const [waffenart, setWaffenart] = useState<WeaponType>('schwert')
  const [waffenId, setWaffenId] = useState('')
  const [laedt, setLaedt] = useState(true)
  const [speichert, setSpeichert] = useState(false)
  const [uploadZiel, setUploadZiel] = useState<'typ' | 'waffe'>('typ')
  const [meldung, setMeldung] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)
  // Vorschau zeigt immer das gerade bearbeitete Preset (Lage live); id > 0 spielt Schlag und Krit ab
  const [vorschau, setVorschau] = useState<{ ziel: 'typ' | 'waffe'; id: number }>({ ziel: 'typ', id: 0 })
  const [wurfVorschau, setWurfVorschau] = useState(false)
  const typDatei = useRef<HTMLInputElement>(null)
  const waffeDatei = useRef<HTMLInputElement>(null)

  const waffen = [...content.waffen.values()].filter((waffe) => waffe.art === waffenart).sort((a, b) => a.name.localeCompare(b.name))
  const typPreset = daten.typen[waffenart] ?? KRIT_STANDARD[waffenart]!
  const waffenPreset = waffenId ? daten.waffen[waffenId] : undefined
  const vorschauPreset = vorschau.ziel === 'waffe' ? (waffenPreset ?? typPreset) : typPreset

  useEffect(() => {
    let aktiv = true
    void api
      .kritAnimationen()
      .then((antwort) => {
        if (!aktiv) return
        setDaten({ typen: antwort.typen ?? {}, waffen: antwort.waffen ?? {} })
        setBilder(antwort.bilder)
        setLaedt(false)
      })
      .catch((err: unknown) => {
        if (!aktiv) return
        setFehler(err instanceof Error ? err.message : 'Krit-Presets konnten nicht geladen werden.')
        setLaedt(false)
      })
    return () => {
      aktiv = false
    }
  }, [])

  useEffect(() => {
    if (waffen.length && !waffen.some((w) => w.id === waffenId)) setWaffenId(waffen[0]!.id)
    if (!waffen.length) setWaffenId('')
  }, [waffenart, waffenId, waffen])

  const presetSetzen = (ziel: 'typ' | 'waffe', preset: KritPreset) => {
    setDaten((alt) => {
      if (ziel === 'typ') return { ...alt, typen: { ...alt.typen, [waffenart]: preset } }
      if (!waffenId) return alt
      return { ...alt, waffen: { ...alt.waffen, [waffenId]: preset } }
    })
    setVorschau((v) => (v.ziel === ziel ? v : { ziel, id: 0 }))
    setFehler(null)
  }

  const waffenPresetZuruecksetzen = () => {
    if (!waffenId) return
    setDaten((alt) => {
      const waffen = { ...alt.waffen }
      delete waffen[waffenId]
      return { ...alt, waffen }
    })
  }

  const bildHochladen = async (datei?: File) => {
    if (!datei) return
    setFehler(null)
    setMeldung('')
    setLaedt(true)
    const id = dateiId()
    try {
      await api.kritAnimationsBildHochladen(id, datei)
      const antwort = await api.kritAnimationen()
      setBilder(antwort.bilder)
      const aktiv = uploadZiel === 'typ' ? typPreset : (waffenPreset ?? typPreset)
      presetSetzen(uploadZiel, { ...aktiv, bildId: id })
      setMeldung(
        datei.type === 'image/jpeg' || /\.jpe?g$/i.test(datei.name)
          ? 'JPEG hochgeladen. JPEG unterstützt keine Transparenz; ein Schachbrettmuster bleibt sichtbar. Für Transparenz ein PNG/WebP/GIF mit Alphakanal verwenden.'
          : 'Waffenbild hochgeladen. Speichere die Presets, um es zu veröffentlichen.',
      )
    } catch (err) {
      setFehler(err instanceof Error ? err.message : 'Das Waffenbild konnte nicht hochgeladen werden.')
    } finally {
      setLaedt(false)
      if (typDatei.current) typDatei.current.value = ''
      if (waffeDatei.current) waffeDatei.current.value = ''
    }
  }

  const speichern = async () => {
    setFehler(null)
    setMeldung('')
    setSpeichert(true)
    try {
      await api.kritAnimationenSpeichern(daten)
      setMeldung('Krit-Presets gespeichert und an alle Spieler verteilt.')
    } catch (err) {
      setFehler(err instanceof Error ? err.message : 'Die Krit-Presets konnten nicht gespeichert werden.')
    } finally {
      setSpeichert(false)
    }
  }

  const presetAuswahl = (preset: KritPreset, ziel: 'typ' | 'waffe') => (
    <label className="krit-preset-feld">
      Krit-Move
      <select value={preset.stil} onChange={(ev) => presetSetzen(ziel, { ...preset, stil: ev.target.value as KritStil })}>
        {KRIT_STILE.map((stil) => (
          <option key={stil} value={stil}>
            {STIL_NAME[stil]}
          </option>
        ))}
      </select>
    </label>
  )

  const bildAktion = (preset: KritPreset, ziel: 'typ' | 'waffe') => (
    <div className="krit-bild-aktion">
      {preset.bildId ? (
        <span className="hinweis klein">{bilder.find((bild) => bild.id === preset.bildId) ? 'Eigenes Waffenbild aktiv' : 'Waffenbild wird geladen …'}</span>
      ) : (
        <span className="hinweis klein">Ohne Waffenbild (nur die Bewegung)</span>
      )}
      <button
        type="button"
        className="leise"
        disabled={laedt}
        onClick={() => {
          setUploadZiel(ziel)
          ;(ziel === 'typ' ? typDatei : waffeDatei).current?.click()
        }}
      >
        {preset.bildId ? 'Waffenbild ersetzen' : 'Waffenbild hochladen'}
      </button>
      {preset.bildId && (
        <button
          type="button"
          className="leise"
          onClick={() => {
            const { bildId: _bildId, bildLage: _lage, ...ohneBild } = preset
            presetSetzen(ziel, ohneBild)
          }}
        >
          Eingebaute Waffe verwenden
        </button>
      )}
      {preset.bildId && lageRegler(preset, ziel)}
    </div>
  )

  // Lage des Waffenbilds in der Hand: so drehen und schieben, dass der Griff am Drehpunkt liegt und die Klinge nach oben zeigt
  const lageRegler = (preset: KritPreset, ziel: 'typ' | 'waffe') => {
    const lage = { ...KRIT_BILD_LAGE_STANDARD, ...preset.bildLage }
    return (
      <fieldset className="krit-lage" onFocus={() => setVorschau((v) => (v.ziel === ziel ? v : { ziel, id: 0 }))}>
        <legend>
          Lage in der Hand <span className="hinweis klein">(Griff auf den pinken Drehpunkt legen, Klinge nach oben)</span>
        </legend>
        {(Object.keys(LAGE_NAME) as Array<keyof KritBildLage>).map((k) => (
          <label key={k} className="krit-lage-regler">
            <span>{LAGE_NAME[k][0]}</span>
            <input
              type="range"
              min={KRIT_BILD_LAGE_GRENZEN[k][0]}
              max={KRIT_BILD_LAGE_GRENZEN[k][1]}
              step={k === 'drehung' ? 5 : 1}
              value={k === 'y' ? -lage.y : lage[k]}
              onChange={(ev) => presetSetzen(ziel, { ...preset, bildLage: { ...lage, [k]: k === 'y' ? -Number(ev.target.value) : Number(ev.target.value) } })}
            />
            <span className="hinweis klein">
              {k === 'y' ? -lage.y : lage[k]}
              {LAGE_NAME[k][1]}
            </span>
          </label>
        ))}
        <button type="button" className="leise" onClick={() => presetSetzen(ziel, { ...preset, bildLage: { ...KRIT_BILD_LAGE_STANDARD } })}>
          Lage zurücksetzen
        </button>
      </fieldset>
    )
  }

  return (
    <section className="krit-animation-editor" aria-label="Krit-Presets für Waffen">
      <div>
        <h4>Waffen-Moves je Waffenart und Waffe</h4>
        <p className="hinweis klein">
          Wähle einen fertigen Move je Waffenart. Einzelne Waffen können diesen Stil überschreiben. Der Kämpfer führt den Move selbst aus (Bogen und Magie
          schießen ein Geschoss); der Einschlag fällt genau auf den kritischen Treffer. Der Move gilt für jeden Schlag; beim Krit fällt er größer aus. Ohne
          eigenes Bild zeigt die Szene eine eingebaute Waffe; ein hochgeladenes Bild lässt sich unten drehen, verschieben und skalieren.
        </p>
      </div>

      {meldung && (
        <p className="meldung-einstellung" role="status">
          {meldung}
        </p>
      )}
      {fehler && (
        <p className="meldung-einstellung fehler" role="alert">
          {fehler}
        </p>
      )}
      {laedt ? (
        <p className="hinweis">Krit-Presets werden geladen …</p>
      ) : (
        <>
          <label className="krit-waffenwahl">
            Waffenart
            <select
              value={waffenart}
              onChange={(ev) => {
                setWaffenart(ev.target.value as WeaponType)
                setVorschau({ ziel: 'typ', id: 0 })
              }}
            >
              {WEAPON_TYPES.map((art) => (
                <option key={art} value={art}>
                  {WAFFENART_NAME[art]}
                </option>
              ))}
            </select>
          </label>

          <div className="krit-preset-karte">
            <strong>Standard: {WAFFENART_NAME[waffenart]}</strong>
            <div className="krit-preset-zeile">
              {presetAuswahl(typPreset, 'typ')}
              {bildAktion(typPreset, 'typ')}
            </div>
            <button type="button" className="leise" onClick={() => setVorschau({ ziel: 'typ', id: Date.now() })}>
              Standard abspielen (Schlag, dann Krit)
            </button>
          </div>

          <div className="krit-preset-karte">
            <strong>Ausnahme für einzelne Waffe</strong>
            {waffen.length ? (
              <>
                <label className="krit-preset-feld">
                  Waffe
                  <select
                    value={waffenId}
                    onChange={(ev) => {
                      setWaffenId(ev.target.value)
                      setVorschau({ ziel: 'waffe', id: 0 })
                    }}
                  >
                    {waffen.map((waffe) => (
                      <option key={waffe.id} value={waffe.id}>
                        {waffe.name}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="hinweis klein">
                  {waffenPreset ? 'Diese Waffe hat einen eigenen Krit-Move.' : `Verwendet den Standard: ${STIL_NAME[typPreset.stil]}.`}
                </p>
                <div className="krit-preset-zeile">
                  {presetAuswahl(waffenPreset ?? typPreset, 'waffe')}
                  {bildAktion(waffenPreset ?? typPreset, 'waffe')}
                </div>
                <div className="zeile">
                  <button type="button" className="leise" onClick={() => setVorschau({ ziel: 'waffe', id: Date.now() })}>
                    Waffe abspielen (Schlag, dann Krit)
                  </button>
                  {waffenPreset && (
                    <button type="button" className="leise" onClick={waffenPresetZuruecksetzen}>
                      Standard verwenden
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p className="hinweis klein">Für diese Waffenart sind keine einzelnen Waffen eingetragen.</p>
            )}
          </div>

          <input
            ref={typDatei}
            hidden
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            disabled={laedt}
            onChange={(ev) => void bildHochladen(ev.target.files?.[0])}
          />
          <input
            ref={waffeDatei}
            hidden
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            disabled={laedt}
            onChange={(ev) => void bildHochladen(ev.target.files?.[0])}
          />

          <div className="krit-animation-vorschau">
            <span>
              Vorschau · {vorschau.ziel === 'waffe' && waffenId ? (content.waffen.get(waffenId)?.name ?? waffenId) : `Standard ${WAFFENART_NAME[waffenart]}`} ·{' '}
              {STIL_NAME[vorschauPreset.stil]}
            </span>
            <KritVorschau preset={vorschauPreset} art={waffenart} bilder={bilder} start={vorschau.id} wurf={wurfVorschau} />
            {wirdGeworfen(vorschauPreset.stil, 2) && (
              <label className="zeile klein">
                <input type="checkbox" checked={wurfVorschau} onChange={(ev) => setWurfVorschau(ev.target.checked)} />
                Auf Abstand (2 Felder): Waffe wird geworfen
              </label>
            )}
          </div>

          <button type="button" className="primaer" disabled={speichert || laedt} onClick={() => void speichern()}>
            {speichert ? 'Wird veröffentlicht …' : 'Krit-Presets für alle speichern'}
          </button>
          <p className="hinweis klein">Waffenbilder: PNG/JPEG/WebP/GIF, bis 8 MB. JPEG enthält keine Transparenz; Schachbrettmuster sind Teil des Bilds.</p>
        </>
      )}
    </section>
  )
}
