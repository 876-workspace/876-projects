import { spawn } from 'node:child_process'

import type { HostEnvironment } from '../env.js'
import {
  DEFAULT_CLIENT_ID,
  authorizationUrl,
  createPkcePair,
  discoverConnectEndpoints,
  exchangeAuthorizationCode,
  pollDeviceAuthorization,
  randomState,
  requestDeviceAuthorization,
  startLoopbackCallbackServer,
  type ConnectDiscovery,
  type TokenSet,
} from './connect-oauth.js'
import { writeConnectCredentials, type ConnectSession } from './credentials.js'
import { runDoctor, renderCheck, type DoctorCheck } from './doctor.js'
import type { IntegrationIo } from './commands.js'
import { detectTargets, mcpLaunch, resolveCli, setupTarget } from './setup.js'

/**
 * `eight76 connect`: one browser login for every harness.
 *
 * 1. Discover the authorization server at
 *    `<origin>/.well-known/oauth-authorization-server` (RFC 8414).
 * 2. Sign in: authorization code + PKCE (RFC 7636) on a 127.0.0.1 loopback
 *    callback, or the RFC 8628 device grant with `--device` / headless
 *    machines. Platform keys are never requested.
 * 3. Configure every detected harness non-interactively (existing setup).
 * 4. Print the doctor summary and exit accordingly.
 */

/** Scopes requested for harness connect sessions. */
export const CONNECT_SCOPE = 'projects.mcp projects.sessions offline_access'

export interface ConnectOptions {
  fetch?: typeof fetch
  now?: () => number
  /** Awaitable delay between device polls; injectable so tests never sleep. */
  delay?: (ms: number) => Promise<void>
  openBrowser?: (url: string) => void
  /** Interval growth applied per slow_down; injectable for tests. */
  slowDownPenaltyMs?: number
  callbackTimeoutMs?: number
  scope?: string
}

export interface ConnectSetupResult {
  id: string
  name: string
  mcp: string
  hooks: string
}

export interface ConnectSummary {
  origin: string
  mode: 'browser' | 'device'
  credentialsPath: string | null
  organizationId?: string
  projectKey?: string
  setup: ConnectSetupResult[]
  doctor: DoctorCheck[]
  ok: boolean
  /** Present on authorization failure (`CONNECT` flow aborted). */
  error?: string
}

function flagValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  return index >= 0 ? args[index + 1] : undefined
}

function sessionFromTokens(
  origin: string,
  discovery: ConnectDiscovery,
  tokens: TokenSet,
  nowMs: number
): ConnectSession {
  return {
    origin,
    clientId: discovery.clientId ?? DEFAULT_CLIENT_ID,
    ...(tokens.context.userId ? { userId: tokens.context.userId } : {}),
    ...(tokens.context.deviceId ? { deviceId: tokens.context.deviceId } : {}),
    ...(tokens.context.organizationId
      ? { organizationId: tokens.context.organizationId }
      : {}),
    ...(tokens.context.organizationName
      ? { organizationName: tokens.context.organizationName }
      : {}),
    ...(tokens.context.projectId
      ? { projectId: tokens.context.projectId }
      : {}),
    ...(tokens.context.projectKey
      ? { projectKey: tokens.context.projectKey }
      : {}),
    ...(discovery.projectsApiUrl
      ? { projectsApiUrl: discovery.projectsApiUrl }
      : {}),
    tokenEndpoint: discovery.endpoints.tokenEndpoint,
    issuedAt: Math.floor(nowMs / 1000),
    tokens: {
      accessToken: tokens.accessToken,
      ...(tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {}),
      tokenType: tokens.tokenType,
      ...(tokens.scope ? { scope: tokens.scope } : {}),
      expiresAt: tokens.expiresAt,
    },
  }
}

async function configureHarnesses(
  env: HostEnvironment,
  io: IntegrationIo,
  human: boolean
): Promise<ConnectSetupResult[]> {
  const detected = await detectTargets(env, io.env)
  const cli = await resolveCli(env, null)
  const launch = mcpLaunch(null)
  const results: ConnectSetupResult[] = []
  for (const { target } of detected) {
    try {
      const result = await setupTarget(target, env, { cli, launch })
      results.push({
        id: result.id,
        name: result.name,
        mcp: result.mcp,
        hooks: result.hooks,
      })
      if (human)
        io.log(`ok   ${result.name}: mcp ${result.mcp}, hooks ${result.hooks}`)
    } catch (error) {
      results.push({
        id: target.id,
        name: target.name,
        mcp: 'failed',
        hooks: 'n/a',
      })
      if (human)
        io.log(
          `FAIL ${target.name}: ${
            error instanceof Error ? error.message : 'setup failed'
          }`
        )
    }
  }
  return results
}

export function connectErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'authorization failed'
}

