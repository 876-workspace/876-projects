import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function guardCallOf(page: string): string {
  const source = readFileSync(join(process.cwd(), `src/${page}`), 'utf8')
  const call = source.match(/requireAppAccess\(\s*\{([\s\S]*?)\}\s*\)/)
  if (!call) throw new Error(`No requireAppAccess guard found for ${page}`)
  return call[1]!
}

function guardedModulesOf(page: string): string[] {
  const call = guardCallOf(page)
  const array = call.match(/module:\s*\[([\s\S]*?)\]/)
  if (array)
    return [...array[1]!.matchAll(/'([^']+)'/g)].map((match) => match[1]!)
  const single = call.match(/module:\s*'([^']+)'/)
  if (single) return [single[1]!]
  throw new Error(`No module requirement found for ${page}`)
}

function guardedPermissionOf(page: string): string {
  const call = guardCallOf(page)
  const permission = call.match(/permission:\s*'([^']+)'/)
  if (!permission)
    throw new Error(`No permission requirement found for ${page}`)
  return permission[1]!
}

describe('Report page guards', () => {
  const guarded: Array<[string, string[], string]> = [
    ['page.tsx', ['reports'], 'projects.view'],
    ['deployed/page.tsx', ['reports', 'projects'], 'projects.view'],
    ['ai-delivery/page.tsx', ['delivery'], 'delivery.view'],
  ]

  it.each(guarded)('guards %s', (page, modules, permission) => {
    const path = `app/(app)/reports/${page}`
    expect(guardedModulesOf(path)).toEqual(modules)
    expect(guardedPermissionOf(path)).toBe(permission)
  })

  it('requires the reports module on the viewer', () => {
    expect(guardedModulesOf('app/(app)/reports/[key]/page.tsx')).toEqual([
      'reports',
    ])
  })
})
