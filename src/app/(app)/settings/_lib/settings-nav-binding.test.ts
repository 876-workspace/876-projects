import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { SETTINGS_GROUPS } from './settings-nav.js'

function routeSource(href: string): string {
  const file = join(process.cwd(), `src/app/(app)${href}/page.tsx`)
  if (existsSync(file)) return readFileSync(file, 'utf8')
  const listFile = join(process.cwd(), `src/app/(app)${href}/(list)/page.tsx`)
  if (existsSync(listFile)) return readFileSync(listFile, 'utf8')
  throw new Error(`No guarded route source found for ${href}`)
}

function guardedRequirementOf(href: string): {
  module?: string
  permission?: string
} | null {
  const source = routeSource(href)
  const direct = source.match(/requireAppPermission\(\s*'([^']+)'/)
  if (direct) return { permission: direct[1] }

  const moduleAware = source.match(/requireAppAccess\(\s*\{[\s\S]*?\}\s*\)/)
  if (!moduleAware) return null
  const moduleKey = moduleAware[0].match(/module:\s*'([^']+)'/)?.[1]
  const permission = moduleAware[0].match(/permission:\s*'([^']+)'/)?.[1]
  return (moduleKey ?? permission) ? { module: moduleKey, permission } : null
}

describe('Settings navigation access binding', () => {
  it('binds every available navigation requirement to the destination route guard', () => {
    for (const group of SETTINGS_GROUPS) {
      for (const item of group.items) {
        if (item.availability !== 'available' || !item.href) continue
        const guarded = guardedRequirementOf(item.href)
        if (!item.requires) {
          expect(guarded).toBeNull()
          continue
        }
        expect(guarded).toEqual(item.requires)
      }
    }
  })
})
