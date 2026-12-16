// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildCampaignPath, gmAreaOf, gmPath, navigate, parseCampaignPath, useCampaignRoute, workshopAreaOf, workshopPath } from './router.ts'
import { cleanup, render } from '../testing/render.tsx'

describe('campaign paths', () => {
  it('parses view and sub', () => {
    expect(parseCampaignPath('/c/abc')).toEqual({ id: 'abc', view: 'home', sub: null, entry: null })
    expect(parseCampaignPath('/c/abc/')).toEqual({ id: 'abc', view: 'home', sub: null, entry: null })
    expect(parseCampaignPath('/c/abc/figuren')).toEqual({ id: 'abc', view: 'characters', sub: null, entry: null })
    expect(parseCampaignPath('/c/a_b-1/werkstatt/karten')).toEqual({ id: 'a_b-1', view: 'workshop', sub: 'karten', entry: null })
  })
  it('treats an unknown view as the game and rejects other addresses', () => {
    expect(parseCampaignPath('/c/abc/unsinn/x')).toEqual({ id: 'abc', view: 'game', sub: null, entry: null })
    expect(parseCampaignPath('/')).toBeNull()
    expect(parseCampaignPath('/join/abc')).toBeNull()
    expect(parseCampaignPath('/c/abc/werkstatt/karten/x/extra')).toBeNull()
    expect(parseCampaignPath('/c/')).toBeNull()
  })
  it('builds what it parses', () => {
    for (const view of ['home', 'game', 'characters', 'notes', 'workshop'] as const) {
      expect(parseCampaignPath(buildCampaignPath('x1', view))).toEqual({ id: 'x1', view, sub: null, entry: null })
    }
    expect(buildCampaignPath('x1', 'workshop', 'karten')).toBe('/c/x1/werkstatt/karten')
  })
  it('maps every Werkstatt area to a segment and back', () => {
    for (const area of [
      'maps',
      'encounters',
      'scenes',
      'abilities',
      'classes',
      'weapons',
      'items',
      'images',
      'effects',
      'exchange',
      'plugins',
      'rules',
    ] as const) {
      expect(workshopAreaOf(parseCampaignPath(workshopPath('c', area))!.sub)).toBe(area)
    }
    expect(workshopAreaOf(null)).toBe('maps')
    expect(workshopAreaOf('quatsch')).toBe('maps')
  })
})

describe('Spielleitung addresses', () => {
  it('puts the area after "sl" and reads it back', () => {
    expect(gmPath('c')).toBe('/c/c/spiel/sl')
    expect(gmPath('c', 'round')).toBe('/c/c/spiel/sl/runde')
    expect(parseCampaignPath('/c/c/spiel/sl/runde')).toEqual({ id: 'c', view: 'game', sub: 'sl', entry: 'runde' })
    for (const area of ['round', 'exploration', 'intervene', 'encounter', 'scene', 'player'] as const) {
      expect(gmAreaOf(parseCampaignPath(gmPath('c', area))!.entry)).toBe(area)
    }
    expect(gmAreaOf(null)).toBeNull()
    expect(gmAreaOf('quatsch')).toBeNull()
  })
})

describe('useCampaignRoute', () => {
  beforeEach(() => history.replaceState(null, '', '/c/abc/spiel'))
  afterEach(cleanup)

  function Show() {
    const r = useCampaignRoute()
    return <p>{r ? `${r.view}|${r.sub ?? ''}` : 'none'}</p>
  }

  it('follows navigate, replace and the Back button', () => {
    const { container } = render(<Show />)
    const text = () => container.querySelector('p')!.textContent
    expect(text()).toBe('game|')
    act(() => navigate('/c/abc/werkstatt/klassen'))
    expect(text()).toBe('workshop|klassen')
    expect(location.pathname).toBe('/c/abc/werkstatt/klassen')
    act(() => navigate('/c/abc/figuren', { replace: true }))
    expect(text()).toBe('characters|')
    act(() => {
      history.replaceState(null, '', '/c/abc/notizen')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(text()).toBe('notes|')
    act(() => navigate('/'))
    expect(text()).toBe('none')
  })

  it('does not add a history entry for the address it is already on', () => {
    render(<Show />)
    const before = history.length
    act(() => navigate('/c/abc/spiel'))
    expect(history.length).toBe(before)
  })
})
