import { existsSync } from 'node:fs'
import { mkdir, readdir, readlink, rm, symlink } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'

import { guardTools } from '../guard/signatures.js'

/** Where the daemon keeps the guard links it puts on every worker's PATH. */
export const guardBinDir = (homeDir: string) =>
  join(homeDir, '.876', 'guard-bin')

/** The guard script shipped next to the daemon's entry (`dist/guard.sh`), when it is there. */
export function guardScriptBeside(
  entry: string,
  exists: (path: string) => boolean = existsSync
): string | null {
  const script = join(dirname(entry), 'guard.sh')
  return exists(script) ? script : null
}

/**
 * Links every guarded tool name in `dir` to `script`, replacing links that
 * point elsewhere and removing links for tools no longer guarded. Anything
 * in `dir` that is not a link is left alone.
 */
export async function installGuardBin(
  dir: string,
  script: string,
  tools: readonly string[] = guardTools()
): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o755 })
  const wanted = new Set(tools)
  for (const name of await readdir(dir)) {
    if (wanted.has(name)) continue
    const target = await readlink(join(dir, name)).catch(() => null)
    if (target !== null) await rm(join(dir, name), { force: true })
  }
  for (const tool of wanted) {
    const link = join(dir, tool)
    const target = await readlink(link).catch(() => null)
    if (target === script) continue
    await rm(link, { force: true })
    await symlink(script, link)
  }
}

/** `path` with `binDir` first, appearing once. */
export function guardedPath(path: string, binDir: string): string {
  const rest = path.split(delimiter).filter((entry) => entry && entry !== binDir)
  return [binDir, ...rest].join(delimiter)
}
