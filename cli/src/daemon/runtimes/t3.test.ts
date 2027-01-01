import { AGENT_TYPES } from '@876/projects/agent-types'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DELEGATION_ACCESS_ORG_KEY } from '@876/projects/preferences'

import { startDelegation, type DelegationApi } from '../delegations.js'
import type { Engine } from '../engine.js'
import { machineId } from '../machine.js'
import { writeInstalls } from '../test-installs.js'
import type { LaunchProjectsClient } from '../../projects.js'
import { hostEnvironmentFromProcess } from '../../env.js'
import {
  cancelT3Delegation,
  matchT3ThreadByCwd,
  startT3Delegation,
  stopT3Thread,
  t3EndReason,
  type StartT3Options,
} from './t3.js'
import { connectT3 } from './t3-connect.js'
import {
  getT3CredentialsPath,
  listT3Environments,
  readT3Token,
  writeT3Token,
} from './t3-credentials.js'

type Call = { name: string; args: Record<string, unknown> }

/** In-process HTTP MCP server answering only the T3 tools the adapter uses. */
async function fakeT3(handlers: {
  wait: (call: number) => Record<string, unknown>
  read?: () => Record<string, unknown>
  list?: () => Record<string, unknown>
  serverVersion?: string
  /** Whether t3_thread_launch advertises an `env` parameter (default true). */
  launchEnv?: boolean
}) {
  const calls: Call[] = []
  const auth: (string | undefined)[] = []
  let waits = 0
  const server: Server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      if (req.method !== 'POST') {
        res.writeHead(405).end()
        return
      }
      auth.push(req.headers.authorization)
      const message = JSON.parse(body)
      if (message.id === undefined) {
        res.writeHead(202).end()
        return
      }
      const reply = (result: unknown) =>
        res
          .writeHead(200, { 'content-type': 'application/json' })
          .end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }))
      if (message.method === 'initialize')
        return reply({
          protocolVersion: message.params.protocolVersion,
          capabilities: { tools: {} },
          serverInfo: {
            name: 'fake-t3',
            version: handlers.serverVersion ?? '0.1.6',
          },
        })
      if (message.method === 'tools/list')
        return reply({
          tools: [
            {
              name: 't3_thread_launch',
              inputSchema: {
                type: 'object',
                properties: {
                  message: { type: 'string' },
                  ...(handlers.launchEnv === false
                    ? {}
                    : { env: { type: 'object' } }),
                },
              },
            },
          ],
        })
      if (message.method === 'tools/call') {
        const { name, arguments: args } = message.params
        calls.push({ name, args })
        const structured =
          name === 't3_thread_launch'
            ? { threadId: 'thread_1', runId: 'run_1' }
            : name === 't3_thread_wait'
              ? handlers.wait(++waits)
              : name === 't3_thread_read'
                ? (handlers.read?.() ?? { items: [] })
                : name === 't3_thread_list'
                  ? (handlers.list?.() ?? { threads: [] })
                  : { interrupted: true }
        return reply({
          content: [{ type: 'text', text: JSON.stringify(structured) }],
          structuredContent: structured,
        })
      }
      reply({})
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return {
    url,
    calls,
    auth,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

function fakeProjects() {
  const binds: Record<string, unknown>[] = []
  const updates: Record<string, unknown>[] = []
  const accessQueries: { keys?: string[] }[] = []
  const projects = {
    preferences: {
      list: async (
        _organizationId: string,
        query: { keys?: string[] } = {}
      ) => {
        accessQueries.push(query)
        return {
          data: {
            preferences: query.keys?.includes('delegation.access.organization')
              ? [{ key: 'delegation.access.organization', value: 'trusted' }]
              : [],
            unknownKeys: [],
          },
          error: null,
        }
      },
    },
    delivery: {
      delegation: {
        bind: async (_o: string, _e: string, body: Record<string, unknown>) => {
          binds.push(body)
          return { data: { bound: true }, error: null }
        },
        runtimeUpdate: async (
          _o: string,
          _e: string,
          body: Record<string, unknown>
        ) => {
          updates.push(body)
          return { data: { updated: true }, error: null }
        },
      },
    },
  } as unknown as StartT3Options['projects']
  return { projects, binds, updates, accessQueries }
}

function t3LaunchDependencies() {
  const issue = vi.fn(async () => ({
    data: { id: 'tok_t3', token: 'secret-t3-token', expiresAt: 1_900_000_000 },
    error: null,
  }))
  const revoke = vi.fn(async () => ({ data: true, error: null }))
  const refresh = vi.fn(async () => ({
    data: { expiresAt: 1_900_000_000 },
    error: null,
  }))
  return {
    issue,
    revoke,
    refresh,
    client: {
      issueDelegationToken: issue,
      revokeDelegationToken: revoke,
      refreshDelegationToken: refresh,
    } as unknown as LaunchProjectsClient,
  }
}

const t3Brief = {
  id: 'brf_1',
  key: 'PRJ-1',
  title: 'T3 task',
  objective: 'Finish the task',
  scopePaths: ['src'],
  forbiddenPaths: [],
}

const t3Route = {
  harness: 'claude' as const,
  model: 'gpt-5',
  effort: undefined,
  access: 'trusted' as const,
}

const t3LaunchOptions = (
  projects: StartT3Options['projects'],
  launch: LaunchProjectsClient,
  environmentUrl: string,
  overrides: Partial<StartT3Options> = {}
): StartT3Options => ({
  executionId: 'exec_1',
  organizationId: 'org',
  projects,
  launch,
  homeDir: home,
  environmentUrl,
  cwd: home,
  brief: t3Brief,
  agentType: AGENT_TYPES.implementer,
  execution: {
    runId: 'run_1',
    role: 'implementer',
    parentExecutionId: 'exec_parent',
    continuationNote: null,
    assignedIssueId: 'iss_1',
  },
  route: t3Route,
  routeName: 'remote·gpt-5',
  initiatingUser: 'user_1',
  candidates: [{ name: 'remote·gpt-5', route: t3Route }],
  env: { HOME: home, PROJECTS_DELEGATION_TOKEN: 'parent-secret' },
  apiBaseUrl: 'https://api.example',
  allowedFeatures: [],
  warnings: [],
  connector: undefined,
  timing: TIMING,
  ...overrides,
})

const until = async (predicate: () => boolean) => {
  for (let i = 0; i < 200 && !predicate(); i++)
    await new Promise((resolve) => setTimeout(resolve, 20))
  expect(predicate()).toBe(true)
}

let home: string
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), '876-t3-'))
})
afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

