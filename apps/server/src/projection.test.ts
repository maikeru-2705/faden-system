/** What players get of the campaign's content and images: only what is in play. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadContent, withOwnContent, coreData, type Content, type Encounter } from '@faden/content'
import { loadCoreContent } from '@faden/content/contentFiles'
import { emptyState, type GameEvent, type GameState, type StoredEvent } from '@faden/game'
import { changesVisibleContent, imageVisibleFor, projectContentFor, projectEventFor, projectImagesFor, projectStateFor } from './projection.ts'
import { C, createTestApp, type TestApp } from './test-utils.ts'
import { Database } from './db/index.ts'

const gm = { role: 'gm' as const, id: null, name: 'Spielleitung' }
const anna = { role: 'player' as const, id: 'anna', name: 'Anna' }
const HEROLD = 'oneshot_akt2_herold'

const inEncounter = (content: Content, id: string): GameState => ({ ...emptyState(), encounter: id, map: content.encounters.get(id)!.map })

describe('content for players', () => {
  const content = loadCoreContent()

  it('the GM gets every encounter and map', () => {
    const c = projectContentFor(gm, emptyState(), content)
    expect(c.encounters.length).toBe(content.encounters.size)
    expect(c.maps.length).toBe(content.maps.size)
  })

  it('players get no encounter and no map while nothing is in play', () => {
    const c = projectContentFor(anna, emptyState(), content)
    expect(c.encounters).toEqual([])
    expect(c.maps).toEqual([])
  })

  it('players get only the running encounter and its map', () => {
    const c = projectContentFor(anna, inEncounter(content, HEROLD), content)
    expect(c.encounters.map((b) => b.id)).toEqual([HEROLD])
    expect(c.maps.map((k) => k.id)).toEqual([content.encounters.get(HEROLD)!.map])
  })

  it('players get the map being explored', () => {
    const map = [...content.maps.values()].find((k) => k.kind === 'exploration') ?? [...content.maps.values()][0]!
    const state: GameState = { ...emptyState(), exploration: { map: map.id, revealed: [], locked: false } }
    expect(projectContentFor(anna, state, content).maps.map((k) => k.id)).toEqual([map.id])
  })

  it('the running encounter comes without reinforcements, GM wording of the objective, notes and rules', () => {
    const original = content.encounters.get(HEROLD)!
    const withWave: Encounter = {
      ...original,
      rules: ['Der Herold flieht in Runde 5.'],
      reinforcement: [
        {
          round: 3,
          template: 'geschriebener_soldat',
          level: 20,
          count: 4,
          tiles: [],
          zone: original.startZones[0],
          condition: 'wenn der Herold unter halbe HP fällt',
        },
      ],
    }
    const changed = { ...content, encounters: new Map([...content.encounters, [HEROLD, withWave]]) }
    const [b] = projectContentFor(anna, inEncounter(changed, HEROLD), changed).encounters
    expect(b!.reinforcement).toEqual([])
    expect(b!.victoryCondition).toBe('')
    expect(b!.rules).toEqual([])
    expect(JSON.stringify(b)).not.toContain('halbe HP')
  })

  it('a target of the visible objective that only arrives as reinforcement stays, without round, count and tiles', () => {
    const original = content.encounters.get(HEROLD)!
    const boss = original.enemies.find((g) => g.template === 'herold_der_stille')!
    const late: Encounter = {
      ...original,
      enemies: original.enemies.filter((g) => g !== boss),
      reinforcement: [{ round: 4, template: boss.template, level: boss.level, count: 1, tiles: [boss.tile], condition: 'geheim' }],
    }
    const changed = { ...content, encounters: new Map([...content.encounters, [HEROLD, late]]) }
    const projected = projectContentFor(anna, inEncounter(changed, HEROLD), changed)
    expect(projected.encounters[0]!.reinforcement).toEqual([
      { round: 1, template: boss.template, level: boss.level, count: 1, tiles: [], zone: original.startZones[0] },
    ])
    // The browser checks what it gets with the same rules as the server: it must still load
    expect(() => loadContent(withOwnContent(coreData(projected.packs, projected.plugins), projected))).not.toThrow()
  })

  it('what a player gets while an encounter runs loads in the browser', () => {
    for (const id of content.encounters.keys()) {
      const projected = projectContentFor(anna, inEncounter(content, id), content)
      expect(() => loadContent(withOwnContent(coreData(projected.packs, projected.plugins), projected)), id).not.toThrow()
    }
  })

  it('starting and ending an encounter sends the content again', () => {
    const event = (type: string) => [{ seq: 1, event: { type } } as unknown as StoredEvent]
    expect(changesVisibleContent(event('encounter/started'))).toBe(true)
    expect(changesVisibleContent(event('encounter/ended'))).toBe(true)
    expect(changesVisibleContent(event('unit/moved'))).toBe(false)
  })
})

describe('images for players', () => {
  const images = { figur_bram: 1, gegner_omnis: 2, krit_gegner_omnis: 3, karte_gewoelbe: 4, karte_lichtung: 5, szene_brief: 6, szene_verrat: 7 }

  it('the GM sees every image', () => {
    expect(projectImagesFor(gm, images, emptyState())).toEqual(images)
  })

  it('players see portraits, but no scene or map image while nothing is in play', () => {
    expect(Object.keys(projectImagesFor(anna, images, emptyState()))).toEqual(['figur_bram', 'gegner_omnis', 'krit_gegner_omnis'])
  })

  it('players see the image of the map in play and of the scene shown to them', () => {
    const state: GameState = { ...emptyState(), map: 'lichtung', scene: { id: 'brief', on: ['anna'] } }
    expect(imageVisibleFor(anna, 'karte_lichtung', state)).toBe(true)
    expect(imageVisibleFor(anna, 'karte_gewoelbe', state)).toBe(false)
    expect(imageVisibleFor(anna, 'szene_brief', state)).toBe(true)
    expect(imageVisibleFor(anna, 'szene_verrat', state)).toBe(false)
    expect(imageVisibleFor({ role: 'player', id: 'ben' }, 'szene_brief', state)).toBe(false)
    expect(imageVisibleFor(anna, 'szene_brief', { ...state, scene: { id: 'brief', on: null } })).toBe(true)
  })
})

describe('fetching images', () => {
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 3)])
  let t: TestApp
  let dir: string

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'faden-projection-'))
    t = await createTestApp({ db: new Database(':memory:'), content: loadCoreContent(), imageDir: dir })
  })
  afterEach(async () => {
    await t.app.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('a player cannot fetch the image of a scene that is not shown; the GM can', async () => {
    const gmCookie = await t.gmCookie()
    const player = await t.invitePlayer(gmCookie, 'Anna')
    const scene = [...t.campaign.store.content.scenes.keys()][0] ?? 'brief'
    const put = await t.app.inject({
      method: 'PUT',
      url: `${C}/gm/images/szene_${scene}`,
      payload: PNG,
      headers: { cookie: gmCookie, 'content-type': 'image/png' },
    })
    expect(put.statusCode).toBe(200)
    const get = (cookie: string) => t.app.inject({ method: 'GET', url: `${C}/images/szene_${scene}`, headers: { cookie } })
    expect((await get(gmCookie)).statusCode).toBe(200)
    expect((await get(player.cookie)).statusCode).toBe(404)
  })
})

describe('chronicle for players', () => {
  const content = loadCoreContent()
  const entry = (id: string, hidden: boolean) => ({ id, kind: 'event' as const, title: id, text: '', when: '', hidden })
  const state = {
    ...emptyState(),
    chronicle: [entry('open', false), entry('secret', true)],
    chronicleDrafts: [{ id: 'cd1', kind: 'event' as const, title: 'x', text: '', when: '' }],
  }
  const player = { role: 'player' as const, id: 'p1' }
  const stored = (event: GameEvent): StoredEvent => ({ seq: 1, time: 0, event }) as unknown as StoredEvent

  it('players get no hidden entries and no drafts; the GM gets everything', () => {
    const forPlayer = projectStateFor(player, state, content)
    expect(forPlayer.chronicle!.map((e) => e.id)).toEqual(['open'])
    expect(forPlayer.chronicleDrafts).toBeUndefined()
    expect(projectStateFor({ role: 'gm', id: null }, state, content)).toBe(state)
  })
  it('events about hidden entries and drafts are not sent', () => {
    expect(projectEventFor(player, stored({ type: 'chronicle/added', entry: entry('n', true) }), state, content)).toBeNull()
    expect(projectEventFor(player, stored({ type: 'chronicle/added', entry: entry('n', false) }), state, content)).not.toBeNull()
    expect(projectEventFor(player, stored({ type: 'chronicle/edited', id: 'secret', patch: { text: 'x' } }), state, content)).toBeNull()
    expect(projectEventFor(player, stored({ type: 'chronicle/edited', id: 'open', patch: { text: 'x' } }), state, content)).not.toBeNull()
    expect(projectEventFor(player, stored({ type: 'chronicle/drafted', draft: state.chronicleDrafts[0]! }), state, content)).toBeNull()
  })
})

describe('chapters for players', () => {
  it('the run sheet stays with the GM', () => {
    const state = { ...emptyState(), chapters: [{ id: 'k', title: 'Geheim', summary: '', items: [], done: false }] }
    expect(projectStateFor({ role: 'player', id: 'p1' }, state, loadCoreContent()).chapters).toBeUndefined()
    expect(projectStateFor({ role: 'gm', id: null }, state, loadCoreContent()).chapters).toHaveLength(1)
  })
})
