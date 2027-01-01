import { createHash } from 'node:crypto'
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { HostEnvironment } from '../env.js'
import {
  base64url,
  discoverConnectEndpoints,
  pollDeviceAuthorization,
  startLoopbackCallbackServer,
} from './connect-oauth.js'
import { commandConnect, type ConnectOptions } from './connect.js'
import {
  createConnectServiceCredential,
  readConnectAccessToken,
  readCredentials,
  readCredentialsFile,
  writeConnectCredentials,
  writeCredentials,
  type ConnectSession,
} from './credentials.js'
import { runIntegrationCommand, type IntegrationIo } from './commands.js'
import { runDoctor } from './doctor.js'

const home = () => mkdtempSync(join(tmpdir(), 'eight76-connect-'))
const envFor = (homeDir: string): HostEnvironment => ({
  homeDir,
  pathDirs: [],
  platform: 'linux',
  pathSeparator: ':',
})

interface FakeCall {
  method: string
  path: string
  query: URLSearchParams
  body: URLSearchParams
}

interface FakeAs {
  url: string
  calls: FakeCall[]
  respond(
    handler: (call: FakeCall) => { status: number; payload: unknown }
  ): void
  close(): Promise<void>
}

/** In-memory authorization server bound to a random 127.0.0.1 port. */
function startFakeAs(): Promise<FakeAs> {
  const calls: FakeCall[] = []
  let handler: (call: FakeCall) => {
    status: number
    payload: unknown
  } = () => ({
    status: 404,
    payload: {},
  })
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const call: FakeCall = {
        method: req.method ?? 'GET',
        path: url.pathname,
        query: url.searchParams,
        body: new URLSearchParams(Buffer.concat(chunks).toString()),
      }
      calls.push(call)
      try {
        const result = handler(call)
        res
          .writeHead(result.status, { 'content-type': 'application/json' })
          .end(JSON.stringify(result.payload))
      } catch (error) {
        res.writeHead(500, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({
            error: error instanceof Error ? error.message : 'error',
          })
        )
      }
    })
    req.on('error', () => res.end())
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as AddressInfo).port
      resolve({
        url: `http://127.0.0.1:${port}`,
        calls,
        respond: (next) => {
          handler = next
        },
        close: () => new Promise<void>((done) => server.close(() => done())),
      })
    })
  })
}

const discoveryFor = (url: string): Record<string, string> => ({
  authorization_endpoint: `${url}/authorize`,
  token_endpoint: `${url}/token`,
  device_authorization_endpoint: `${url}/device`,
  client_id: 'as-native-client',
  projects_api_url: `${url}/api`,
})

const TOKENS = {
  access_token: 'at_1',
  token_type: 'Bearer',
  expires_in: 3600,
  refresh_token: 'rt_1',
  scope: 'projects.mcp offline_access',
  user_id: 'user_maya',
  organization_id: 'org_containers',
  organization_name: 'Containers Ltd',
  project_id: 'prj_web',
  project_key: 'WEB',
  device_id: 'dev_desk',
}

const tokenPayload = (overrides: Record<string, unknown> = {}) => ({
  ...TOKENS,
  ...overrides,
})

interface AsBehavior {
  onToken?: (call: FakeCall) => void
  wellKnownStatus?: number
  tokens?: Record<string, unknown>
  devicePayload?: Record<string, unknown>
  poll?: (call: FakeCall) => { status: number; payload: unknown }
}

function serveAs(as: FakeAs, behavior: AsBehavior = {}) {
  as.respond((call) => {
    if (call.path === '/.well-known/oauth-authorization-server')
      return {
        status: behavior.wellKnownStatus ?? 200,
        payload:
          (behavior.wellKnownStatus ?? 200) === 200 ? discoveryFor(as.url) : {},
      }
    if (call.method === 'POST' && call.path === '/token') {
      if (
        call.body.get('grant_type') ===
        'urn:ietf:params:oauth:grant-type:device_code'
      )
        return (
          behavior.poll?.(call) ?? {
            status: 200,
            payload: tokenPayload(behavior.tokens),
          }
        )
      behavior.onToken?.(call)
      return { status: 200, payload: tokenPayload(behavior.tokens) }
    }
    if (call.method === 'POST' && call.path === '/device')
      return {
        status: 200,
        payload: {
          device_code: 'dc_1',
          user_code: 'KITE-8991',
          verification_uri: `${as.url}/connect/device`,
          verification_uri_complete: `${as.url}/connect/device?user_code=KITE-8991`,
          interval: 0.05,
          expires_in: 30,
          ...(behavior.devicePayload ?? {}),
        },
      }
    // Reachability checks from doctor.
    return { status: 200, payload: {} }
  })
}

