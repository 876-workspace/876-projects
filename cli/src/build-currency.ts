import { existsSync } from 'node:fs'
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
 * One stderr line when this CLI build is stale; null otherwise. It names the
 * checkout the running build came from. When the daemon keeps a separate
 * tools checkout built (`toolsRepo`), it points at reinstalling from there
 * rather than rebuilding a shared working checkout. A single currency check
 * (one `git` call pair), so it stays cheap on every command.
 */
export function staleCliBuildWarning(
  moduleUrl: string = import.meta.url,
  toolsRepo?: string
): string | null {
  const cliDir = packageDirOf(moduleUrl)
  if (!cliDir) return null
  const repoDir = dirname(cliDir)
  if (checkBuildCurrency(repoDir, cliDir).status !== 'stale') return null
  const fix =
    toolsRepo &&
    toolsRepo !== repoDir &&
    existsSync(join(toolsRepo, 'cli', 'dist', 'cli.js'))
      ? `run ${join(toolsRepo, 'scripts', 'agent-tools', 'install.sh')} to use the build the daemon keeps current`
      : `run: ${buildCommandFor(repoDir)}`
  return `eight76: this build from ${repoDir} is stale (its sources changed since it was built); ${fix}`
}

/** Command that rebuilds the CLI and MCP bundles; a generic form when the repository cannot be located. */
export function agentToolsBuildCommand(
  moduleUrl: string = import.meta.url
): string {
  const cliDir = packageDirOf(moduleUrl)
  return cliDir ? buildCommandFor(dirname(cliDir)) : 'pnpm agent-tools:build'
}
