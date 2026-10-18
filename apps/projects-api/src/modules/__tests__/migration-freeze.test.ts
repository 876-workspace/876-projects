import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Wiki freeze: no migration in this branch may drop Wiki tables or delete
 * Wiki rows. Destructive Wiki removal belongs to the separate
 * docs_wiki_contract_release, after Plans extraction is verified (see
 * docs/architecture/projects-wiki-contract-release.md). Physical Wiki tables
 * and unmodeled wiki_* columns are intentionally retained until then.
 */
const MIGRATIONS_DIR = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'prisma',
  'migrations'
)

function migrationSqlFiles(): { name: string; sql: string }[] {
  return readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(MIGRATIONS_DIR, entry.name, 'migration.sql'))
    .filter((path) => {
      try {
        readFileSync(path, 'utf8')
        return true
      } catch {
        return false
      }
    })
    .map((path) => ({ name: path, sql: readFileSync(path, 'utf8') }))
}

const files = migrationSqlFiles()

describe('wiki migration freeze', () => {
  it('finds the migration chain it is meant to police', () => {
    expect(files.length).toBeGreaterThan(20)
  })

  it('never drops a Wiki table in-branch', () => {
    const offenders = files.filter(({ sql }) =>
      /drop\s+table\s+(if\s+exists\s+)?["']?projects_wiki_/i.test(sql)
    )

    expect(offenders.map(({ name }) => name)).toEqual([])
  })

  it('never deletes Wiki rows in-branch', () => {
    const offenders = files.filter(({ sql }) =>
      /delete\s+from\s+["']?projects_wiki_/i.test(sql)
    )

    expect(offenders.map(({ name }) => name)).toEqual([])
  })

  it('retains Plan-backed Docs history and compatibility columns until the contract release', () => {
    const switchMigration = files.find(({ name }) =>
      name.includes('20261017200000')
    )!
    expect(switchMigration.sql).not.toMatch(
      /delete\s+from\s+"projects_docs_pages"/i
    )
    expect(switchMigration.sql).not.toMatch(/drop\s+column.*"plan_/i)
    expect(switchMigration.sql).toContain('sha256(convert_to(p.body_markdown')
    expect(switchMigration.sql).toContain('"lifecycle" = \'archived\'')
  })
})
