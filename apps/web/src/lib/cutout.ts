/**
 * Cut-out figures for the crit bar: uploaded portraits usually have a white (watercolor paper) or already
 * transparent background. The white background is made transparent so the figure stands in front of the
 * effects instead of in a white box.
 *
 * Only white that is connected to the image border counts as background, so white inside the figure (eyes,
 * highlights, a white shirt surrounded by outline) stays. Near-white edge pixels get a feathered alpha and the
 * white is taken out of their color, so soft watercolor edges leave no light fringe.
 */

/** Distance from white (255 − darkest channel) up to which a pixel is fully background. */
const FULLY_WHITE = 14
/** Up to this distance a pixel connected to the background still counts as (partly) background. */
const NEAR_WHITE = 48
/** Colored pixels (channel spread above this) are never background, however light they are. */
const MAX_SPREAD = 36
/** Figure pixels next to the background this light are faded a little (removes a one-pixel white seam). */
const SEAM = 90

export type CutoutResult = 'already' | 'cut' | 'none'

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * Removes the white background in place (RGBA pixels, row by row).
 * 'already': the border is transparent, nothing to do. 'none': no white background found (for example a
 * painted scene), the image is unchanged. 'cut': the background is now transparent.
 */
export function cutOutBackground(px: Uint8ClampedArray, w: number, h: number): CutoutResult {
  const border: number[] = []
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x)
  for (let y = 1; y < h - 1; y++) border.push(y * w, y * w + w - 1)
  const transparent = border.filter((i) => px[i * 4 + 3]! < 16).length
  if (transparent > border.length / 2) return 'already'

  const distance = (i: number) => 255 - Math.min(px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!)
  const spread = (i: number) => Math.max(px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!) - Math.min(px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!)
  const isBackground = (i: number) => distance(i) <= NEAR_WHITE && spread(i) <= MAX_SPREAD

  // Flood fill from the border over near-white pixels (typed queue: an image has millions of pixels)
  const n = w * h
  const background = new Uint8Array(n)
  const queue = new Int32Array(n)
  let tail = 0
  const add = (i: number) => {
    if (background[i] || !isBackground(i)) return
    background[i] = 1
    queue[tail++] = i
  }
  for (const i of border) add(i)
  for (let q = 0; q < tail; q++) {
    const i = queue[q]!
    const x = i % w
    if (x > 0) add(i - 1)
    if (x < w - 1) add(i + 1)
    if (i >= w) add(i - w)
    if (i < n - w) add(i + w)
  }
  if (tail < n * 0.05) return 'none'

  for (let i = 0; i < w * h; i++) {
    const neighbourIsBackground = () => {
      const x = i % w
      return (x > 0 && background[i - 1]) || (x < w - 1 && background[i + 1]) || (i >= w && background[i - w]) || (i < w * (h - 1) && background[i + w])
    }
    let alpha: number
    if (background[i]) alpha = smoothstep(FULLY_WHITE, NEAR_WHITE, distance(i))
    else if (neighbourIsBackground()) alpha = 0.35 + 0.65 * smoothstep(FULLY_WHITE, SEAM, distance(i))
    else continue
    const o = i * 4
    // Take the white out of a partly transparent pixel: color = (seen − white · (1 − a)) / a
    if (alpha > 0) for (let c = 0; c < 3; c++) px[o + c] = Math.max(0, Math.min(255, (px[o + c]! - 255 * (1 - alpha)) / alpha))
    px[o + 3] = Math.round(px[o + 3]! * alpha)
  }
  return 'cut'
}

/** Longer image side for the cut-out; larger uploads are scaled down first (the crit bar never needs more). */
const MAX_SIDE = 1400

export interface Cutout {
  url: string
  /** True if the background was removed or was already transparent; false: the original is shown. */
  cut: boolean
}

export type BlobCutout = { result: 'already' | 'none' } | { result: 'cut'; png: Blob }

/**
 * Cuts the white background out of an image file. Runs in the cut-out worker (OffscreenCanvas), or on the
 * page where no worker can do it.
 */
