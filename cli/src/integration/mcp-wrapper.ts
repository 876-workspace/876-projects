import { existsSync } from 'node:fs'
import { chmod, copyFile, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import {
  findOnPath,
  PROJECTS_MCP_BINARY,
  resolvedPath,
  WRAPPER_CHECKOUT_LINE,
  wrapperCheckout,
} from '../canonical.js'
import type { HostEnvironment } from '../env.js'

/** An MCP wrapper that starts another checkout than the installed `eight76`. */
export interface StrayMcpWrapper {
  path: string
  starts: string
  installed: string
}

export interface McpWrapperRepair extends StrayMcpWrapper {
  action: 'configured' | 'failed' | 'dry-run'
}

/** The installed wrappers of a name: the one on PATH and the default install. */
function installedWrappers(env: HostEnvironment, name: string): string[] {
  const paths = [
    findOnPath(name, env.pathDirs.join(env.pathSeparator)),
    join(env.homeDir, '.local', 'bin', name),
  ]
  return [...new Set(paths.filter((path) => path !== null))]
}

/**
 * Compares resolved checkout paths, never versions. Empty when the installed
 * `eight76` records no checkout, because there is nothing to compare with.
 */
export function strayMcpWrappers(env: HostEnvironment): StrayMcpWrapper[] {
  const installed = installedWrappers(env, 'eight76')
    .map(wrapperCheckout)
    .find((checkout) => checkout !== null)
  if (!installed) return []
  return installedWrappers(env, PROJECTS_MCP_BINARY).flatMap((path) => {
    const starts = wrapperCheckout(path)
    return starts && resolvedPath(starts) !== resolvedPath(installed)
      ? [{ path, starts, installed }]
      : []
  })
}

/** Points each stray wrapper at the installed checkout, keeping a backup. */
export async function repairMcpWrappers(
  env: HostEnvironment,
  options: { dryRun?: boolean } = {}
): Promise<McpWrapperRepair[]> {
  const repairs: McpWrapperRepair[] = []
  for (const stray of strayMcpWrappers(env)) {
    // A quote would end the recorded string; an unbuilt checkout cannot start.
    if (
      /['\n]/.test(stray.installed) ||
      !existsSync(join(stray.installed, 'mcp', 'dist', 'index.js'))
    ) {
      repairs.push({ ...stray, action: 'failed' })
    } else if (options.dryRun) {
      repairs.push({ ...stray, action: 'dry-run' })
    } else {
      const script = await readFile(stray.path, 'utf8')
      const staged = `${stray.path}.${process.pid}.tmp`
      await writeFile(
        staged,
        script.replace(
          WRAPPER_CHECKOUT_LINE,
          () => `recorded='${stray.installed}'`
        )
      )
      await chmod(staged, 0o755)
      await copyFile(stray.path, `${stray.path}.876-backup`)
      // A harness may start the wrapper at any time: never leave half a script.
      await rename(staged, stray.path)
      repairs.push({ ...stray, action: 'configured' })
    }
  }
  return repairs
}
