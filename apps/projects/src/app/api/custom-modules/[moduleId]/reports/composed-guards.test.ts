import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const REPORT_VIEWS = ['by-field', 'by-status', 'created'] as const

function guardCallOf(file: string): string {
  const source = readFileSync(join(process.cwd(), `src/${file}`), 'utf8')
  const call = source.match(/requireApiAccess\(\s*\{([\s\S]*?)\}\s*\)/)
  if (!call) throw new Error(`No requireApiAccess guard found for ${file}`)
  return call[1]!
}

function guardedModulesOf(file: string): string[] {
  const call = guardCallOf(file)
  const array = call.match(/module:\s*\[([\s\S]*?)\]/)
  if (array)
    return [...array[1]!.matchAll(/'([^']+)'/g)].map((match) => match[1]!)
  const single = call.match(/module:\s*'([^']+)'/)
  if (single) return [single[1]!]
  throw new Error(`No module requirement found for ${file}`)
}

describe('Custom module report guards', () => {
  it('requires reports plus custom-data on every custom report data route', () => {
    for (const view of REPORT_VIEWS) {
      expect(
        guardedModulesOf(
          `app/api/custom-modules/[moduleId]/reports/${view}/route.ts`
        )
      ).toEqual(['reports', 'custom-data'])
    }
  })

  it('matches the composed report page guard', () => {
    const source = readFileSync(
      join(process.cwd(), 'src/app/(app)/m/[moduleKey]/reports/page.tsx'),
      'utf8'
    )
    const call = source.match(/requireAppAccess\(\s*\{([\s\S]*?)\}\s*\)/)
    if (!call) throw new Error('No requireAppAccess guard on the report page')
    const array = call[1]!.match(/module:\s*\[([\s\S]*?)\]/)
    if (!array) throw new Error('Report page guard is not composed')
    expect(
      [...array[1]!.matchAll(/'([^']+)'/g)].map((match) => match[1]!)
    ).toEqual(['reports', 'custom-data'])
  })
})
