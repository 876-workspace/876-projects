import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runCli, type CliOutput } from '../cli.js'
import type { HostEnvironment } from '../env.js'

const apiMock = vi.hoisted(() => ({
  resolveDelegationApi: vi.fn(),
}))

const recipeMock = vi.hoisted(() => ({
  buildLaunchRecipe: vi.fn(),
}))

const rexLauncherMock = vi.hoisted(() => ({
  launchRexRecipe: vi.fn(),
}))

vi.mock('./delegations.js', async (orig) => ({
  ...(await orig<typeof import('./delegations.js')>()),
  resolveDelegationApi: apiMock.resolveDelegationApi,
}))

vi.mock('./launch-recipe.js', async (orig) => ({
  ...(await orig<typeof import('./launch-recipe.js')>()),
  buildLaunchRecipe: recipeMock.buildLaunchRecipe,
}))

vi.mock('./rex-recipe-launcher.js', async (orig) => {
  const actual = await orig<typeof import('./rex-recipe-launcher.js')>()
  return {
    ...actual,
    launchRexRecipe: rexLauncherMock.launchRexRecipe,
  }
})

import { RexUnavailableError } from './rex-recipe-launcher.js'

function collector(): CliOutput & { lines: string[]; errors: string[] } {
  const lines: string[] = []
  const errors: string[] = []
  return {
    lines,
    errors,
    log: (message: string) => lines.push(message),
    error: (message: string) => errors.push(message),
  }
}

const recipeFixture = (home: string) => ({
  executionId: 'agex_child_rex',
  label: 'agex_child_rex',
  machine: 'fixture',
  runtime: 'rex' as const,
  cwd: home,
  command: ['codex', 'exec'],
  envFile: join(home, 'secret.json'),
  after: ['agex_dependency'],
  route: {
    harness: 'codex',
    model: 'gpt-5',
    effort: null,
    account: 'codex',
  },
  checks: [],
  advice: {
    usage: [],
    machine: {
      availableMemoryMb: 4000,
      readAt: '2026-12-20T00:00:00Z',
      runningWorkers: 0,
    },
    suggestion: null,
  },
})

describe('eight76 delegate launch recipe', () => {
  let home: string
  let env: HostEnvironment
  let create: ReturnType<typeof vi.fn>

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'agex_parent_root')
    vi.stubEnv('PROJECTS_PARENT_EXECUTION_ID', undefined)
    vi.stubEnv('PROJECTS_DELEGATION_TOKEN', undefined)
    home = await mkdtemp(join(tmpdir(), '876-delegate-recipe-'))
    env = {
      homeDir: home,
      pathDirs: ['/usr/bin'],
      platform: 'linux',
      pathSeparator: ':',
    }
    create = vi.fn().mockResolvedValue({
      data: {
        taskId: 'agex_child_rex',
        executionId: 'agex_child_rex',
        briefId: 'brief_rex',
        runId: 'run_rex',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })
    apiMock.resolveDelegationApi.mockResolvedValue({
      organizationId: 'org_test',
      projects: {
        agentSessions: { retrieve: vi.fn() },
        delivery: {
          delegations: { create },
          briefs: { retrieve: vi.fn() },
        },
      },
    })
    recipeMock.buildLaunchRecipe.mockResolvedValue(recipeFixture(home))
    rexLauncherMock.launchRexRecipe.mockResolvedValue({
      blockRef: 'block:rex_cli',
      pid: 123,
      machineId: 'machine_cli',
    })
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  })

  it('passes the recipe fields to the shared Rex launcher', async () => {
    const out = collector()
    const code = await runCli(
      [
        'delegate',
        '--task',
        'Start in Rex',
        '--runtime',
        'rex',
        '--after',
        'agex_dependency',
        '--cwd',
        home,
      ],
      env,
      out
    )

    expect(code).toBe(0)
    expect(recipeMock.buildLaunchRecipe).toHaveBeenCalledWith(
      expect.objectContaining({ runtime: 'rex' })
    )
    expect(rexLauncherMock.launchRexRecipe).toHaveBeenCalledWith(
      expect.objectContaining({
        projects: expect.objectContaining({
          delivery: expect.objectContaining({
            delegations: expect.objectContaining({ create }),
          }),
        }),
        organizationId: 'org_test',
        homeDir: home,
        executionId: 'agex_child_rex',
        label: 'agex_child_rex',
        cwd: home,
        command: ['codex', 'exec'],
        envFile: recipeFixture(home).envFile,
        after: ['agex_dependency'],
      })
    )
    expect(JSON.parse(out.lines.join(''))).toMatchObject(recipeFixture(home))
  })

  it('reports the --runtime none fallback when Rex is unavailable', async () => {
    rexLauncherMock.launchRexRecipe.mockRejectedValueOnce(
      new RexUnavailableError('Rex is unavailable: Rex server is not running.')
    )
    const out = collector()
    const code = await runCli(
      [
        'delegate',
        '--task',
        'Start in Rex',
        '--runtime',
        'rex',
        '--cwd',
        home,
      ],
      env,
      out
    )

    expect(code).toBe(1)
    expect(out.lines.join('\n')).toContain('--runtime none')
  })
})
