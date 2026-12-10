/** Spieldaten im Browser (dieselben wie auf dem Server) und kleine Anzeige-Helfer. */
import { ContentError, kernDaten, loadContent, mitEigenenInhalten, type Content } from '@faden/content'
import {
  mitFiguren,
  trefferZustand,
  UNTERSTUETZUNG_NAMEN,
  WERT_NAMEN,
  ZUSTAND_NAME,
  type EinheitState,
  type Ereignis,
  type GespeichertesEreignis,
  type Spielstand,
} from '@faden/game'

/**
 * Klassen, Waffen usw. sind eingebaut; Karten und Begegnungen kommen live vom Server (E-66),
 * denn die SL kann sie in der Werkstatt ändern. `content` ist eine Live-Bindung: nach
 * `inhaltSetzen` sehen alle Module den neuen Stand.
 */
const KERN = kernDaten()
export let content: Content = loadContent(mitEigenenInhalten(KERN, {}))
/** Spieldaten inkl. freigegebener Spielerfiguren dieses Stands (für alle Regel-Aufrufe mit Spielstand). */
/** `basis`: pass the content object a memo depends on (it is replaced as a whole when new content arrives). */
export const inhaltFuer = (s: Spielstand, basis: Content = content): Content => mitFiguren(basis, s.figuren, s.erbenSlots)
/** Helden für Kampfgespräche (E-133): Erben, Begleiter und freigegebene Spielerfiguren. */
export const heldenAuswahl = (s: Spielstand) => [...inhaltFuer(s).figuren.values()].map((f) => ({ id: f.id, name: f.name }))

type EigeneInhalte = {
  karten: unknown[]
  begegnungen: unknown[]
  szenen?: unknown[]
  faehigkeiten?: unknown[]
  kampfkuenste?: unknown[]
  figuren?: unknown[]
  gegner?: unknown[]
  kategorien?: unknown[]
}
/** Zuletzt geladene eigene Inhalte der Werkstatt (für die Prüfung von Entwürfen). */
let eigene: EigeneInhalte = { karten: [], begegnungen: [] }

/**
 * Prüft einen Entwurf der Werkstatt mit denselben Regeln wie der Server, bevor er gespeichert wird.
 * Liefert die Probleme, die diesen Eintrag betreffen (leer = passt).
 */
export function pruefeEntwurf(art: 'figuren' | 'gegner', daten: { id: string }): string[] {
  const alt = (eigene[art] ?? []).filter((x) => (x as { id?: string }).id !== daten.id)
  try {
    loadContent(mitEigenenInhalten(KERN, { ...eigene, [art]: [...alt, daten] }))
    return []
  } catch (err) {
    if (!(err instanceof ContentError)) return [(err as Error).message]
    const eigeneProbleme = err.problems.filter((p) => p.includes(daten.id))
    return eigeneProbleme.length ? eigeneProbleme : err.problems
  }
}

export function inhaltSetzen(inhalt: EigeneInhalte) {
  eigene = inhalt
  try {
    content = loadContent(mitEigenenInhalten(KERN, inhalt))
  } catch (err) {
    // Lieber mit dem alten Stand weiterspielen als die Seite abstürzen lassen
    console.error('Karten/Begegnungen vom Server sind fehlerhaft, alter Stand bleibt:', err)
  }
}

export const waffeName = (id: string) => content.waffen.get(id)?.name ?? id
/** Zusatz hinter einer Waffe in Auswahllisten: Nutzungen eines Zaubers (E-121) bzw. Haltbarkeit. */
export function waffeZusatz(e: { haltbarkeit: Record<string, number>; quelle: { kind: string } }, id: string): string {
  const w = content.waffen.get(id)
  if (!w || w.hb <= 0) return ''
  if (w.zauber) return e.quelle.kind === 'figur' ? ` (${e.haltbarkeit[id] ?? w.hb}/${w.hb} Nutzungen)` : ''
  return ` (Hb ${e.haltbarkeit[id] ?? 0}/${w.hb})`
}
export const kunstName = (id: string) => content.kampfkuenste.get(id)?.name ?? id

