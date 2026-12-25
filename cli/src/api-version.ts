import { projectsFetch } from '@876/projects/request-timeout'
import { execFile } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

import {
  MIN_CLIENT_VERSION_HEADER,
  evaluateClientCompatibility,
  parseClientVersion,
} from '@876/projects/client-compat'

import { agentToolsBuildCommand } from './build-currency.js'

export interface ApiHealthMetadata {
  commit: string | null
  minClientVersion: string | null
}

export interface McpBuildCurrency {
  mcpDir: string | null
  builtRevision: string | null
  originMain: string | null
  minClientVersion: string | null
  clientVersion: string | null
  stale: boolean
  warning: string | null
}

export async function apiHealthMetadata(
  baseUrl: string,
  fetchImpl: typeof fetch
): Promise<ApiHealthMetadata> {
  try {
    const response = await projectsFetch(fetchImpl)(`${baseUrl.replace(/\/$/, '')}/health`, {
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return { commit: null, minClientVersion: null }
    const headerMin = parseClientVersion(
      response.headers?.get?.(MIN_CLIENT_VERSION_HEADER) ?? undefined
    )
    const body: unknown = await response.json()
    if (typeof body !== 'object' || body === null || !('data' in body)) {
      return {
        commit: null,
        minClientVersion: headerMin,
      }
    }
    const data = body.data
    if (typeof data !== 'object' || data === null) {
      return {
        commit: null,
        minClientVersion: headerMin,
      }
    }
    const commit =
      'commit' in data && typeof data.commit === 'string' && data.commit
        ? data.commit
        : null
    const bodyMin =
      'minClientVersion' in data && typeof data.minClientVersion === 'string'
        ? parseClientVersion(data.minClientVersion)
        : null
    return {
      commit,
      minClientVersion: bodyMin ?? headerMin,
    }
  } catch {
    return { commit: null, minClientVersion: null }
  }
}

/** Older deployments do not expose a commit; keep that distinction visible. */
export async function apiVersion(
  baseUrl: string,
  fetchImpl: typeof fetch
): Promise<string> {
  try {
    const response = await projectsFetch(fetchImpl)(`${baseUrl.replace(/\/$/, '')}/health`, {
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return 'unknown'
    const body: unknown = await response.json()
    if (typeof body !== 'object' || body === null || !('data' in body))
      return 'unknown'
    const data = body.data
    if (typeof data !== 'object' || data === null || !('commit' in data))
      return 'unknown (API does not report a commit)'
    return typeof data.commit === 'string' && data.commit
      ? data.commit
      : 'unknown (commit not configured)'
  } catch {
    return 'unknown (health check unavailable)'
  }
}

async function readTrimmed(path: string): Promise<string | null> {
  try {
    const value = (await readFile(path, 'utf8')).trim()
    return value.length > 0 ? value : null
  } catch {
    return null
  }
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

function gitRevParse(dir: string, ref: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['-C', dir, 'rev-parse', '--short=12', ref],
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

async function resolveMcpCandidate(candidate: string): Promise<string | null> {
  const subMcp = join(candidate, 'mcp')
  if (await pathExists(join(subMcp, 'package.json'))) return subMcp
  if (await pathExists(join(candidate, 'package.json'))) return candidate
  if (
    (await pathExists(join(candidate, 'dist', '.build-revision'))) ||
    (await pathExists(join(candidate, '.mcp-builds', 'current', 'REVISION')))
  )
    return candidate
  return null
}

async function resolveMcpDir(
  homeDir: string,
  env: Record<string, string | undefined>
): Promise<string | null> {
  const rawCandidates = [
    env.PROJECTS_MCP_DIR?.trim(),
    env.PROJECTS_REPO_DIR?.trim(),
    env.PROJECTS_MCP_SOURCE?.trim(),
    env.PROJECTS_MCP_CHECKOUT?.trim(),
    join(homeDir, '.cache', '876-projects-mcp', 'checkout', 'mcp'),
    join(homeDir, 'projects', '876-projects', 'mcp'),
  ].filter((c): c is string => Boolean(c))

  for (const candidate of rawCandidates) {
    const resolved = await resolveMcpCandidate(candidate)
    if (resolved) return resolved
  }
  return null
}

async function readBuiltRevision(mcpDir: string): Promise<string | null> {
  const fromDist = await readTrimmed(join(mcpDir, 'dist', '.build-revision'))
  if (fromDist) return fromDist
  const fromSnapshot =
    (await readTrimmed(join(mcpDir, '.mcp-builds', 'current', 'REVISION'))) ??
    (await readTrimmed(
      join(mcpDir, '.mcp-builds', 'current', '.build-revision')
    ))
  if (fromSnapshot) return fromSnapshot
  if (await pathExists(join(mcpDir, 'dist', 'index.js'))) {
    return await gitRevParse(mcpDir, 'HEAD')
  }
  return null
}

async function readMcpClientVersion(mcpDir: string): Promise<string | null> {
  const raw = await readTrimmed(join(mcpDir, 'package.json'))
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as { version?: unknown }
    return typeof parsed.version === 'string'
      ? parseClientVersion(parsed.version)
      : null
  } catch {
    return null
  }
}

async function revisionContainsTarget(
  dir: string,
  builtRevision: string,
  targetRef: string
): Promise<boolean> {
  const cleanBuilt = builtRevision.trim().replace(/-dirty$/, '')
  if (!cleanBuilt) return false
  const targetRev = await gitRevParse(dir, targetRef)
  if (targetRev && revisionsMatch(cleanBuilt, targetRev)) return true
  return new Promise((resolve) => {
    execFile(
      'git',
      ['-C', dir, 'merge-base', '--is-ancestor', targetRef, cleanBuilt],
      { timeout: 5000 },
      (error) => resolve(!error)
    )
  })
}

export async function inspectMcpBuildCurrency(options: {
  homeDir: string
  env?: Record<string, string | undefined>
  /** Checkout the running command belongs to; when set, other checkouts are ignored. */
  repoDir?: string | null
  apiBaseUrl?: string | null
  fetchImpl?: typeof fetch
}): Promise<McpBuildCurrency> {
  const env = options.env ?? process.env
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis)
  const mcpDir = options.repoDir
    ? await resolveMcpCandidate(options.repoDir)
    : await resolveMcpDir(options.homeDir, env)
  const builtRevision =
    env.PROJECTS_MCP_BUILD_REVISION?.trim() ||
    (mcpDir ? await readBuiltRevision(mcpDir) : null)
  const clientVersion = mcpDir ? await readMcpClientVersion(mcpDir) : null
  const originMain = mcpDir ? await gitRevParse(mcpDir, 'origin/main') : null
  const health = options.apiBaseUrl
    ? await apiHealthMetadata(options.apiBaseUrl, fetchImpl)
    : { commit: null, minClientVersion: null }

  const warnings: string[] = []
  if (
    mcpDir &&
    builtRevision &&
    builtRevision !== 'dev' &&
    originMain &&
    !(await revisionContainsTarget(mcpDir, builtRevision, 'origin/main'))
  ) {
    warnings.push(
      `Built MCP revision (${builtRevision}) is behind checkout origin/main (${originMain}).`
    )
  }
  if (health.minClientVersion !== null && clientVersion !== null) {
    const compat = evaluateClientCompatibility(
      {
        name: 'projects-mcp',
        version: clientVersion,
        ...(builtRevision ? { revision: builtRevision } : {}),
      },
      health.minClientVersion
    )
    if (compat.status === 'unsupported') {
      warnings.push(compat.message)
    }
  }
  const stale = warnings.length > 0
  const warning = stale
    ? `${warnings.join(' ')} Rebuild the agent tools with: ${agentToolsBuildCommand()}`
    : null
  return {
    mcpDir,
    builtRevision,
    originMain,
    minClientVersion: health.minClientVersion,
    clientVersion,
    stale,
    warning,
  }
}
