/**
 * How the table music follows the game (E-125, E-132): encounter music starts when the target announcement
 * is closed, a fight on the exploration map remembers the running music and brings it back afterwards, and
 * the end of an ordinary encounter stops the music.
 */
import type { FastifyBaseLogger } from 'fastify'
import type { Content } from '@faden/content'
import type { GameState, StoredEvent } from '@faden/game'
import type { MusicService } from './music.ts'

export function musicFollowsGame(
  music: MusicService,
  { content, before, after, added, log }: { content: Content; before: GameState; after: GameState; added: readonly StoredEvent[]; log: FastifyBaseLogger },
): void {
  const has = (type: string) => added.some((e) => e.event.type === type)
  const musicOf = (encounter: string | null | undefined) => (encounter ? content.encounters.get(encounter)?.music : undefined)
  const hasOwnMusic = (m: ReturnType<typeof musicOf>) => !!m && !!(m.title || m.list)

  // Target announcement closed (E-125): start the encounter's music
  if (has('target/announcement_cleared')) {
    const m = musicOf(after.encounter)
    const error = m && hasOwnMusic(m) ? music.startEncounter(m) : null
    if (error) log.warn(error)
  }
  // Fight on the exploration map (E-132): remember the running music
  if (after.exploration && has('encounter/started')) music.rememberPreCombat()
  // Encounter ended: stop the music. On the exploration map (E-132) the earlier music comes back if the
  // fight had its own; otherwise it simply keeps playing.
  if (has('encounter/ended')) {
    if (!after.exploration) music.action({ kind: 'stop' })
    else if (hasOwnMusic(musicOf(before.encounter))) music.resumePreCombat()
  }
}
