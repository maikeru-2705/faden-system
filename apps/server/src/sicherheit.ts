/**
 * Passwords, invitation tokens, session IDs – using only Node's built-in tools (E-61).
 */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }

/** Password hash in the format scrypt$salt$hash (base64url). */
export async function passwordHash(password: string): Promise<string> {
  const salt = randomBytes(16)
  const hash = await scrypt(password, salt, 32, SCRYPT)
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`
}

export async function verifyPassword(password: string, saved: string): Promise<boolean> {
  const [procedure, salt, hash] = saved.split('$')
  if (procedure !== 'scrypt' || !salt || !hash) return false
  const target = Buffer.from(hash, 'base64url')
  const isValue = await scrypt(password, Buffer.from(salt, 'base64url'), target.length, SCRYPT)
  return isValue.length === target.length && timingSafeEqual(isValue, target)
}

/** Random secret (invitation, session): 32 bytes, URL-safe. */
export const secretValue = (): string => randomBytes(32).toString('base64url')

/** Only the SHA-256 hash of a secret is stored. */
export const secretHash = (value: string): string => createHash('sha256').update(value).digest('base64url')

export const shortId = (): string => randomBytes(6).toString('base64url')
