import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  DOC_GENERATOR_NAMES,
  DOCS_SET_KEYS,
  DOCS_SETS,
} from '@876/projects/contracts'

const migrations = join(import.meta.dirname, '../../../../prisma/migrations')
const folder = readdirSync(migrations).find((name) =>
  name.endsWith('_docs_publications')
)!
const sql = readFileSync(join(migrations, folder, 'migration.sql'), 'utf8')

function pairs(block: string): Array<[string, string]> {
  return [...block.matchAll(/\('([a-z-]+)', '([a-z-]+)'\)/g)].map(
    (match) => [match[1]!, match[2]!] as [string, string]
  )
}
function section(start: string, end: string) {
  const from = sql.indexOf(start)
  return sql.slice(from, sql.indexOf(end, from))
}

describe('docs publications migration', () => {
  it('maps generators to the same sets as DOCS_SETS', () => {
    const byGenerator = pairs(
      section('(SELECT set_key FROM (VALUES', 'AS by_generator')
    )
    const expected = DOCS_SETS.flatMap((set) =>
      set.generators.map(
        (generator) => [generator, set.key] as [string, string]
      )
    )
    expect([...byGenerator].sort()).toEqual([...expected].sort())
    expect(byGenerator.map(([name]) => name).sort()).toEqual(
      [...DOC_GENERATOR_NAMES].sort()
    )
  })

  it('maps unit kinds to the same sets as DOCS_SETS', () => {
    const kindsBlock = section('AS by_generator', 'AS by_kind')
    const expected = DOCS_SETS.flatMap((set) =>
      set.kinds.map((kind) => [kind, set.key] as [string, string])
    )
    expect([...pairs(kindsBlock)].sort()).toEqual([...expected].sort())
  })

  it('labels and orders sets as DOCS_SETS and DOCS_SET_KEYS do', () => {
    const labels = [
      ...section('"projects_docs_set_label"', 'AS sets(').matchAll(
        /\('([a-z-]+)', '([^']+)', (\d+)\)/g
      ),
    ].map((match) => [match[1], match[2], Number(match[3])])
    expect(labels).toEqual(
      DOCS_SETS.map((set) => [
        set.key,
        set.label,
        DOCS_SET_KEYS.indexOf(set.key),
      ])
    )
    const positions = section('"projects_docs_set_position"', '], "set_key"')
    expect([...positions.matchAll(/'([a-z-]+)'/g)].map((m) => m[1])).toEqual([
      ...DOCS_SET_KEYS,
    ])
  })

  it('renames the publish events and makes every page belong to one publication', () => {
    expect(sql).toContain(
      'ALTER TABLE "projects_docs_publications" RENAME TO "projects_docs_page_releases";'
    )
    expect(sql).toContain(
      'ALTER TABLE "projects_docs_pages" ALTER COLUMN "publication_id" SET NOT NULL;'
    )
    expect(sql).toMatch(/BEFORE INSERT ON "projects_docs_pages"/)
    expect(sql).toMatch(
      /"tenant_id", "project_id", "kind", "subject_entity_id"\) NULLS NOT DISTINCT/
    )
  })
})
