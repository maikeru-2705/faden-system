/**
 * A plugin's interface (step 5 of the platform): its HTML runs in a sandboxed frame (public/plugin-frame.html)
 * with an origin of its own, so it cannot read cookies, call the API or touch this page. It gets the game state as
 * this viewer already sees it and may use its own plugin's actions as the viewer, checked by the server like any
 * command.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Plugin, PluginSlot } from '@faden/content'
import type { GameState } from '@faden/game'
import { useCommand, useNotify } from '../../lib/gameContext.tsx'

const MIN_HEIGHT = 60
const MAX_HEIGHT = 4000
const id = (v: unknown) => (typeof v === 'string' && v.length > 0 && v.length <= 120 ? v : null)

/** Colours and font of the page, so a plugin can blend in (as CSS variables --faden-text, --faden-accent …). */
function theme(): Record<string, string> {
  const s = getComputedStyle(document.body)
  const root = getComputedStyle(document.documentElement)
  return {
    text: s.color,
    font: s.fontFamily,
    background: root.getPropertyValue('--panel').trim() || s.backgroundColor,
    scheme: root.getPropertyValue('color-scheme').trim() || 'dark',
    accent: root.getPropertyValue('--accent').trim() || s.color,
  }
}

export function PluginFrame({
  plugin,
  slot,
  state,
  viewer,
}: {
  plugin: Plugin
  slot: PluginSlot
  state: GameState
  viewer: { role: string; id: string | null; name: string }
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(200)
  const [ready, setReady] = useState(false)
  const command = useCommand()
  const notify = useNotify()
  const post = useCallback((message: unknown) => frame.current?.contentWindow?.postMessage(message, '*'), [])

  useEffect(() => {
    setReady(false)
    const onMessage = async (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow) return
      const m = event.data as Record<string, unknown> | null
      if (!m || typeof m !== 'object') return
      switch (m.type) {
        case 'faden:boot':
          post({ type: 'faden:load', html: plugin.ui ?? '', slot, theme: theme() })
          break
        case 'faden:ready':
          setReady(true)
          break
        case 'faden:height':
          if (typeof m.height === 'number') setHeight(Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.ceil(m.height))))
          break
        case 'faden:action': {
          // Only this plugin's actions, as the viewer; the server checks who may command the unit
          const unit = id(m.unit)
          const action = id(m.action)
          const target = m.target === undefined || m.target === null ? undefined : id(m.target)
          const error =
            !unit || !action || target === null
              ? 'Ungültige Aktion.'
              : await command({ type: 'plugin_action', id: unit, plugin: plugin.id, action, ...(target ? { target } : {}) })
          if (error) notify(error)
          post({ type: 'faden:result', id: m.id, error: error || null })
          break
        }
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [plugin.id, plugin.ui, slot, command, notify, post])

  useEffect(() => {
    if (ready) post({ type: 'faden:state', state, viewer })
  }, [ready, state, viewer, post])

  return (
    <iframe
      // A new frame when the interface changes, so the old script is gone
      key={plugin.ui}
      ref={frame}
      className="plugin-frame"
      title={plugin.name}
      src="/plugin-frame.html"
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      style={{ height }}
    />
  )
}

/** Plugins whose interface shows in this slot. */
export const pluginsIn = (plugins: readonly Plugin[], packs: readonly string[], slot: PluginSlot) =>
  plugins.filter((p) => packs.includes(p.id) && p.ui?.trim() && (p.slots ?? ['game']).includes(slot))