function ioFor(homeDir: string, overrides: Partial<IntegrationIo> = {}) {
  const logs: string[] = []
  return {
    logs,
    io: {
      log: (message: string) => logs.push(message),
      ask: async () => '',
      readStdin: async () => '',
      stdinIsTTY: true,
      env: {},
      cwd: homeDir,
      ...overrides,
    } satisfies IntegrationIo,
  }
}

const connectUrlOptions = (
  as: FakeAs,
  overrides: ConnectOptions = {}
): ConnectOptions => ({ ...overrides })

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('authorization server discovery', () => {
  it('returns the well-known endpoints, client id and Projects API origin', async () => {
    const as = await startFakeAs()
    serveAs(as)
    try {
      const discovery = await discoverConnectEndpoints(as.url, fetch)
      expect(discovery.clientId).toBe('as-native-client')
      expect(discovery.projectsApiUrl).toBe(`${as.url}/api`)
      expect(discovery.endpoints).toEqual({
        authorizationEndpoint: `${as.url}/authorize`,
        tokenEndpoint: `${as.url}/token`,
        deviceAuthorizationEndpoint: `${as.url}/device`,
      })
    } finally {
      await as.close()
    }
  })

  it('fails closed when the well-known document is missing', async () => {
    const as = await startFakeAs()
    serveAs(as, { wellKnownStatus: 404 })
    try {
      await expect(discoverConnectEndpoints(as.url, fetch)).rejects.toThrow(
        /does not advertise an authorization server/
      )
    } finally {
      await as.close()
    }
  })
})

