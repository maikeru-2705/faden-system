/** Data of the map editor: tools, zone and object kinds, zone colors. */
import type { GameMap } from '@faden/content'
import type { IconName } from '../../../components/Icon.tsx'
import type { Zone } from './mapTools.ts'

export type Tool = 'brush' | 'rectangle' | 'fill' | 'eyedropper' | 'eraser' | 'zone' | 'object'
export const TOOLS: Array<[Tool, string, string, IconName]> = [
  ['brush', 'Pinsel', 'B', 'brush'],
  ['rectangle', 'Rechteck', 'R', 'rectangle'],
  ['fill', 'Füllen', 'F', 'fill'],
  ['eyedropper', 'Pipette', 'I', 'eyedropper'],
  ['eraser', 'Radierer', 'E', 'eraser'],
  ['zone', 'Zone', 'Z', 'zone'],
  ['object', 'Objekt', 'O', 'object'],
]
/** Zone kinds that only mark the map (no rules) and belong to the Faden setting: offered only with that pack. */
export const FADEN_ZONE_KINDS: ReadonlySet<Zone['kind']> = new Set(['silence', 'crystal_cloud', 'rift'])
export const ZONE_KINDS: Array<[Zone['kind'], string]> = [
  ['start', 'Start der Helden'],
  ['reinforcement', 'Verstärkung'],
  ['target', 'Ziel'],
  ['trigger', 'Auslöser'],
  ['silence', 'Stille'],
  ['crystal_cloud', 'Kristallwolke'],
  ['rift', 'Riss'],
  ['note', 'Notiz (nur SL)'],
  ['area', 'Bereich (Erkundung: verdeckt, bis die SL ihn aufdeckt)'],
]
export const OBJECT_KINDS: Array<[GameMap['objects'][number]['kind'], string]> = [
  ['door', 'Tür/Tor'],
  ['chest', 'Truhe'],
  ['lever', 'Hebel'],
  ['stairs', 'Treppe'],
  ['hatch', 'Luke'],
  ['item', 'Gegenstand'],
  ['marking', 'Markierung'],
  ['line', 'Linie'],
]
export const ZONE_COLOR: Record<Zone['kind'], string> = {
  start: 'var(--player)',
  reinforcement: 'var(--enemy)',
  target: 'var(--gold)',
  trigger: '#b06ad0',
  silence: '#e8dcc0',
  crystal_cloud: '#7fc8e8',
  rift: '#e0a030',
  note: 'var(--muted)',
  area: '#6a7388',
}
/** Eraser = layer. */
export const ERASER = 'ebene'
export interface EditorState {
  map: GameMap
  /** Offset since the last save (size changed at top/left) – encounters move along on save. */
  offset: { dx: number; dy: number }
}
