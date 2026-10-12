import { constants } from 'node:fs'
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { PROJECTS_MCP_SERVER_NAME } from '../canonical.js'
import type { HostEnvironment } from '../env.js'

export async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path, constants.F_OK)
    return true
  } catch {
    return false
  }
}

export async function findBinary(
  env: HostEnvironment,
  names: string[]
): Promise<string | null> {
  const suffixes = env.platform === 'win32' ? ['.exe', '.cmd', ''] : ['']
  for (const dir of env.pathDirs) {
    for (const name of names) {
      for (const suffix of suffixes) {
        const candidate = join(dir, `${name}${suffix}`)
        try {
          await access(candidate, constants.X_OK)
          return candidate
        } catch {
          // Keep searching.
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

/** Recursively searches parsed JSON for a key matching the server name. */
export function jsonContainsServerName(value: unknown): boolean {
  if (typeof value === 'string') return value === PROJECTS_MCP_SERVER_NAME
  if (Array.isArray(value)) return value.some(jsonContainsServerName)
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).some(
      ([key, entry]) =>
        key === PROJECTS_MCP_SERVER_NAME || jsonContainsServerName(entry)
    )
  }
  return false
}
