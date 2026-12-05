import { useEffect, useRef, useState } from 'react'
import { WEAPON_TYPES, type WeaponType } from '@faden/rules'
import { KRIT_STANDARD, KRIT_STILE, type KritAnimationen, type KritAnimationsBild, type KritPreset, type KritStil } from '@faden/shared'
import { api } from '../api.ts'
import { content } from '../inhalt.ts'
import { WAFFENART_NAME } from '../figuren/bogen.ts'
import { KritAnimationEffekt } from './KritAnimationEffekt.tsx'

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
  const [vorschau, setVorschau] = useState<{ preset: KritPreset; art: WeaponType; id: number } | null>(null)
  const typDatei = useRef<HTMLInputElement>(null)
  const waffeDatei = useRef<HTMLInputElement>(null)

  const waffen = [...content.waffen.values()].filter((waffe) => waffe.art === waffenart).sort((a, b) => a.name.localeCompare(b.name))
  const typPreset = daten.typen[waffenart] ?? KRIT_STANDARD[waffenart]!
  const waffenPreset = waffenId ? daten.waffen[waffenId] : undefined

  useEffect(() => {
    let aktiv = true
    void api.kritAnimationen().then((antwort) => {
      if (!aktiv) return
      setDaten({ typen: antwort.typen ?? {}, waffen: antwort.waffen ?? {} })
      setBilder(antwort.bilder)
      setLaedt(false)
    }).catch((err: unknown) => {
      if (!aktiv) return
      setFehler(err instanceof Error ? err.message : 'Krit-Presets konnten nicht geladen werden.')
      setLaedt(false)
    })
    return () => { aktiv = false }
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
    setVorschau(null)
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
      setMeldung(datei.type === 'image/jpeg' || /\.jpe?g$/i.test(datei.name)
        ? 'JPEG hochgeladen. JPEG unterstützt keine Transparenz; ein Schachbrettmuster bleibt sichtbar. Für Transparenz ein PNG/WebP/GIF mit Alphakanal verwenden.'
        : 'Waffenbild hochgeladen. Speichere die Presets, um es zu veröffentlichen.')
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
        {KRIT_STILE.map((stil) => <option key={stil} value={stil}>{STIL_NAME[stil]}</option>)}
      </select>
    </label>
  )

  const bildAktion = (preset: KritPreset, ziel: 'typ' | 'waffe') => (
    <div className="krit-bild-aktion">
      {preset.bildId ? (
        <span className="hinweis klein">{bilder.find((bild) => bild.id === preset.bildId) ? 'Eigenes Waffenbild aktiv' : 'Waffenbild wird geladen …'}</span>
      ) : (
        <span className="hinweis klein">Eingebautes Waffen-Icon</span>
      )}
      <button type="button" className="leise" disabled={laedt} onClick={() => {
        setUploadZiel(ziel)
        ;(ziel === 'typ' ? typDatei : waffeDatei).current?.click()
      }}>{preset.bildId ? 'Waffenbild ersetzen' : 'Waffenbild hochladen'}</button>
      {preset.bildId && <button type="button" className="leise" onClick={() => {
        const { bildId: _bildId, ...ohneBild } = preset
        presetSetzen(ziel, ohneBild)
      }}>Icon verwenden</button>}
    </div>
  )

  return (
    <section className="krit-animation-editor" aria-label="Krit-Presets für Waffen">
      <div>
        <h4>Krit-Moves je Waffenart und Waffe</h4>
        <p className="hinweis klein">Wähle einen fertigen Move je Waffenart. Einzelne Waffen können diesen Stil überschreiben. Die Animation beginnt im Ausholen und landet beim kritischen Treffer.</p>
      </div>

      {meldung && <p className="meldung-einstellung" role="status">{meldung}</p>}
      {fehler && <p className="meldung-einstellung fehler" role="alert">{fehler}</p>}
      {laedt ? <p className="hinweis">Krit-Presets werden geladen …</p> : (
        <>
          <label className="krit-waffenwahl">
            Waffenart
            <select value={waffenart} onChange={(ev) => { setWaffenart(ev.target.value as WeaponType); setVorschau(null) }}>
              {WEAPON_TYPES.map((art) => <option key={art} value={art}>{WAFFENART_NAME[art]}</option>)}
            </select>
          </label>

          <div className="krit-preset-karte">
            <strong>Standard: {WAFFENART_NAME[waffenart]}</strong>
            <div className="krit-preset-zeile">
              {presetAuswahl(typPreset, 'typ')}
              {bildAktion(typPreset, 'typ')}
            </div>
            <button type="button" className="leise" onClick={() => setVorschau({ preset: typPreset, art: waffenart, id: Date.now() })}>
              Standard-Move vorschauen
            </button>
          </div>

          <div className="krit-preset-karte">
            <strong>Ausnahme für einzelne Waffe</strong>
            {waffen.length ? (
              <>
                <label className="krit-preset-feld">
                  Waffe
                  <select value={waffenId} onChange={(ev) => { setWaffenId(ev.target.value); setVorschau(null) }}>
                    {waffen.map((waffe) => <option key={waffe.id} value={waffe.id}>{waffe.name}</option>)}
                  </select>
                </label>
                <p className="hinweis klein">{waffenPreset ? 'Diese Waffe hat einen eigenen Krit-Move.' : `Verwendet den Standard: ${STIL_NAME[typPreset.stil]}.`}</p>
                <div className="krit-preset-zeile">
                  {presetAuswahl(waffenPreset ?? typPreset, 'waffe')}
                  {bildAktion(waffenPreset ?? typPreset, 'waffe')}
                </div>
                <div className="zeile">
                  <button type="button" className="leise" onClick={() => setVorschau({ preset: waffenPreset ?? typPreset, art: waffenart, id: Date.now() })}>
                    Waffen-Move vorschauen
                  </button>
                  {waffenPreset && <button type="button" className="leise" onClick={waffenPresetZuruecksetzen}>Standard verwenden</button>}
                </div>
              </>
            ) : <p className="hinweis klein">Für diese Waffenart sind keine einzelnen Waffen eingetragen.</p>}
          </div>

          <input ref={typDatei} hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={laedt} onChange={(ev) => void bildHochladen(ev.target.files?.[0])} />
          <input ref={waffeDatei} hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={laedt} onChange={(ev) => void bildHochladen(ev.target.files?.[0])} />

          {vorschau && (
            <div className="krit-animation-vorschau" key={vorschau.id}>
              <span>Krit-Vorschau · {STIL_NAME[vorschau.preset.stil]}</span>
              <div className="krit-animation-vorschau-buehne">
                <div className="krit-vorschau-kaempfer links">A</div>
                <div className="krit-vorschau-kaempfer rechts">Z</div>
                <KritAnimationEffekt preset={vorschau.preset} art={vorschau.art} bilder={bilder} start={vorschau.id} />
              </div>
            </div>
          )}

          <button type="button" className="primaer" disabled={speichert || laedt} onClick={() => void speichern()}>
            {speichert ? 'Wird veröffentlicht …' : 'Krit-Presets für alle speichern'}
          </button>
          <p className="hinweis klein">Waffenbilder: PNG/JPEG/WebP/GIF, bis 8 MB. JPEG enthält keine Transparenz; Schachbrettmuster sind Teil des Bilds.</p>
        </>
      )}
    </section>
  )
}
