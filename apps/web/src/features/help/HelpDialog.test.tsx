// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, click, render } from '../../testing/render.tsx'
import { content } from '../../lib/content.ts'
import { HelpDialog } from './HelpDialog.tsx'
import { GM_GUIDE, PLAYER_GUIDE } from './guides.ts'

afterEach(cleanup)

const tab = (name: string) => [...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent === name) as HTMLElement

describe('HelpDialog', () => {
  it('the GM starts with the GM guide, a player with the player guide and has no GM tab', () => {
    render(<HelpDialog isGm close={() => {}} />)
    expect(document.body.textContent).toContain('Erste Schritte')
    cleanup()
    render(<HelpDialog isGm={false} close={() => {}} />)
    expect(document.body.textContent).toContain('Deine Figur erschaffen')
    expect(tab('Spielleitung')).toBeUndefined()
  })
  it('the rules tab lists the campaign terrain and statuses', () => {
    render(<HelpDialog isGm close={() => {}} />)
    click(tab('Regeln'))
    for (const t of content.terrain.values()) expect(document.body.textContent).toContain(t.name)
    expect(document.body.textContent).toContain('Festgesetzt')
  })
  it('the guides keep to plain wording', () => {
    for (const text of [GM_GUIDE, PLAYER_GUIDE]) expect(text).not.toMatch(/Erbe|Held|E-\d+/)
  })
})
