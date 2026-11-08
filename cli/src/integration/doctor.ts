import { readFile, stat } from 'node:fs/promises'
import {
  formatBuildProvenance,
  type BuildCurrency,
} from '@876/projects/agent-tools/build-provenance'
import { apiVersion, inspectMcpBuildCurrency } from '../api-version.js'
import type { AgentToolsBuilds } from '../build-currency.js'

import type { HostEnvironment } from '../env.js'
import {
  credentialsPath,
  readCredentials,
  readCredentialsFile,
  validatePlatformKey,
} from './credentials.js'
import type { HookHarness } from './hook-normalize.js'
import {
  detectTargets,
  hasHooks,
  hasMcpEntry,
  mcpEntryProblem,
} from './setup.js'

export interface DoctorCheck {
  name: string
  ok: boolean
  detail: string
}

async function readOptional(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

const epochSeconds = () => Math.floor(Date.now() / 1000)

export async function runDoctor(
  env: HostEnvironment,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
  now: () => number = epochSeconds,
  /** Build currency to report; `eight76 doctor` passes it, `connect` does not. */
  builds: AgentToolsBuilds | null = null
): Promise<DoctorCheck[]> {
  const checks: DoctorCheck[] = []
  const file = await readCredentialsFile(env.homeDir)
  const creds = file?.legacy ?? (await readCredentials(env.homeDir))
  const connect = file?.connect ?? null
  const path = credentialsPath(env.homeDir)
  if (!creds && !connect) {
    checks.push({
      name: 'credentials',
      ok: false,
      detail: `missing or incomplete (${path}); run eight76 connect (or eight76 login --org)`,
    })
  } else {
    let mode = ''
    try {
      mode = ((await stat(path)).mode & 0o777).toString(8)
    } catch {}
    checks.push({
      name: 'credentials',
      ok: mode === '600' || env.platform === 'win32',
      detail: mode === '600' ? path : `${path} has mode ${mode}, expected 600`,
    })
    if (connect) {
      // Hosted/self-hosted connect sessions carry access + refresh tokens;
      // a refreshable expired token still passes until refresh fails.
      const ttl = connect.tokens.expiresAt - now()
      const refreshable = Boolean(connect.tokens.refreshToken)
      const ok = !expired(ttl, refreshable)
      checks.push({
        name: 'connect tokens',
        ok,
        detail:
          ttl >= 0
            ? `access token valid for ${ttl}s`
            : refreshable
              ? 'expired; refreshable with the stored refresh token'
              : 'expired without a refresh token',
      })
      await reachabilityCheck(
        'connect origin',
        connect.projectsApiUrl ?? connect.origin
      )
    }
    if (creds) {
      const key = await validatePlatformKey(creds, fetchImpl)
      checks.push({
        name: 'platform key',
        ok: key.ok,
        detail: key.ok ? 'service-token exchange succeeded' : key.error,
      })
      await reachabilityCheck('projects api', creds.projectsApiUrl)
    }
  }
  const apiBaseUrl = connect
    ? (connect.projectsApiUrl ?? connect.origin)
    : creds
      ? creds.projectsApiUrl
      : (process.env.PROJECTS_API_URL?.trim() || null)
  const buildCurrency = await inspectMcpBuildCurrency({
    homeDir: env.homeDir,
    env: process.env,
    apiBaseUrl,
    fetchImpl,
  })
  if (buildCurrency.builtRevision !== null || buildCurrency.stale) {
    checks.push({
      name: 'mcp build',
      ok: !buildCurrency.stale,
      detail: buildCurrency.stale
        ? (buildCurrency.warning ?? 'stale MCP build')
        : `revision ${buildCurrency.builtRevision}${
            buildCurrency.originMain
              ? ` (origin/main ${buildCurrency.originMain})`
              : ''
          }`,
    })
  }
  if (builds) {
    for (const [name, currency] of [
      ['cli build provenance', builds.cli],
      ['mcp build provenance', builds.mcp],
    ] as const)
      checks.push({
        name,
        ok: isBuildOk(currency),
        detail: formatBuildProvenance(currency),
      })
  }
  const detected = await detectTargets(env)
  if (detected.length === 0)
    checks.push({ name: 'harnesses', ok: false, detail: 'none detected' })
  for (const { target } of detected) {
    if (!target.mcpFile) {
      checks.push({
        name: `${target.id} mcp`,
        ok: true,
        detail:
          'No verified MCP file integration; launcher process tracking only',
      })
      continue
    }
    const mcp = await readOptional(target.mcpFile(env.homeDir))
    const present = hasMcpEntry(target.id, mcp)
    const problem = present ? mcpEntryProblem(target.id, mcp) : null
    checks.push({
      name: `${target.id} mcp`,
      ok: present && problem === null,
      detail: !present
        ? 'entry missing; run eight76 setup'
        : problem
          ? `entry cannot launch (${problem}); run eight76 mcp sync to repair`
          : 'entry present',
    })
    if (target.hooks && target.hooksFile) {
      const hooks = await readOptional(target.hooksFile(env.homeDir))
      const ok = hasHooks(target.id as HookHarness, hooks)
      checks.push({
        name: `${target.id} hooks`,
        ok,
        detail: ok ? 'present' : 'missing; run eight76 setup',
      })
    }
  }
  return checks

  function expired(ttl: number, refreshable: boolean): boolean {
    return ttl < 0 && !refreshable
  }

  async function reachabilityCheck(name: string, baseUrl: string) {
    try {
      const response = await fetchImpl(baseUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(5000),
      })
      checks.push({
        name,
        ok: response.status < 500,
        detail: `${baseUrl} responded ${response.status}; API commit: ${await apiVersion(baseUrl, fetchImpl)}`,
      })
    } catch (error) {
      checks.push({
        name,
        ok: false,
        detail: `${baseUrl} unreachable: ${error instanceof Error ? error.message : 'error'}`,
      })
    }
  }
}

/** Current and installed-package builds pass; stale or missing ones need `agent-tools:build`. */
function isBuildOk(currency: BuildCurrency): boolean {
  return currency.status === 'current' || currency.status === 'unknown'
}

export const renderCheck = (c: DoctorCheck) =>
  `${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.detail}`
