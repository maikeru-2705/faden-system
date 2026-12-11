import { describe, expect, it, vi } from 'vitest'
import type { FastifyBaseLogger } from 'fastify'
import { loadCoreContent } from '@faden/content/contentFiles'
import type { Actor, Command } from '@faden/game'
import { Database } from '../db/index.ts'
import { GameSession } from './gameSession.ts'

const content = loadCoreContent()
const gm: Actor = { role: 'gm', name: 'SL' }
const log = () => ({ error: vi.fn(), warn: vi.fn() }) as unknown as FastifyBaseLogger
const start: Command = { type: 'start_encounter', encounter: 'oneshot_akt2_unterbruecke', participants: ['bram', 'nima'] }

describe('GameSession', () => {
  it('stores the events of a command and rebuilds the same state from the log', () => {
    const db = new Database(':memory:')
    const session = new GameSession(db, log())
    const r = session.run(content, gm, start, 'SL')
    expect(r.ok).toBe(true)
    expect(session.state.encounter).toBe('oneshot_akt2_unterbruecke')
    expect(session.events.length).toBeGreaterThan(0)
    expect(new GameSession(db, log()).state).toEqual(session.state)
  })

  it('stores nothing for a rejected command', () => {
    const db = new Database(':memory:')
    const session = new GameSession(db, log())
    const r = session.run(content, gm, { type: 'end_phase' }, 'SL')
    expect(r.ok).toBe(false)
    expect(db.allEvents()).toEqual([])
    expect(session.events).toEqual([])
  })

  it('undo takes back the whole last command and reports when there is nothing left', () => {
    const db = new Database(':memory:')
    const session = new GameSession(db, log())
    session.run(content, gm, start, 'SL')
    const afterStart = session.state
    session.run(content, gm, { type: 'end_phase' }, 'SL')
    session.run(content, gm, { type: 'end_phase' }, 'SL')
    expect(session.undo()).toBe(true)
    expect(session.undo()).toBe(true)
    expect(session.state).toEqual(afterStart)
    expect(session.undo()).toBe(true)
    expect(session.undo()).toBe(false)
    expect(session.events).toEqual([])
  })
})
