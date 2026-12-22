import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { readState, writeState } from '@876/projects/agent-session-state'
import type { HookSessionApi } from './hook-client.js'
import { runHook } from './hook-run.js'

vi.mock('@876/projects/agent-lineage', async (original) => ({
  ...(await original<object>()),
  findHarnessPid: async () => process.pid,
}))

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  )
})

/** A session bound to `agex_older` while `agex_newest` is also open. */
async function setup(olderRef: string | null = 'claude-code:native') {
  const homeDir = await mkdtemp(join(tmpdir(), 'hook-binding-'))
  dirs.push(homeDir)
  const api: HookSessionApi = {
    start: vi.fn(async () => ({ id: 'agex_newest' })),
    update: vi.fn(async () => {}),
    end: vi.fn(async () => {}),
    isOpen: async () => true,
    inspectIdentity: async () => ({
      nativeRef: olderRef,
      model: null,
      effort: null,
    }),
    unseenNotices: async () => [],
    markNoticesSeen: async () => [],
    listWorkers: async () => [],
    connected: vi.fn(async () => {}),
    recover: vi.fn(async () => {}),
  }
  await writeState(homeDir, 'native', {
    harness: 'claude-code',
    sessionId: 'agex_older',
  })
  const deps = {
    homeDir,
    api,
    env: { PWD: homeDir, PROJECTS_PROJECT_KEY: 'PRJ' },
  }
  const sessionStart = (source: string) =>
    runHook(
      'claude-code',
      'SessionStart',
      JSON.stringify({ session_id: 'native', source }),
      deps
    )
  const bound = async () => (await readState(homeDir, 'native'))?.sessionId
  return { homeDir, api, deps, sessionStart, bound }
}

it.each(['resume', 'restart', 'compact'])(
  'binds to the newest open session of the conversation after %s',
  async (source) => {
    const { api, sessionStart, bound } = await setup()
    await sessionStart(source)
    expect(api.start).toHaveBeenCalledWith(
      expect.objectContaining({
        nativeRef: 'claude-code:native',
        unplanned: true,
      })
    )
    expect(await bound()).toBe('agex_newest')
  }
)

it('keeps a stored session that names no conversation', async () => {
  const { api, sessionStart, bound } = await setup(null)
  await sessionStart('resume')
  expect(api.start).not.toHaveBeenCalled()
  expect(await bound()).toBe('agex_older')
})

it('starts a todo list session as unplanned, so it takes no Issue', async () => {
  const { homeDir, api, deps } = await setup()
  await writeState(homeDir, 'native', { harness: 'claude-code' })
  await runHook(
    'claude-code',
    'PostToolUse',
    JSON.stringify({
      session_id: 'native',
      tool_name: 'TodoWrite',
      tool_input: {
        todos: [{ content: 'Fix the board', status: 'in_progress' }],
      },
    }),
    deps
  )
  expect(api.start).toHaveBeenCalledWith(
    expect.objectContaining({ title: 'Fix the board', unplanned: true })
  )
})