const name = (s: Spielstand, id: string) => s.einheiten[id]?.name ?? id

export { trefferZustand }

/** Ein Protokolleintrag als deutscher Satz. */
export function beschreibe(e: GespeichertesEreignis, s: Spielstand): string {
  const ev: Ereignis = e.ereignis
  switch (ev.typ) {
    case 'begegnung/gestartet': {
      const name = content.begegnungen.get(ev.begegnung)?.name
      const art = ev.beginnt === 'gegner' ? ' Hinterhalt – die Gegner sind zuerst dran!' : ''
      return (name ? `Begegnung „${name}“ beginnt.` : 'Kampf!') + art
    }
    case 'begegnung/ausgang':
      if (!ev.ausgang) return 'Die Spielleitung nimmt den Ausgang zurück – weiter geht es.'
      return (ev.ausgang.art === 'sieg' ? 'Sieg!' : 'Niederlage.') + (ev.ausgang.grund ? ' ' + ev.ausgang.grund : '')
    case 'begegnung/beendet': {
      const wie = ev.ausgang === 'sieg' ? 'gewonnen' : ev.ausgang === 'niederlage' ? 'verloren' : 'abgebrochen'
      return s.erkundung ? `Der Kampf ist vorbei (${wie}) – die Erkundung geht weiter.` : `Die Begegnung ist beendet (${wie}).`
    }
    case 'gespraech/gezeigt': {
      const wer = (sp: 'gegner' | 'held') => name(s, sp === 'gegner' ? ev.gegner : ev.held)
      return ev.zeilen.map((z) => `${wer(z.sprecher)}: „${z.text}“`).join(' · ')
    }
    case 'erkundung/gestartet':
      return `Erkundung: ${content.karten.get(ev.karte)?.name ?? ev.karte}.`
    case 'einheit/gezogen':
      return `${name(s, ev.id)} geht weiter.`
    case 'bereich/aufgedeckt': {
      const z = s.erkundung ? content.karten.get(s.erkundung.karte)?.zonen.find((x) => x.id === ev.bereich) : undefined
      return ev.aufgedeckt ? `Aufgedeckt: ${z && z.name !== 'Verdeckt' ? z.name : 'ein neuer Bereich'}.` : 'Ein Bereich liegt wieder im Dunkeln.'
    }
    case 'erkundung/gesperrt':
      return ev.gesperrt ? 'Die Spielleitung hält die Bewegung an.' : 'Ihr könnt euch wieder frei bewegen.'
    case 'marke/gesetzt':
      return ev.einheit.seite === 'gegner' ? `${ev.einheit.name} taucht auf.` : `${ev.einheit.name} ist dabei.`
    case 'marke/entfernt':
      return `${name(s, ev.id)} ist nicht mehr auf der Karte.`
    case 'erkundung/beendet':
      return 'Die Erkundung ist beendet.'
    case 'einheit/aufgestellt':
      return `${name(s, ev.id)} stellt sich auf${ev.tausch ? ` (tauscht mit ${name(s, ev.tausch.id)})` : ''}.`
    case 'bild/ausschnitt':
      return ev.ausschnitt ? 'Ein Krit-Ausschnitt wurde gesetzt.' : 'Ein Krit-Ausschnitt wurde entfernt.'
    case 'kampf/begonnen':
      return 'Aufstellung beendet – der Kampf beginnt.'
    case 'ziel/ansage_weg':
      return 'Ziel angesagt. Los geht’s!'
    case 'probe/angefordert':
      return `Die SL fordert eine Probe: ${content.figuren.get(ev.anfrage.figur)?.name.split(' ')[0] ?? ev.anfrage.figur} – ${WERT_NAMEN[ev.anfrage.wert] ?? ev.anfrage.wert} (${ev.anfrage.schwierigkeit.replace('_', ' ')}).`
    case 'probe/abgebrochen':
      return 'Die SL zieht eine Probe zurück.'
    case 'szene/gezeigt': {
      const t = content.szenen.get(ev.szene)?.titel
      return `Die SL zeigt ${ev.an ? 'einzelnen Spielern ' : ''}eine Szene${t ? `: „${t}“` : ''}.`
    }
    case 'szene/beendet':
      return 'Die Szene ist vorbei.'
    case 'lager/aufgeschlagen':
      return 'Die Gruppe schlägt ein Lager auf: alle sind wieder bei vollen Kräften, Wunden und Erstarrung sind weg.'
    case 'zuteilung/gesetzt':
      return `${content.figuren.get(ev.figur)?.name.split(' ')[0] ?? ev.figur} wird gespielt von ${ev.spielerName ?? (ev.spieler ? 'einem Spieler' : 'der SL')}.`
    case 'einheit/bewegt':
      return `${name(s, ev.id)} bewegt sich (${ev.kosten} Bewegung).`
    case 'einheit/zurueckgenommen':
      return `${name(s, ev.id)} kehrt auf das alte Feld zurück.`
    case 'einheit/versetzt':
      return ev.art === 'stossen'
        ? `${name(s, ev.von)} stößt ${name(s, ev.ziel)} ein Feld weiter.`
        : ev.art === 'umstellen'
          ? `${name(s, ev.von)} stellt ${name(s, ev.ziel)} auf die andere Seite.`
          : ev.art === 'platztausch'
            ? `${name(s, ev.von)} tauscht den Platz mit ${name(s, ev.ziel)}.`
            : `${name(s, ev.von)} weicht zurück und zieht ${name(s, ev.ziel)} mit (${UNTERSTUETZUNG_NAMEN[ev.art]}).`
    case 'einheit/waffe':
      return `${name(s, ev.id)} nimmt ${waffeName(ev.waffe)}.`
    case 'kampf': {
      const a = name(s, ev.angreifer)
      const d = name(s, ev.verteidiger)
      const teile = ev.schlaege.map((st) => {
        const wer = st.by === 'attacker' ? a : d
        const art = st.followUp ? 'setzt nach' : st.by === 'attacker' ? 'greift an' : 'kontert'
        if (!st.hit) return `${wer} ${art} und verfehlt (${st.hitRoll})`
        const zu = st.status?.length ? ` → ${st.status.map(trefferZustand).join(', ')}` : ''
        return `${wer} ${art}: ${st.crit ? 'KRIT! ' : ''}${st.damage} Schaden (${st.hitRoll})${zu}`
      })
      const fall = ev.folgen.filter((f) => f.hp === 0).map((f) => `${name(s, f.id)} ${f.gefallen ? 'fällt' : 'geht zu Boden'}.`)
      return `${a} gegen ${d}${ev.kunst ? ` (${kunstName(ev.kunst)})` : ''}: ${teile.join(' · ')}.${fall.length ? ' ' + fall.join(' ') : ''}`
    }
    case 'heilung':
      return `${name(s, ev.von)} heilt ${name(s, ev.ziel)}${content.waffen.get(ev.stab)?.zauber ? ` mit ${waffeName(ev.stab)}` : ''} um ${ev.menge} HP${ev.stehtAuf ? ' – steht wieder auf' : ''}.${ev.ausgeloest?.length ? ` ${ev.ausgeloest.join(', ')}.` : ''}${ev.stab && content.waffen.get(ev.stab)?.zauber && !ev.verbrauch && s.einheiten[ev.von]?.quelle.kind === 'figur' ? ' Keine Nutzung verbraucht.' : ''}`
    case 'wachgeruettelt':
      return `${name(s, ev.von)} rüttelt ${name(s, ev.ziel)} wach (Erstarrung ${ev.erstarrungDanach}).`
    case 'gewartet':
      return `${name(s, ev.id)} wartet.`
    case 'phase/gewechselt': {
      const boden = ev.amBoden
        .map((b) =>
          b.erstarrung >= 4 && b.zustand?.kind === 'countdown' && b.zustand.remaining <= 0
            ? `${name(s, b.id)}: die Stille nimmt sie/ihn (Erstarrung 4).`
            : !b.aktiv
              ? `${name(s, b.id)} zieht sich zurück.`
              : `${name(s, b.id)}: Countdown ${b.zustand?.kind === 'countdown' ? b.zustand.remaining : '–'}.`,
        )
        .join(' ')
      return `Runde ${ev.runde}, ${ev.phase === 'spieler' ? 'Spielerphase' : 'Gegnerphase'}.${boden ? ' ' + boden : ''}`
    }
    case 'sl/einheit':
      return `SL ändert ${name(s, ev.id)}.`
    case 'einheit/erschienen':
      return `${ev.quelle} ruft: ${ev.einheit.name} erscheint.`
    case 'einheit/rest':
      return `${name(s, ev.id)} kann noch ${ev.rest} Felder weiterziehen.`
    case 'einheit/zustand': {
      const z = ev.zustaende.map((x) => ZUSTAND_NAME[x.art]).join(', ')
      return `${name(s, ev.id)}: ${ev.grund ?? 'Zustand'}${ev.erstarrung !== undefined ? ` → Erstarrung ${ev.erstarrung}` : ''}${z ? ` (${z})` : ''}.`
    }
    case 'probe':
      return `Probe ${ev.wer} (${ev.wert}): ${ev.wurf} gegen ${ev.chance} % – ${ev.gross ? 'großer Erfolg' : ev.erfolg ? 'Erfolg' : ev.patzer ? 'Patzer' : 'Misserfolg'}${ev.notiz ? ` (${ev.notiz})` : ''}.`
    case 'chat':
      return ev.an ? `(geflüstert an ${(ev.anNamen ?? ev.an).join(', ')}) ${ev.text}` : ev.nurSl ? `(an die SL) ${ev.text}` : ev.text
    case 'barriere/getroffen': {
      const wer = name(s, ev.id)
      if (ev.grund) return `${ev.grund}: ein Kreis von ${wer} zerbricht (${ev.kreise} übrig).`
      if (ev.versiegelt) return `Nichts davon geschieht: Die Kreise von ${wer} halten (versiegelt).`
      return ev.gebrochen
        ? `Ein Kreis von ${wer} zerbricht (${ev.kreise} übrig).`
        : `Der äußere Kreis von ${wer} bekommt Risse: ${ev.punkte} Punkte übrig (${ev.kreise} Kreise).`
    }
    case 'barriere/geoeffnet':
      return `Das Siegel fällt: Die Kreise von ${name(s, ev.id)} lassen sich jetzt brechen.`
    case 'gambit/angekuendigt':
      return `${name(s, ev.ankuendigung.von)} kündigt an: ${content.faehigkeiten.get(ev.ankuendigung.faehigkeit)?.name ?? ev.ankuendigung.faehigkeit} (${ev.ankuendigung.felder.length} Felder leuchten).`
    case 'gambit/ankuendigung_weg':
      return 'Eine Ankündigung ist erledigt.'
    case 'aura/gewuerfelt':
      return ev.wuerfe
        .map(
          (w) =>
            `${name(s, w.id)}: ${w.faehigkeit} ${w.chance === 0 ? 'erlischt' : w.aktiv ? `wirkt (${w.wurf} gegen ${w.chance} %)` : `wirkt nicht (${w.wurf} gegen ${w.chance} %)`}`,
        )
        .join(' · ')
    case 'phase/effekte':
      return ev.aenderungen
        .map(
          (x) =>
            `${name(s, x.id)}: ${x.grund} → ${x.hp} HP${x.erstarrung !== (s.einheiten[x.id]?.erstarrung ?? x.erstarrung) ? `, Erstarrung ${x.erstarrung}` : ''}`,
        )
        .join(' · ')
    case 'verstaerkung/eingetroffen':
      return `Verstärkung trifft ein: ${ev.einheiten.map((x) => name(s, x.id)).join(', ')}.`
    case 'gegenstand/benutzt': {
      const g = content.gegenstaende.get(ev.gegenstand)?.name ?? ev.gegenstand
      const wem = ev.ziel === ev.von ? '' : ` für ${name(s, ev.ziel)}`
      return `${name(s, ev.von)} benutzt ${g}${wem}${ev.stehtAuf ? ` – ${name(s, ev.ziel)} steht auf` : ''} (noch ${ev.rest}).`
    }
    case 'einheit/getauscht':
      return `${name(s, ev.a)} und ${name(s, ev.b)} tauschen.`
    case 'einheit/gerettet':
      return `${name(s, ev.von)} nimmt ${name(s, ev.ziel)} auf.`
    case 'einheit/abgesetzt':
      return ev.aktion ? `${name(s, ev.von)} setzt ${name(s, ev.ziel)} ab.` : `${name(s, ev.von)} fällt – ${name(s, ev.ziel)} landet auf dem Boden.`
    case 'objekt/geoeffnet': {
      const was = ev.art === 'hebel' ? 'legt einen Hebel um' : ev.art === 'truhe' ? 'öffnet eine Truhe' : 'öffnet eine Tür'
      const mit = ev.verbraucht ? ` (mit ${content.gegenstaende.get(ev.verbraucht.gegenstand)?.name ?? ev.verbraucht.gegenstand})` : ''
      const fund = ev.gegenstand
        ? `: ${content.gegenstaende.get(ev.gegenstand)?.name ?? content.waffen.get(ev.gegenstand)?.name ?? ev.gegenstand}${ev.ins === 'konvoi' ? ' (in den Konvoi)' : ''}`
        : ''
      return `${name(s, ev.von)} ${was}${mit}${fund}.`
    }
    case 'einheit/gegenstand':
      return `SL gibt ${name(s, ev.id)}: ${content.gegenstaende.get(ev.gegenstand)?.name ?? content.waffen.get(ev.gegenstand)?.name ?? ev.gegenstand}.`
    case 'aktion/wirkung': {
      const f = content.faehigkeiten.get(ev.faehigkeit)?.name ?? ev.faehigkeit
      const wurf = ev.wurf ? ` (${ev.wurf.wurf} gegen ${ev.wurf.chance} %)` : ''
      return `${name(s, ev.von)}: ${f} – ${ev.text}${wurf}.`
    }
    case 'aktion/eingesetzt':
      return `${name(s, ev.von)} setzt „${content.faehigkeiten.get(ev.faehigkeit)?.name ?? ev.faehigkeit}“ ein${ev.ziel ? ` (Ziel: ${name(s, ev.ziel)})` : ''}. Die SL handhabt die Wirkung.`
    case 'figur/eingereicht':
      return `${ev.besitzerName} reicht die Figur „${ev.erschaffung.name}“ ein.`
    case 'figur/zurueckgegeben':
      return `Die SL gibt „${fname(s, ev.figur)}“ zur Überarbeitung zurück${ev.kommentar ? `: ${ev.kommentar}` : '.'}`
    case 'figur/freigegeben':
      return `„${ev.erschaffung.name}“ ist freigegeben und spielt mit.`
    case 'figur/geloescht':
      return `Figur „${fname(s, ev.figur)}“ gelöscht.`
    case 'figur/fortschritt': {
      const raenge = Object.entries(ev.rangEp)
        .map(([a, n]) => `${a} +${n}`)
        .join(', ')
      return `${fname(s, ev.figur)}: +${ev.ep} EP${raenge ? ` · Rang-EP ${raenge}` : ''} (${ev.grund}).`
    }
    case 'figur/aufstieg': {
      const plus = (Object.entries(ev.gewinne) as [string, number][])
        .filter(([, n]) => n > 0)
        .map(([k, n]) => `${k.toUpperCase()} +${n}`)
        .join(', ')
      return `${fname(s, ev.figur)} steigt auf Stufe ${ev.stufe}! ${plus || 'Keine Werte gestiegen.'}`
    }
    case 'figur/klasse':
      return `${fname(s, ev.figur)} wird ${content.klassen.get(ev.klasse)?.name ?? ev.klasse}.`
    case 'figur/storyfrei':
      return `${fname(s, ev.figur)}: Story-Bedingung für ${content.klassen.get(ev.klasse)?.name ?? ev.klasse} erfüllt.`
    case 'figur/inventar':
      return `${fname(s, ev.figur)} ordnet das Inventar.`
    case 'figur/gelernt': {
      const teile = [...ev.faehigkeiten.map((id) => content.faehigkeiten.get(id)?.name ?? id), ...ev.kuenste.map((id) => `die Technik ${kunstName(id)}`)]
      return `${fname(s, ev.figur)} lernt ${aufzaehlen(teile)} (${ev.grund}).`
    }
    case 'figur/ausgeruestet':
      return `${fname(s, ev.figur)} legt Fähigkeiten und Kampftechniken neu fest.`
    case 'figur/verliehen': {
      const was = ev.art === 'kunst' ? `die Technik ${kunstName(ev.id)}` : `„${content.faehigkeiten.get(ev.id)?.name ?? ev.id}“`
      return ev.entziehen ? `Die SL nimmt ${fname(s, ev.figur)} ${was}.` : `Die SL verleiht ${fname(s, ev.figur)} ${was}.`
    }
  }
}

