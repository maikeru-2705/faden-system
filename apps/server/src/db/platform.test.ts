import { describe, expect, it } from 'vitest'
import { PlatformDatabase } from './platform.ts'

const fresh = () => new PlatformDatabase(':memory:')

describe('PlatformDatabase', () => {
  it('finds accounts by name regardless of case and keeps names unique', () => {
    const p = fresh()
    p.createAccount({ id: 'a1', name: 'Mira', passwordHash: 'x', isAdmin: true })
    expect(p.accountByName('mira')?.id).toBe('a1')
    expect(() => p.createAccount({ id: 'a2', name: 'MIRA', passwordHash: 'y', isAdmin: false })).toThrow()
    expect(p.accountCount()).toBe(1)
  })

  it('lists the campaigns of an account with its role', () => {
    const p = fresh()
    p.createAccount({ id: 'a1', name: 'Mira', passwordHash: 'x', isAdmin: true })
    p.createAccount({ id: 'a2', name: 'Tom', passwordHash: 'x', isAdmin: false })
    p.createCampaign({ id: 'c1', name: 'Erste', dir: '/d/c1' })
    p.createCampaign({ id: 'c2', name: 'Zweite', dir: '/d/c2' })
    p.addMember({ campaignId: 'c1', accountId: 'a1', role: 'gm', playerId: null })
    p.addMember({ campaignId: 'c2', accountId: 'a1', role: 'player', playerId: 'p9' })
    p.addMember({ campaignId: 'c2', accountId: 'a2', role: 'gm', playerId: null })
    expect(p.campaignsOf('a1').map((c) => [c.id, c.role, c.player_id])).toEqual([
      ['c1', 'gm', null],
      ['c2', 'player', 'p9'],
    ])
    expect(p.members('c2').map((m) => m.account_name)).toEqual(['Mira', 'Tom'])
  })

  it('allows one account per seat', () => {
    const p = fresh()
    p.createAccount({ id: 'a1', name: 'A', passwordHash: 'x', isAdmin: false })
    p.createAccount({ id: 'a2', name: 'B', passwordHash: 'x', isAdmin: false })
    p.createCampaign({ id: 'c1', name: 'K', dir: '/d' })
    p.addMember({ campaignId: 'c1', accountId: 'a1', role: 'player', playerId: 'p1' })
    expect(() => p.addMember({ campaignId: 'c1', accountId: 'a2', role: 'player', playerId: 'p1' })).toThrow()
    p.removePlayerMember('c1', 'p1')
    p.addMember({ campaignId: 'c1', accountId: 'a2', role: 'player', playerId: 'p1' })
    expect(p.membership('c1', 'a2')?.player_id).toBe('p1')
  })

  it('keeps one open invitation per seat', () => {
    const p = fresh()
    p.createCampaign({ id: 'c1', name: 'K', dir: '/d' })
    p.createInvite('old', 'c1', 'p1')
    p.createInvite('new', 'c1', 'p1')
    expect(p.invite('old')).toBeUndefined()
    expect(p.invite('new')).toMatchObject({ campaign_id: 'c1', player_id: 'p1', used_by: null })
  })

  it('drops expired sessions and logs out other sessions on demand', () => {
    const p = fresh()
    p.createAccount({ id: 'a1', name: 'A', passwordHash: 'x', isAdmin: false })
    p.createSession('s1', 'a1', 30)
    p.createSession('s2', 'a1', 30)
    p.createSession('old', 'a1', -1)
    expect(p.sessionAccount('old')).toBeUndefined()
    p.deleteSessionsOf('a1', 's1')
    expect(p.sessionAccount('s1')).toBe('a1')
    expect(p.sessionAccount('s2')).toBeUndefined()
  })

  it('accepts a sign-up link once and not after it expired', () => {
    const p = fresh()
    p.createSignupLink('t', 'a1', 7)
    p.createSignupLink('expired', 'a1', -1)
    expect(p.signupLinkValid('t')).toBe(true)
    expect(p.signupLinkValid('expired')).toBe(false)
    p.useSignupLink('t', 'a2')
    expect(p.signupLinkValid('t')).toBe(false)
  })
})
