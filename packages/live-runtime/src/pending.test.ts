import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  consumePendingAttach,
  readPendingAttach,
  sweepPendingAttach,
  writePendingAttach,
} from './pending'

describe('pending attach claims', () => {
  it('round-trips owner-only claims and consumes them once', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'live-pending-'))
    await writePendingAttach(dataDir, 4242, {
      executionId: 'agex_1',
      delegationToken: 'tok_1',
      writtenAt: 100,
    })
    const path = join(dataDir, 'pending-attach', '4242.json')
    expect((await stat(path)).mode & 0o777).toBe(0o600)
    expect(await readPendingAttach(dataDir, 4242)).toEqual({
      executionId: 'agex_1',
      delegationToken: 'tok_1',
      writtenAt: 100,
    })
    expect(await consumePendingAttach(dataDir, 4242)).toMatchObject({
      executionId: 'agex_1',
    })
    expect(await readPendingAttach(dataDir, 4242)).toBeNull()
    expect(await consumePendingAttach(dataDir, 4242)).toBeNull()
  })

  it('rejects bad pids and malformed files', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'live-pending-'))
    await writePendingAttach(dataDir, 0, {
      executionId: 'agex_1',
      delegationToken: 'tok_1',
      writtenAt: 100,
    })
    await writePendingAttach(dataDir, -3, {
      executionId: 'agex_1',
      delegationToken: 'tok_1',
      writtenAt: 100,
    })
    expect(await readPendingAttach(dataDir, 0)).toBeNull()
    const dir = join(dataDir, 'pending-attach')
    await writePendingAttach(dataDir, 4242, {
      executionId: 'agex_1',
      delegationToken: 'tok_1',
      writtenAt: 100,
    })
    await writeFile(join(dir, '4242.json'), 'not json')
    expect(await readPendingAttach(dataDir, 4242)).toBeNull()
    await writeFile(join(dir, '4242.json'), JSON.stringify({ nope: true }))
    expect(await readPendingAttach(dataDir, 4242)).toBeNull()
  })

  it('sweeps dead, stale, and stray files but keeps live claims', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'live-pending-'))
    const livePid = process.pid
    await writePendingAttach(dataDir, livePid, {
      executionId: 'agex_live',
      delegationToken: 'tok_live',
      writtenAt: 1000,
    })
    await writePendingAttach(dataDir, 424243, {
      executionId: 'agex_dead',
      delegationToken: 'tok_dead',
      writtenAt: 1000,
    })
    await writePendingAttach(dataDir, livePid + 1, {
      executionId: 'agex_stale',
      delegationToken: 'tok_stale',
      writtenAt: 1000,
    })
    await writeFile(join(dataDir, 'pending-attach', 'stray.txt'), 'x')
    const { swept } = await sweepPendingAttach(
      dataDir,
      1000 + 7200,
      (pid) => pid !== 424243 && pid !== livePid + 1
    )
    // Dead pid file, stale-despite-alive file, stray file (live claim kept
    // only if fresh — here now is past TTL so it sweeps too).
    expect(swept).toBe(4)
    expect(await readPendingAttach(dataDir, livePid)).toBeNull()

    await writePendingAttach(dataDir, livePid, {
      executionId: 'agex_live',
      delegationToken: 'tok_live',
      writtenAt: 5000,
    })
    const kept = await sweepPendingAttach(dataDir, 5001, () => true)
    expect(kept.swept).toBe(0)
    expect(await readPendingAttach(dataDir, livePid)).not.toBeNull()
    expect(
      await readFile(join(dataDir, 'pending-attach', `${livePid}.json`), 'utf8')
    ).toContain('agex_live')
  })
})
