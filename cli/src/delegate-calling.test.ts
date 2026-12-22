import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeState } from '@876/projects/agent-session-state'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HostEnvironment } from './env.js'

const mocks = vi.hoisted(() => ({
  resolveDelegationApi: vi.fn(),
  resolveCallingExecutionId: vi.fn(),
  resolveLaunchCapabilities: vi.fn(),
  buildLaunchRecipe: vi.fn(),
}))
vi.mock('./daemon/delegations.js', async (orig) => ({
  ...(await orig<typeof import('./daemon/delegations.js')>()),
  resolveDelegationApi: mocks.resolveDelegationApi,
}))
vi.mock('./daemon/commands.js', async (orig) => ({
  ...(await orig<typeof import('./daemon/commands.js')>()),
  resolveCallingExecutionId: mocks.resolveCallingExecutionId,
}))
vi.mock('./daemon/launch/access.js', async (orig) => ({
  ...(await orig<typeof import('./daemon/launch/access.js')>()),
  resolveLaunchCapabilities: mocks.resolveLaunchCapabilities,
}))
vi.mock('./daemon/launch-recipe.js', async (orig) => ({
  ...(await orig<typeof import('./daemon/launch-recipe.js')>()),
  buildLaunchRecipe: mocks.buildLaunchRecipe,
}))

import { openNativeSessionOf, runCli } from './cli.js'

let home: string
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'delegate-calling-'))
  vi.clearAllMocks()
})
afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(home, { recursive: true, force: true })
})

const sessionsApi = (state: string) => ({
  organizationId: 'org_1',
  projects: {
    agentSessions: {
      retrieve: vi.fn(async (_org: string, id: string) => ({
        data: { id, state },
        error: null,
      })),
    },
  },
})

describe('openNativeSessionOf', () => {
  it("reuses the conversation's open session from its hook binding", async () => {
    await writeState(home, 'conversation', {
      harness: 'claude-code',
      organizationId: 'org_1',
      sessionId: 'agex_orchestrator',
    })
    expect(
      await openNativeSessionOf(home, sessionsApi('active'), {
        CLAUDE_CODE_SESSION_ID: 'conversation',
      })
    ).toBe('agex_orchestrator')
  })

  it('ignores an ended session, another organization and a missing binding', async () => {
    await writeState(home, 'conversation', {
      harness: 'claude-code',
      organizationId: 'org_1',
      sessionId: 'agex_orchestrator',
    })
    const env = { CLAUDE_CODE_SESSION_ID: 'conversation' }
    expect(
      await openNativeSessionOf(home, sessionsApi('ended'), env)
    ).toBeNull()
    expect(
      await openNativeSessionOf(
        home,
        { ...sessionsApi('active'), organizationId: 'org_2' },
        env
      )
    ).toBeNull()
    expect(
      await openNativeSessionOf(home, sessionsApi('active'), {})
    ).toBeNull()
  })
})

describe('delegate launch refused after the worker was recorded', () => {
  it('records a startup failure so no idle session stays behind', async () => {
    const runtimeUpdate = vi.fn().mockResolvedValue({ data: {}, error: null })
    const create = vi.fn().mockResolvedValue({
      data: { executionId: 'agex_worker', taskId: 'task_1' },
      error: null,
    })
    mocks.resolveDelegationApi.mockResolvedValue({
      organizationId: 'org_1',
      projects: {
        agentSessions: { retrieve: vi.fn() },
        delivery: {
          delegations: { create },
          delegation: { runtimeUpdate },
        },
      },
    })
    mocks.resolveCallingExecutionId.mockResolvedValue('agex_orchestrator')
    mocks.resolveLaunchCapabilities.mockResolvedValue({})
    mocks.buildLaunchRecipe.mockResolvedValue({
      runtime: 't3',
      executionId: 'agex_worker',
      envFile: join(home, 'worker.env'),
    })
    const lines: string[] = []
    const env: HostEnvironment = {
      homeDir: home,
      pathDirs: [],
      platform: 'linux',
      pathSeparator: ':',
    }
    const code = await runCli(
      ['delegate', '--runtime', 't3', '--task', 'Fix the parser'],
      env,
      { log: (line) => lines.push(line), error: () => undefined }
    )
    expect(code).toBe(1)
    expect(create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ parentExecutionId: 'agex_orchestrator' })
    )
    // `startup_failed` finishes the Execution on the server.
    expect(runtimeUpdate).toHaveBeenCalledWith(
      'org_1',
      'agex_worker',
      expect.objectContaining({
        runtimeStatus: 'startup_failed',
        endReason: 'startup-failed',
      })
    )
  })
})
