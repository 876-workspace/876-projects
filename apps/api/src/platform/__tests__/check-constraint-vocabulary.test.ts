import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { followSubjectTypeSchema } from '../../modules/collaboration/followers.schemas.js'
import {
  customModuleLinkTargetSchema,
  customModuleScopeSchema,
  customModuleStatusCategorySchema,
  dashboardWidgetKindSchema,
} from '../../modules/custom-modules/custom-modules.schemas.js'
import {
  billingMethodSchema,
  budgetScopeSchema,
  rateScopeSchema,
} from '../../modules/finance/finance.schemas.js'

const migrations = join(import.meta.dirname, '../../../prisma/migrations')

/**
 * Prisma does not model check constraints, so a schema diff cannot show that
 * one disagrees with the code. This reads the value list that each named
 * constraint holds after every migration has run, in order.
 */
function namedCheckValues(): Map<string, string[]> {
  const checks = new Map<string, { table: string; values: string[] }>()
  const constraint =
    /DROP CONSTRAINT\s+(?:IF EXISTS\s+)?"?(\w+)"?|CONSTRAINT\s+"?(\w+)"?\s+CHECK\s*\(+\s*"?\w+"?\s+IN\s*\(([^)]*)\)/gi
  const directories = readdirSync(migrations, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
  for (const directory of directories) {
    const sql = readFileSync(
      join(migrations, directory, 'migration.sql'),
      'utf8'
    ).replace(/--.*$/gm, '')
    for (const text of sql.split(';')) {
      const dropped = /DROP TABLE\s+(?:IF EXISTS\s+)?"?(\w+)"?/i.exec(text)?.[1]
      for (const [name, check] of checks)
        if (check.table === dropped) checks.delete(name)
      const table =
        /(?:ALTER|CREATE) TABLE\s+(?:IF (?:NOT )?EXISTS\s+)?"?(\w+)"?/i.exec(
          text
        )?.[1]
      for (const [, removed, added, list] of text.matchAll(constraint)) {
        if (removed) checks.delete(removed)
        else
          checks.set(added!, {
            table: table!,
            values: [...list!.matchAll(/'([^']*)'/g)].map((value) => value[1]!),
          })
      }
    }
  }
  return new Map([...checks].map(([name, check]) => [name, check.values]))
}

describe('database check constraints', () => {
  const checks = namedCheckValues()

  it.each([
    ['projects_followers_subject_chk', followSubjectTypeSchema],
    ['projects_cmodl_target_chk', customModuleLinkTargetSchema],
    ['projects_cmod_scope_chk', customModuleScopeSchema],
    ['projects_cmods_category_chk', customModuleStatusCategorySchema],
    ['projects_dshw_kind_chk', dashboardWidgetKindSchema],
    ['projects_project_billing_method_chk', billingMethodSchema],
    ['projects_budgets_scope_chk', budgetScopeSchema],
    ['projects_rates_scope_chk', rateScopeSchema],
  ])('%s accepts exactly the values the code writes', (name, schema) => {
    expect(checks.get(name)?.toSorted()).toEqual([...schema.options].sort())
  })

  it('keeps no retired Milestone value in any named constraint', () => {
    const retired = [...checks].filter(([, values]) =>
      values.some((value) => /milestone|phase-/.test(value))
    )
    expect(retired).toEqual([])
  })
})
