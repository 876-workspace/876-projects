import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { prisma } from '../../../db/index.js'
import * as tenants from '../../tenants/index.js'
import * as service from '../issues.service.js'

const migrationPath = resolve(
  __dirname,
  '../../../../prisma/migrations/20261215190000_merge_blocks_relations_into_dependencies/migration.sql'
)
const migration = readFileSync(migrationPath, 'utf8')

describe('blocks relation migration SQL', () => {
  it('moves each blocks relation to a finish-to-start dependency in one statement', () => {
    expect(migration).toMatch(/DELETE FROM "projects_issue_relations"\s+WHERE "type" = 'blocks'/)
    expect(migration).toContain("'finish-to-start'")
    expect(migration).toContain('m."created_by"')
    expect(migration).toContain('m."created_at"')
    expect(migration).toContain(
      'ON CONFLICT ("tenant_id", "predecessor_issue_id", "successor_issue_id") DO NOTHING'
    )
    expect(migration.trim().split(/;\s*$/m).filter(Boolean)).toHaveLength(1)
  })

  it('makes the blocking source the predecessor', () => {
    expect(migration).toMatch(
      /m\."source_issue_id", m\."target_issue_id"/
    )
  })
})

const org = 'org_blocks_migration_integration_test'
let tenantId: string

async function create(title: string, status?: string) {
  const result = await service.create(
    org,
    { title, ...(status ? { status } : {}) },
    { actor: { type: 'agent', id: 'blocks-migration-test' } }
  )
  expect(result.error).toBeNull()
  return result.data!
}

/** The rule in force before the migration: a blocks relation or a dependency. */
async function blockedBefore(): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT i.id FROM projects_issues i
    JOIN projects_workflow_states ws ON ws.id = i.workflow_state_id
    WHERE i.tenant_id = ${tenantId} AND i.deleted_at IS NULL
      AND ws.category NOT IN ('completed', 'canceled')
      AND (
        EXISTS (
          SELECT 1 FROM projects_issue_relations r
          JOIN projects_issues s ON s.id = r.source_issue_id
          JOIN projects_workflow_states ss ON ss.id = s.workflow_state_id
          WHERE r.tenant_id = i.tenant_id AND r.type = 'blocks'
            AND r.target_issue_id = i.id
            AND ss.category NOT IN ('completed', 'canceled')
        )
        OR EXISTS (
          SELECT 1 FROM projects_issue_dependencies d
          JOIN projects_issues p ON p.id = d.predecessor_issue_id
          JOIN projects_workflow_states ps ON ps.id = p.workflow_state_id
          WHERE d.tenant_id = i.tenant_id AND d.successor_issue_id = i.id
            AND ps.category NOT IN ('completed', 'canceled')
        )
      )
    ORDER BY i.id`
  return rows.map((row) => row.id)
}

async function blockedAfter(): Promise<string[]> {
  const result = await service.list(org, {
    filter: JSON.stringify({
      v: 1,
      root: {
        kind: 'group',
        op: 'and',
        children: [
          { kind: 'condition', field: 'blocked', operator: 'is', value: true },
        ],
      },
    }),
    limit: 100,
  })
  expect(result.error).toBeNull()
  return result.data!.items.map((issue) => issue.id).sort()
}

describe.runIf(process.env.PROJECTS_ISSUES_DB_TESTS === '1')(
  'blocks relation migration in PostgreSQL',
  () => {
    beforeAll(async () => {
      await prisma.tenant.deleteMany({ where: { organizationId: org } })
      const result = await tenants.ensure(org, { onboarding: true })
      expect(result.error).toBeNull()
      tenantId = result.data!.id
    })
    afterAll(async () => {
      if (tenantId) await prisma.tenant.delete({ where: { id: tenantId } })
    })

    it('leaves the same Issues blocked and keeps createdBy and createdAt', async () => {
      const openBlocker = await create('Open blocker', 'in-progress')
      const doneBlocker = await create('Done blocker', 'done')
      const waiting = await create('Waits on open blocker')
      const unblocked = await create('Waits on done blocker')
      const both = await create('Linked both ways')
      const dependencyOnly = await create('Dependency only')
      const row = (
        source: string,
        target: string,
        createdBy: string,
        createdAt: number
      ) => ({
        id: `isr_mig_${createdAt}`,
        tenantId,
        sourceIssueId: source,
        targetIssueId: target,
        type: 'blocks',
        directed: false,
        createdBy,
        createdAt: BigInt(createdAt),
      })
      await prisma.issueRelation.createMany({
        data: [
          row(openBlocker.id, waiting.id, 'user_1', 100),
          row(doneBlocker.id, unblocked.id, 'user_2', 200),
          row(openBlocker.id, both.id, 'user_3', 300),
        ],
      })
      await prisma.issueDependency.createMany({
        data: [
          {
            id: 'isd_mig_existing',
            tenantId,
            predecessorIssueId: openBlocker.id,
            successorIssueId: both.id,
            createdBy: 'user_9',
            createdAt: BigInt(999),
          },
          {
            id: 'isd_mig_only',
            tenantId,
            predecessorIssueId: openBlocker.id,
            successorIssueId: dependencyOnly.id,
            createdBy: 'user_9',
            createdAt: BigInt(998),
          },
        ],
      })

      const before = await blockedBefore()
      expect(before.sort()).toEqual(
        [waiting.id, both.id, dependencyOnly.id].sort()
      )

      await prisma.$executeRawUnsafe(migration)

      expect(await blockedAfter()).toEqual(before.sort())
      expect(
        await prisma.issueRelation.count({ where: { tenantId, type: 'blocks' } })
      ).toBe(0)
      const moved = await prisma.issueDependency.findFirst({
        where: {
          tenantId,
          predecessorIssueId: openBlocker.id,
          successorIssueId: waiting.id,
        },
      })
      expect(moved).toMatchObject({
        type: 'finish-to-start',
        lagMinutes: 0,
        createdBy: 'user_1',
        createdAt: BigInt(100),
      })
      const kept = await prisma.issueDependency.findFirst({
        where: {
          tenantId,
          predecessorIssueId: openBlocker.id,
          successorIssueId: both.id,
        },
      })
      expect(kept?.createdBy).toBe('user_9')
    })
  }
)
