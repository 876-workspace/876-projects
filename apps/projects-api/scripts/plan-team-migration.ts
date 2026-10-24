import { writeFile } from 'node:fs/promises'
import { Pool } from 'pg'
import { planProjectTeamMigration } from '@876/projects/teams'
import { loadCoreTeamPeople } from '../src/platform/team-identity.js'

const args = new Map(
  process.argv.slice(2).map((arg) => {
    const pos = arg.indexOf('=')
    return [arg.slice(0, pos), arg.slice(pos + 1)]
  })
)
const organizationId = args.get('--organization')
const output = args.get('--output')
if (!organizationId || !output)
  throw new Error(
    'Usage: teams:migration-plan --organization=org_ID --output=/path/plan.json (read-only; no apply option)'
  )
if (!process.env.PROJECTS_DATABASE_URL)
  throw new Error('PROJECTS_DATABASE_URL is required.')
const people = await loadCoreTeamPeople(organizationId)
const directory = {
  memberships: people.map((p) => ({
    id: p.membershipId,
    userId: p.userId,
    status: p.status,
  })),
}
const pool = new Pool({ connectionString: process.env.PROJECTS_DATABASE_URL })
const client = await pool.connect()
try {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  await client.query("SET LOCAL statement_timeout = '30s'")
  const tenant = await client.query(
    'SELECT id FROM projects_tenants WHERE organization_id = $1',
    [organizationId]
  )
  if (tenant.rowCount !== 1) throw new Error('Projects tenant not found.')
  const tenantId = tenant.rows[0].id
  const projects = await client.query<{
    id: string
    name: string
    key: string
    slug: string
    next_issue_number: number
    lead_user_id: string | null
  }>(
    'SELECT id, name, key, slug, next_issue_number, lead_user_id FROM projects_projects WHERE tenant_id = $1 ORDER BY id',
    [tenantId]
  )
  const members = await client.query<{
    project_id: string
    user_id: string
    role: string
  }>(
    'SELECT m.project_id, m.user_id, m.role FROM projects_project_members m JOIN projects_projects p ON m.project_id = p.id WHERE p.tenant_id = $1',
    [tenantId]
  )
  const issues = await client.query<{
    id: string
    project_id: string
    number: number
    identifier: string
  }>(
    'SELECT id, project_id, number, identifier FROM projects_issues WHERE tenant_id = $1 ORDER BY id',
    [tenantId]
  )
  const plans = projects.rows.map((p) =>
    planProjectTeamMigration(
      {
        id: p.id,
        name: p.name,
        key: p.key,
        slug: p.slug,
        leadUserId: p.lead_user_id,
        nextIssueNumber: p.next_issue_number,
        members: members.rows
          .filter((m) => m.project_id === p.id)
          .map((m) => ({ userId: m.user_id, role: m.role })),
        issues: issues.rows.filter((i) => i.project_id === p.id),
      },
      directory,
      people.map((m) => ({
        membershipId: m.membershipId,
        active: m.projectsAccess,
        memberType: m.memberType,
      }))
    )
  )
  const crossTenant = await client.query(
    'SELECT i.id FROM projects_issues i JOIN projects_projects p ON p.id = i.project_id WHERE i.tenant_id = $1 AND p.tenant_id <> $1',
    [tenantId]
  )
  const knownProjects = new Set(projects.rows.map((p) => p.id))
  const orphanIssues = issues.rows
    .filter((i) => !knownProjects.has(i.project_id))
    .map((i) => i.id)
  await client.query('COMMIT')
  const report = {
    version: 1,
    readOnly: true,
    organizationId,
    tenantId,
    generatedAt: new Date().toISOString(),
    plans,
    blockers: [
      ...plans.flatMap((p) => p.blockers.map((b) => `${p.projectId}: ${b}`)),
      ...crossTenant.rows.map((i) => `Cross-tenant Issue: ${i.id}`),
      ...orphanIssues.map((id) => `Unmapped Issue: ${id}`),
    ],
    requiresIdentityAudit: true,
  }
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600,
  })
  console.log(
    `Read-only Team migration plan written: ${plans.length} Projects, ${issues.rows.length} Issues, ${report.blockers.length} blockers. No data changed.`
  )
  if (report.blockers.length) process.exitCode = 2
} finally {
  await client.query('ROLLBACK').catch(() => {})
  client.release()
  await pool.end()
}