const TIMING = { waitMs: 1000, heartbeatMs: 60_000 }

describe('t3 runtime adapter', () => {
  it('launches, binds as external, observes and maps the terminal state', async () => {
    const t3 = await fakeT3({
      wait: (call) => ({ status: call < 2 ? 'running' : 'completed' }),
      read: () => ({
        items: [
          { type: 'user_input_request', status: 'pending', updatedAt: 5 },
        ],
      }),
    })
    await writeT3Token(home, t3.url, {
      accessToken: 'tok_1',
      expiresAt: Math.floor(Date.now() / 1000) + 1000,
    })
    const { projects, binds, updates, accessQueries } = fakeProjects()
    const t3Launch = t3LaunchDependencies()
    const result = await startT3Delegation({
      ...t3LaunchOptions(projects, t3Launch.client, `${t3.url}/`),
      warnings: [],
      model: 'gpt-5',
      harness: 'claude',
      brief: t3Brief,
      execution: {
        runId: 'run_1',
        role: 'implementer',
        parentExecutionId: 'exec_parent',
        continuationNote: 'Continue it',
        assignedIssueId: 'iss_1',
      },
    })
    expect(result).toEqual({ ok: true, threadId: 'thread_1', runId: 'run_1' })
    expect(accessQueries.length).toBeGreaterThan(0)
    expect(t3Launch.issue).toHaveBeenCalledOnce()
    expect(t3Launch.issue).toHaveBeenCalledWith(
      'exec_1',
      expect.objectContaining({
        ttlSeconds: 7200,
        createdByExecutionId: 'exec_parent',
      })
    )
    expect(binds).toEqual([
      expect.objectContaining({
        provider: 't3',
        authority: 'external',
        threadRef: 'thread_1',
        runRef: 'run_1',
        parentExecutionId: 'exec_parent',
      }),
    ])
    await until(() => updates.some((u) => u.runtimeStatus === 'exited'))
    expect(updates[0]).toMatchObject({ runtimeStatus: 'running' })
    expect(updates.at(-1)).toMatchObject({
      runtimeStatus: 'exited',
      endReason: 'completed',
      metadata: { t3Status: 'completed', pendingQuestions: 1 },
    })
    expect(updates.some((u) => u.heartbeat === true)).toBe(true)
    expect(t3.calls[0]).toMatchObject({
      name: 't3_thread_launch',
      args: { model: 'gpt-5' },
    })
    const prompt = String(t3.calls[0]!.args.message)
    expect(prompt.split('\n')[0]).toMatch(
      /^You are a delegated worker for 876 Projects/
    )
    expect(prompt.split('\n')[1]).toBe('876 brief: brf_1')
    expect(prompt).toContain('Continue it')
    expect(prompt).not.toContain('secret-t3-token')
    expect(prompt).not.toContain('parent-secret')
    const env = t3.calls[0]!.args.env as Record<string, string>
    expect(env).toMatchObject({
      PROJECTS_DELEGATION_TOKEN: 'secret-t3-token',
      PROJECTS_EXECUTION_ID: 'exec_1',
      PROJECTS_BRIEF_ID: 'brf_1',
    })
    expect(Object.keys(env).every((key) => key.startsWith('PROJECTS_'))).toBe(
      true
    )
    expect(JSON.stringify(env)).not.toContain('parent-secret')
    expect(t3.auth.every((header) => header === 'Bearer tok_1')).toBe(true)
    await until(() => t3Launch.revoke.mock.calls.length > 0)
    expect(t3Launch.revoke).toHaveBeenCalledWith('tok_t3')
    await t3.close()
  })

  it('cancels through t3_thread_interrupt and records the interrupt', async () => {
    let interrupted = false
    const t3 = await fakeT3({
      wait: () => ({ status: interrupted ? 'interrupted' : 'running' }),
    })
    await writeT3Token(home, t3.url, {
      accessToken: 'tok',
      expiresAt: Math.floor(Date.now() / 1000) + 1000,
    })
    const { projects, updates } = fakeProjects()
    const t3Launch = t3LaunchDependencies()
    await startT3Delegation({
      ...t3LaunchOptions(projects, t3Launch.client, t3.url, {
        executionId: 'exec_2',
        timing: { waitMs: 50, heartbeatMs: 60_000 },
      }),
    })
    interrupted = true
    expect(await cancelT3Delegation('exec_2')).toBe(true)
    expect(t3.calls.some((c) => c.name === 't3_thread_interrupt')).toBe(true)
    await until(() => updates.some((u) => u.runtimeStatus === 'exited'))
    expect(updates.at(-1)).toMatchObject({ endReason: 'canceled' })
    expect(await cancelT3Delegation('exec_unknown')).toBe(false)
    await t3.close()
  })

  it('fails with t3-not-connected when no credential is stored or it expired', async () => {
    const { projects, binds } = fakeProjects()
    const t3Launch = t3LaunchDependencies()
    const base = {
      ...t3LaunchOptions(projects, t3Launch.client, 'http://127.0.0.1:1', {
        executionId: 'exec_3',
      }),
    }
    const missing = await startT3Delegation(base)
    expect(missing).toMatchObject({
      ok: false,
      code: 't3-not-connected',
      endReason: 'auth',
    })
    expect(!missing.ok && missing.error).toBe(
      '876 is not connected to T3 Code at http://127.0.0.1:1. Run eight76 t3 connect --url http://127.0.0.1:1 --pairing-code <code> (create the code in T3 Code under Settings → Sharing & access).'
    )
    await writeT3Token(home, base.environmentUrl, {
      accessToken: 'old',
      expiresAt: 1,
    })
    expect(await startT3Delegation(base)).toMatchObject({
      code: 't3-not-connected',
    })
    expect(t3Launch.issue).not.toHaveBeenCalled()
    expect(t3Launch.revoke).not.toHaveBeenCalled()
    expect(binds).toEqual([])
  })

  it('issues no token when T3 takes no worker environment', async () => {
    const t3 = await fakeT3({
      wait: () => ({ status: 'completed' }),
      launchEnv: false,
    })
    await writeT3Token(home, t3.url, {
      accessToken: 'tok_noenv',
      expiresAt: Math.floor(Date.now() / 1000) + 1000,
    })
    const { projects, binds, updates } = fakeProjects()
    const t3Launch = t3LaunchDependencies()
    const warnings: string[] = []
    const result = await startT3Delegation({
      ...t3LaunchOptions(projects, t3Launch.client, t3.url, {
        executionId: 'exec_noenv',
      }),
      warnings,
    })
    expect(result).toMatchObject({ ok: true })
    expect(t3Launch.issue).not.toHaveBeenCalled()
    expect(t3.calls[0]!.args).not.toHaveProperty('env')
    expect(warnings).toContain(
      `T3 Code at ${t3.url} takes no worker environment, so the worker runs under T3's own identity and no delegation token was issued.`
    )
    expect(binds).toHaveLength(1)
    await until(() => updates.some((u) => u.runtimeStatus === 'exited'))
    expect(t3Launch.revoke).not.toHaveBeenCalled()
    await t3.close()
  })

  it('forwards worker capabilities and explicit grants to token issuance', async () => {
    const t3 = await fakeT3({ wait: () => ({ status: 'completed' }) })
    await writeT3Token(home, t3.url, {
      accessToken: 'tok_caps',
      expiresAt: Math.floor(Date.now() / 1000) + 1000,
    })
    const { projects } = fakeProjects()
    const t3Launch = t3LaunchDependencies()
    await startT3Delegation(
      t3LaunchOptions(projects, t3Launch.client, t3.url, {
        grants: ['issue.update'],
        capabilities: ['execution.report'],
        execution: {
          runId: 'run_1',
          role: 'implementer',
          parentExecutionId: null,
          continuationNote: null,
          assignedIssueId: null,
        },
      })
    )
    expect(t3Launch.issue).toHaveBeenCalledWith('exec_1', {
      ttlSeconds: 7200,
      createdByExecutionId: undefined,
      additionalCapabilities: ['issue.update'],
      capabilities: ['execution.report'],
    })
    await until(() => t3Launch.revoke.mock.calls.length > 0)
    await t3.close()
  })

  it('revokes the issued token when binding the T3 thread fails', async () => {
    const t3 = await fakeT3({ wait: () => ({ status: 'completed' }) })
    await writeT3Token(home, t3.url, {
      accessToken: 'tok_bind',
      expiresAt: Math.floor(Date.now() / 1000) + 1000,
    })
    const { projects } = fakeProjects()
    projects.delivery.delegation.bind = async () => {
      throw new Error('binding failed')
    }
    const t3Launch = t3LaunchDependencies()
    await expect(
      startT3Delegation(t3LaunchOptions(projects, t3Launch.client, t3.url))
    ).rejects.toThrow('binding failed')
    expect(t3Launch.revoke).toHaveBeenCalledExactlyOnceWith('tok_t3')
    await t3.close()
  })

  it('maps T3 statuses to end reasons', () => {
    expect(t3EndReason('completed')).toBe('completed')
    expect(t3EndReason('failed')).toBe('crashed')
    expect(t3EndReason('rolled_back')).toBe('crashed')
    expect(t3EndReason('interrupted')).toBe('canceled')
    expect(t3EndReason('cancelled')).toBe('canceled')
    expect(t3EndReason('running')).toBeNull()
  })
})

