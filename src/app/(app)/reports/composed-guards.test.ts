import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Composed report views and the exact module set each destination page must
 * guard on: the reports module plus every source domain the view materially
 * exposes (see get*Report in src/server/modules/reports).
 */
const COMPOSED_REPORTS: Record<string, string[]> = {
  time: ['reports', 'time-tracking'],
  work: ['reports', 'issues'],
  workload: ['reports', 'issues', 'time-tracking'],
  'budget-variance': ['reports', 'project-finance', 'time-tracking'],
  deployed: ['reports', 'projects'],
  delivery: ['reports', 'projects'],
}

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

describe('Composed report guards', () => {
  it('requires reports plus the source domain on composed report views', () => {
    for (const [view, modules] of Object.entries(COMPOSED_REPORTS)) {
      const page = `app/(app)/reports/${view}/page.tsx`
      expect(guardedModulesOf(page)).toEqual(modules)
      expect(guardedPermissionOf(page)).toBe('projects.view')
    }
  })

  it('keeps single-module guards on the index and AI runs views', () => {
    expect(guardedModulesOf('app/(app)/reports/page.tsx')).toEqual(['reports'])
    expect(guardedPermissionOf('app/(app)/reports/page.tsx')).toBe(
      'projects.view'
    )
    expect(guardedModulesOf('app/(app)/reports/ai-delivery/page.tsx')).toEqual([
      'delivery',
    ])
    expect(guardedPermissionOf('app/(app)/reports/ai-delivery/page.tsx')).toBe(
      'delivery.view'
    )
  })
})
