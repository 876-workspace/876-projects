import { dirname } from 'node:path'

import {
  buildCommandFor,
  checkBuildCurrency,
  packageDirOf,
  type BuildCurrency,
} from '@876/projects/agent-tools/build-provenance'
import {
  PROJECTS_CLIENT_CONTRACT,
  clientIdentityHeaders,
  type ClientIdentity,
} from '@876/projects/client-compat'

/** Injected by tsup (see `tsup.config.ts`); undefined when run from source. */
declare const __MCP_BUILD_REVISION__: string | undefined

export const MCP_CLIENT_NAME = 'projects-mcp'
export const MCP_CLIENT_VERSION = '0.1.0'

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
    version: MCP_CLIENT_VERSION,
    revision: mcpBuildRevision(),
    contract: PROJECTS_CLIENT_CONTRACT,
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