describe('startDelegation with a t3 install', () => {
  it('never starts a local process', async () => {
    const t3 = await fakeT3({ wait: () => ({ status: 'failed' }) })
    await writeT3Token(home, t3.url, {
      accessToken: 'tok',
      expiresAt: Math.floor(Date.now() / 1000) + 1000,
    })
    const host = { ...hostEnvironmentFromProcess({}), homeDir: home }
    await writeInstalls(host, {
      profiles: {
        remote: {
          harness: 'claude',
          model: 'default',
          runtime: 't3',
          environmentUrl: t3.url,
        },
      },
    })
    const { projects, binds, updates } = fakeProjects()
    const launch = vi.fn()
    const full = {
      preferences: {
        list: async (_organizationId: string, query: { keys?: string[] }) => ({
          data: {
            preferences: query.keys?.includes(DELEGATION_ACCESS_ORG_KEY)
              ? query.keys.map((key) => ({ key, value: 'trusted' }))
              : [],
            unknownKeys: [],
          },
          error: null,
        }),
      },
      delivery: {
        ...projects.delivery,
        runs: {
          retrieve: async () => ({ data: { projectId: 'prj' }, error: null }),
        },
        fleet: {
          retrieve: async () => ({
            data: { suspendedRoutes: [], machines: [] },
            error: null,
          }),
        },
        routeHealth: {
          list: async () => ({ data: { data: [] }, error: null }),
        },
        executions: {
          policyEligibility: async (
            _o: string,
            executionId: string,
            body: { candidates: { key: string }[] }
          ) => ({
            data: {
              object: 'projects.execution-policy-eligibility',
              executionId,
              results: body.candidates.map(({ key }) => ({
                key,
                eligible: true,
                violations: [],
                reviewers: [],
              })),
            },
            error: null,
          }),
          retrieve: async () => ({
            data: {
              id: 'exec_4',
              runId: 'run',
              briefId: 'brf_9',
              parentExecutionId: null,
              role: 'implementer',
              rawModelIdentifier: 'default',
              rawReasoningEffort: null,
              harnessKey: 'claude',
              taskId: 'task',
              continuationNote: null,
            },
            error: null,
          }),
        },
        briefs: {
          retrieve: async () => ({
            data: {
              id: 'brf_9',
              key: 'PRJ-9',
              title: 'T',
              objective: 'o',
              scopePaths: [],
              forbiddenPaths: [],
            },
            error: null,
          }),
        },
        delegations: {
          list: async () => ({ data: { data: [] }, error: null }),
        },
      },
      agentConfiguration: { routing: async () => ({ data: null }) },
    }
    const t3Launch = t3LaunchDependencies()
    const api = {
      organizationId: 'org',
      projects: full,
      launch: t3Launch.client,
    } as unknown as DelegationApi
    const result = await startDelegation({
      api,
      engine: { launch } as unknown as Engine,
      homeDir: home,
      env: {},
      executionId: 'exec_4',
      cwd: home,
    })
    expect(result).toMatchObject({ ok: true, route: 'remote·default' })
    expect(launch).not.toHaveBeenCalled()
    expect(binds[0]).toMatchObject({ provider: 't3', authority: 'external' })
    expect(t3Launch.issue).toHaveBeenCalledOnce()
    const prompt = String(t3.calls[0]!.args.message).split('\n')
    expect(prompt[1]).toBe('876 brief: brf_9')
    expect(t3.calls[0]!.args.env).toMatchObject({
      PROJECTS_DELEGATION_TOKEN: 'secret-t3-token',
      PROJECTS_EXECUTION_ID: 'exec_4',
    })
    await until(() => updates.some((u) => u.runtimeStatus === 'exited'))
    expect(updates.at(-1)).toMatchObject({ endReason: 'crashed' })
    await t3.close()
  })
})