/** Best-effort browser launch; the URL is always printed as a backup. */
export function defaultOpenBrowser(url: string): void {
  try {
    const command =
      process.platform === 'darwin'
        ? 'open'
        : process.platform === 'win32'
          ? 'cmd'
          : 'xdg-open'
    const args = command === 'cmd' ? ['/c', 'start', '/b', url] : [url]
    const child = spawn(command, args, { detached: true, stdio: 'ignore' })
    child.unref()
  } catch {
    // Headless openers fail silently; the URL is still printed for the user.
  }
}

export async function commandConnect(
  args: string[],
  env: HostEnvironment,
  io: IntegrationIo,
  options: ConnectOptions = {}
): Promise<number> {
  const json = args.includes('--json')
  const summary: ConnectSummary = {
    origin: '',
    mode: 'browser',
    credentialsPath: null,
    setup: [],
    doctor: [],
    ok: false,
  }
  const outSummary = () => {
    if (json) io.log(JSON.stringify(summary, null, 2))
  }
  const fail = (message: string): number => {
    summary.error = message
    outSummary()
    io.log(`FAIL ${message}`)
    return 1
  }
  const finish = (): number => {
    summary.ok =
      summary.credentialsPath !== null &&
      summary.setup.every((result) => result.mcp !== 'failed') &&
      summary.doctor.every((check) => check.ok)
    outSummary()
    return summary.ok ? 0 : 1
  }
  const originArg = args.includes('--url')
    ? flagValue(args, '--url')
    : io.env.PROJECTS_CONNECT_ISSUER_URL?.trim() || io.env.PROJECTS_WEB_URL
  const origin = originArg?.trim().replace(/\/+$/, '')
  if (!origin || origin.startsWith('--'))
    return fail(
      'Connect requires an issuer URL (--url or PROJECTS_CONNECT_ISSUER_URL). For service login run eight76 login --url <Projects API URL> --org <id>.'
    )
  summary.origin = origin
  const forceDevice = args.includes('--device') || !io.stdinIsTTY
  summary.mode = forceDevice ? 'device' : 'browser'
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis)

  let discovery: ConnectDiscovery | null = null
  try {
    discovery = await discoverConnectEndpoints(origin, fetchImpl)
  } catch (error) {
    return fail(
      `${connectErrorMessage(error)}. For service login run eight76 login --org <id> --url <Projects API URL>.`
    )
  }
  const clientId = discovery.clientId ?? DEFAULT_CLIENT_ID
  const scope = options.scope ?? CONNECT_SCOPE

  let tokens: TokenSet
  try {
    if (forceDevice) {
      const authorization = await requestDeviceAuthorization(
        { endpoints: discovery.endpoints, clientId, scope },
        fetchImpl,
        options.now
      )
      const nowMs = options.now?.() ?? Date.now()
      const openUrl =
        authorization.verificationUriComplete ?? authorization.verificationUri
      ;(options.openBrowser ?? defaultOpenBrowser)(openUrl)
      if (!json)
        io.log(
          `Open ${openUrl} and approve code ${authorization.userCode} (expires in ${Math.round(
            (authorization.expiresAtMs - nowMs) / 1000
          )}s)`
        )
      tokens = await pollDeviceAuthorization(
        {
          endpoints: discovery.endpoints,
          clientId,
          deviceCode: authorization.deviceCode,
          intervalMs: authorization.intervalMs,
          expiresAtMs: authorization.expiresAtMs,
        },
        {
          fetchImpl,
          now: options.now,
          delay: options.delay,
          slowDownPenaltyMs: options.slowDownPenaltyMs,
        }
      )
    } else {
      const loopback = await startLoopbackCallbackServer()
      const { verifier, challenge } = createPkcePair()
      const state = randomState()
      const authUrl = authorizationUrl({
        endpoints: discovery.endpoints,
        clientId,
        redirectUri: loopback.redirectUri,
        state,
        challenge,
        scope,
      })
      ;(options.openBrowser ?? defaultOpenBrowser)(authUrl)
      if (!json) io.log(`Open ${authUrl} to sign in and approve this device`)
      try {
        const granted = await loopback.waitFor(
          state,
          options.callbackTimeoutMs ?? 5 * 60_000
        )
        tokens = await exchangeAuthorizationCode(
          {
            endpoints: discovery.endpoints,
            clientId,
            code: granted.code,
            codeVerifier: verifier,
            redirectUri: loopback.redirectUri,
          },
          fetchImpl,
          options.now
        )
      } finally {
        await loopback.close()
      }
    }
  } catch (error) {
    return fail(connectErrorMessage(error))
  }

  const session = sessionFromTokens(
    origin,
    discovery,
    tokens,
    options.now?.() ?? Date.now()
  )
  summary.credentialsPath = await writeConnectCredentials(env.homeDir, session)
  if (!json)
    io.log(`ok   signed in; credentials written to ${summary.credentialsPath}`)
  if (session.organizationId) summary.organizationId = session.organizationId
  if (session.projectKey) summary.projectKey = session.projectKey
  summary.setup = await configureHarnesses(env, io, !json)
  summary.doctor = await runDoctor(env, fetchImpl, options.now, null, {
    env: io.env,
  })
  if (!json) for (const check of summary.doctor) io.log(renderCheck(check))
  return finish()
}
