/**
 * The chronicle: the campaign's shared story so far. Entries are events, quests, places and people. The GM can keep an
 * entry hidden until the time is right. After an encounter the game suggests a draft entry; the GM edits and
 * publishes it or throws it away (nothing is written by itself).
 */
export type ChronicleKind = 'event' | 'quest' | 'place' | 'person'
export type QuestState = 'open' | 'done' | 'failed'

export const CHRONICLE_KINDS: ReadonlyArray<ChronicleKind> = ['event', 'quest', 'place', 'person']
export const CHRONICLE_MAX = 300
export const DRAFTS_MAX = 20

export interface ChronicleEntry {
  id: string
  kind: ChronicleKind
  title: string
  text: string
  /** When, in the story's words ("Kapitel 2", "Tag 5"); free text. */
  when: string
  /** Only the GM sees it until it is revealed. */
  hidden: boolean
  /** Quests only. */
  quest?: QuestState
}

/** A suggested entry that waits for the GM (never visible to players). */
export interface ChronicleDraft {
  id: string
  kind: ChronicleKind
  title: string
  text: string
  when: string
}

export type ChroniclePatch = Partial<Pick<ChronicleEntry, 'kind' | 'title' | 'text' | 'when' | 'hidden' | 'quest'>>