describe('eight76 t3 connect flow', () => {
  it('stores a 0600 token from the pairing-code PKCE exchange', async () => {
    const seen: { path: string; body: Record<string, any> }[] = []
    const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname
      const body = JSON.parse(String(init?.body))
      seen.push({ path, body })
      const json = (value: unknown) =>
        new Response(JSON.stringify(value), { status: 200 })
      if (path === '/oauth/mcp/register') return json({ client_id: 'cid' })
      if (path === '/oauth/mcp/decision')
        return json({
          redirectTo: `http://127.0.0.1/t3code-peer-link?code=abc&state=${body.authorization.state}`,
        })
      return json({ access_token: 'secret', expires_in: 100, scope: 'x' })
    }) as typeof fetch
    const { expiresAt } = await connectT3({
      homeDir: home,
      environmentUrl: 'https://t3.example/',
      pairingCode: 'PAIR',
      fetchImpl,
      now: () => 1_000_000,
    })
    expect(expiresAt).toBe(1100)
    expect(seen.map((s) => s.path)).toEqual([
      '/oauth/mcp/register',
      '/oauth/mcp/decision',
      '/oauth/mcp/token',
    ])
    expect(seen[1]!.body.decision).toMatchObject({
      _tag: 'pairing-code',
      code: 'PAIR',
    })
    expect(seen[2]!.body).toMatchObject({
      grant_type: 'authorization_code',
      code: 'abc',
      client_id: 'cid',
      resource: 'https://t3.example/mcp',
    })
    expect(await readT3Token(home, 'https://t3.example', 1000)).toBe('secret')
    expect(
      ((await stat(getT3CredentialsPath(home))).mode & 0o777).toString(8)
    ).toBe('600')
  })

  it('lists only valid normalized environment URLs without exposing tokens', async () => {
    await writeT3Token(home, 'https://fresh.example/', {
      accessToken: 'secret-fresh',
      expiresAt: 2000,
    })
    await writeT3Token(home, 'https://expired.example', {
      accessToken: 'secret-old',
      expiresAt: 500,
    })
    const urls = await listT3Environments(home, 1000)
    expect(urls).toEqual(['https://fresh.example'])
    expect(JSON.stringify(urls)).not.toContain('secret')
  })
})

