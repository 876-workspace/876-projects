import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Clean-break Docs v2: the canonical chain carries its own Wiki final
 * removal. Plans extraction (identical IDs) and the purity verification ran
 * earlier in the chain; the final migration deletes archived Plan-backed
 * Docs rows, drops the Wiki-derived compatibility columns and drops the
 * projects_wiki_* tables. No later legacy contract-release program exists.
 */
const MIGRATIONS_DIR = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  '..',
  'prisma',
  'migrations'
)

const WIKI_TABLES = [
  'projects_wiki_pages',
  'projects_wiki_revisions',
  'projects_wiki_plan_metadata',
  'projects_wiki_plan_supersessions',
  'projects_wiki_page_associations',
]

const WIKI_COMPAT_COLUMNS: { table: string; columns: string[] }[] = [
  {
    table: 'projects_docs_pages',
    columns: [
      'plan_kind',
      'plan_status',
      'plan_summary',
      'plan_source_ref',
      'wiki_current_revision_id',
      'wiki_issue_id',
      'wiki_run_id',
      'wiki_source_id',
    ],
  },
  {
    table: 'projects_docs_revisions',
    columns: [
      'plan_revision_number',
      'plan_status',
      'plan_summary',
      'plan_source_ref',
      'wiki_source_ref',
    ],
  },
  { table: 'projects_docs_page_links', columns: ['wiki_source_id'] },
  { table: 'projects_client_grants', columns: ['allow_wiki'] },
]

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

const finalRemoval = files.find(({ name }) =>
  name.includes('wiki_final_removal')
)

describe('wiki final removal migration', () => {
  it('finds the migration chain it is meant to police', () => {
    expect(files.length).toBeGreaterThan(20)
  })

  it('exists as the terminal chain stage and is ordered after the Plans cutover', () => {
    expect(finalRemoval).toBeDefined()
    const order = files.findIndex(({ name }) =>
      name.includes('20261017190000_docs_plans_domain')
    )
    expect(files.indexOf(finalRemoval!)).toBeGreaterThan(order)
  })

  it('gates removal on identical-ID Plans extraction', () => {
    expect(finalRemoval!.sql).toMatch(
      /projects_plans" p WHERE p\."id" = w\."id"/
    )
    expect(finalRemoval!.sql).toMatch(/Plan-backed Docs extraction incomplete/)
  })

  it('drops every Wiki table', () => {
    for (const table of WIKI_TABLES) {
      expect(finalRemoval!.sql).toContain(`DROP TABLE IF EXISTS "${table}"`)
    }
  })

  it('drops the Wiki-derived compatibility columns', () => {
    for (const { columns } of WIKI_COMPAT_COLUMNS) {
      for (const column of columns) {
        expect(finalRemoval!.sql).toContain(`DROP COLUMN IF EXISTS "${column}"`)
      }
    }
  })

  it('deletes archived Plan-backed Docs rows rather than archiving them, and removes wiki legacy aliases', () => {
    expect(finalRemoval!.sql).toMatch(/DELETE FROM "projects_docs_pages"/)
    expect(finalRemoval!.sql).toMatch(
      /DELETE FROM "projects_docs_aliases" WHERE "alias" LIKE 'wiki:%'/
    )
  })

  it('keeps the chain free of new Plan-page identifier persistence beyond the pin renames', () => {
    // planId-canonical enforcement lives at the contract layer
    // (plan-pins-contract.test.ts rejects planPageId inputs). Historical
    // migrations legitimately reference plan_page_id while renaming it;
    // re-introducing it as new persistence would be a contract bug policed
    // by 20261018050000_canonical_plan_pins arriving after every such file.
    const pinMigration = files.find(({ name }) =>
      name.includes('canonical_plan_pins')
    )!
    expect(pinMigration).toBeDefined()
    const lastIndexWithLegacyName = files.findIndex(({ sql }) =>
      /\bplan_page_id\b/i.test(sql.replace(/rename[^;]*?"[^"]*"/gi, ''))
    )
    expect(files.indexOf(pinMigration!)).toBeGreaterThanOrEqual(
      lastIndexWithLegacyName
    )
  })
})

describe('agent sessions legacy storage removal', () => {
  it('drops only retired tables and preserves storage for retained features', () => {
    const migration = files.find(({ name }) =>
      name.includes('20261026120000_drop_legacy_runtime')
    )!
    expect(migration).toBeDefined()
    const dropped = [
      ...migration.sql.matchAll(/DROP TABLE IF EXISTS "([^"]+)" CASCADE/g),
    ]
      .map((match) => match[1])
      .sort()
    expect(dropped).toEqual(
      [
        'projects_run_task_sync_links',
        'projects_run_task_sync_states',
        'projects_native_checklist_snapshots',
        'projects_runtime_admission_evidence',
        'projects_runtime_admission_segments',
        'projects_runtime_harness_certifications',
        'projects_runtime_commit_attestations',
        'projects_runtime_commit_provenance',
        'projects_docs_area_sessions',
        'projects_docs_reflex_states',
        'projects_docs_obligations',
        'projects_docs_attestations',
        'projects_docs_waivers',
      ].sort()
    )
    expect(migration.sql).not.toMatch(/DROP COLUMN/)
    expect(migration.sql).toContain(
      `DELETE FROM "projects_work_item_types" WHERE "key" = 'goal'`
    )
  })
})
