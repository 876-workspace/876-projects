import { createHash, randomBytes } from 'node:crypto'
import { crc32 } from 'node:zlib'

/**
 * The 876 secret-key format.
 *
 *   876_sk_live_<43-char base62 secret><6-char base62 CRC32>
 *
 * The prefix makes a leaked key recognisable to secret scanners and in logs,
 * the environment segment lets a service refuse a key minted for another
 * environment before any lookup, and the checksum rejects a mistyped or
 * truncated key without a database read. The secret carries 256 bits of
 * entropy, so an unsalted SHA-256 is a sufficient at-rest hash: there is no
 * dictionary to attack, and a pepper would only add a secret whose loss
 * invalidates every key.
 */

export const API_SECRET_KEY_PREFIX = '876_sk_'

export const API_KEY_ENVIRONMENTS = ['production', 'development'] as const
export type ApiKeyEnvironment = (typeof API_KEY_ENVIRONMENTS)[number]

const ENVIRONMENT_SEGMENT: Record<ApiKeyEnvironment, string> = {
  production: 'live',
  development: 'test',
}

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
const SECRET_BYTES = 32
const SECRET_LENGTH = 43
const CHECKSUM_LENGTH = 6
// BigInt() rather than a `62n` literal: packages that typecheck this file
// target below ES2020, where bigint literals are rejected.
const RADIX = BigInt(62)
const ZERO = BigInt(0)
const KEY_PATTERN = /^876_sk_(live|test)_([0-9A-Za-z]{43})([0-9A-Za-z]{6})$/

function toBase62(value: bigint, length: number): string {
  let out = ''
  let rest = value
  while (rest > ZERO) {
    out = BASE62[Number(rest % RADIX)] + out
    rest /= RADIX
  }

  return out.padStart(length, '0')
}

function checksum(body: string): string {
  return toBase62(BigInt(crc32(body)), CHECKSUM_LENGTH)
}

export function isApiKeyEnvironment(
  value: unknown
): value is ApiKeyEnvironment {
  return (
    typeof value === 'string' &&
    (API_KEY_ENVIRONMENTS as readonly string[]).includes(value)
  )
}

export type GeneratedSecretKey = {
  /** The plaintext key. Shown to the operator once, never stored. */
  secret: string
  /** SHA-256 hex of the key — the only stored form. */
  hash: string
  /** The non-secret leading characters, for display (`876_sk_live_AbCd`). */
  prefix: string
  /** The last four characters, for display. */
  last4: string
}

export function generateSecretKey(
  environment: ApiKeyEnvironment
): GeneratedSecretKey {
  const random = BigInt(`0x${randomBytes(SECRET_BYTES).toString('hex')}`)
  const body = `${API_SECRET_KEY_PREFIX}${ENVIRONMENT_SEGMENT[environment]}_${toBase62(random, SECRET_LENGTH)}`
  const secret = `${body}${checksum(body)}`

  return {
    secret,
    hash: hashSecretKey(secret),
    prefix: secret.slice(0, API_SECRET_KEY_PREFIX.length + 9),
    last4: secret.slice(-4),
  }
}

/** Whether `value` is shaped like a scoped secret key (prefix only). */
export function isSecretKey(value: string): boolean {
  return value.startsWith(API_SECRET_KEY_PREFIX)
}

/**
 * The environment a well-formed key was minted for, or `null` when the value
 * is not a valid secret key (wrong shape or failed checksum).
 */
export function parseSecretKey(
  value: string
): { environment: ApiKeyEnvironment } | null {
  const match = KEY_PATTERN.exec(value)
  if (!match) return null

  const [, segment, secretPart, check] = match
  const body = `${API_SECRET_KEY_PREFIX}${segment}_${secretPart}`
  if (checksum(body) !== check) return null

  return { environment: segment === 'live' ? 'production' : 'development' }
}

export function hashSecretKey(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

/**
 * The environment this process serves. Only a Vercel production deployment is
 * `production`; previews, local runs, and tests are `development`, so a key
 * minted for local work can never authorize a production request.
 */
export function currentApiKeyEnvironment(
  env: Record<string, string | undefined> = process.env
): ApiKeyEnvironment {
  return env.VERCEL_ENV === 'production' ? 'production' : 'development'
}
