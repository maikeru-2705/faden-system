export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

/** Round down as in the specifications (⌊x⌋). */
export const floor = Math.floor
