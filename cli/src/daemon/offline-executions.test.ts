import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { DelegationApi } from './delegations.js'
import {
  OFFLINE_LOST_AFTER_MS,
  OFFLINE_WARN_INTERVAL_MS,
  readOfflineExecution,
  saveOfflineExecution,
  syncOfflineExecutions,
  type OfflineExecution,
} from './offline-executions.js'

const ID = 'offline-00000000-0000-4000-8000-000000000001'
const START = Date.parse('2026-12-01T00:00:00Z')
let home: string
let env: NodeJS.ProcessEnv

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'offline-executions-'))
  env = { PROJECTS_DAEMON_DIR: join(home, 'daemon') }
  const record: OfflineExecution = {
    id: ID,
    organizationId: 'org_1',
    request: {} as OfflineExecution['request'],
    // A parent that was launched offline too and never synced.
    parent: { offlineId: 'offline-00000000-0000-4000-8000-000000000002' },
    harness: 'codex',
    model: 'gpt-5.4',
    effort: null,
    cwd: home,
    startedAt: START,
    pid: 1,
    pidStartTime: null,
  }
  await saveOfflineExecution(home, record, env)
})
afterEach(() => rm(home, { recursive: true, force: true }))

const api = {
  organizationId: 'org_1',
  projects: { delivery: {} },
} as unknown as DelegationApi

describe('offline launches that cannot be synced', () => {
  it('warns when found and once a day after that, then closes as lost after 7 days', async () => {
    const lines: string[] = []
    const tick = (at: number) =>
      syncOfflineExecutions(home, (line) => lines.push(line), {
        env,
        api,
        background: true,
        now: () => at,
      })

    await tick(START + 60_000)
    await tick(START + 120_000)
    await tick(START + 60_000 + OFFLINE_WARN_INTERVAL_MS - 1)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(new RegExp(`^Warning: offline execution ${ID} is still pending\\.`))

    await tick(START + 60_000 + OFFLINE_WARN_INTERVAL_MS)
    expect(lines).toHaveLength(2)

    await tick(START + OFFLINE_LOST_AFTER_MS)
    await tick(START + OFFLINE_LOST_AFTER_MS + OFFLINE_WARN_INTERVAL_MS)
    expect(lines).toHaveLength(3)
    expect(lines[2]).toBe(
      `Warning: offline execution ${ID} was not synced for 7 days and is closed as lost. Its files are kept. To recover it, run eight76 offline sync ${ID} --parent <executionId>.`
    )
    expect((await readOfflineExecution(home, ID, env))?.lostAt).toBe(
      START + OFFLINE_LOST_AFTER_MS
    )
    expect(await readdir(join(home, 'daemon', 'offline-executions'))).toEqual([
      `${ID}.json`,
    ])
  })

  it('always says what failed when someone runs the sync', async () => {
    const lines: string[] = []
    for (const at of [START, START + 60_000])
      await syncOfflineExecutions(home, (line) => lines.push(line), {
        env,
        api,
        now: () => at + OFFLINE_LOST_AFTER_MS,
      })
    expect(lines).toHaveLength(2)
    expect(lines[1]).toContain('is still pending')
  })
})