export async function cutOutBlob(blob: Blob): Promise<BlobCutout> {
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const offscreen = typeof OffscreenCanvas !== 'undefined'
  const canvas = offscreen ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })
  const g = canvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null
  if (!g) {
    bitmap.close()
    return { result: 'none' }
  }
  g.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  const data = g.getImageData(0, 0, w, h)
  const result = cutOutBackground(data.data, w, h)
  if (result !== 'cut') return { result }
  g.putImageData(data, 0, 0)
  // (no instanceof HTMLCanvasElement here: that name does not exist inside a worker)
  const png = offscreen
    ? await (canvas as OffscreenCanvas).convertToBlob({ type: 'image/png' })
    : await new Promise<Blob | null>((resolve) => (canvas as HTMLCanvasElement).toBlob(resolve, 'image/png'))
  return png ? { result: 'cut', png } : { result: 'none' }
}

// ── Worker: the pixel work runs off the page, so a crit animation never stutters while one is made ──

let worker: Worker | null | undefined
const pending = new Map<number, (r: BlobCutout | null) => void>()
let nextId = 0

function cutoutWorker(): Worker | null {
  if (worker !== undefined) return worker
  try {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return (worker = null)
    worker = new Worker(new URL('./cutout.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (ev: MessageEvent<{ id: number; cutout: BlobCutout | null }>) => {
      pending.get(ev.data.id)?.(ev.data.cutout)
      pending.delete(ev.data.id)
    }
    worker.onerror = () => {
      // The worker could not start or crashed: everything waiting falls back to the page
      worker?.terminate()
      worker = null
      for (const done of pending.values()) done(null)
      pending.clear()
    }
  } catch {
    worker = null
  }
  return worker
}

/** In the worker if there is one; null there means it failed, then on the page. */
async function cutOutAnywhere(blob: Blob): Promise<BlobCutout> {
  const w = cutoutWorker()
  if (w) {
    const id = nextId++
    const answer = await new Promise<BlobCutout | null>((resolve) => {
      pending.set(id, resolve)
      w.postMessage({ id, blob })
    })
    if (answer) return answer
  }
  return cutOutBlob(blob)
}

const cache = new Map<string, Promise<Cutout>>()
const finished = new Map<string, Cutout>()
/** Image path (without the version) → the URL last cut out for it. */
const latest = new Map<string, string>()

async function makeCutout(url: string): Promise<Cutout> {
  try {
    const blob = await (await fetch(url)).blob()
    const c = await cutOutAnywhere(blob)
    if (c.result === 'cut') return { url: URL.createObjectURL(c.png), cut: true }
    return { url, cut: c.result === 'already' }
  } catch {
    return { url, cut: false }
  }
}

/** A newer version of the same image replaces the old cut-out: free its memory. */
function forgetOlder(url: string) {
  const path = url.split('?')[0]!
  const old = latest.get(path)
  latest.set(path, url)
  if (!old || old === url) return
  const c = finished.get(old)
  if (c && c.url.startsWith('blob:')) URL.revokeObjectURL(c.url)
  finished.delete(old)
  cache.delete(old)
}

/** The cut-out version of an image (cached per URL; the URL carries the image version). */
export function cutout(url: string): Promise<Cutout> {
  let p = cache.get(url)
  if (!p) {
    forgetOlder(url)
    p = makeCutout(url).then((c) => {
      // Replaced by a newer version while it was being made: do not keep it
      if (latest.get(url.split('?')[0]!) !== url) {
        if (c.url.startsWith('blob:')) URL.revokeObjectURL(c.url)
        return { url, cut: false }
      }
      finished.set(url, c)
      return c
    })
    cache.set(url, p)
  }
  return p
}

/** Already finished cut-out, or undefined (then the caller shows the original for now). */
export function readyCutout(url: string): Cutout | undefined {
  return finished.get(url)
}

/** Prepares cut-outs one after another while the browser is idle, so a crit never waits for one. */
export function prepareCutouts(urls: readonly string[]): void {
  const todo = urls.filter((u) => !cache.has(u))
  const idle = (fn: () => void) => ('requestIdleCallback' in window ? window.requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 200))
  const step = () => {
    const url = todo.shift()
    if (!url) return
    void cutout(url).then(() => idle(step))
  }
  idle(step)
}
