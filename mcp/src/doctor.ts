import { execFile } from 'node:child_process'

import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'

import { createProjectsOperatorClient } from '@876/projects/operator'
import { createProjectsServiceCredential } from '@876/projects/service'

import {
  MCP_UPDATE_INSTRUCTION,
  MIN_CLIENT_VERSION_HEADER,
  evaluateClientCompatibility,
  parseClientVersion,
} from '@876/projects/client-compat'

import {
  describeBuildCurrency,
  describeBuildRecord,
  type BuildCurrency,
} from '@876/projects/agent-tools/build-provenance'

import {
  MCP_CLIENT_NAME,
  mcpBuildCurrency,
  mcpBuildRevision,
  mcpClientIdentity,
  mcpClientVersion,
} from './build-info.js'
import {
  ConfigError,
  hasWriteScope,
  validateConfig,
  type Config,
} from './config.js'

/** Most characters the six tool definitions may use (name, title, description, input schema). */
export const TOOL_SURFACE_BUDGET_CHARS = 8_000

export type ToolSurfaceSize = {
  toolCount: number
  /** Characters of every tool's name, title, description and input schema. */
  definitionChars: number
  outputSchemaChars: number
}

type ListedTool = {
  name: string
  title?: string
  description?: string
  inputSchema?: unknown
  outputSchema?: unknown
}

const jsonChars = (value: unknown) =>
  value == null ? 0 : JSON.stringify(value).length

/** The size the budget test and the doctor both hold against the budget. */
export function sizeOfTools(tools: readonly ListedTool[]): ToolSurfaceSize {
  const sum = (chars: (tool: ListedTool) => number) =>
    tools.reduce((total, tool) => total + chars(tool), 0)
  return {
    toolCount: tools.length,
    definitionChars: sum(
      (tool) =>
        tool.name.length +
        (tool.title ?? '').length +
        (tool.description ?? '').length +
        jsonChars(tool.inputSchema)
    ),
    outputSchemaChars: sum((tool) => jsonChars(tool.outputSchema)),
  }
}

/** Measure the tools a server built from this config advertises. */
export async function measureToolSurface(
  config: Config
): Promise<ToolSurfaceSize> {
  const { buildProjectsMcpServer } = await import('./server.js')
  const server = buildProjectsMcpServer(config)
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'doctor-surface', version: '1.0.0' })
  await client.connect(clientTransport)
  try {
    return sizeOfTools((await client.listTools()).tools)
  } finally {
    await client.close()
    await server.close()
  }
}

export type DoctorStatus =
  | 'ok'
  | 'current'
  | 'stale'
  | 'unknown'
  | 'configured'
  | 'missing'
  | 'failed'
  | 'skipped'
  | 'tracking-ready'
  | 'connected-read-only'

/**
 * What this MCP configuration can actually do. A reachable tenant is not
 * enough for implementation tracking: establishing Project/Issue/Run/
 * Execution lineage needs write scope; without it the server is read-only.
 */
export type DoctorCapability = 'tracking-ready' | 'connected-read-only'

export type DoctorCheck = {
  name: string
  status: DoctorStatus
  detail?: string
}

export type DoctorResult = {
  checks: DoctorCheck[]
  ready: boolean
  summary: string
}

export type DoctorDeps = {
  env: Record<string, string | undefined>
  probeAuthorizationRoute?: () => Promise<string | null>
  /** Minimum client version the API serves (from `/health`), or null if unknown. */
  fetchMinClientVersion?: (apiUrl: string) => Promise<string | null>
  /** Checkout's `origin/main` revision, or null if unavailable. */
  fetchOriginMainRevision?: () => Promise<string | null>
  pnpmVersion?: () => Promise<string | null>
  /** Source-hash currency of this bundle; defaults to the bundle on disk. */
  buildCurrency?: () => BuildCurrency
  /** Size of the advertised tool surface; defaults to building the server. */
  toolSurface?: (config: Config) => Promise<ToolSurfaceSize>
  retrieveTenant?: (
    apiUrl: string,
    organizationId: string
  ) => Promise<
    | { ok: true }
    | {
        ok: false
        code: string
        tenantMissing: boolean
        authFailed: boolean
      }
  >
}

