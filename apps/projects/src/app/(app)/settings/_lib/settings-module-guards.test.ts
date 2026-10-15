import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const MODULE_OWNED_PAGES: {
  file: string
  module: string
  permission: string
}[] = [
  {
    file: 'app/(app)/settings/automation/page.tsx',
    module: 'automation',
    permission: 'settings.edit',
  },
  {
    file: 'app/(app)/settings/automation/new/page.tsx',
    module: 'automation',
    permission: 'settings.edit',
  },
  {
    file: 'app/(app)/settings/automation/[ruleId]/page.tsx',
    module: 'automation',
    permission: 'settings.edit',
  },
  {
    file: 'app/(app)/settings/custom-modules/page.tsx',
    module: 'custom-data',
    permission: 'settings.view',
  },
  {
    file: 'app/(app)/settings/custom-modules/new/page.tsx',
    module: 'custom-data',
    permission: 'settings.edit',
  },
  {
    file: 'app/(app)/settings/custom-modules/[moduleId]/page.tsx',
    module: 'custom-data',
    permission: 'settings.edit',
  },
  {
    file: 'app/(app)/settings/milestone-fields/page.tsx',
    module: 'milestones',
    permission: 'settings.edit',
  },
  {
    file: 'app/(app)/settings/project-fields/page.tsx',
    module: 'projects',
    permission: 'settings.edit',
  },
]

function guardOf(file: string): string {
  const source = readFileSync(join(process.cwd(), `src/${file}`), 'utf8')
  const call = source.match(/requireAppAccess\(\s*\{([\s\S]*?)\}\s*\)/)
  if (!call) throw new Error(`No requireAppAccess guard found for ${file}`)
  return call[1]!
}

describe('Module-owned settings destination guards', () => {
  it.each(MODULE_OWNED_PAGES)(
    'requires $module on $file',
    ({ file, module, permission }) => {
      const guard = guardOf(file)
      expect(guard).toContain(`module: '${module}'`)
      expect(guard).toContain(`permission: '${permission}'`)
    }
  )

  it('guards before loading any destination data', () => {
    for (const { file } of MODULE_OWNED_PAGES) {
      const source = readFileSync(
        join(process.cwd(), `src/${file}`),
        'utf8'
      )
      const guardAt = source.indexOf('requireAppAccess(')
      const loadAt = source.search(/\bprojects\.[a-z]+\.\w+\(/)
      expect(guardAt).toBeGreaterThanOrEqual(0)
      if (loadAt >= 0) expect(guardAt).toBeLessThan(loadAt)
    }
  })
})
