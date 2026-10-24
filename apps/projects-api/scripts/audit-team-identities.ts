import { readFile, readdir, writeFile } from 'node:fs/promises'
import { Pool } from 'pg'
import { z } from 'zod'
import {
  resolveHistoricalIdentity,
  summarizeIdentityField,
  type IdentityDirectory,
} from '@876/projects/teams'
import {
  loadCoreTeamPeople,
  probeCoreUserIds,
} from '../src/platform/team-identity.js'
import {
  parseSchemaModels,
  isIdentityField,
  quoteSqlIdentifier,
  tenantScope,
} from '../src/modules/teams/identity-inventory.js'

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
    'Usage: teams:identity-audit --organization=org_ID --output=/path/report.json [--principals=/path/inventory.json]'
  )
if (!process.env.PROJECTS_DATABASE_URL)
  throw new Error(
    'PROJECTS_DATABASE_URL is required; audit never writes to the database.'
  )
const pool = new Pool({ connectionString: process.env.PROJECTS_DATABASE_URL })
const connection = await pool.connect()
try {
  const people = await loadCoreTeamPeople(organizationId)
  const inventorySchema = z.object({
    syntheticPrincipals: z.array(z.string()).default([]),
    automationPrincipals: z.array(z.string()).default([]),
    knownUserIds: z.array(z.string()).default([]),
  })
  const inventory = args.has('--principals')
    ? inventorySchema.parse(
        JSON.parse(await readFile(args.get('--principals')!, 'utf8'))
      )
    : inventorySchema.parse({})
  const directory: IdentityDirectory = {
    memberships: people.map((m) => ({
      id: m.membershipId,
      userId: m.userId,
      status: m.status,
    })),
    ...inventory,
  }
  const schemaRoot = new URL('../prisma/schema/', import.meta.url)
  const files = (await readdir(schemaRoot))
    .filter((file) => file.endsWith('.prisma'))
    .sort()
  const models = parseSchemaModels(
    await Promise.all(
      files.map((file) => readFile(new URL(file, schemaRoot), 'utf8'))
    )
  )
  await connection.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  await connection.query("SET LOCAL statement_timeout = '30s'")
  const tenant = await connection.query(
    'SELECT id FROM projects_tenants WHERE organization_id = $1',
    [organizationId]
  )
  if (tenant.rowCount !== 1) throw new Error('Projects tenant not found.')
  const fields = []
  const blockers: string[] = []
  const probedUsers = new Set<string>()
  for (const model of models) {
    for (const field of model.fields.filter(
      (f) => f.type === 'String' && isIdentityField(f.name)
    )) {
      const scope = tenantScope(model, models)
      if (!scope) {
        blockers.push(`${model.table}.${field.column}: no proven Tenant scope`)
        fields.push({
          table: model.table,
          field: field.column,
          status: 'unscoped',
        })
        continue
      }
      // Expansion columns may not exist yet; report, never silently drop them.
      const exists = await connection.query(
        'SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 AND column_name = $2',
        [model.table, field.column]
      )
      if (!exists.rowCount) {
        fields.push({
          table: model.table,
          field: field.column,
          status: 'not_deployed',
        })
        continue
      }
      const column = `s0.${quoteSqlIdentifier(field.column)}`
      const result = await connection.query<{ value: string; count: string }>(
        `SELECT ${column} AS value, count(*)::text AS count FROM ${quoteSqlIdentifier(model.table)} s0 ${scope.joins} WHERE ${scope.where} AND ${column} IS NOT NULL GROUP BY ${column} ORDER BY ${column}`,
        [tenant.rows[0].id]
      )
      const values = result.rows.map((row) => ({
        value: row.value,
        count: Number(row.count),
      }))
      const unresolved = values
        .filter(
          (v) =>
            !probedUsers.has(v.value) &&
            resolveHistoricalIdentity(v.value, directory).classification ===
              'Unresolvable'
        )
        .map((v) => v.value)
      const knownUsers = await probeCoreUserIds(unresolved)
      for (const value of unresolved) probedUsers.add(value)
      directory.knownUserIds = [
        ...(directory.knownUserIds ?? []),
        ...knownUsers,
      ]
      const summary = summarizeIdentityField({
        table: model.table,
        field: field.column,
        values,
        directory,
      })
      const total = await connection.query(
        `SELECT count(*)::text AS total FROM ${quoteSqlIdentifier(model.table)} s0 ${scope.joins} WHERE ${scope.where}`,
        [tenant.rows[0].id]
      )
      fields.push({
        ...summary,
        referencedRowCount: summary.rowCount,
        rowCount: Number(total.rows[0].total),
        nullCount: Number(total.rows[0].total) - summary.rowCount,
        status: 'audited',
      })
      if (summary.unknownCount || summary.unresolvedCount)
        blockers.push(`${model.table}.${field.column}: unresolved identities`)
      if (
        ['leadUserId', 'userId', 'assigneeUserId'].includes(field.name) &&
        ['Project', 'ProjectMember', 'Issue', 'MemberCapacity'].includes(
          model.name
        ) &&
        values.some(
          (v) => !resolveHistoricalIdentity(v.value, directory).membershipId
        )
      )
        blockers.push(
          `${model.table}.${field.column}: human relationship cannot be mapped`
        )
    }
  }
  await connection.query('COMMIT')
  if (people.some((p) => p.memberType === 'unknown'))
    blockers.push(
      'Core member_type is unavailable; guest-safe ownership migration is blocked.'
    )
  const report = {
    version: 1,
    organizationId,
    tenantId: tenant.rows[0].id,
    generatedAt: new Date().toISOString(),
    readOnly: true,
    membershipCount: people.length,
    inactiveMembershipCount: people.filter((p) => p.status !== 'active').length,
    fields,
    blockers,
    canBackfill: blockers.length === 0,
  }
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', {
    mode: 0o600,
    flag: 'wx',
  })
  console.log(
    `Identity report written. ${fields.length} fields; ${blockers.length} blockers.`
  )
  if (blockers.length) process.exitCode = 2
} finally {
  await connection.query('ROLLBACK').catch(() => {})
  connection.release()
  await pool.end()
}