/** „A, B und C“ */
export const aufzaehlen = (t: string[]) => (t.length <= 1 ? (t[0] ?? '') : `${t.slice(0, -1).join(', ')} und ${t.at(-1)}`)

const fname = (s: Spielstand, id: string) => s.figuren[id]?.erschaffung.name ?? content.figuren.get(id)?.name.split(' ')[0] ?? id

/** Farbe und Muster je Gelände (Farbsprache der Kampfkarten). */
export const GELAENDE_STIL: Record<string, { fill: string; label: string }> = {
  ebene: { fill: 'var(--t-ebene)', label: '' },
  beet: { fill: 'var(--t-beet)', label: '' },
  truemmer: { fill: 'var(--t-truemmer)', label: '' },
  sand: { fill: 'var(--t-sand)', label: '' },
  wald: { fill: 'var(--t-wald)', label: '' },
  saeule: { fill: 'var(--t-deckung)', label: '' },
  festung: { fill: 'var(--t-festung)', label: '' },
  treppe: { fill: 'var(--t-treppe)', label: '' },
  haengesteg: { fill: 'var(--t-steg)', label: '' },
  abgrund: { fill: 'var(--t-abgrund)', label: '' },
  mauer: { fill: 'var(--t-mauer)', label: '' },
  stillstaub: { fill: 'var(--t-stille)', label: '' },
  riss_rand: { fill: 'var(--t-riss)', label: '' },
  flachwasser: { fill: 'var(--t-wasser)', label: '' },
  unbekannt: { fill: 'var(--t-nebel)', label: '' },
}

export const kurzStatus = (e: EinheitState) =>
  !e.aktiv
    ? e.status === 'gefallen'
      ? 'gefallen'
      : e.status === 'zurueckgezogen'
        ? 'zurückgezogen'
        : 'noch nicht im Kampf'
    : e.amBoden
      ? e.amBoden.kind === 'countdown'
        ? e.amBoden.remaining > 0
          ? `am Boden (Countdown ${e.amBoden.remaining})`
          : 'am Boden, ganz erstarrt'
        : 'am Boden (Todesproben)'
      : e.hatGehandelt
        ? 'hat gehandelt'
        : e.hatBewegt
          ? 'hat sich bewegt'
          : 'bereit'
