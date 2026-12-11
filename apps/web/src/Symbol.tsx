/** Eigener Symbolsatz (E-88): schlichte Linien auf 24er-Raster, Farbe = Schriftfarbe. Keine Fremdpakete. */
const PATHS = {
  angriff: 'M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2',
  heilen: 'M12 21s-7-4.4-9.3-8.6C1 9.3 3 5.5 6.6 5.5c2 0 3.4 1.1 4.4 2.6 1-1.5 2.4-2.6 4.4-2.6 3.6 0 5.6 3.8 3.9 6.9C19 16.6 12 21 12 21zM12 9v6M9 12h6',
  beutel: 'M6 8h12l-1 12H7L6 8zM9 8V6a3 3 0 0 1 6 0v2',
  tauschen: 'M7 7h13M16 3l4 4-4 4M17 17H4M8 13l-4 4 4 4',
  tragen: 'M9 4.5a2 2 0 1 0 4 0 2 2 0 0 0-4 0M7 21l2-7 3 1 2 6M5 11l4-3h4l4 3',
  tuer: 'M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18M15 12h.01',
  stern: 'm12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7L12 3z',
  warten: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  zurueck: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  musik: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  laut: 'M11 5 6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13',
  stumm: 'M11 5 6 9H3v6h3l5 4V5zM22 9l-6 6M16 9l6 6',
  abspielen: 'M7 4v16l13-8L7 4z',
  pause: 'M7 4h4v16H7zM13 4h4v16h-4z',
  weiter: 'M5 4v16l10-8L5 4zM19 5v14',
  stopp: 'M6 6h12v12H6z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  einpassen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  auge: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  abmelden: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  schliessen: 'M6 6l12 12M18 6 6 18',
  links: 'M15 18l-6-6 6-6',
  rechts: 'M9 18l6-6-6-6',
  karte: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
  figuren: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.1a4 4 0 0 1 0 7.8M22 21a7 7 0 0 0-5-6.7',
  werkstatt: 'M14.7 6.3a4 4 0 0 0 5 5L22 14l-8 8-2.3-2.3a4 4 0 0 0-5-5L2 10l8-8 2.3 2.3a4 4 0 0 0 2.4 2z',
  infanterie: 'M7 3h5v8l6.5 3.2A2.5 2.5 0 0 1 20 16.5V19H4V3h3zM4 15h16M9 7h3',
  gepanzert: 'M4 13a8 8 0 0 1 16 0v7H4v-7zM12 5v8M4 13h16M8.5 17h7',
  ungepanzert: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8',
  beritten: 'M5 21l2-6-2.5-2.5L9 6l1.5-3 1.5 3 4 1.5 3.5 4.5-2 2-3-1.5-2 3V21',
  flieger: 'M2 18c5 0 10-2.5 13.5-7L22 4c-.8 6.5-4.5 11-9 13-3.6 1.6-7 1.8-11 1zM8 15c2.2-1.2 4.2-3.2 5.6-5.6',
  tier: 'M12 20.5c-3 0-5-1.8-5-3.8 0-2.3 2.2-4.2 5-4.2s5 1.9 5 4.2c0 2-2 3.8-5 3.8zM5 11.5a1.6 2 0 1 0 0-.01M9.2 7a1.6 2 0 1 0 0-.01M14.8 7a1.6 2 0 1 0 0-.01M19 11.5a1.6 2 0 1 0 0-.01',
  zauber:
    'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9L18 15zM5 15l.6 1.4L7 17l-1.4.6L5 19l-.6-1.4L3 17l1.4-.6L5 15z',
  buch: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5zM4 19a2 2 0 0 1 2-2h13M8 7h7',
  rang: 'M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2l.9-5.5-4-3.9 5.5-.8L12 3z',
  zahnrad:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7 19.4l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 13.7H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10.3 3V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 10.3h.1a2 2 0 1 1 0 4h-.1z',
  loeschen: 'M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3',
  schloss: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  haken: 'M5 12l5 5 9-11',
  warnung: 'M12 3 2 20h20L12 3zM12 10v4M12 17h.01',
  protokoll: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  schild: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z',
  pfeil: 'M5 12h14M13 6l6 6-6 6',
  pinsel: 'M18.4 2.6a2 2 0 0 1 2.9 2.9L11 15.8 8.2 13 18.4 2.6zM7 14c-2 0-3 1.5-3 3.5S3 21 3 21s4.5 0 6-1.5 1.5-3.5 0-5',
  rechteck: 'M4 5h16v14H4z',
  fuellen: 'M5 11 12 4l7 7-7 7-7-7zM5 11h14M20 16s1.5 2 1.5 3a1.5 1.5 0 0 1-3 0c0-1 1.5-3 1.5-3z',
  pipette: 'M19 3a2.1 2.1 0 0 1 3 3l-3 3 1 1-2 2-6-6 2-2 1 1 3-3zM12 8l-8 8v4h4l8-8',
  radierer: 'M7 21h13M5.5 15.5 14 7l5 5-8.5 8.5H8l-2.5-2.5a1.4 1.4 0 0 1 0-2z',
  zone: 'M4 4h6v6H4zM14 14h6v6h-6zM14 4h6v6h-6',
  objekt: 'M12 2 3 7v10l9 5 9-5V7l-9-5zM3 7l9 5 9-5M12 12v10',
  vor: 'M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3',
} as const

export type SymbolName = keyof typeof PATHS

export function Symbol({ name, titel: trackTitle, groesse: size = 18 }: { name: SymbolName; titel?: string; groesse?: number }) {
  return (
    <svg
      className="symbol-svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={trackTitle ? undefined : true}
      role={trackTitle ? 'img' : undefined}
    >
      {trackTitle && <title>{trackTitle}</title>}
      <path d={PATHS[name]} />
    </svg>
  )
}
