import { createHash } from 'node:crypto'
import { config } from 'dotenv'
import { Client } from 'pg'

config({
  path: ['.env.development.local', '.env.development', '.env'],
  quiet: true,
})
const databaseUrl = process.env.PROJECTS_DIRECT_DATABASE_URL
if (!databaseUrl) throw new Error('PROJECTS_DIRECT_DATABASE_URL is required')
const db = new Client({
  connectionString: databaseUrl,
  connectionTimeoutMillis: 10000,
  statement_timeout: 30000,
})
await db.connect()
try {
  await db.query('BEGIN READ ONLY')
  const exists = async (table: string) =>
    (
      await db.query<{ name: string | null }>(
        'SELECT to_regclass($1)::text AS name',
        [table]
      )
    ).rows[0]!.name !== null
  const wikiExists = await exists('projects_wiki_pages')
  const plansExist = await exists('projects_plans')
  const wikiKinds = wikiExists
    ? (
        await db.query(
          `SELECT kind, count(*)::int AS count FROM projects_wiki_pages GROUP BY kind ORDER BY kind`
        )
      ).rows
    : []
  const classification = wikiExists
    ? (
        await db.query(`
    SELECT w.id, w.kind, w.title,
      CASE
        WHEN w.kind IN ('issue-plan', 'plan', 'specification') THEN 'Plans'
        WHEN w.kind = 'handoff' THEN 'Delivery archive'
        WHEN EXISTS (SELECT 1 FROM projects_software_entity_links l
          WHERE l.tenant_id = w.tenant_id AND l.subject_id = w.id AND l.subject_type IN ('wiki-page','docs-page'))
          OR EXISTS (SELECT 1 FROM projects_software_entities e
            LEFT JOIN projects_docs_pages d ON d.id = e.doc_page_id
            WHERE e.tenant_id = w.tenant_id AND (e.doc_page_id = w.id OR to_jsonb(d)->>'wiki_source_id' = w.id))
          THEN 'Docs candidate'
        WHEN NOT EXISTS (SELECT 1 FROM projects_wiki_revisions r WHERE r.page_id = w.id AND btrim(r.body) <> '') THEN 'Discard empty history'
        ELSE 'Review'
      END AS destination,
      CASE
        WHEN w.kind IN ('issue-plan', 'plan', 'specification') THEN 'keep'
        WHEN w.kind = 'handoff' THEN 'archive'
        ELSE 'review'
      END AS decision
    FROM projects_wiki_pages w ORDER BY w.kind, w.id
  `)
      ).rows
    : []
  const pinCounts = (
    await db.query(`
    SELECT 'run' AS kind, count(*)::int AS count FROM projects_runs WHERE plan_id IS NOT NULL
    UNION ALL SELECT 'task', count(*)::int FROM projects_run_tasks WHERE plan_id IS NOT NULL
    UNION ALL SELECT 'adoption', count(*)::int FROM projects_run_plan_adoptions
  `)
  ).rows
  const sourceRevisions = (
    await db.query<{ id: string; plan_id: string; body: string }>(
      [
        ...(wikiExists
          ? [
              `SELECT r.id, r.page_id AS plan_id, r.body FROM projects_wiki_revisions r
      JOIN projects_wiki_pages w ON w.id = r.page_id
      WHERE w.kind IN ('issue-plan', 'plan', 'specification')`,
            ]
          : []),
        `SELECT r.id, r.page_id AS plan_id, COALESCE(s.body_markdown, '') AS body
      FROM projects_docs_revisions r JOIN projects_docs_pages d ON d.id = r.page_id
      LEFT JOIN projects_docs_revision_sections s ON s.revision_id = r.id AND s.key = 'body'
      WHERE to_jsonb(d)->>'plan_kind' IS NOT NULL AND to_jsonb(d)->>'wiki_source_id' IS NULL`,
      ].join(' UNION ALL ')
    )
  ).rows
  const hash = (body: string) => createHash('sha256').update(body).digest('hex')
  const stored = plansExist
    ? (
        await db.query<{ id: string; plan_id: string; body: string }>(
          'SELECT id, plan_id, body_markdown AS body FROM projects_plan_revisions'
        )
      ).rows
    : []
  const byId = new Map(stored.map((revision) => [revision.id, revision]))
  const mismatches = sourceRevisions.filter((source) => {
    const target = byId.get(source.id)
    return (
      !target ||
      target.plan_id !== source.plan_id ||
      hash(target.body) !== hash(source.body)
    )
  })
  const pins = plansExist
    ? (
        await db.query(`
    SELECT 'run' AS kind, count(*)::int AS count,
      count(*) FILTER (WHERE p.id IS NULL OR (r.plan_revision_id IS NOT NULL AND v.id IS NULL))::int AS orphans
    FROM projects_runs r LEFT JOIN projects_plans p ON p.id = r.plan_id AND p.tenant_id = r.tenant_id
    LEFT JOIN projects_plan_revisions v ON v.id = r.plan_revision_id AND v.plan_id = p.id
    WHERE r.plan_id IS NOT NULL
    UNION ALL
    SELECT 'task', count(*)::int,
      count(*) FILTER (WHERE p.id IS NULL)::int
    FROM projects_run_tasks r LEFT JOIN projects_plans p ON p.id = r.plan_id AND p.tenant_id = r.tenant_id
    WHERE r.plan_id IS NOT NULL
    UNION ALL
    SELECT 'adoption', count(*)::int,
      count(*) FILTER (WHERE p.id IS NULL OR v.id IS NULL)::int
    FROM projects_run_plan_adoptions r LEFT JOIN projects_plans p ON p.id = r.plan_id AND p.tenant_id = r.tenant_id
    LEFT JOIN projects_plan_revisions v ON v.id = r.plan_revision_id AND v.plan_id = p.id
  `)
      ).rows
    : null
  const migrations = (
    await db.query(
      `SELECT migration_name, finished_at IS NOT NULL AS applied FROM _prisma_migrations
     WHERE migration_name LIKE '%docs%' ORDER BY migration_name`
    )
  ).rows
  console.log(
    JSON.stringify(
      {
        observedAt: new Date().toISOString(),
        readOnly: true,
        wikiKinds,
        classification,
        unclassified: classification.filter((row) => row.decision === 'review')
          .length,
        pinCounts,
        migrations,
        plansExist,
        sourcePlans: new Set(
          sourceRevisions.map((revision) => revision.plan_id)
        ).size,
        sourceRevisions: sourceRevisions.length,
        storedRevisions: stored.length,
        sourceBodyManifestSha256: hash(
          sourceRevisions
            .map((revision) => `${revision.id}:${hash(revision.body)}`)
            .sort()
            .join('\n')
        ),
        revisionMismatches: mismatches.length,
        pins,
        verification: !plansExist
          ? 'not-backfilled'
          : mismatches.length || pins?.some((row) => row.orphans > 0)
            ? 'failed'
            : 'passed',
      },
      null,
      2
    )
  )
  await db.query('ROLLBACK')
} finally {
  await db.end()
}
