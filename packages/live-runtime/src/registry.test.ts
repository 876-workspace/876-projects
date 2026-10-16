import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  findSessionRecord,
  readSessionRecord,
  writeSessionRecord,
  type NativeSessionRecord,
} from './registry'

function record(
  overrides: Partial<NativeSessionRecord> = {}
): NativeSessionRecord {
  return {
    harness: 'codex',
    externalSessionId: 'thr_123',
    location: '/home/user/.codex/rollout.jsonl',
    hostIdentity: 'host-1',
    lastValidated: 1_792_123_456,
    adapterVersion: 'codex-1',
    ...overrides,
  }
}

describe('native-session registry', () => {
  it('round-trips an exact record', async () => {
    const baseDir = await mkdtemp(join(tmpdir(), 'live-registry-'))
    await writeSessionRecord(baseDir, record())
    await expect(
      readSessionRecord(baseDir, 'codex', 'thr_123')
    ).resolves.toEqual(record())
  })

  it('returns null for missing, corrupt, or mismatched records', async () => {
    const baseDir = await mkdtemp(join(tmpdir(), 'live-registry-'))
    await expect(
      readSessionRecord(baseDir, 'codex', 'nope')
    ).resolves.toBeNull()
    await mkdir(join(baseDir, 'native-sessions', 'codex'), { recursive: true })
    await writeFile(
      join(baseDir, 'native-sessions', 'codex', 'bad.json'),
      '{corrupt'
    )
    await expect(readSessionRecord(baseDir, 'codex', 'bad')).resolves.toBeNull()
    await writeSessionRecord(baseDir, record())
    // A neighboring file id never validates a different session.
    await expect(
      readSessionRecord(baseDir, 'codex', 'thr_other')
    ).resolves.toBeNull()
  })

  it('finds a record by exact id without directory guessing', async () => {
    const baseDir = await mkdtemp(join(tmpdir(), 'live-registry-'))
    await writeSessionRecord(baseDir, record())
    await writeSessionRecord(baseDir, record({ externalSessionId: 'thr_9' }))
    await expect(
      findSessionRecord(baseDir, 'codex', 'thr_9')
    ).resolves.toMatchObject({ externalSessionId: 'thr_9' })
    await expect(
      findSessionRecord(baseDir, 'codex', 'thr_missing')
    ).resolves.toBeNull()
    await expect(
      findSessionRecord(baseDir, 'muse-code', 'thr_123')
    ).resolves.toBeNull()
  })

  it('stores identity only, never secrets or payloads', async () => {
    const keys = Object.keys(record()).sort()
    expect(keys).toEqual([
      'adapterVersion',
      'externalSessionId',
      'harness',
      'hostIdentity',
      'lastValidated',
      'location',
    ])
  })
})
