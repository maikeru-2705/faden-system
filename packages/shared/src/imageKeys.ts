/**
 * Image keys name the stored image files (data/images/<key>.<ext>). Like content IDs they keep their German
 * prefixes, so existing files stay valid. Build and read keys only through these helpers.
 */

/** Longest content ID; image keys add a prefix to it, so content IDs are limited to the same length. */
export const ID_MAX_LENGTH = 60
const ID = `[a-z0-9_]{1,${ID_MAX_LENGTH}}`

/** The cover picture of a campaign (shown on its card in the overview). */
export const CAMPAIGN_COVER_KEY = 'kampagne_cover'

/** Keys that can be uploaded: portraits, close-ups for crit cut-ins (krit_), map and scene images. */
export const UPLOAD_KEY = new RegExp(`^(?:(?:krit_figur|krit_gegner|figur|gegner|karte|szene)_${ID}|${CAMPAIGN_COVER_KEY})$`)

export const characterImageKey = (id: string) => `figur_${id}`
export const enemyImageKey = (template: string) => `gegner_${template}`
export const mapImageKey = (id: string) => `karte_${id}`
export const sceneImageKey = (id: string) => `szene_${id}`
/** Close-up shown in the crit cut-in, for a portrait key. */
export const critImageKey = (portrait: string) => `krit_${portrait}`
/** Face crop used in combat dialogues, for a portrait key (only a crop, no file of its own). */
export const dialogueCropKey = (portrait: string) => `gespraech_${portrait}`

/** Portrait key of a unit, from where it came from. */
export const unitImageKey = (source: { kind: 'character'; id: string } | { kind: 'enemy'; template: string }) =>
  source.kind === 'character' ? characterImageKey(source.id) : enemyImageKey(source.template)

const UNIT_IMAGE = new RegExp(`^(?:krit_|gespraech_)?(figur|gegner)_(${ID})$`)

/** Whether a key belongs to a character or an enemy template (portrait, close-up or dialogue crop). */
export const isUnitImageKey = (key: string) => UNIT_IMAGE.test(key)

/** The character a portrait, close-up or dialogue crop belongs to; null for any other key. */
export function imageCharacter(key: string): string | null {
  const m = UNIT_IMAGE.exec(key)
  return m && m[1] === 'figur' ? m[2]! : null
}

/**
 * Smaller versions of an uploaded image, by name: the longest side in pixels. The browser keeps every image
 * it shows decoded at full size, so a 26 px map token drawn from a 1024×1536 upload costs as much memory as
 * the whole picture. Ask for `small` (tokens, list previews) or `medium` (sheets, avatars, covers) wherever
 * the image is shown smaller; keep the original only where it fills the screen or is edited (crops).
 */
export const IMAGE_SIZES = { small: 192, medium: 960 } as const
export type ImageSize = keyof typeof IMAGE_SIZES
export const isImageSize = (s: unknown): s is ImageSize => typeof s === 'string' && Object.hasOwn(IMAGE_SIZES, s)