describe('browser PKCE connect', () => {
  const browserConnect = async (
    as: FakeAs,
    dir: string,
    optionsResidents: ConnectOptions = {}
  ) => {
    const { logs, io } = ioFor(dir)
    let resolveOpen!: (url: string) => void
    const opened = new Promise<string>((resolve) => {
      resolveOpen = resolve
    })
    const openBrowser = vi.fn((url: string) => resolveOpen(url))
    const pending = runIntegrationCommand(
      'connect',
      ['--url', as.url, '--json'],
      envFor(dir),
      io,
      { openBrowser, ...optionsResidents }
    )
    const browserUrl = new URL(await opened)
    return { logs, browserUrl, pending }
  }

  it('logs in, writes versioned 0600 credentials and configures the harness', async () => {
    const as = await startFakeAs()
    const dir = home()
    mkdirSync(join(dir, '.claude'))
    // Regression: PROJ-1663, connect wrote hooks into the configuration folder
    // of the process, not of the environment it was given. The folder is a
    // temporary one, so the case stays harmless when it fails.
    const outside = home()
    vi.stubEnv('CLAUDE_CONFIG_DIR', outside)
    const tokenVerifiers: string[] = []
    serveAs(as, {
      onToken: (call) => {
        tokenVerifiers.push(call.body.get('code_verifier') ?? '')
      },
    })
    try {
      const { logs, browserUrl, pending } = await browserConnect(as, dir)
      const redirectUri = browserUrl.searchParams.get('redirect_uri') ?? ''
      expect(redirectUri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/)
      await fetch(
        `${redirectUri}?code=auth_code&state=${browserUrl.searchParams.get('state')}`
      )
      const code = await pending
      expect(readdirSync(outside)).toEqual([])
      expect(code).toBe(0)
      // PKCE: challenge in the browser URL is S256(exchange verifier).
      const verifier = tokenVerifiers[0] ?? ''
      expect(verifier.length).toBeGreaterThanOrEqual(43)
      expect(browserUrl.searchParams.get('code_challenge')).toBe(
        base64url(createHash('sha256').update(verifier).digest())
      )
      expect(browserUrl.searchParams.get('code_challenge_method')).toBe('S256')
      expect(browserUrl.searchParams.get('scope')).toContain('projects.mcp')
      const tokenCall = as.calls.find(
        (call) => call.path === '/token' && call.method === 'POST'
      )
      expect(tokenCall?.body.get('grant_type')).toBe('authorization_code')
      expect(tokenCall?.body.get('code')).toBe('auth_code')
      expect(tokenCall?.body.get('redirect_uri')).toBe(redirectUri)
      const summary: {
        mode: string
        origin: string
        credentialsPath: string | null
        organizationId?: string
        projectKey?: string
        setup: { id: string; mcp: string; hooks: string }[]
        ok: boolean
      } = JSON.parse(logs[0] || '')
      expect(summary).toMatchObject({
        mode: 'browser',
        origin: as.url,
        credentialsPath: join(dir, '.config', '876', 'credentials.json'),
        organizationId: 'org_containers',
        projectKey: 'WEB',
        setup: [{ id: 'claude-code', mcp: 'created', hooks: 'created' }],
        ok: true,
      })
      const path = summary.credentialsPath ?? ''
      expect(statSync(path).mode & 0o777).toBe(0o600)
      const file = JSON.parse(readFileSync(path, 'utf8'))
      expect(file.version).toBe(2)
      expect(file.connect).toMatchObject({
        origin: as.url,
        clientId: 'as-native-client',
        organizationId: 'org_containers',
        deviceId: 'dev_desk',
      })
      expect(file.connect.tokens).toMatchObject({
        accessToken: 'at_1',
        refreshToken: 'rt_1',
        tokenType: 'Bearer',
        expiresAt: expect.any(Number),
      })
      expect(String(file)).not.toContain('876_sk_')
      // mcp + hooks registered for the detected harness.
      expect(
        JSON.parse(readFileSync(join(dir, '.claude.json'), 'utf8')).mcpServers[
          '876-projects'
        ]
      ).toBeDefined()
      expect(
        JSON.parse(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8'))
          .hooks
      ).toBeDefined()
    } finally {
      await as.close()
    }
  })

  it('refuses the flow when the callback state does not match', async () => {
    const as = await startFakeAs()
    const dir = home()
    serveAs(as)
    try {
      const { logs, browserUrl, pending } = await browserConnect(as, dir, {})
      await fetch(
        `${browserUrl.searchParams.get('redirect_uri')}?code=c&state=evil`
      )
      expect(await pending).toBe(1)
      expect(logs.join('\n')).toMatch(/state mismatch/)
      expect(existsSync(join(dir, '.config', '876', 'credentials.json'))).toBe(
        false
      )
      expect(
        as.calls.filter(
          (call) => call.path === '/token' && call.method === 'POST'
        )
      ).toHaveLength(0)
    } finally {
      await as.close()
    }
  })

  it('surfaces authorization errors instead of pasting keys', async () => {
    const as = await startFakeAs()
    const dir = home()
    serveAs(as)
    try {
      const { logs, browserUrl, pending } = await browserConnect(as, dir)
      await fetch(
        `${browserUrl.searchParams.get('redirect_uri')}?error=access_denied&error_description=user+refused&state=${browserUrl.searchParams.get('state')}`
      )
      expect(await pending).toBe(1)
      expect(logs.join('\n')).toMatch(/access_denied/)
    } finally {
      await as.close()
    }
  })

  it('falls back to the legacy key login when discovery fails', async () => {
    const as = await startFakeAs()
    serveAs(as, { wellKnownStatus: 404 })
    const dir = home()
    const { logs, io } = ioFor(dir)
    try {
      const code = await commandConnect(
        ['--url', as.url],
        envFor(dir),
        io,
        connectUrlOptions(as)
      )
      expect(code).toBe(1)
      expect(logs.join('\n')).toMatch(/eight76 login --org/)
      expect(existsSync(join(dir, '.config', '876', 'credentials.json'))).toBe(
        false
      )
    } finally {
      await as.close()
    }
  })

  it('requires a configured issuer before starting discovery', async () => {
    const dir = home()
    const { logs, io } = ioFor(dir)
    const fetch = vi.fn()
    expect(await commandConnect([], envFor(dir), io, { fetch })).toBe(1)
    expect(fetch).not.toHaveBeenCalled()
    expect(logs.join('\n')).toMatch(
      /Connect requires an issuer URL.*eight76 login/
    )
  })
})

describe('device authorization flow', () => {
  it('runs the device grant when the machine is headless', async () => {
    const as = await startFakeAs()
    const dir = home()
    mkdirSync(join(dir, '.codex'))
    let polls = 0
    serveAs(as, {
      poll: () => {
        polls += 1
        return polls < 3
          ? { status: 400, payload: { error: 'authorization_pending' } }
          : { status: 200, payload: tokenPayload() }
      },
    })
    const { logs, io } = ioFor(dir, { stdinIsTTY: false })
    const delays: number[] = []
    try {
      const code = await commandConnect(
        ['--url', as.url],
        envFor(dir),
        io,
        connectUrlOptions(as, {
          delay: async (ms: number) => {
            delays.push(ms)
          },
          openBrowser: vi.fn(),
        })
      )
      expect(code).toBe(0)
      const deviceCall = as.calls.find((call) => call.path === '/device')
      expect(deviceCall?.body.get('response_type')).toBe('device_code')
      const poll = as.calls.find(
        (call) =>
          call.body.get('grant_type') ===
          'urn:ietf:params:oauth:grant-type:device_code'
      )
      expect(poll?.body.get('device_code')).toBe('dc_1')
      expect(delays.length).toBeGreaterThanOrEqual(2)
      // Polling honored the advertised 0.05s interval.
      expect(delays.every((ms) => ms >= 40)).toBe(true)
      const path = join(dir, '.config', '876', 'credentials.json')
      const file = JSON.parse(readFileSync(path, 'utf8'))
      expect(file.version).toBe(2)
      expect(file.connect.tokens.accessToken).toBe('at_1')
      expect(logs.join('\n')).toMatch(/KITE-8991/)
    } finally {
      await as.close()
    }
  })

  it('fails with a hint when there is no device authorization endpoint', async () => {
    const as = await startFakeAs()
    serveAs(as)
    as.respond((call) =>
      call.path === '/.well-known/oauth-authorization-server'
        ? {
            status: 200,
            payload: {
              authorization_endpoint: `${as.url}/authorize`,
              token_endpoint: `${as.url}/token`,
            },
          }
        : { status: 200, payload: {} }
    )
    const dir = home()
    const { logs, io } = ioFor(dir, { stdinIsTTY: false })
    try {
      const code = await commandConnect(
        ['--url', as.url],
        envFor(dir),
        io,
        connectUrlOptions(as)
      )
      expect(code).toBe(1)
      expect(logs.join('\n')).toMatch(/device authorization|login --org/)
    } finally {
      await as.close()
    }
  })
})

describe('device polling', () => {
  const tokenFetch = (
    script: Array<{ status: number; payload: unknown }>
  ): typeof fetch => {
    const queue = [...script]
    return (async () => {
      const next = queue.shift()
      return new Response(JSON.stringify(next?.payload ?? {}), {
        status: next?.status ?? 500,
        headers: { 'content-type': 'application/json' },
      })
    }) as unknown as typeof fetch
  }

  it('waits longer after each slow_down response', async () => {
    const fetchImpl = tokenFetch([
      { status: 400, payload: { error: 'authorization_pending' } },
      { status: 400, payload: { error: 'slow_down' } },
      { status: 400, payload: { error: 'authorization_pending' } },
      { status: 200, payload: tokenPayload() },
    ])
    const delays: number[] = []
    const result = await pollDeviceAuthorization(
      {
        endpoints: { tokenEndpoint: 'http://fake/token' },
        clientId: 'c',
        deviceCode: 'dc_1',
        intervalMs: 50,
        expiresAtMs: Date.now() + 60_000,
      },
      {
        fetchImpl,
        delay: async (ms: number) => {
          delays.push(ms)
        },
        slowDownPenaltyMs: 40,
      }
    )
    expect(result.accessToken).toBe('at_1')
    expect(delays).toEqual([50, 90, 90])
  })

  it('expires the grant after expires_in even while polling', async () => {
    const fetchImpl = tokenFetch([
      { status: 400, payload: { error: 'authorization_pending' } },
      { status: 400, payload: { error: 'authorization_pending' } },
      { status: 400, payload: { error: 'authorization_pending' } },
    ])
    let clock = 1000
    const now = () => (clock += 100)
    await expect(
      pollDeviceAuthorization(
        {
          endpoints: { tokenEndpoint: 'http://fake/token' },
          clientId: 'c',
          deviceCode: 'dc_1',
          intervalMs: 50,
          expiresAtMs: now() + 200,
        },
        { fetchImpl, now, delay: async () => {}, slowDownPenaltyMs: 40 }
      )
    ).rejects.toMatchObject({ code: 'expired_token' })
  })
})

describe('token refresh', () => {
  const baseSession = (): ConnectSession => ({
    origin: 'http://connect.test',
    clientId: 'projects-cli',
    organizationId: 'org_1',
    tokenEndpoint: 'http://connect.test/token',
    issuedAt: 0,
    tokens: {
      accessToken: 'at_old',
      refreshToken: 'rt_old',
      tokenType: 'Bearer',
      expiresAt: Math.floor(Date.now() / 1000) - 10,
    },
  })

  it('refreshes an expiring token and rotates the refresh token', async () => {
    const as = await startFakeAs()
    as.respond((call) => {
      if (call.path === '/token')
        return {
          status: 200,
          payload: tokenPayload({
            access_token: 'at_2',
            refresh_token: 'rt_2',
            expires_in: 1800,
            user_id: 'user_maya',
          }),
        }
      return { status: 200, payload: {} }
    })
    try {
      const dir = home()
      await writeConnectCredentials(dir, {
        ...baseSession(),
        origin: as.url,
        tokenEndpoint: `${as.url}/token`,
      })
      const path = join(dir, '.config', '876', 'credentials.json')
      expect(statSync(path).mode & 0o777).toBe(0o600)
      const read = await readConnectAccessToken(dir, {
        minTtlSeconds: 60,
        async fetch(input, init) {
          await writeCredentials(dir, {
            apiKey: '876_sk_legacy',
            apiUrl: 'https://projects.test',
            projectsApiUrl: 'https://projects.test',
            organizationId: 'org_1',
            userId: '',
          })
          return fetch(input, init)
        },
      })
      expect(read?.accessToken).toBe('at_2')
      const calls = as.calls.filter(
        (call) => call.path === '/token' && call.method === 'POST'
      )
      expect(calls).toHaveLength(1)
      expect(calls[0]?.body.get('grant_type')).toBe('refresh_token')
      expect(calls[0]?.body.get('refresh_token')).toBe('rt_old')
      expect(calls[0]?.body.get('client_id')).toBe('projects-cli')
      const file = JSON.parse(readFileSync(path, 'utf8'))
      expect(statSync(path).mode & 0o777).toBe(0o600)
      expect(file.version).toBe(2)
      expect(file.active).toBe('login')
      expect(file.connect.tokens).toEqual(
        expect.objectContaining({ accessToken: 'at_2', refreshToken: 'rt_2' })
      )
      // No re-refresh while the fresh token satisfies minTtl.
      const again = await readConnectAccessToken(dir, { minTtlSeconds: 60 })
      expect(again?.accessToken).toBe('at_2')
      expect(
        as.calls.filter(
          (call) => call.path === '/token' && call.method === 'POST'
        )
      ).toHaveLength(1)
    } finally {
      await as.close()
    }
  })

  it('returns null when the refresh grant is rejected', async () => {
    const as = await startFakeAs()
    as.respond(() => ({
      status: 400,
      payload: { error: 'invalid_grant', error_description: 'revoked' },
    }))
    try {
      const dir = home()
      await writeConnectCredentials(dir, {
        ...baseSession(),
        origin: as.url,
        tokenEndpoint: `${as.url}/token`,
      })
      expect(await readConnectAccessToken(dir)).toBeNull()
    } finally {
      await as.close()
    }
  })

  it('does not refresh while the access token still satisfies minTtl', async () => {
    const as = await startFakeAs()
    serveAs(as)
    try {
      const dir = home()
      await writeConnectCredentials(dir, {
        ...baseSession(),
        origin: as.url,
        tokenEndpoint: `${as.url}/token`,
        tokens: {
          accessToken: 'at_live',
          tokenType: 'Bearer',
          expiresAt: Math.floor(Date.now() / 1000) + 900,
        },
      })
      expect(await readConnectAccessToken(dir)).toMatchObject({
        accessToken: 'at_live',
      })
      expect(as.calls.filter((call) => call.path === '/token')).toHaveLength(0)
    } finally {
      await as.close()
    }
  })
})

describe('credential file shapes', () => {
  it('keeps legacy keys readable inside a version-2 file', async () => {
    const dir = home()
    await writeCredentials(dir, {
      apiKey: '876_sk_legacy',
      apiUrl: 'https://api.test',
      projectsApiUrl: 'https://p.test',
      organizationId: 'org_1',
      userId: 'user_1',
      projectKey: 'LEGACY',
    })
    await writeConnectCredentials(dir, {
      origin: 'http://connect.test',
      clientId: 'projects-cli',
      organizationId: 'org_new',
      tokenEndpoint: 'http://connect.test/token',
      issuedAt: 0,
      tokens: {
        accessToken: 'at_1',
        tokenType: 'Bearer',
        expiresAt: 9_999_999_999,
      },
    })
    const path = join(dir, '.config', '876', 'credentials.json')
    expect(statSync(path).mode & 0o777).toBe(0o600)
    const file = JSON.parse(readFileSync(path, 'utf8'))
    expect(file.version).toBe(2)
    expect(file.apiKey).toBe('876_sk_legacy')
    expect(file.connect.tokens.accessToken).toBe('at_1')
    // Pre-2.0 readers keep working with the preserved legacy fields.
    expect(await readCredentials(dir)).toMatchObject({
      apiKey: '876_sk_legacy',
      organizationId: 'org_1',
      projectKey: 'LEGACY',
    })
    const fileRead = await readCredentialsFile(dir)
    expect(fileRead?.version).toBe(2)
    expect(fileRead?.active).toBe('connect')
    expect(fileRead?.legacy?.apiKey).toBe('876_sk_legacy')
    expect(fileRead?.connect?.origin).toBe('http://connect.test')
    await writeCredentials(dir, {
      ...fileRead!.legacy!,
      projectsApiUrl: 'https://new.test',
    })
    expect(await readCredentialsFile(dir)).toMatchObject({
      active: 'login',
      legacy: { projectsApiUrl: 'https://new.test' },
      connect: { origin: 'http://connect.test' },
    })
  })

  it('reads a plain v1 file as version 1 without a connect session', async () => {
    const dir = home()
    await writeCredentials(dir, {
      apiKey: '876_sk_x',
      apiUrl: 'https://a',
      projectsApiUrl: 'https://p',
      organizationId: 'org',
      userId: '',
    })
    const file = await readCredentialsFile(dir)
    expect(file?.version).toBe(1)
    expect(file?.connect).toBeNull()
    expect(file?.legacy?.apiKey).toBe('876_sk_x')
  })
})

describe('doctor', () => {
  it('checks connect tokens without a platform key', async () => {
    const as = await startFakeAs()
    serveAs(as)
    const dir = home()
    try {
      const epoch = Math.floor(Date.now() / 1000)
      await writeConnectCredentials(dir, {
        origin: as.url,
        clientId: 'projects-cli',
        organizationId: 'org_1',
        projectsApiUrl: as.url,
        tokenEndpoint: `${as.url}/token`,
        issuedAt: epoch - 5,
        tokens: {
          accessToken: 'at_1',
          refreshToken: 'rt_1',
          tokenType: 'Bearer',
          expiresAt: epoch + 900,
        },
      })
      mkdirSync(join(dir, '.codex'))
      const checks = await runDoctor(envFor(dir), fetch, undefined, null, {
        env: {},
      })
      const names = checks.map((check) => check.name)
      expect(names).toEqual(
        expect.arrayContaining(['credentials', 'connect tokens', 'codex mcp'])
      )
      expect(names).not.toContain('platform key')
      expect(checks.find((check) => check.name === 'connect tokens')?.ok).toBe(
        true
      )
      // An expired token still passes the check while a refresh token exists;
      // refresh heals it at use time.
      const fakeNow = () => epoch + 3600
      const after = await runDoctor(envFor(dir), fetch, fakeNow, null, {
        env: {},
      })
      const tokensCheck = after.find((check) => check.name === 'connect tokens')
      expect(tokensCheck?.detail).toMatch(/refreshable/)
      expect(tokensCheck?.ok).toBe(true)
    } finally {
      await as.close()
    }
  })
})

describe('connect service credential', () => {
  it('serves the token header and rejects missing sessions', async () => {
    const credential = createConnectServiceCredential(async () => 'at_live')
    const headers = await credential.headersFor('projects')
    expect(headers.data).toEqual({ 'x-876-service-token': 'at_live' })
    expect(headers.error).toBeNull()
    const failing = createConnectServiceCredential(async () => null)
    const rejected = await failing.headersFor('projects')
    expect(rejected.data).toBeNull()
    expect(rejected.error?.code).toBe('service-auth/credential-rejected')
  })
})

it('loopback server answers exactly one callback', async () => {
  const server = await startLoopbackCallbackServer()
  expect(server.redirectUri).toBe(`http://127.0.0.1:${server.port}/callback`)
  // No waiter registered yet: the probe is answered with 503.
  const probe = await fetch(server.redirectUri)
  expect(probe.status).toBe(503)
  const wait = server.waitFor('state_1', 5000)
  const response = await fetch(`${server.redirectUri}?code=c1&state=state_1`)
  expect(response.status).toBe(200)
  expect(await wait).toEqual({ code: 'c1', state: 'state_1' })
  await server.close()
})
