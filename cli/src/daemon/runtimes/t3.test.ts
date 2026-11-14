import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { startDelegation, type DelegationApi } from '../delegations.js'
import type { Engine } from '../engine.js'
import { writeProfilesConfig } from '../profiles.js'
import { hostEnvironmentFromProcess } from '../../env.js'
import type { HarnessId } from '../../harness.js'
import {
  cancelT3Delegation,
  startT3Delegation,
  t3EndReason,
  type StartT3Options,
} from './t3.js'
import { connectT3 } from './t3-connect.js'
import {
  getT3CredentialsPath,
  readT3Token,
  writeT3Token,
} from './t3-credentials.js'

type Call = { name: string; args: Record<string, unknown> }

/** In-process HTTP MCP server answering only the T3 tools the adapter uses. */
async function fakeT3(handlers: {
  wait: (call: number) => Record<string, unknown>
  read?: () => Record<string, unknown>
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
          serverInfo: { name: 'fake-t3', version: '0' },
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
  const projects = {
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
  return { projects, binds, updates }
}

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
    const { projects, binds, updates } = fakeProjects()
    const result = await startT3Delegation({
      executionId: 'exec_1',
      organizationId: 'org',
      projects,
      homeDir: home,
      environmentUrl: `${t3.url}/`,
      prompt: 'first\n876 brief: brf_1',
      model: 'gpt-5',
      parentExecutionId: 'exec_parent',
      timing: TIMING,
    })
    expect(result).toEqual({ ok: true, threadId: 'thread_1', runId: 'run_1' })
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
      args: { message: 'first\n876 brief: brf_1', model: 'gpt-5' },
    })
    expect(t3.auth.every((header) => header === 'Bearer tok_1')).toBe(true)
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
    await startT3Delegation({
      executionId: 'exec_2',
      organizationId: 'org',
      projects,
      homeDir: home,
      environmentUrl: t3.url,
      prompt: 'p',
      timing: { waitMs: 50, heartbeatMs: 60_000 },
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
    const base = {
      executionId: 'exec_3',
      organizationId: 'org',
      projects,
      homeDir: home,
      environmentUrl: 'http://127.0.0.1:1',
      prompt: 'p',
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
    expect(binds).toEqual([])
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

describe('startDelegation with a t3 profile', () => {
  it('never starts a local process', async () => {
    const t3 = await fakeT3({ wait: () => ({ status: 'failed' }) })
    await writeT3Token(home, t3.url, {
      accessToken: 'tok',
      expiresAt: Math.floor(Date.now() / 1000) + 1000,
    })
    const host = { ...hostEnvironmentFromProcess({}), homeDir: home }
    await writeProfilesConfig(host, {
      profiles: {
        remote: {
          harness: 't3' as HarnessId,
          model: 'default',
          runtime: 't3',
          environmentUrl: t3.url,
        },
      },
    })
    const { projects, binds, updates } = fakeProjects()
    const launch = vi.fn()
    const full = {
      delivery: {
        ...projects.delivery,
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
          retrieve: async () => ({
            data: {
              id: 'exec_4',
              runId: 'run',
              briefId: 'brf_9',
              parentExecutionId: null,
              role: 'implementer',
              rawProfile: 'remote',
              rawModelIdentifier: null,
              rawReasoningEffort: null,
              harnessKey: null,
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
      },
      agentConfiguration: { routing: async () => ({ data: null }) },
    }
    const api = {
      organizationId: 'org',
      projects: full,
      launch: {},
    } as unknown as DelegationApi
    const result = await startDelegation({
      api,
      engine: { launch } as unknown as Engine,
      homeDir: home,
      env: {},
      executionId: 'exec_4',
      cwd: home,
    })
    expect(result).toMatchObject({ ok: true, profile: 'remote' })
    expect(launch).not.toHaveBeenCalled()
    expect(binds[0]).toMatchObject({ provider: 't3', authority: 'external' })
    const prompt = String(t3.calls[0]!.args.message).split('\n')
    expect(prompt[1]).toBe('876 brief: brf_9')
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
})
