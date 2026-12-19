import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DOCS_UNIT_KINDS, docsSetForPage } from '@876/projects/contracts'

const MIGRATIONS = join(import.meta.dirname, '../../../../prisma/migrations')

/** The `projects_docs_set_key` kind map in the newest migration that defines it. */
function sqlKindMap(): Map<string, string> {
  const files = readdirSync(MIGRATIONS)
    .sort()
    .map((dir) => join(MIGRATIONS, dir, 'migration.sql'))
    .filter((file) => {
      try {
        return readFileSync(file, 'utf8').includes(
          'FUNCTION "projects_docs_set_key"'
        )
      } catch {
        return false
      }
    })
  const sql = readFileSync(files.at(-1)!, 'utf8')
  const body = sql.slice(sql.indexOf('AS by_generator'))
  return new Map(
    [...body.matchAll(/\('([a-z-]+)', '([a-z-]+)'\)/g)].map((match) => [
      match[1]!,
      match[2]!,
    ])
  )
}

describe('page publication trigger (D02)', () => {
  it('places every unit kind in the same set as the SDK does', () => {
    const map = sqlKindMap()
    for (const kind of DOCS_UNIT_KINDS)
      expect([kind, map.get(kind)]).toEqual([
        kind,
        docsSetForPage({ unitKind: kind, generator: null }),
      ])
  })
})
