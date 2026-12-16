/**
 * Chapters and the run sheet: the GM's plan for the campaign. A chapter has a title, a summary and an ordered list
 * of things to do (show a scene, start an encounter, play a conversation, or a free note) with a done box each.
 * Players never see any of it.
 */
export type RunItemKind = 'scene' | 'encounter' | 'conversation' | 'note'
export const RUN_ITEM_KINDS: ReadonlyArray<RunItemKind> = ['scene', 'encounter', 'conversation', 'note']

export interface RunItem {
  id: string
  kind: RunItemKind
  /** The scene or encounter this points to (not for notes). */
  ref?: string
  label: string
  done: boolean
}

export interface Chapter {
  id: string
  title: string
  summary: string
  items: RunItem[]
  /** Finished chapters drop out of "next steps". */
  done: boolean
}

export const CHAPTERS_MAX = 40
export const RUN_ITEMS_MAX = 60

/** The first chapter that is not done, and its first open item. */
export function nextUp(chapters: readonly Chapter[] | undefined): { chapter: Chapter; item: RunItem | null } | null {
  const chapter = (chapters ?? []).find((x) => !x.done)
  if (!chapter) return null
  return { chapter, item: chapter.items.find((i) => !i.done) ?? null }
}
