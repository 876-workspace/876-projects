import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import {
  buildCommandFor,
  checkBuildCurrency,
  packageDirOf,
  type BuildCurrency,
} from '@876/projects/agent-tools/build-provenance'
import {
  MIN_CLIENT_VERSION,
  clientIdentityHeaders,
  parseClientVersion,
  type ClientIdentity,
} from '@876/projects/client-compat'

/** Injected by tsup (see `tsup.config.ts`); undefined when run from source. */
declare const __MCP_BUILD_REVISION__: string | undefined
declare const __MCP_CLIENT_VERSION__: string | undefined

export const MCP_CLIENT_NAME = 'projects-mcp'

/** Package version baked in at build time or read from `mcp/package.json` from source. */
export function mcpClientVersion(): string {
  if (typeof __MCP_CLIENT_VERSION__ === 'string') {
    const parsed = parseClientVersion(__MCP_CLIENT_VERSION__)
    if (parsed) return parsed
  }
  const pkgDir = packageDirOf(import.meta.url)
  if (pkgDir) {
    try {
      const pkg = JSON.parse(
        readFileSync(join(pkgDir, 'package.json'), 'utf8')
      ) as { version?: unknown }
      const parsed =
        typeof pkg.version === 'string' ? parseClientVersion(pkg.version) : null
      if (parsed) return parsed
    } catch {
      // Unreadable package manifest falls back to minimum version.
    }
  }
  return MIN_CLIENT_VERSION
}

/**
 * Git revision this MCP was built from. The launcher passes
 * `PROJECTS_MCP_BUILD_REVISION`; otherwise tsup records `git rev-parse HEAD`
 * (suffixed `-dirty` with local changes). Source runs report `dev`.
 */
export function mcpBuildRevision(): string {
  if (
    typeof __MCP_BUILD_REVISION__ === 'string' &&
    __MCP_BUILD_REVISION__.length > 0
  )
    return __MCP_BUILD_REVISION__
  const envRevision = process.env.PROJECTS_MCP_BUILD_REVISION?.trim()
  return envRevision && envRevision.length > 0 ? envRevision : 'dev'
}

export function mcpClientIdentity(): ClientIdentity {
  return {
    name: MCP_CLIENT_NAME,
    version: mcpClientVersion(),
    revision: mcpBuildRevision(),
  }
}

/** Headers every MCP request to the API carries so a stale build is detected. */
export function mcpIdentityHeaders(): Record<string, string> {
  return clientIdentityHeaders(mcpClientIdentity())
}

/**
 * Whether this MCP bundle still matches the sources next to it. Never builds;
 * `unknown` for an installed package or when the package cannot be located.
 */
export function mcpBuildCurrency(
  moduleUrl: string = import.meta.url
): BuildCurrency & { repoDir: string | null } {
  const pkgDir = packageDirOf(moduleUrl)
  if (!pkgDir)
    return { status: 'unknown', reason: 'package not found', repoDir: null }
  const repoDir = dirname(pkgDir)
  return { ...checkBuildCurrency(repoDir, pkgDir), repoDir }
}

/** One stderr line for a stale bundle, or null. */
export function mcpStaleBuildWarning(
  moduleUrl: string = import.meta.url
): string | null {
  const currency = mcpBuildCurrency(moduleUrl)
  return currency.status === 'stale' && currency.repoDir
    ? `876 Projects MCP: this build is stale (sources changed since it was built); run: ${buildCommandFor(currency.repoDir)}`
    : null
}
