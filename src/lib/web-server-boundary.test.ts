import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The web app reaches Projects data only through the Projects API (the SDK
 * client). Production web has no database URL, and importing `src/server`
 * also skips the API's authorization. No file outside `src/server` may
 * import it, as a value or as a type. There is no allowlist.
 */
const SRC = resolve(import.meta.dirname, '..')
const SERVER = join(SRC, 'server')
const SOURCE = /\.(?:[cm]?[jt]sx?)$/
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/
const SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)(['"`])([^'"`\n]+)\1/g

function webSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (path === SERVER) return []
    if (entry.isDirectory())
      return entry.name === '__tests__' || entry.name === 'node_modules'
        ? []
        : webSources(path)
    return SOURCE.test(entry.name) && !TEST_FILE.test(entry.name) ? [path] : []
  })
}

export function reachesServer(file: string, specifier: string): boolean {
  if (/^@(?:\/)?server(?:\/|$)/.test(specifier)) return true
  if (!specifier.startsWith('.')) return false
  const target = resolve(dirname(file), specifier)
  return target === SERVER || target.startsWith(SERVER + sep)
}

describe('web code never imports src/server', () => {
  const files = webSources(SRC)

  it('finds the web sources it is meant to police', () => {
    expect(files.length).toBeGreaterThan(100)
  })

  it('detects every import form it polices', () => {
    const file = join(SRC, 'features', 'x', 'y.ts')
    for (const specifier of [
      '@/server/db/index',
      '@/server',
      '@server/modules/x',
      '../../server/modules/x',
      '../../../src/server/x',
    ])
      expect(reachesServer(file, specifier)).toBe(true)
    for (const specifier of ['@/lib/clients/projects', './server-like', 'zod'])
      expect(reachesServer(file, specifier)).toBe(false)
  })

  it('has no value, type, dynamic or re-export import of src/server', () => {
    const offenders = files.flatMap((file) => {
      const text = readFileSync(file, 'utf8')
      return [...text.matchAll(SPECIFIER)]
        .filter((match) => reachesServer(file, match[2]))
        .map((match) => `${relative(SRC, file)} -> ${match[2]}`)
    })
    expect(offenders).toEqual([])
  })
})