function defaultFetchOriginMainRevision(
  env: Record<string, string | undefined>
): Promise<string | null> {
  const dir =
    env.PROJECTS_MCP_SOURCE?.trim() ||
    env.PROJECTS_MCP_CHECKOUT?.trim() ||
    env.PROJECTS_MCP_DIR?.trim() ||
    process.cwd()
  return new Promise((resolve) => {
    execFile(
      'git',
      ['-C', dir, 'rev-parse', '--short=12', 'origin/main'],
      { timeout: 5000 },
      (error, stdout) => {
        if (error) resolve(null)
        else resolve(stdout.trim() || null)
      }
    )
  })
}

function revisionsMatch(built: string, target: string): boolean {
  const cleanBuilt = built
    .trim()
    .replace(/-dirty$/, '')
    .toLowerCase()
  const cleanTarget = target
    .trim()
    .replace(/-dirty$/, '')
    .toLowerCase()
  if (!cleanBuilt || !cleanTarget) return false
  return (
    cleanBuilt.startsWith(cleanTarget) || cleanTarget.startsWith(cleanBuilt)
  )
}

function defaultPnpmVersion(): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('pnpm', ['--version'], { timeout: 10000 }, (error, stdout) => {
      if (error) resolve(null)
      else resolve(stdout.trim() || null)
    })
  })
}

type TenantProbe =
  | { ok: true }
  | {
      ok: false
      code: string
      tenantMissing: boolean
      authFailed: boolean
    }

async function defaultRetrieveTenant(
  apiUrl: string,
  organizationId: string,
  secretKey: string
): Promise<TenantProbe> {
  const client = createProjectsOperatorClient({
    baseUrl: apiUrl,
    client: mcpClientIdentity(),
    credential: createProjectsServiceCredential({
      secretKey,
      baseUrl: apiUrl,
    }),
  })
  const result = await client.tenants.retrieve(organizationId, {
    signal: AbortSignal.timeout(15000),
  })
  if (result.error === null && result.data) return { ok: true }
  const code = result.error?.code ?? 'projects/doctor-request-failed'
  const normalized = code.toLowerCase()
  return {
    ok: false,
    code,
    tenantMissing: normalized.includes('tenant'),
    authFailed:
      normalized.includes('service-auth') ||
      normalized.includes('unauthorized') ||
      normalized.includes('unauthenticated') ||
      normalized.includes('forbidden') ||
      normalized.includes('not-configured'),
  }
}

