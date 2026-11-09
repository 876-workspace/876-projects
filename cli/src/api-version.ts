import { execFile } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

import {
  PROJECTS_CLIENT_CONTRACT,
  evaluateClientCompatibility,
} from '@876/projects/client-compat'

import { agentToolsBuildCommand } from './build-currency.js'

export interface ApiHealthMetadata {
  commit: string | null
  minClientContract: number | null
}

export interface McpBuildCurrency {
  mcpDir: string | null
  builtRevision: string | null
  originMain: string | null
  minClientContract: number | null
  clientContract: number
  stale: boolean
  warning: string | null
}

export async function apiHealthMetadata(
  baseUrl: string,
  fetchImpl: typeof fetch
): Promise<ApiHealthMetadata> {
  try {
    const response = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/health`, {
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return { commit: null, minClientContract: null }
    const headerMin = response.headers?.get?.('x-projects-min-client-contract')
    const parsedHeaderMin = headerMin ? Number.parseInt(headerMin, 10) : NaN
    const body: unknown = await response.json()
    if (typeof body !== 'object' || body === null || !('data' in body)) {
      return {
        commit: null,
        minClientContract: Number.isInteger(parsedHeaderMin)
          ? parsedHeaderMin
          : null,
      }
    }
    const data = body.data
    if (typeof data !== 'object' || data === null) {
      return {
        commit: null,
        minClientContract: Number.isInteger(parsedHeaderMin)
          ? parsedHeaderMin
          : null,
      }
    }
    const commit =
      'commit' in data && typeof data.commit === 'string' && data.commit
        ? data.commit
        : null
    const bodyMin =
      'minClientContract' in data &&
      typeof data.minClientContract === 'number' &&
      Number.isInteger(data.minClientContract)
        ? data.minClientContract
        : null
    return {
      commit,
      minClientContract:
        bodyMin ?? (Number.isInteger(parsedHeaderMin) ? parsedHeaderMin : null),
    }
  } catch {
    return { commit: null, minClientContract: null }
  }
}

/** Older deployments do not expose a commit; keep that distinction visible. */
export async function apiVersion(
  baseUrl: string,
  fetchImpl: typeof fetch
): Promise<string> {
  try {
    const response = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/health`, {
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

async function resolveMcpDir(
  homeDir: string,
  env: Record<string, string | undefined>
): Promise<string | null> {
  const rawCandidates = [
    env.PROJECTS_MCP_DIR?.trim(),
    env.PROJECTS_MCP_SOURCE?.trim(),
    env.PROJECTS_MCP_CHECKOUT?.trim(),
    join(homeDir, '.cache', '876-projects-mcp', 'checkout', 'mcp'),
    join(homeDir, 'projects', '876-projects', 'mcp'),
  ].filter((c): c is string => Boolean(c))

  for (const candidate of rawCandidates) {
    const subMcp = join(candidate, 'mcp')
    if (await pathExists(join(subMcp, 'package.json'))) return subMcp
    if (await pathExists(join(candidate, 'package.json'))) return candidate
    if (
      (await pathExists(join(candidate, 'dist', '.build-revision'))) ||
      (await pathExists(join(candidate, '.mcp-builds', 'current', 'REVISION')))
    )
      return candidate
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

export async function inspectMcpBuildCurrency(options: {
  homeDir: string
  env?: Record<string, string | undefined>
  apiBaseUrl?: string | null
  fetchImpl?: typeof fetch
}): Promise<McpBuildCurrency> {
  const env = options.env ?? process.env
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis)
  const mcpDir = await resolveMcpDir(options.homeDir, env)
  const builtRevision =
    env.PROJECTS_MCP_BUILD_REVISION?.trim() ||
    (mcpDir ? await readBuiltRevision(mcpDir) : null)
  const originMain = mcpDir ? await gitRevParse(mcpDir, 'origin/main') : null
  const health = options.apiBaseUrl
    ? await apiHealthMetadata(options.apiBaseUrl, fetchImpl)
    : { commit: null, minClientContract: null }

  const warnings: string[] = []
  if (
    builtRevision &&
    builtRevision !== 'dev' &&
    originMain &&
    !revisionsMatch(builtRevision, originMain)
  ) {
    warnings.push(
      `Built MCP revision (${builtRevision}) is behind checkout origin/main (${originMain}).`
    )
  }
  if (health.minClientContract !== null) {
    const compat = evaluateClientCompatibility(
      {
        name: 'projects-mcp',
        revision: builtRevision ?? 'dev',
        contract: PROJECTS_CLIENT_CONTRACT,
      },
      health.minClientContract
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
    minClientContract: health.minClientContract,
    clientContract: PROJECTS_CLIENT_CONTRACT,
    stale,
    warning,
  }
}
