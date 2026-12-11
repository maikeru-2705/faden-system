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

  // Flood fill from the border over near-white pixels
  const background = new Uint8Array(w * h)
  const queue: number[] = []
  const add = (i: number) => {
    if (background[i] || !isBackground(i)) return
    background[i] = 1
    queue.push(i)
  }
  for (const i of border) add(i)
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!
    const x = i % w
    const next = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]
    for (const n of next) if (n >= 0 && n < w * h) add(n)
  }
  if (queue.length < w * h * 0.05) return 'none'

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

const cache = new Map<string, Promise<Cutout>>()
const finished = new Map<string, Cutout>()

async function makeCutout(url: string): Promise<Cutout> {
  try {
    const blob = await (await fetch(url)).blob()
    const bitmap = await createImageBitmap(blob)
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const w = Math.max(1, Math.round(bitmap.width * scale))
    const h = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const g = canvas.getContext('2d', { willReadFrequently: true })
    if (!g) return { url, cut: false }
    g.drawImage(bitmap, 0, 0, w, h)
    bitmap.close()
    const data = g.getImageData(0, 0, w, h)
    const result = cutOutBackground(data.data, w, h)
    if (result === 'already') return { url, cut: true }
    if (result === 'none') return { url, cut: false }
    g.putImageData(data, 0, 0)
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    return png ? { url: URL.createObjectURL(png), cut: true } : { url, cut: false }
  } catch {
    return { url, cut: false }
  }
}

/** The cut-out version of an image (cached per URL; the URL carries the image version). */
export function cutout(url: string): Promise<Cutout> {
  let p = cache.get(url)
  if (!p) {
    p = makeCutout(url).then((c) => (finished.set(url, c), c))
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
