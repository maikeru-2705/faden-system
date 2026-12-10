/** Szenen und Handouts im Spiel (E-102): Karte mit Bild und Text, einklappbar. */
import { useEffect, useState } from 'react'
import type { Szene } from '@faden/content'
import type { Spielstand } from '@faden/game'
import { content } from './inhalt.ts'
import { Symbol } from './Symbol.tsx'

export function SzenenKarte({ szene, bild, hinweis, onKlein }: { szene: Szene; bild?: number; hinweis?: string; onKlein?: () => void }) {
  return (
    <article className="szenen-karte" aria-label={`Szene: ${szene.titel}`}>
      {bild ? <img className="szenen-bild" src={`/api/bilder/szene_${szene.id}?v=${bild}`} alt="" /> : null}
      <div className="szenen-inhalt">
        <header className="szenen-kopf">
          <h2>{szene.titel}</h2>
          {hinweis && <span className="abzeichen">{hinweis}</span>}
          {onKlein && (
            <button className="leise symbol" onClick={onKlein} aria-label="Szene einklappen" title="Einklappen">
              <Symbol name="minus" />
            </button>
          )}
        </header>
        {szene.text
          .split(/\n\s*\n/)
          .filter((a) => a.trim())
          .map((a, i) => (
            <p key={i}>{a}</p>
          ))}
      </div>
    </article>
  )
}

/** Die gerade gezeigte Szene für alle, denen sie gezeigt wird; die SL sieht, an wen sie geht. */
export function SzenenAnzeige({
  stand,
  bilder,
  istSl,
  namen,
}: {
  stand: Spielstand
  bilder: Record<string, number>
  istSl: boolean
  namen: Record<string, string>
}) {
  const [klein, setKlein] = useState(false)
  const id = stand.szene?.id
  useEffect(() => setKlein(false), [id])
  const szene = id ? content.szenen.get(id) : undefined
  if (!stand.szene || !szene) return null
  const an = stand.szene.an
  const hinweis = istSl ? (an ? `nur für ${an.map((x) => namen[x] ?? x).join(', ')}` : 'für alle') : an ? 'nur für dich' : undefined
  if (klein)
    return (
      <button className="szenen-chip" onClick={() => setKlein(false)}>
        <Symbol name="auge" /> Szene: {szene.titel}
      </button>
    )
  return (
    <div className="szenen-ebene" role="dialog" aria-modal="false">
      <SzenenKarte szene={szene} bild={bilder[`szene_${szene.id}`]} hinweis={hinweis} onKlein={() => setKlein(true)} />
    </div>
  )
}