describe('T3 lifecycle, telemetry, stop, and cwd matching', () => {
  it('binds machineId/harness, emits Tier-0 MCP observer events, revokes credentials on exit, and warns once on unseen server version', async () => {
    const mach = await machineId(home)
    let poll = 0
    const t3 = await fakeT3({
      serverVersion: '0.2.9',
      wait: () => ({ status: ++poll < 2 ? 'running' : 'completed' }),
      read: () => ({
        items: [
          {
            id: 'it_1',
            type: 'tool_call',
            status: poll < 2 ? 'running' : 'completed',
            toolName: 'Bash',
            title: 'SECRET_TITLE_SHOULD_NOT_LEAK',
            command: 'echo SECRET_COMMAND',
            updatedAt: 1_700_000_005,
          },
          {
            id: 'it_2',
            type: 'user_input_request',
            status: 'pending',
            title: 'SECRET_PROMPT_QUESTION',
            updatedAt: 1_700_000_006,
          },
        ],
      }),
    })
    await writeT3Token(home, t3.url, {
      accessToken: 'tok_obs',
      expiresAt: Math.floor(Date.now() / 1000) + 1000,
    })

    const ingested: Record<string, unknown>[] = []
    const revoked: string[] = []
    const registerObserver = vi.fn(async () => ({
      data: { id: 'rtobs_t3' },
      error: null,
    }))
    const mintObserverCredential = vi.fn(async () => ({
      data: {
        id: 'rtcred_t3',
        token: 'pjrt_in_mem_only',
        expiresAt: 9999999999,
      },
      error: null,
    }))
    const launch = {
      registerObserver,
      mintObserverCredential,
      revokeObserverCredential: async (id: string) => {
        revoked.push(id)
        return { data: true, error: null }
      },
      ingestRuntimeEvents: async (token: string, events: unknown[]) => {
        expect(token).toBe('pjrt_in_mem_only')
        ingested.push(...(events as Record<string, unknown>[]))
        return { data: true, error: null }
      },
    } as unknown as LaunchProjectsClient

    const { projects, binds, updates } = fakeProjects()
    const t3Launch = t3LaunchDependencies()
    launch.issueDelegationToken = t3Launch.issue
    launch.revokeDelegationToken = t3Launch.revoke
    launch.refreshDelegationToken = t3Launch.refresh
    const logs: string[] = []
    const res = await startT3Delegation({
      ...t3LaunchOptions(projects, launch, t3.url, {
        executionId: 'exec_obs',
        harness: 'claude',
        timing: { waitMs: 50, heartbeatMs: 60_000 },
        log: (msg) => logs.push(msg),
        brief: { ...t3Brief, title: 'SECRET_TITLE_SHOULD_NOT_LEAK' },
        execution: {
          runId: 'run_1',
          role: 'implementer',
          parentExecutionId: null,
          continuationNote: null,
          assignedIssueId: null,
        },
      }),
    })
    expect(res).toEqual({ ok: true, threadId: 'thread_1', runId: 'run_1' })
    expect(binds[0]).toMatchObject({
      provider: 't3',
      authority: 'external',
      machineId: mach,
      harness: 'claude',
      threadRef: 'thread_1',
      runRef: 'run_1',
    })
    expect(registerObserver).toHaveBeenCalledWith(
      expect.objectContaining({
        executionId: 'exec_obs',
        externalSessionId: 'thread_1',
        harnessKey: 'claude-code',
        harnessVersion: '0.2.9',
        machineId: mach,
      })
    )
    expect(logs.some((msg) => msg.includes('0.2.9'))).toBe(true)

    await until(() => updates.some((u) => u.runtimeStatus === 'exited'))
    await until(() => revoked.length > 0)
    expect(revoked).toEqual(['rtcred_t3'])
    expect(t3Launch.revoke).toHaveBeenCalledWith('tok_t3')
    const serializedEvents = JSON.stringify(ingested)
    expect(serializedEvents).not.toContain('SECRET_TITLE_SHOULD_NOT_LEAK')
    expect(serializedEvents).not.toContain('SECRET_COMMAND')
    expect(serializedEvents).not.toContain('SECRET_PROMPT_QUESTION')
    expect(serializedEvents).not.toContain('Finish the task')
    expect(serializedEvents).not.toContain('pjrt_in_mem_only')

    const kinds = ingested.map((event) => event.kind)
    expect(kinds).toContain('session.started')
    expect(kinds).toContain('turn.started')
    expect(kinds).toContain('tool.started')
    expect(kinds).toContain('tool.completed')
    expect(kinds).toContain('approval.requested')
    expect(kinds).toContain('turn.completed')
    expect(kinds).toContain('session.ended')
    expect(ingested.every((event) => event.source === 't3')).toBe(true)

    // Saved credentials/bindings never hold observer token on disk.
    const creds = await readFile(getT3CredentialsPath(home), 'utf8')
    expect(creds).not.toContain('pjrt_in_mem_only')
    await t3.close()
  })

  it('maps extended T3 activity items with itemId and prevents canceled overwrite on accepted stop', async () => {
    await writeT3Token(home, 'https://t3.accepted.example', {
      accessToken: 'tok_acc',
      expiresAt: Math.floor(Date.now() / 1000) + 1000,
    })
    let resolveWait!: (value: unknown) => void
    let callIdx = 0
    const interruptCalls: Record<string, unknown>[] = []
    const ingested: Record<string, unknown>[] = []
    const session: import('./t3.js').T3Session = {
      serverVersion: '0.1.6',
      async callTool(name, args) {
        if (name === 't3_thread_launch')
          return { threadId: 'thread_acc', runId: 'run_acc' }
        if (name === 't3_thread_wait') {
          if (callIdx++ === 0) return { status: 'running' }
          return await new Promise((resolve) => {
            resolveWait = resolve
          })
        }
        if (name === 't3_thread_read') {
          return {
            items: [
              {
                itemId: 'it_dyn',
                type: 'dynamic_tool_call',
                status: 'in_progress',
                name: 'grep_search',
              },
              {
                itemId: 'it_web',
                type: 'web_search',
                status: 'completed',
              },
              {
                itemId: 'it_img',
                type: 'image_view',
                status: 'completed',
              },
              {
                itemId: 'it_cmp',
                type: 'context_compaction',
                status: 'completed',
              },
              {
                itemId: 'it_sub',
                type: 'subagent.run',
                status: 'running',
              },
            ],
          }
        }
        if (name === 't3_thread_interrupt') {
          interruptCalls.push(args)
          resolveWait({ status: 'interrupted' })
          return { interrupted: true }
        }
        return {}
      },
      close: async () => {},
    }
    const { projects, updates } = fakeProjects()
    const t3Launch = t3LaunchDependencies()
    const launch = {
      registerObserver: async () => ({
        data: { id: 'rtobs_acc' },
        error: null,
      }),
      mintObserverCredential: async () => ({
        data: { id: 'rtcred_acc', token: 'tok', expiresAt: 9999999999 },
        error: null,
      }),
      revokeObserverCredential: async () => ({ data: true, error: null }),
      ingestRuntimeEvents: async (_token: string, events: unknown[]) => {
        ingested.push(...(events as Record<string, unknown>[]))
        return { data: true, error: null }
      },
      issueDelegationToken: t3Launch.issue,
      revokeDelegationToken: t3Launch.revoke,
      refreshDelegationToken: t3Launch.refresh,
    } as unknown as LaunchProjectsClient

    await startT3Delegation({
      ...t3LaunchOptions(projects, launch, 'https://t3.accepted.example', {
        executionId: 'exec_acc',
        timing: { waitMs: 50, heartbeatMs: 60_000 },
      }),
      connector: async () => session,
    })

    await until(() => typeof resolveWait === 'function')
    expect(
      await stopT3Thread({
        homeDir: home,
        executionId: 'exec_acc',
        threadRef: 'thread_acc',
        runRef: 'run_acc',
      })
    ).toBe(true)

    await until(() => updates.some((u) => u.runtimeStatus === 'exited'))
    expect(interruptCalls).toEqual([
      { threadId: 'thread_acc', runId: 'run_acc', stop: true },
    ])
    expect(updates).toContainEqual(
      expect.objectContaining({
        runtimeStatus: 'exited',
        endReason: 'completed',
        metadata: expect.objectContaining({ t3Stopped: true }),
      })
    )
    expect(updates.some((u) => u.endReason === 'canceled')).toBe(false)
    expect(updates.some((u) => u.status === 'canceled')).toBe(false)

    expect(ingested.map((e) => [e.nativeItemId, e.kind])).toEqual(
      expect.arrayContaining([
        ['it_dyn', 'tool.started'],
        ['it_web', 'tool.completed'],
        ['it_img', 'tool.completed'],
        ['it_cmp', 'compaction.completed'],
        ['it_sub', 'subagent.started'],
      ])
    )
    expect(ingested.every((e) => e.source === 't3')).toBe(true)
    expect(ingested.some((e) => e.kind === 'turn.cancelled')).toBe(false)
    expect(ingested).toContainEqual(
      expect.objectContaining({
        kind: 'session.ended',
        safeAttributes: expect.objectContaining({ endReason: 'completed' }),
      })
    )
  })

  it('continues T3 delegation without failing when observer registration fails', async () => {
    const t3 = await fakeT3({ wait: () => ({ status: 'completed' }) })
    await writeT3Token(home, t3.url, {
      accessToken: 'tok_no_obs',
      expiresAt: Math.floor(Date.now() / 1000) + 1000,
    })
    const { projects, updates } = fakeProjects()
    const t3Launch = t3LaunchDependencies()
    const logs: string[] = []
    const launch = {
      registerObserver: async () => ({
        data: null,
        error: 'authorization context unavailable',
      }),
      mintObserverCredential: vi.fn(),
      revokeObserverCredential: vi.fn(),
      issueDelegationToken: t3Launch.issue,
      revokeDelegationToken: t3Launch.revoke,
      refreshDelegationToken: t3Launch.refresh,
    } as unknown as LaunchProjectsClient

    const res = await startT3Delegation({
      ...t3LaunchOptions(projects, launch, t3.url, {
        executionId: 'exec_no_obs',
        timing: { waitMs: 50, heartbeatMs: 60_000 },
        log: (msg) => logs.push(msg),
      }),
    })
    expect(res.ok).toBe(true)
    expect(logs.some((m) => m.includes('observer unavailable'))).toBe(true)
    await until(() => updates.some((u) => u.runtimeStatus === 'exited'))
    await t3.close()
  })

  it('passes stop: true on cancelT3Delegation and stopT3Thread, including after restart from saved bindings', async () => {
    const t3 = await fakeT3({ wait: () => ({ status: 'completed' }) })
    await writeT3Token(home, t3.url, {
      accessToken: 'tok_stop',
      expiresAt: Math.floor(Date.now() / 1000) + 1000,
    })
    await mkdir(join(home, '.876', 'daemon'), { recursive: true })
    await writeFile(
      join(home, '.876', 'daemon', 't3-bindings.json'),
      JSON.stringify({
        exec_persisted: {
          environmentUrl: t3.url,
          threadId: 'thread_saved',
          runId: 'run_saved',
        },
      })
    )

    expect(await cancelT3Delegation('exec_persisted', { homeDir: home })).toBe(
      true
    )
    expect(
      await stopT3Thread({
        homeDir: home,
        threadRef: 'thread_fallback',
        runRef: null,
        environmentUrl: null,
      })
    ).toBe(true)

    const interrupts = t3.calls.filter((c) => c.name === 't3_thread_interrupt')
    expect(interrupts).toEqual([
      {
        name: 't3_thread_interrupt',
        args: { threadId: 'thread_saved', runId: 'run_saved', stop: true },
      },
      {
        name: 't3_thread_interrupt',
        args: { threadId: 'thread_fallback', stop: true },
      },
    ])

    // Ambiguous stored URLs refuse guessed fallback cleanly.
    await writeT3Token(home, 'http://127.0.0.1:4999', {
      accessToken: 'tok_second',
      expiresAt: Math.floor(Date.now() / 1000) + 1000,
    })
    expect(
      await stopT3Thread({
        homeDir: home,
        threadRef: 'thread_fallback',
        environmentUrl: null,
      })
    ).toBe(false)
    await t3.close()
  })

  it('matches an unambiguous active T3 thread by cwd', async () => {
    const workdir = join(home, 'repo')
    let threads: Record<string, unknown>[] = [
      { id: 'thr_old', status: 'completed', cwd: workdir },
      { id: 'thr_active', status: 'running', worktreePath: `${workdir}/` },
    ]
    const t3 = await fakeT3({
      wait: () => ({ status: 'completed' }),
      list: () => ({ threads }),
    })
    await writeT3Token(home, t3.url, {
      accessToken: 'tok_list',
      expiresAt: Math.floor(Date.now() / 1000) + 1000,
    })

    expect(await matchT3ThreadByCwd(home, workdir)).toBe('thr_active')

    // Ambiguous multiple active matches in same cwd return null.
    threads = [
      { id: 'thr_a', status: 'running', cwd: workdir },
      { id: 'thr_b', status: 'idle', cwd: workdir },
    ]
    expect(await matchT3ThreadByCwd(home, workdir)).toBeNull()
    await t3.close()
  })
})
