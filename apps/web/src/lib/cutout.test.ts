import { describe, expect, it } from 'vitest'
import { cutOutBackground } from './cutout.ts'

type Rgba = [number, number, number, number]
const WHITE: Rgba = [255, 255, 255, 255]
const INK: Rgba = [40, 30, 60, 255]

/** Image from rows of characters: '.' white, '#' dark ink, 'o' white inside the figure, 'l' light near-white edge. */
function image(rows: string[]) {
  const h = rows.length
  const w = rows[0]!.length
  const px = new Uint8ClampedArray(w * h * 4)
  const colors: Record<string, Rgba> = { '.': WHITE, '#': INK, o: WHITE, l: [228, 226, 230, 255], t: [255, 255, 255, 0] }
  rows.forEach((row, y) => [...row].forEach((ch, x) => px.set(colors[ch]!, (y * w + x) * 4)))
  return { px, w, h, alpha: (x: number, y: number) => px[(y * w + x) * 4 + 3]! }
}

describe('cutOutBackground', () => {
  const figure = ['..........', '..######..', '..#oo###..', '..######..', '...l##l...', '..........']

  it('makes the white around the figure transparent but keeps white inside it', () => {
    const img = image(figure)
    expect(cutOutBackground(img.px, img.w, img.h)).toBe('cut')
    expect(img.alpha(0, 0)).toBe(0)
    expect(img.alpha(9, 5)).toBe(0)
    expect(img.alpha(3, 2)).toBe(255) // enclosed white (eye) stays opaque
    expect(img.alpha(4, 1)).toBe(255) // ink stays
  })

  it('feathers near-white edge pixels instead of cutting them hard', () => {
    const img = image(figure)
    cutOutBackground(img.px, img.w, img.h)
    const edge = img.alpha(3, 4)
    expect(edge).toBeGreaterThan(0)
    expect(edge).toBeLessThan(255)
  })

  it('leaves an image with an already transparent border alone', () => {
    const img = image(['tttt', 't##t', 't#.t', 'tttt'])
    const before = img.px.slice()
    expect(cutOutBackground(img.px, img.w, img.h)).toBe('already')
    expect(img.px).toEqual(before)
  })

  it('leaves an image without a white background alone', () => {
    const img = image(['####', '#..#', '####'])
    const before = img.px.slice()
    expect(cutOutBackground(img.px, img.w, img.h)).toBe('none')
    expect(img.px).toEqual(before)
  })
})
