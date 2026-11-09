import { dirname, join } from 'node:path'

import {
  buildCommandFor,
  checkBuildCurrency,
  packageDirOf,
  type BuildCurrency,
} from '@876/projects/agent-tools/build-provenance'

export interface AgentToolsBuilds {
  repoDir: string
  cli: BuildCurrency
  mcp: BuildCurrency
}

/**
 * Currency of the prebuilt CLI and MCP bundles next to this module. Never
 * builds. Null when the package directory cannot be located.
 */
export function inspectAgentToolsBuilds(
  moduleUrl: string = import.meta.url
): AgentToolsBuilds | null {
  const cliDir = packageDirOf(moduleUrl)
  if (!cliDir) return null
  const repoDir = dirname(cliDir)
  return {
    repoDir,
    cli: checkBuildCurrency(repoDir, cliDir),
    mcp: checkBuildCurrency(repoDir, join(repoDir, 'mcp')),
  }
}

/**
 * One stderr line when this CLI build is stale; null otherwise. A single
 * currency check (one `git` call pair), so it stays cheap on every command.
 */
export function staleCliBuildWarning(
  moduleUrl: string = import.meta.url
): string | null {
  const cliDir = packageDirOf(moduleUrl)
  if (!cliDir) return null
  const repoDir = dirname(cliDir)
  return checkBuildCurrency(repoDir, cliDir).status === 'stale'
    ? `eight76: this build is stale (sources changed since it was built); run: ${buildCommandFor(repoDir)}`
    : null
}

/** Command that rebuilds the CLI and MCP bundles; a generic form when the repository cannot be located. */
export function agentToolsBuildCommand(
  moduleUrl: string = import.meta.url
): string {
  const cliDir = packageDirOf(moduleUrl)
  return cliDir ? buildCommandFor(dirname(cliDir)) : 'pnpm agent-tools:build'
}
