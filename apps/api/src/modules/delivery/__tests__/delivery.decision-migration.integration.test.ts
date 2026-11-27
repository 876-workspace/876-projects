import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { disconnectDb, prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { listDecisionDependents } from '../delivery.decision-dependents.repository.js'
import {
  createDecision,
  listDecisionReferences,
  updateDecision,
  upsertDecisionReference,
} from '../delivery.repository.js'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'decision records database migration',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`
    const organizationId = `org_${suffix}`
    const projectId = `prj_${suffix}`
    const otherProjectId = `prj_other_${suffix}`
    const planA = `plan_a_${suffix}`
    const planB = `plan_b_${suffix}`
    const planC = `plan_c_${suffix}`
    const planD = `plan_d_${suffix}`
    const at = BigInt(Math.floor(Date.now() / 1000))
    let seq = 0

    const decisionData = (extra: Record<string, unknown> = {}) => {
      seq += 1
      return {
        id: `impdec_${suffix}_${seq}`,
        tenantId,
        title: `Decision ${seq}`,
        bodyMarkdown: 'Decide.',
        createdAt: at + BigInt(seq),
        updatedAt: at + BigInt(seq),
        ...extra,
      }
    }

    beforeAll(async () => {
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: at, updatedAt: at },
      })
      for (const [id, key] of [
        [projectId, 'DMA'],
        [otherProjectId, 'DMB'],
      ]) {
        await prisma.project.create({
          data: {
            id,
            tenantId,
            key,
            slug: `${key}-${suffix}`,
            name: key,
            createdAt: at,
            updatedAt: at,
          },
        })
      }
      for (const [id, key] of [
        [planA, 'pa'],
        [planB, 'pb'],
        [planC, 'pc'],
        [planD, 'pd'],
      ]) {
        await prisma.plan.create({
          data: {
            id,
            tenantId,
            projectId,
            key,
            title: key,
            kind: 'plan',
            createdAt: at,
            updatedAt: at,
          },
        })
      }
    })

    afterAll(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
      await disconnectDb()
    })

    it('applies defaults to a new Decision', async () => {
      const row = await prisma.decision.create({ data: decisionData() })
      expect(row.category).toBeNull()
      expect(row.legacyPlanNumber).toBeNull()
      expect(row.alternatives).toEqual([])
      expect(row.consequencesMarkdown).toBe('')
      expect(row.provenance).toBe('native')
      expect(row.currentRevision).toBe(1)
      expect(row.number).toBeNull()
    })

    it('keeps numbers unique in a project across plans and unscoped records', async () => {
      await prisma.decision.create({
        data: decisionData({ planId: planA, projectId, number: 100 }),
      })
      await expect(
        prisma.decision.create({
          data: decisionData({ planId: planB, projectId, number: 100 }),
        })
      ).rejects.toThrow()
      await prisma.decision.create({
        data: decisionData({ planId: planB, projectId, number: 101 }),
      })
      await expect(
        prisma.decision.create({ data: decisionData({ projectId, number: 100 }) })
      ).rejects.toThrow()
      await prisma.decision.create({
        data: decisionData({ projectId: otherProjectId, number: 100 }),
      })
    })

    it('rejects a duplicate reference but allows another relation', async () => {
      const decision = await prisma.decision.create({ data: decisionData() })
      const reference = (relation: string, id: string) => ({
        id,
        tenantId,
        decisionId: decision.id,
        targetType: 'issue',
        targetId: 'iss_1',
        relation,
        createdAt: at,
      })
      await prisma.decisionReference.create({
        data: reference('governs', `impdecref_${suffix}_1`),
      })
      await expect(
        prisma.decisionReference.create({
          data: reference('governs', `impdecref_${suffix}_2`),
        })
      ).rejects.toThrow()
      await prisma.decisionReference.create({
        data: reference('relates', `impdecref_${suffix}_3`),
      })
    })

    it('cascades Decision deletion to revisions and references', async () => {
      const decision = await prisma.decision.create({ data: decisionData() })
      await prisma.decisionRevision.create({
        data: {
          id: `impdecrev_${suffix}_c`,
          tenantId,
          decisionId: decision.id,
          revision: 1,
          title: decision.title,
          bodyMarkdown: 'x',
          alternatives: [],
          consequencesMarkdown: '',
          createdAt: at,
        },
      })
      await prisma.decisionReference.create({
        data: {
          id: `impdecref_${suffix}_c`,
          tenantId,
          decisionId: decision.id,
          targetType: 'plan',
          targetId: planA,
          relation: 'governs',
          createdAt: at,
        },
      })
      await prisma.decision.delete({ where: { id: decision.id } })
      expect(
        await prisma.decisionRevision.count({
          where: { decisionId: decision.id },
        })
      ).toBe(0)
      expect(
        await prisma.decisionReference.count({
          where: { decisionId: decision.id },
        })
      ).toBe(0)
    })

    it('preserves ADRs, renumbers plan aliases in creation order, and seeds each project counter', async () => {
      const sql = await readFile(
        new URL(
          '../../../../prisma/migrations/20261127040000_project_decision_numbers/migration.sql',
          import.meta.url
        ),
        'utf8'
      )
      const client = new Client({ connectionString: process.env.PROJECTS_DATABASE_URL })
      await client.connect()
      try {
        await client.query('BEGIN')
        await client.query(`
          CREATE TEMP TABLE projects_projects (id text, tenant_id text);
          CREATE TEMP TABLE projects_runs (id text, tenant_id text, project_id text);
          CREATE TEMP TABLE projects_plans (id text, tenant_id text, project_id text);
          CREATE TEMP TABLE projects_plan_phases (id text, tenant_id text, project_id text);
          CREATE TEMP TABLE projects_decisions (
            id text, tenant_id text, run_id text, plan_id text, phase_id text,
            project_id text, number integer, adr_number integer, created_at bigint
          );
          CREATE UNIQUE INDEX projects_decisions_plan_number_key
            ON projects_decisions (plan_id, number) WHERE plan_id IS NOT NULL;
          CREATE UNIQUE INDEX projects_decisions_project_number_key
            ON projects_decisions (project_id, number) WHERE plan_id IS NULL;
          INSERT INTO projects_projects VALUES ('a', 'tenant-a'), ('b', 'tenant-b');
          INSERT INTO projects_plans VALUES ('plan-a', 'tenant-a', 'a'), ('plan-b', 'tenant-a', 'a');
          INSERT INTO projects_decisions (id, tenant_id, project_id, plan_id, number, adr_number, created_at)
            VALUES ('a-adr', 'tenant-a', 'a', NULL, 1, 8, 3),
                   ('a-first', 'tenant-a', NULL, 'plan-b', 1, NULL, 1),
                   ('a-second', 'tenant-a', 'a', 'plan-a', 1, NULL, 2),
                   ('a-duplicate-adr', 'tenant-a', 'a', NULL, 2, 8, 4),
                   ('b-first', 'tenant-b', 'b', NULL, 1, NULL, 1);
        `)
        await client.query(sql.replace(/^BEGIN;\s*|\s*COMMIT;\s*$/g, ''))
        const decisions = await client.query(
          'SELECT id, project_id, number, legacy_plan_number FROM projects_decisions ORDER BY id'
        )
        expect(decisions.rows).toEqual([
          { id: 'a-adr', project_id: 'a', number: 8, legacy_plan_number: null },
          { id: 'a-duplicate-adr', project_id: 'a', number: 11, legacy_plan_number: null },
          { id: 'a-first', project_id: 'a', number: 9, legacy_plan_number: 1 },
          { id: 'a-second', project_id: 'a', number: 10, legacy_plan_number: 1 },
          { id: 'b-first', project_id: 'b', number: 1, legacy_plan_number: null },
        ])
        const projects = await client.query('SELECT id, next_decision_number FROM projects_projects ORDER BY id')
        expect(projects.rows).toEqual([
          { id: 'a', next_decision_number: 12 },
          { id: 'b', next_decision_number: 2 },
        ])
      } finally {
        await client.query('ROLLBACK')
        await client.end()
      }
    })

    it('allocates across plans under concurrency and does not reuse a deleted number', async () => {
      const planConcurrent = `plan_conc_${suffix}`
      await prisma.plan.create({
        data: {
          id: planConcurrent,
          tenantId,
          projectId,
          key: 'pconc',
          title: 'Concurrent Plan',
          kind: 'plan',
          createdAt: at,
          updatedAt: at,
        },
      })
      const create = (i: number) =>
        createDecision({
          id: `impdec_conc_${suffix}_${i}`,
          tenantId,
          projectId,
          planId: i % 2 ? planConcurrent : planA,
          runId: null,
          stepId: null,
          title: `Concurrent Decision ${i + 1}`,
          kind: 'decision',
          createdByExecutionId: null,
          bodyMarkdown: `Decide ${i + 1}`,
          status: 'proposed',
          revisionAuthor: { userId: null, executionId: null },
          createdAt: at + BigInt(i),
          updatedAt: at + BigInt(i),
        })
      const creates = Array.from({ length: 5 }, (_, i) => create(i))
      const results = await Promise.all(creates)
      const numbers = results
        .map((r) => r.number)
        .sort((a, b) => (a ?? 0) - (b ?? 0))
      expect(numbers).toEqual([1, 2, 3, 4, 5])
      const latest = results.find((row) => row.number === 5)!
      await prisma.decision.delete({ where: { id: latest.id } })
      expect((await create(5)).number).toBe(6)
    })

    it('upserting the same reference twice keeps one row', async () => {
      const decId = `impdec_ref_${suffix}`
      await prisma.decision.create({
        data: {
          id: decId,
          tenantId,
          projectId,
          planId: planA,
          number: 500,
          title: 'Reference Dedup Decision',
          bodyMarkdown: 'Decide once',
          createdAt: at,
          updatedAt: at,
        },
      })
      const refRow = {
        tenantId,
        decisionId: decId,
        targetType: 'brief',
        targetId: `brief_${suffix}`,
        targetBlockId: '',
        relation: 'governs',
        pinnedRevision: 1,
        provenance: 'native',
        createdAt: at,
      }
      await upsertDecisionReference(refRow)
      await upsertDecisionReference({ ...refRow, pinnedRevision: 2 })

      const rows = await prisma.decisionReference.findMany({
        where: { tenantId, decisionId: decId },
      })
      expect(rows).toHaveLength(1)
      expect(rows[0].pinnedRevision).toBe(2)
    })

    it('lists linked rules, settings, pages and tests and flags them on supersession', async () => {
      const scope = { tenantId, projectId }
      const timestamps = { createdAt: at, updatedAt: at }
      const id = generateId('decision')
      const replacementId = generateId('decision')
      await prisma.decision.createMany({ data: [
        { ...scope, ...timestamps, id, number: 600, title: 'Original default', bodyMarkdown: 'Use the old default.', status: 'accepted' },
        { ...scope, ...timestamps, id: replacementId, number: 601, title: 'Revised default', bodyMarkdown: 'Use the new default.' },
      ] })
      const entity = await prisma.softwareEntity.create({ data: {
        ...scope, ...timestamps, id: generateId('softwareEntity'), key: 'fee-default',
        name: 'Fee default', kind: 'setting',
      } })
      const statement = await prisma.softwareStatement.create({ data: {
        ...scope, ...timestamps, id: generateId('softwareStatement'), entityId: entity.id,
        key: 'fee-guard', kind: 'rule', title: 'Apply the fee', statement: 'Use the default fee.',
        decisionId: id, reviewedAt: at, reviewedByUserId: 'reviewer',
      } })
      const setting = await prisma.softwareSetting.create({ data: {
        ...scope, ...timestamps, id: generateId('softwareSetting'), entityId: entity.id, valueType: 'boolean', defaultValue: true,
      } })
      const binding = await prisma.softwareBinding.create({ data: {
        tenantId, createdAt: at, id: generateId('softwareBinding'), kind: 'path', locator: 'tests/fees.test.ts', identityKey: 'fee-test'
      } })
      const test = await prisma.softwareBindingLink.create({ data: {
        ...scope, ...timestamps, id: generateId('softwareBindingLink'), bindingId: binding.id,
        ownerType: 'statement', ownerId: statement.id, role: 'tests', freshness: 'current',
      } })
      const page = await prisma.docsPage.create({ data: {
        ...scope, ...timestamps, id: generateId('docsPage'), key: 'fees', title: 'Fees',
        mode: 'reference', audience: 'internal', unitStatus: 'verified', publishedRevisionId: 'published',
      } })
      const section = await prisma.docsSection.create({ data: {
        ...scope, ...timestamps, id: generateId('docsSection'), pageId: page.id,
        key: 'default', title: 'Default', order: 0, owner: 'human',
      } })
      for (const [targetType, targetId] of [
        ['software-setting', setting.id], ['software-setting-default', setting.id], ['doc', page.id],
      ]) {
        await upsertDecisionReference({
          tenantId, decisionId: id, targetType, targetId, targetBlockId: '',
          relation: 'governs', pinnedRevision: null, provenance: 'native', createdAt: at,
        })
      }
      const references = await listDecisionReferences(tenantId, id)
      const current = await listDecisionDependents(tenantId, projectId, id, references)
      expect(current.map(({ type, label }) => [type, label])).toEqual([
        ['statement', 'Apply the fee'], ['setting', 'Fee default'], ['setting-default', 'Fee default'],
        ['doc', 'Fees'], ['test', 'tests/fees.test.ts'],
      ])
      await updateDecision(id, { status: 'superseded', supersededById: replacementId, updatedAt: at + 1n })
      const dependents = await listDecisionDependents(tenantId, projectId, id, references)
      expect(dependents.map(({ status }) => status)).toEqual(Array(5).fill('needs review'))
      expect((await prisma.docsSection.findUniqueOrThrow({ where: { id: section.id } })).possiblyStale).toBe(true)
      expect((await prisma.softwareBindingLink.findUniqueOrThrow({ where: { id: test.id } })).freshnessReason).toBe('decision-superseded')
    })
  }
)
