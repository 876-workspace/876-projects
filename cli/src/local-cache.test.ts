import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  cachedRead,
  dropCached,
  pruneCached,
  writeCached,
} from './local-cache.js'

let home: string
let clock: number
const now = () => clock

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'cache-'))
  clock = 1_000_000
})
afterEach(() => rm(home, { recursive: true, force: true }))

const read = (value: () => Promise<string>) =>
  cachedRead({
    homeDir: home,
    name: 'entry',
    ttlMs: 60_000,
    read: value,
    now,
  })

describe('cachedRead', () => {
  it('makes one read for callers that miss at the same moment', async () => {
    const source = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
      return 'open'
    })
    const answers = await Promise.all(
      Array.from({ length: 50 }, () => read(source))
    )
    expect(new Set(answers)).toEqual(new Set(['open']))
    expect(source).toHaveBeenCalledTimes(1)
  })

  it('reads again after the stated time, and after the entry is dropped', async () => {
    const source = vi.fn(async () => 'open')
    await read(source)
    clock += 59_000
    await read(source)
    expect(source).toHaveBeenCalledTimes(1)
    clock += 2_000
    await read(source)
    expect(source).toHaveBeenCalledTimes(2)
    await dropCached(home, 'entry')
    await read(source)
    expect(source).toHaveBeenCalledTimes(3)
  })

  it('serves what another process recorded', async () => {
    await writeCached(home, 'entry', 'ended', clock)
    const source = vi.fn(async () => 'open')
    expect(await read(source)).toBe('ended')
    expect(source).not.toHaveBeenCalled()
  })

  it('takes over the lock of a killed process, so its old entry cannot hide a change', async () => {
    await writeCached(home, 'entry', 'open', clock)
    const dead = spawnSync(process.execPath, ['-e', '']).pid
    const digest = createHash('sha256')
      .update('entry')
      .digest('hex')
      .slice(0, 32)
    const lock = join(home, '.876', 'sessions', `cache.${digest}.lock`)
    await mkdir(lock, { recursive: true })
    await writeFile(join(lock, 'owner'), String(dead))
    await writeFile(
      join(home, '.876', 'cache', `${digest}.json.${dead}.x.tmp`),
      '{"at":'
    )
    clock += 61_000
    expect(await read(async () => 'ended')).toBe('ended')
  })

  it('keeps the old answer offline and does not try again at once', async () => {
    await read(async () => 'open')
    clock += 61_000
    const offline = vi.fn(async (): Promise<string> => {
      throw new Error('offline')
    })
    expect(await read(offline)).toBe('open')
    expect(await read(offline)).toBe('open')
    expect(offline).toHaveBeenCalledTimes(1)
  })

  it('prunes entries nothing has written for a day', async () => {
    await writeCached(home, 'entry', 'open', clock)
    await pruneCached(home, 86_400_000, Date.now())
    const source = vi.fn(async () => 'ended')
    expect(await read(source)).toBe('open')
    await pruneCached(home, 86_400_000, Date.now() + 86_400_001)
    expect(await read(source)).toBe('ended')
  })

  it('fails fast offline when nothing was ever read', async () => {
    const offline = vi.fn(async (): Promise<string> => {
      throw new Error('offline')
    })
    const answers = await Promise.allSettled(
      Array.from({ length: 20 }, () => read(offline))
    )
    expect(answers.every((answer) => answer.status === 'rejected')).toBe(true)
    expect(offline).toHaveBeenCalledTimes(1)
  })
})
