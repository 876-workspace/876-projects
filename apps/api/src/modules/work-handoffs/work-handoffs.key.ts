import { createHash, randomBytes } from 'node:crypto'

/** Marks a handoff key, so no other route can mistake it for its own credential. */
export const HANDOFF_KEY_PREFIX = 'pjho_'

const SECONDS_PER_DAY = 86_400

export function hashHandoffKey(key: string): string {
  return createHash('sha256').update(key, 'utf8').digest('hex')
}

/** A new key and the columns that identify it. Only `key` itself is secret. */
export function issueHandoffKey(timestamp: bigint, expiresInDays: number) {
  const key = HANDOFF_KEY_PREFIX + randomBytes(32).toString('base64url')
  return {
    key,
    columns: {
      keyHash: hashHandoffKey(key),
      keyLastFour: key.slice(-4),
      keyExpiresAt: timestamp + BigInt(expiresInDays * SECONDS_PER_DAY),
      keyRevokedAt: null,
    },
  }
}