async function defaultFetchMinClientVersion(
  apiUrl: string
): Promise<string | null> {
  try {
    const response = await fetch(`${apiUrl.replace(/\/$/, '')}/health`, {
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) return null
    const headerMin = parseClientVersion(
      response.headers?.get?.(MIN_CLIENT_VERSION_HEADER)
    )
    const body: unknown = await response.json().catch(() => null)
    if (typeof body !== 'object' || body === null || !('data' in body))
      return headerMin
    const data = body.data
    if (typeof data !== 'object' || data === null) return headerMin
    const rawMin = 'minClientVersion' in data ? data.minClientVersion : null
    const bodyMin =
      typeof rawMin === 'string' ? parseClientVersion(rawMin) : null
    return bodyMin ?? headerMin
  } catch {
    return null
  }
}

function isSecretConfigured(env: Record<string, string | undefined>): boolean {
  return Boolean(
    env.API_876_SECRET_KEY?.trim() || env.PROJECTS_INTERNAL_KEY?.trim()
  )
}

/**
 * Non-secret diagnostics for the Projects MCP server. Reports present/missing
 * for every credential and classifies remote failures without ever printing
 * keys, tokens, headers, or payloads.
 */
export async function runDoctor(deps: DoctorDeps): Promise<DoctorResult> {
  const checks: DoctorCheck[] = []
  const pnpmVersion = deps.pnpmVersion ?? defaultPnpmVersion

  checks.push({ name: 'package', status: 'ok' })

  const currency = (deps.buildCurrency ?? mcpBuildCurrency)()
  // The status column already says current/stale/missing; the detail adds the
  // remedy (stale, unknown) and what the bundle records about itself.
  const buildDetail = [
    currency.status === 'stale' || currency.status === 'unknown'
      ? describeBuildCurrency(currency)
      : null,
    currency.info ? describeBuildRecord(currency.info) : null,
  ]
    .filter(Boolean)
    .join('; ')
  checks.push({
    name: 'build provenance',
    status: currency.status,
    ...(buildDetail ? { detail: buildDetail } : {}),
  })

  const pnpm = await pnpmVersion().catch(() => null)
  checks.push({
    name: 'pnpm',
    status: pnpm ? 'ok' : 'missing',
    ...(pnpm ? { detail: pnpm } : {}),
  })

  try {
    await import('./server.js')
    checks.push({ name: 'server module', status: 'ok' })
  } catch {
    checks.push({ name: 'server module', status: 'failed' })
  }

  checks.push({
    name:
      deps.env.LOCAL_SERVICE_KEY?.trim() && !deps.env.API_876_SECRET_KEY?.trim()
        ? 'LOCAL_SERVICE_KEY'
        : 'API_876_SECRET_KEY',
    status:
      isSecretConfigured(deps.env) || deps.env.LOCAL_SERVICE_KEY?.trim()
        ? 'configured'
        : 'missing',
  })
  checks.push({
    name: 'PROJECTS_ORGANIZATION_ID',
    status: deps.env.PROJECTS_ORGANIZATION_ID?.trim()
      ? 'configured'
      : 'missing',
  })

  let config
  try {
    config = validateConfig(deps.env)
  } catch (error) {
    const variable = error instanceof ConfigError ? error.variable : 'config'
    checks.push({
      name: 'config',
      status: 'failed',
      detail: variable,
    })
    return {
      checks,
      ready: false,
      summary: `not ready: ${variable} is missing or invalid`,
    }
  }
  checks.push({ name: 'config', status: 'ok' })
  const surface = await (deps.toolSurface ?? measureToolSurface)(config).catch(
    () => null
  )
  checks.push(
    surface
      ? {
          name: 'tools',
          status:
            surface.toolCount === 6 &&
            surface.definitionChars <= TOOL_SURFACE_BUDGET_CHARS
              ? 'ok'
              : 'failed',
          detail: `${surface.toolCount} (budget ${TOOL_SURFACE_BUDGET_CHARS.toLocaleString('en-US')} chars; current ${surface.definitionChars.toLocaleString('en-US')})`,
        }
      : { name: 'tools', status: 'failed', detail: 'could not be measured' }
  )

  const version = mcpClientVersion()
  const revision =
    deps.env.PROJECTS_MCP_BUILD_REVISION?.trim() || mcpBuildRevision()
  const originMain = await (
    deps.fetchOriginMainRevision ??
    (() => defaultFetchOriginMainRevision(deps.env))
  )().catch(() => null)
  const behindOriginMain =
    revision !== 'dev' &&
    originMain !== null &&
    !revisionsMatch(revision, originMain)
  checks.push({
    name: 'mcp build',
    status: behindOriginMain ? 'failed' : 'ok',
    detail: behindOriginMain
      ? `revision ${revision} differs from origin/main (${originMain}), version ${version}`
      : `version ${version}, revision ${revision}`,
  })
  if (behindOriginMain) {
    return {
      checks,
      ready: false,
      summary: `not ready: stale MCP build (revision ${revision} != origin/main ${originMain}). ${MCP_UPDATE_INSTRUCTION}`,
    }
  }
  const minVersion = await (
    deps.fetchMinClientVersion ?? defaultFetchMinClientVersion
  )(config.apiUrl).catch(() => null)
  if (minVersion === null) {
    checks.push({
      name: 'client compatibility',
      status: 'skipped',
      detail: 'API does not report a minimum client version',
    })
  } else {
    const compatibility = evaluateClientCompatibility(
      {
        version,
        name: MCP_CLIENT_NAME,
        revision,
      },
      minVersion
    )
    if (compatibility.status === 'unsupported') {
      checks.push({
        name: 'client compatibility',
        status: 'failed',
        detail: compatibility.message,
      })
      return {
        checks,
        ready: false,
        summary: `not ready: stale MCP build. ${compatibility.message}`,
      }
    }
    checks.push({ name: 'client compatibility', status: 'ok' })
  }

  const retrieveTenant =
    deps.retrieveTenant ??
    ((apiUrl: string, organizationId: string) =>
      defaultRetrieveTenant(apiUrl, organizationId, config.secretKey))

  try {
    const remote = await retrieveTenant(config.apiUrl, config.organizationId)
    if (remote.ok) {
      checks.push({ name: 'token exchange', status: 'ok' })
      checks.push({ name: 'Projects API', status: 'ok' })
      checks.push({ name: 'tenant', status: 'ok' })

      const probeAuthorizationRoute =
        deps.probeAuthorizationRoute ??
        (async () => {
          const client = createProjectsOperatorClient({
            baseUrl: config.apiUrl,
            client: mcpClientIdentity(),
            credential: createProjectsServiceCredential({
              secretKey: config.secretKey,
              baseUrl: config.apiUrl,
            }),
          })
          // A read-only missing-session response proves the route exists;
          // unlike tenant connectivity it detects a stale deployed API.
          const result = await client.delivery.sessions.currentAuthorization(
            config.organizationId,
            'hses_capability_probe',
            'iss_capability_probe',
            { signal: AbortSignal.timeout(15000) }
          )
          return result.error?.code ?? null
        })
      const authorizationCode = await probeAuthorizationRoute()
      const authorizationAvailable =
        authorizationCode === null ||
        authorizationCode === 'projects/harness-session-not-found'
      checks.push({
        name: 'session authorization route',
        status: authorizationAvailable ? 'ok' : 'failed',
        ...(!authorizationAvailable ? { detail: authorizationCode } : {}),
      })
      if (!authorizationAvailable)
        return {
          checks,
          ready: false,
          summary:
            authorizationCode === 'projects/not-found'
              ? 'not ready: deployed Projects API lacks session authorization; deploy a compatible API build'
              : 'not ready: session authorization probe failed',
        }

      const writeScope = hasWriteScope(config)
      checks.push({
        name: 'write scope',
        status: writeScope ? 'ok' : 'failed',
        ...(!writeScope ? { detail: 'projects:write' } : {}),
      })
      const capability: DoctorCapability = writeScope
        ? 'tracking-ready'
        : 'connected-read-only'
      checks.push({ name: 'capability', status: capability })
      if (capability === 'tracking-ready')
        return { checks, ready: true, summary: 'ready (tracking-ready)' }
      return {
        checks,
        ready: false,
        summary: `connected (${capability}): projects:write scope is missing`,
      }
    }
    if (remote.authFailed) {
      checks.push({
        name: 'token exchange',
        status: 'failed',
        detail: remote.code,
      })
      checks.push({ name: 'Projects API', status: 'skipped' })
      checks.push({ name: 'tenant', status: 'skipped' })
      return {
        checks,
        ready: false,
        summary: `not ready: service-token exchange failed (${remote.code})`,
      }
    }
    checks.push({ name: 'token exchange', status: 'ok' })
    if (remote.tenantMissing) {
      checks.push({ name: 'Projects API', status: 'ok' })
      checks.push({ name: 'tenant', status: 'failed', detail: remote.code })
      return {
        checks,
        ready: false,
        summary: `not ready: organization has no Projects tenant (${remote.code})`,
      }
    }
    checks.push({
      name: 'Projects API',
      status: 'failed',
      detail: remote.code,
    })
    checks.push({ name: 'tenant', status: 'skipped' })
    return {
      checks,
      ready: false,
      summary: `not ready: Projects API unreachable (${remote.code})`,
    }
  } catch {
    checks.push({ name: 'token exchange', status: 'failed' })
    checks.push({ name: 'Projects API', status: 'skipped' })
    checks.push({ name: 'tenant', status: 'skipped' })
    return { checks, ready: false, summary: 'not ready: remote check failed' }
  }
}

export function formatDoctor(result: DoctorResult): string {
  const lines = ['Projects MCP doctor', '']
  for (const check of result.checks) {
    const label = `${check.name} ${'.'.repeat(Math.max(2, 26 - check.name.length))} ${check.status}`
    lines.push(
      check.detail && (check.status !== 'ok' || check.name === 'tools')
        ? `${label} (${check.detail})`
        : label
    )
  }
  lines.push('', result.summary)
  return lines.join('\n')
}
