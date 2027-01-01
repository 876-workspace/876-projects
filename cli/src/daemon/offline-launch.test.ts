import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
  utimes,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { runCli } from '../cli.js'
import type { HostEnvironment } from '../env.js'
import { writeCredentials } from '../integration/credentials.js'
import { runDaemon } from './index.js'
import {
  newOfflineExecutionId,
  readOfflineExecution,
  saveOfflineExecution,
} from './offline-executions.js'
import { readAccountsConfig, writeAccountsConfig } from './accounts.js'
import { launchOffline } from './offline-launch.js'
import {
  delegationRulesCachePath,
  rememberDelegationRules,
} from './delegations.js'
import { isProcessAlive } from './watcher.js'

const origin = 'https://projects.test'
const token = () =>
  Response.json({
    object: 'service-token',
    accessToken: 'signed',
    tokenType: 'Bearer',
    expiresIn: 300,
    expiresAt: Math.floor(Date.now() / 1000) + 300,
    audience: 'projects',
    scopes: [],
    organizationId: 'org_1',
  })

describe('offline eight76 launches', () => {
  let home: string
  let env: HostEnvironment
  let state: string
  let lines: string[]
  let errors: string[]
  let calls: Array<{ path: string; body: Record<string, unknown> }>
  let apiState:
    'quota' | 'offline' | 'bad-parent' | 'healthy' | 'terminal' | 'after-brief'

  const cli = (...args: string[]) =>
    runCli(args, env, {
      log: (line) => lines.push(line),
      error: (line) => errors.push(line),
    })

  const launchTarget = () => [
    '--harness',
    'codex',
    '--model',
    'gpt-5',
    '--effort',
    'high',
    '--access',
    'standard',
    '--cwd',
    home,
  ]

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'eight76-offline-'))
    env = {
      homeDir: home,
      pathDirs: [home],
      platform: process.platform,
      pathSeparator: ':',
    }
    state = join(home, 'state')
    lines = []
    errors = []
    calls = []
    apiState = 'quota'
    vi.stubEnv('PROJECTS_DAEMON_DIR', state)
    for (const name of [
      'PROJECTS_EXECUTION_ID',
      'PROJECTS_PARENT_EXECUTION_ID',
      'PROJECTS_PARENT_SESSION',
      'PROJECTS_OFFLINE_EXECUTION_ID',
      'PROJECTS_RUN_ID',
      'PROJECTS_DELEGATION_TOKEN',
      'PROJECTS_API_URL',
      'PROJECTS_ORGANIZATION_ID',
      'PROJECTS_BRIEF_ID',
      'PROJECTS_ISSUE_ID',
    ])
      vi.stubEnv(name, undefined)
    await writeCredentials(home, {
      apiKey: '876_sk_test',
      apiUrl: origin,
      projectsApiUrl: origin,
      organizationId: 'org_1',
      userId: '',
    })
    await rememberDelegationRules({
      homeDir: home,
      organizationId: 'org_1',
      projectId: 'prj_1',
      now: Date.now(),
      rules: {
        allowed: [],
        denied: [],
        sizeLimits: [],
        maxDepth: 5,
        autoFallback: 'once',
      },
    })
    // The prompt reaches the tool on stdin, so the fake tool logs both.
    await writeFile(
      join(home, 'codex'),
      '#!/bin/sh\nprintf "%s\\n" "$@"\nprintf "STDIN\\n"\ncat\n',
      { mode: 0o700 }
    )
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const path = new URL(String(input)).pathname
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<
          string,
          unknown
        >
        calls.push({ path, body })
        if (apiState === 'quota') return new Response('quota', { status: 402 })
        if (path === '/service-tokens') return token()
        if (apiState === 'offline') throw new TypeError('connection refused')
        if (apiState === 'after-brief') {
          if (path.includes('/briefs/'))
            return Response.json({
              data: {
                object: 'projects.brief',
                id: 'impbrf_sized',
                tenantId: 'org_1',
                runId: 'run_1',
                stepId: null,
                key: 'PRJ-1',
                title: 'Sized',
                bodyMarkdown: '',
                objective: null,
                status: 'ready',
                scopePaths: [],
                forbiddenPaths: [],
                recommendedCapability: null,
                position: 0,
                size: 'large',
                createdAt: 1,
                updatedAt: 1,
              },
              error: null,
            })
          if (path.includes('/runs/'))
            return new Response('quota', { status: 402 })
        }
        // The CLI verifies a `--parent` before it creates the delegation, so
        // the parent must exist for the delegation call to be the one rejected.
        if (apiState === 'bad-parent' && path.includes('/agent-sessions/'))
          return Response.json({
            data: {
              id: 'agex_missing',
              state: 'running',
              stage: 'implementing',
              executionStatus: 'running',
            },
            error: null,
          })
        if (path.endsWith('/delegations')) {
          if (apiState === 'bad-parent')
            return Response.json(
              {
                data: null,
                error: {
                  code: 'projects/execution-parent-not-found',
                  message: 'Parent execution was not found.',
                },
              },
              { status: 404 }
            )
          return Response.json({
            data: {
              taskId: 'task_1',
              executionId: 'agex_recovered',
              briefId: null,
              runId: 'run_original',
              status: 'queued',
              workState: 'none',
              hasPendingQuestion: false,
            },
            error: null,
          })
        }
        if (path.endsWith('/runtime-update')) {
          if (apiState === 'terminal')
            return Response.json(
              {
                data: null,
                error: {
                  code: 'projects/runtime-status-terminal',
                  message: 'Execution already ended as lost.',
                },
              },
              { status: 409 }
            )
          return Response.json({ data: { updated: true }, error: null })
        }
        if (path.endsWith('/ai-catalog/harness-models'))
          return Response.json({
            data: {
              object: 'list',
              data: [
                {
                  object: 'projects.ai-harness-model',
                  id: 'hm_codex_gpt-5',
                  harnessKey: 'codex',
                  modelKey: 'gpt-5',
                  routeKey: null,
                  rawModelIdentifier: 'gpt-5',
                  displayName: 'GPT-5',
                  status: 'active',
                  optionDescriptors: [
                    {
                      type: 'select',
                      semanticKey: 'reasoning.effort',
                      rawKey: 'effort',
                      options: ['low', 'high'],
                    },
                  ],
                  impliedOptions: {},
                  sourceKey: null,
                  firstSeenAt: null,
                  lastSeenAt: 1,
                  lastVerifiedAt: null,
                  createdAt: 0,
                  updatedAt: 0,
                },
              ],
              has_more: false,
              total_count: 1,
              url: path,
            },
            error: null,
          })
        if (path.endsWith('/projects'))
          return Response.json({
            data: { object: 'list', data: [], has_more: false, url: path },
            error: null,
          })
        throw new Error(`Unexpected request ${path}`)
      })
    )
  })

  afterEach(async () => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  })

  it.each([
    ['0', 'exited', 0, null],
    [null, 'lost', undefined, undefined],
    ['137', 'exited', null, 'SIGKILL'],
    ['invalid', 'lost', undefined, undefined],
  ])(
    'syncs a dead offline worker with exit file %s',
    async (content, runtimeStatus, exitCode, signal) => {
      const id = newOfflineExecutionId()
      await saveOfflineExecution(home, {
        id,
        organizationId: 'org_1',
        request: { task: 'Work' },
        parent: { executionId: 'agex_original' },
        harness: 'codex',
        model: 'gpt-5',
        effort: null,
        cwd: home,
        startedAt: Date.now(),
        pid: 99999999,
        pidStartTime: null,
      })
      if (content !== null) {
        await mkdir(join(state, 'runs'), { recursive: true })
        const path = join(state, 'runs', `${id}.exit`)
        await writeFile(path, content)
        await utimes(path, 1_765_000_010, 1_765_000_010)
      }
      apiState = 'healthy'
      expect(await cli('offline', 'sync')).toBe(0)
      const update = calls.find(({ path }) => path.endsWith('/runtime-update'))
      expect(update?.body).toMatchObject({ runtimeStatus })
      expect(update?.body.exitCode).toBe(exitCode)
      expect(update?.body.signal).toBe(signal)
      expect(update?.body.exitedAt).toBe(
        runtimeStatus === 'exited' ? 1_765_000_010 : undefined
      )
    }
  )

  it('surfaces a terminal rejection and leaves the offline exit pending', async () => {
    const id = newOfflineExecutionId()
    const exit = { code: 3, signal: null, exitedAt: 1_765_000_010 }
    await saveOfflineExecution(home, {
      id,
      organizationId: 'org_1',
      request: { task: 'Work' },
      parent: { executionId: 'agex_original' },
      harness: 'codex',
      model: 'gpt-5',
      effort: null,
      cwd: home,
      startedAt: 1_765_000_000_000,
      pid: 99999999,
      pidStartTime: null,
      exit,
    })
    apiState = 'terminal'
    expect(await cli('offline', 'sync')).toBe(1)
    expect(errors.join('\n')).toContain('Execution already ended as lost.')
    expect(await readOfflineExecution(home, id)).toMatchObject({ exit })
    expect(await readdir(join(state, 'offline-executions'))).not.toContain(
      `${id}.synced`
    )
    apiState = 'healthy'
    expect(await cli('offline', 'sync')).toBe(0)
    expect(await readOfflineExecution(home, id)).toBeNull()
    expect(
      await readFile(join(state, 'offline-executions', `${id}.synced`), 'utf8')
    ).toBe('agex_recovered')
  })

  it('replays the effective local launch choice and stable account label', async () => {
    const id = newOfflineExecutionId()
    await saveOfflineExecution(home, {
      id,
      organizationId: 'org_1',
      request: { task: 'Work', target: { model: 'requested-only' } },
      parent: { executionId: 'agex_original' },
      harness: 'codex',
      model: 'gpt-5',
      effort: 'high',
      account: 'codex-2',
      cwd: home,
      startedAt: Date.now(),
      pid: 99999999,
      pidStartTime: null,
      exit: { code: 0, signal: null },
    })
    apiState = 'healthy'
    expect(await cli('offline', 'sync')).toBe(0)
    expect(
      calls.find(({ path }) => path.endsWith('/runtime-update'))?.body
    ).toMatchObject({
      runtimeStatus: 'exited',
      launchSelection: {
        source: 'offline-replay',
        harness: 'codex',
        model: 'gpt-5',
        effort: 'high',
        account: 'codex-2',
      },
    })
  })

  it('imports profiles into installs on daemon startup', async () => {
    await mkdir(join(home, '.876'), { recursive: true })
    await writeFile(
      join(home, '.876', 'profiles.json'),
      JSON.stringify({
        profiles: { local: { harness: 'codex', model: 'gpt-test' } },
      })
    )
    const daemon = await runDaemon({
      homeDir: home,
      env: { PROJECTS_DAEMON_DIR: state },
      version: 'test',
      api: () => null,
    })
    try {
      expect((await readAccountsConfig(home)).instances.local).toMatchObject({
        harness: 'codex',
        accountKey: 'local',
      })
    } finally {
      await daemon?.stop()
    }
  })

  it('refuses an unknown model when no tool is named and none lists it', async () => {
    await writeAccountsConfig(home, {
      accounts: {},
      instances: {
        local: { id: 'local', harness: 'codex', accountKey: 'local' },
      },
    })
    const id = newOfflineExecutionId()
    expect(
      await launchOffline(
        env,
        { log: (line) => lines.push(line), error: (line) => errors.push(line) },
        {
          id,
          organizationId: 'org_1',
          outage: 'offline',
          access: 'standard',
          parentExecutionId: null,
          cwd: home,
          request: { task: 'Work', target: { model: 'unknown-new-model' } },
          json: true,
          attach: async () => ({ pid: 12345, startTime: null }),
        }
      )
    ).toBe(1)
    const payload = JSON.parse(lines.at(-1) ?? '') as { error?: string }
    expect(payload.error).toContain('unknown-new-model')
    expect(payload.error).toContain('--harness')
    expect(await readOfflineExecution(home, id)).toBeNull()
  })

  it('does not start a delegate when Projects is unreachable, so named predecessors are never checked locally', async () => {
    apiState = 'offline'
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'agex_caller')
    const code = await cli(
      'delegate',
      '--task',
      'Work after two predecessors',
      '--harness',
      'codex',
      '--model',
      'gpt-5',
      '--access',
      'trusted',
      '--cwd',
      home,
      '--after',
      'agex_first',
      '--after',
      'agex_second',
      '--json'
    )

    expect(code).toBe(1)
    expect(JSON.parse(lines[0]!)).toEqual({
      ok: false,
      kind: 'recipe-failed',
      error: 'No internet connection. Check your connection and try again.',
    })
    expect(await readdir(state).catch(() => [])).not.toContain('runs')
  })

  it('launches a run on 402 and syncs once the parent is supplied', async () => {
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'agex_caller')
    expect(
      await cli(
        'run',
        ...launchTarget(),
        '--name',
        'quota-402',
        '--json',
        '--',
        'Fix a defect'
      )
    ).toBe(0)
    const { localExecutionId: id, logFile, pid } = JSON.parse(lines[0]!)
    // The model is checked before the outage notice, and the unreachable
    // catalog cannot confirm it, so that warning is printed first.
    expect(errors[0]).toContain('is not in the AI catalog')
    expect(errors[1]).toContain('402 payment/quota')
    await vi.waitFor(async () =>
      expect(await isProcessAlive(pid, null)).toBe(false)
    )
    const record = await readOfflineExecution(home, id)
    expect(record).toMatchObject({
      harness: 'codex',
      model: 'gpt-5',
      effort: 'high',
      cwd: home,
      pid: expect.any(Number),
      startedAt: expect.any(Number),
      request: { task: 'Fix a defect' },
      parent: { executionId: 'agex_caller' },
    })
    expect(await readFile(logFile, 'utf8')).toContain('Fix a defect')
    apiState = 'healthy'
    expect(await cli('offline', 'sync', id, '--parent', 'agex_original')).toBe(
      0
    )
    expect(
      calls.find(({ path }) => path.endsWith('/delegations'))?.body
    ).toMatchObject({
      parentExecutionId: 'agex_original',
      clientRequestId: id,
      task: 'Fix a defect',
    })
    expect(calls.at(-1)).toMatchObject({
      path: expect.stringContaining('agex_recovered/runtime-update'),
      body: { pid: record?.pid, runtimeStatus: 'exited', exitCode: 0 },
    })
    expect(await readOfflineExecution(home, id)).toBeNull()
    await cli('mcp', 'status')
    expect(
      calls.filter(({ path }) => path.endsWith('/delegations'))
    ).toHaveLength(1)
  })

  it.skipIf(process.platform !== 'linux')(
    'records the signal when waiting for a killed worker',
    async () => {
      await writeAccountsConfig(home, {
        accounts: {},
        instances: {
          local: { id: 'local', harness: 'codex', accountKey: 'local' },
        },
      })
      await writeFile(join(home, 'codex'), '#!/bin/sh\nkill -KILL $$\n', {
        mode: 0o700,
      })
      const localExecutionId = newOfflineExecutionId()
      expect(
        await launchOffline(
          env,
          {
            log: (line) => lines.push(line),
            error: (line) => errors.push(line),
          },
          {
            id: localExecutionId,
            organizationId: 'org_1',
            outage: 'offline',
            access: 'standard',
            parentExecutionId: 'agex_caller',
            cwd: home,
            request: {
              task: 'Work',
              target: { harness: 'codex', model: 'gpt-5', effort: 'high' },
            },
            json: true,
            waitMs: 5_000,
          }
        )
      ).toBe(1)
      expect(
        (await readOfflineExecution(home, localExecutionId))?.exit
      ).toEqual({ code: null, signal: 'SIGKILL', exitedAt: expect.any(Number) })
    }
  )

  it('replays run on the next command with its original parent, Brief and idempotency key', async () => {
    apiState = 'offline'
    expect(
      await cli(
        'run',
        ...launchTarget(),
        '--name',
        'offline-run',
        '--brief',
        'impbrf_original',
        '--parent',
        'agex_original',
        '--json',
        '--',
        'Use the local notes'
      )
    ).toBe(0)
    const { localExecutionId: id, logFile, pid } = JSON.parse(lines[0]!)
    await vi.waitFor(async () =>
      expect(await isProcessAlive(pid, null)).toBe(false)
    )
    expect(await readFile(logFile, 'utf8')).toContain('impbrf_original')
    expect(await readOfflineExecution(home, id)).toMatchObject({
      parent: { executionId: 'agex_original' },
      request: { briefId: 'impbrf_original' },
    })
    apiState = 'healthy'
    await cli('mcp', 'status')
    const creates = calls.filter(({ path }) => path.endsWith('/delegations'))
    expect(creates.length).toBeGreaterThan(1)
    expect(new Set(creates.map(({ body }) => body.clientRequestId))).toEqual(
      new Set([id])
    )
    expect(creates.at(-1)?.body).toMatchObject({
      parentExecutionId: 'agex_original',
      briefId: 'impbrf_original',
    })
    expect(await readOfflineExecution(home, id)).toBeNull()
  })

  it('syncs a run with a parent hint on daemon startup', async () => {
    vi.stubEnv('PROJECTS_PARENT_SESSION', 'agex_original')
    expect(
      await cli(
        'run',
        ...launchTarget(),
        '--name',
        'parent-hint',
        '--json',
        '--',
        'Work'
      )
    ).toBe(0)
    const { localExecutionId: id } = JSON.parse(lines[0]!)
    expect(await readOfflineExecution(home, id)).toMatchObject({
      parent: { executionId: 'agex_original' },
    })
    apiState = 'healthy'
    const daemon = await runDaemon({
      homeDir: home,
      env: { PROJECTS_DAEMON_DIR: state },
      version: 'test',
      api: () => null,
    })
    try {
      expect(daemon).not.toBeNull()
      await vi.waitFor(async () =>
        expect(await readOfflineExecution(home, id)).toBeNull()
      )
      expect(
        calls.find(({ path }) => path.endsWith('/delegations'))?.body
      ).toMatchObject({
        parentExecutionId: 'agex_original',
        clientRequestId: id,
      })
    } finally {
      await daemon?.stop()
    }
  })

  it('does not launch either command when the reachable API rejects the parent', async () => {
    apiState = 'bad-parent'
    expect(
      await cli(
        'delegate',
        '--task',
        'Work',
        '--harness',
        'codex',
        '--model',
        'gpt-5',
        '--effort',
        'high',
        '--access',
        'trusted',
        '--cwd',
        home,
        '--parent',
        'agex_missing'
      )
    ).toBe(1)
    expect(
      await cli(
        'run',
        ...launchTarget(),
        '--name',
        'bad-parent',
        '--parent',
        'agex_missing',
        '--',
        'Work'
      )
    ).toBe(1)
    expect(lines).toEqual([
      JSON.stringify(
        {
          ok: false,
          kind: 'recipe-failed',
          error: 'Parent execution was not found.',
        },
        null,
        2
      ),
      'Error [projects/execution-parent-not-found]: Parent execution was not found.',
    ])
    await expect(readdir(state)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('keeps offline headless Codex on standard access without an approval bypass', async () => {
    apiState = 'offline'
    expect(
      await cli(
        'run',
        ...launchTarget(),
        '--name',
        'offline-standard',
        '--json',
        '--',
        'Edit files offline'
      )
    ).toBe(0)
    const { logFile, pid } = JSON.parse(lines[0]!)
    await vi.waitFor(async () =>
      expect(await isProcessAlive(pid, null)).toBe(false)
    )
    const loggedArgs = (await readFile(logFile, 'utf8')).split(/\r?\n/)
    expect(loggedArgs).not.toContain(
      '--dangerously-bypass-approvals-and-sandbox'
    )
    const stdinStart = loggedArgs.indexOf('STDIN')
    expect(stdinStart).toBeGreaterThan(0)
    expect(loggedArgs.slice(0, stdinStart).join(' ')).not.toContain(
      'Edit files offline'
    )
    expect(loggedArgs.slice(stdinStart + 1).join('\n')).toContain(
      'Edit files offline'
    )
  })

  describe('worker access', () => {
    const run = (...extra: string[]) =>
      cli(
        'run',
        '--harness',
        'codex',
        '--model',
        'gpt-5',
        '--cwd',
        home,
        '--name',
        'offline-access',
        '--json',
        ...extra,
        '--',
        'Edit files offline'
      )
    const loggedArgs = async () => {
      const { logFile, pid } = JSON.parse(lines[0]!)
      await vi.waitFor(async () =>
        expect(await isProcessAlive(pid, null)).toBe(false)
      )
      return (await readFile(logFile, 'utf8')).split(/\r?\n/)
    }

    it('stops without lowering access when the profile sets none and the caller chose none', async () => {
      apiState = 'offline'
      expect(await run()).toBe(1)
      const failure = JSON.parse(lines[0]!) as { ok: boolean; error: string }
      expect(failure.ok).toBe(false)
      expect(failure.error).toContain('--access standard')
      expect(failure.error).toContain('No internet connection')
      await expect(readdir(state)).rejects.toMatchObject({ code: 'ENOENT' })
    })

    it('uses the access the install sets and says so', async () => {
      apiState = 'offline'
      await writeAccountsConfig(home, {
        accounts: {},
        instances: {
          local: {
            id: 'local',
            harness: 'codex',
            accountKey: 'local',
            access: 'trusted',
          },
        },
      })
      expect(await run()).toBe(0)
      expect(await loggedArgs()).toContain(
        '--dangerously-bypass-approvals-and-sandbox'
      )
      expect(
        errors.some((line) => line.includes('using trusted access from'))
      ).toBe(true)
    })

    it('launches with standard access when --access standard is passed over a trusted install', async () => {
      apiState = 'offline'
      await writeAccountsConfig(home, {
        accounts: {},
        instances: {
          local: {
            id: 'local',
            harness: 'codex',
            accountKey: 'local',
            access: 'trusted',
          },
        },
      })
      expect(await run('--access', 'standard')).toBe(0)
      expect(await loggedArgs()).not.toContain(
        '--dangerously-bypass-approvals-and-sandbox'
      )
    })

    it('rejects an unknown --access value', async () => {
      expect(await run('--access', 'full')).toBe(2)
    })
  })

  describe('saved launch rules', () => {
    const day = 24 * 60 * 60 * 1000
    const now = Date.UTC(2026, 5, 20)
    const openRules = {
      allowed: [],
      denied: [] as { model?: string; family?: string }[],
      sizeLimits: [] as {
        selector: { model?: string }
        maxSize: 'small'
      }[],
      maxDepth: 5,
      autoFallback: 'once' as const,
    }

    async function save(rules: typeof openRules, at: number) {
      await rememberDelegationRules({
        homeDir: home,
        organizationId: 'org_1',
        projectId: 'prj_1',
        rules,
        now: at,
      })
    }

    async function tryLaunch(at = now, briefId?: string) {
      const id = newOfflineExecutionId()
      const code = await launchOffline(
        env,
        {
          log: (line) => lines.push(line),
          error: (line) => errors.push(line),
        },
        {
          id,
          organizationId: 'org_1',
          outage: 'offline',
          access: 'standard',
          parentExecutionId: null,
          cwd: home,
          request: {
            task: 'Work',
            ...(briefId ? { briefId } : {}),
            target: { harness: 'codex', model: 'gpt-5' },
          },
          json: true,
          now: at,
          attach: async () => ({ pid: 12345, startTime: null }),
        }
      )
      const payload = JSON.parse(lines.at(-1) ?? '{}') as {
        ok?: boolean
        error?: string
      }
      return { code, id, payload }
    }

    it('keeps the saved rules readable by the owner only', async () => {
      const path = delegationRulesCachePath(home, 'org_1', 'prj_1')
      expect(path).toBeTruthy()
      expect((await stat(path!)).mode & 0o777).toBe(0o600)
    })

    it('refuses when yesterday’s rules deny the model', async () => {
      await save({ ...openRules, denied: [{ model: 'gpt-5' }] }, now - day)
      const { code, id, payload } = await tryLaunch()
      expect(code).toBe(1)
      expect(payload.error).toContain('No allowed model route')
      expect(await readOfflineExecution(home, id)).toBeNull()
    })

    it('refuses a denied family from the families saved yesterday', async () => {
      await save({ ...openRules, denied: [{ family: 'gpt-*' }] }, now - day)
      await mkdir(join(home, '.876', 'cache'), { recursive: true })
      await writeFile(
        join(home, '.876', 'cache', 'model-families.json'),
        JSON.stringify({
          organizationId: 'org_1',
          families: { 'gpt-5': { familyKey: 'gpt-5', at: now - day } },
        })
      )
      const { code, payload } = await tryLaunch()
      expect(code).toBe(1)
      expect(payload.error).toContain('No allowed model route')
      expect(payload.error).not.toContain('could not be read')
    })

    it('starts on yesterday’s rules and names how old they are', async () => {
      await save(openRules, now - day)
      const { code } = await tryLaunch()
      expect(code).toBe(0)
      expect(errors.some((line) => line.includes('saved 1 day ago'))).toBe(true)
    })

    it('says when the size limits were not checked', async () => {
      await save(
        {
          ...openRules,
          sizeLimits: [{ selector: { model: 'gpt-5' }, maxSize: 'small' }],
        },
        now - day
      )
      const { code } = await tryLaunch(now, 'brf_unread')
      expect(code).toBe(0)
      expect(
        errors.some((line) => line.includes('size limits were not checked'))
      ).toBe(true)
    })

    // The Brief was read, and Projects stopped answering right after.
    it('applies the saved size limit to a Brief that was read before the outage', async () => {
      await save(
        {
          ...openRules,
          sizeLimits: [{ selector: { model: 'gpt-5' }, maxSize: 'small' }],
        },
        Date.now()
      )
      vi.stubEnv('PROJECTS_PARENT_SESSION', 'claude-code:session-size')
      apiState = 'after-brief'
      const code = await cli(
        'run',
        ...launchTarget(),
        '--name',
        'sized',
        '--brief',
        'impbrf_sized',
        '--json',
        '--',
        'Work'
      )
      expect(code).toBe(1)
      expect(lines.at(-1)).toContain('No allowed model route')
    })

    it('refuses when there is no saved file', async () => {
      await rm(join(home, '.876', 'cache', 'delegation-rules'), {
        recursive: true,
        force: true,
      })
      const { code, payload } = await tryLaunch()
      expect(code).toBe(1)
      expect(payload.error).toContain('No saved launch rules')
    })

    it('refuses a broken saved file', async () => {
      const path = delegationRulesCachePath(home, 'org_1', 'prj_1')!
      await writeFile(path, '{')
      const { code, payload } = await tryLaunch()
      expect(code).toBe(1)
      expect(payload.error).toContain('could not be read')
    })

    it('refuses rules older than 7 days', async () => {
      await save(openRules, now - 8 * day)
      const { code, payload } = await tryLaunch()
      expect(code).toBe(1)
      expect(payload.error).toContain('past 7 days')
      expect(payload.error).toContain('8 days')
    })

    it('refuses rules that belong to another organization', async () => {
      const path = delegationRulesCachePath(home, 'org_1', 'prj_1')!
      await writeFile(
        path,
        JSON.stringify({
          organizationId: 'org_other',
          projectId: 'prj_1',
          at: now,
          allowed: [],
          denied: [],
          sizeLimits: [],
          maxDepth: 5,
          autoFallback: 'once',
        })
      )
      const { code, payload } = await tryLaunch()
      expect(code).toBe(1)
      expect(payload.error).toContain('org_other')
      expect(payload.error).toContain('org_1')
    })
  })
})
