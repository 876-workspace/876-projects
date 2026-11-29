import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { parseEnv } from 'node:util'

export function findMcpRepoRoot(from: string): string | null {
  let dir = resolve(from)
  for (;;) {
    if (existsSync(join(dir, 'mcp', 'package.json'))) return dir
    const parent = dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

export function sameApiUrl(first: string, second: string): boolean {
  return first.trim().replace(/\/+$/, '') === second.trim().replace(/\/+$/, '')
}

export async function mcpDotEnvMismatches(
  path: string,
  stored: { apiUrl: string; projectsApiUrl: string; apiKey?: string }
): Promise<string[]> {
  let local: ReturnType<typeof parseEnv>
  try {
    local = parseEnv(await readFile(path, 'utf8'))
  } catch {
    return []
  }

  const mismatches = []
  for (const [name, url] of [
    ['API_URL', stored.apiUrl],
    ['PROJECTS_API_URL', stored.projectsApiUrl],
  ] as const) {
    const value = local[name]?.trim()
    if (value && !sameApiUrl(value, url)) mismatches.push(name)
  }
  const key = local.API_876_SECRET_KEY?.trim()
  if (key && key !== stored.apiKey) mismatches.push('API_876_SECRET_KEY')
  return mismatches
}
