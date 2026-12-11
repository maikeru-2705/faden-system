/**
 * The one Web Audio context of the page, shared by sound effects and music.
 *
 * Browsers start it suspended until the user interacts with the page, and iOS suspends or "interrupts" it
 * again when the page goes to the background or a call comes in. So: unlock on every gesture until it is
 * running, and whenever it stops running, listen for the next gesture again.
 */

let ctx: AudioContext | null = null
const runningListeners = new Set<() => void>()

const GESTURES = ['pointerdown', 'keydown', 'touchend'] as const

function unlock() {
  if (!ctx || ctx.state === 'running') return
  void ctx.resume()
}

function listenForGestures(on: boolean) {
  for (const g of GESTURES) {
    if (on) window.addEventListener(g, unlock, { capture: true, passive: true })
    else window.removeEventListener(g, unlock, { capture: true })
  }
}

/** The shared context, created on first use (null where Web Audio does not exist). */
export function audioContext(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null
  if (!ctx) {
    ctx = new AudioContext()
    ctx.addEventListener('statechange', () => {
      const running = ctx!.state === 'running'
      // Keep listening for gestures for as long as it is not running (first unlock failed, iOS interrupted it)
      listenForGestures(!running)
      if (running) for (const l of runningListeners) l()
    })
    listenForGestures(ctx.state !== 'running')
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') unlock()
    })
  }
  return ctx
}

export const audioRunning = (): boolean => ctx?.state === 'running'

/**
 * Asks the context to run and resolves once it does, or with false after `timeoutMs`
 * (browsers only allow it from a user gesture).
 */
export function resumeAudio(timeoutMs = 300): Promise<boolean> {
  const c = audioContext()
  if (!c) return Promise.resolve(false)
  if (c.state === 'running') return Promise.resolve(true)
  return Promise.race([
    c.resume().then(
      () => c.state === 'running',
      () => false,
    ),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), timeoutMs)),
  ])
}

/** Called every time the context starts running (again). Returns the unsubscribe function. */
export function onAudioRunning(listener: () => void): () => void {
  runningListeners.add(listener)
  return () => void runningListeners.delete(listener)
}

// Unlock as early as possible: the first gesture anywhere creates and starts the context
if (typeof window !== 'undefined') {
  const first = () => {
    for (const g of GESTURES) window.removeEventListener(g, first, { capture: true })
    audioContext()
    unlock()
  }
  for (const g of GESTURES) window.addEventListener(g, first, { capture: true, passive: true })
}
