import { constants } from 'node:fs'
import { access, readFile, realpath } from 'node:fs/promises'
import { join } from 'node:path'

import type { HostEnvironment } from '../env.js'

export async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path, constants.F_OK)
    return true
  } catch {
    return false
  }
}

/** A path segment of another tool's home, such as Grok's `~/.grok`. */
const OTHER_TOOL_DIR = /(?:^|[/\\])\.grok(?:-[^/\\]+)?(?=[/\\]|$)/

async function resolvesIntoOtherTool(candidate: string): Promise<boolean> {
  try {
    return OTHER_TOOL_DIR.test(await realpath(candidate))
  } catch {
    return false
  }
}

export async function findBinary(
  env: HostEnvironment,
  names: string[]
): Promise<string | null> {
  const suffixes =
    env.platform === 'win32'
      ? (env.pathExt ?? '.EXE;.CMD;.BAT')
          .split(';')
          .map((extension) => extension.trim().toLowerCase())
          .filter((extension) =>
            ['.exe', '.cmd', '.bat', '.com'].includes(extension)
          )
      : ['']
  // `cursor-agent` is Cursor. `agent` is also the name Grok installs, so it
  // is only a later choice, and only when it does not resolve into `.grok`.
  const cursorFirst = names.includes('cursor-agent')
  const passes = cursorFirst
    ? [['cursor-agent'], names.filter((name) => name !== 'cursor-agent')]
    : [names]
  for (const pass of passes) {
    for (const dir of env.pathDirs) {
      for (const name of pass) {
        for (const suffix of suffixes) {
          const candidate = join(dir, `${name}${suffix}`)
          try {
            await access(candidate, constants.X_OK)
          } catch {
            continue
          }
          if (name === 'agent' && (await resolvesIntoOtherTool(candidate)))
            continue
          return candidate
        }
      }
    }
  }
  return null
}

export async function readTextFile(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}
