import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { UsageUnreadableReason } from '@876/projects/usage-ledger'

export type ReaderState = {
  authentication: 'authenticated' | 'auth-required' | 'unknown'
  health: 'healthy' | 'failing' | 'unsupported'
  failures: number
  retryAt: number
  attemptedAt: number
  lastError: {
    reason: UsageUnreadableReason
    at: number
    cause?: string
    message?: string
  } | null
  /** A successful read without limits says what the provider reported. */
  message?: string
  /** When a read last succeeded; kept through later failures. */
  lastSuccessAt: number | null
  /** Watched while signed out; a change makes the account due at once. */
  signIn: { files: string[]; stamp: string } | null
  /** Digest of the sign-in last read, so another one replaces its readings. */
  identity?: string | null
}
export type UsageReaderState = Map<string, ReaderState>

const fileIn = (dir: string) => join(dir, 'usage-reader-state.json')

/**
 * Adds what other processes on this machine learned, so a one-shot view shows
 * the same errors and retry times as the collector. The newer attempt wins.
 */
export async function loadReaderState(
  dir: string,
  states: UsageReaderState
): Promise<void> {
  const stored = await readFile(fileIn(dir), 'utf8')
    .then((text) => JSON.parse(text) as Record<string, ReaderState>)
    .catch(() => ({}))
  for (const [key, state] of Object.entries(stored)) {
    const known = states.get(key)
    if (known && known.attemptedAt >= state.attemptedAt) continue
    // JSON has no Infinity: a null retry time is a reader that is never retried.
    states.set(key, { ...state, retryAt: state.retryAt ?? Infinity })
  }
}

/** Writes the state; the caller holds the reader lock. */
export async function saveReaderState(
  dir: string,
  states: UsageReaderState
): Promise<void> {
  const tmp = `${fileIn(dir)}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify(Object.fromEntries(states)), {
    mode: 0o600,
  })
  await rename(tmp, fileIn(dir))
}
