import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { disconnectDb, prisma } from '../../../db/index.js'
import {
  createDecision,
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
      expect(row.adrNumber).toBeNull()
      expect(row.alternatives).toEqual([])
      expect(row.consequencesMarkdown).toBe('')
      expect(row.provenance).toBe('native')
      expect(row.currentRevision).toBe(1)
      expect(row.number).toBeNull()
    })

    it('keeps numbers unique per plan, or per project without a plan', async () => {
      await prisma.decision.create({
        data: decisionData({ planId: planA, projectId, number: 1 }),
      })
      await expect(
        prisma.decision.create({
          data: decisionData({ planId: planA, projectId, number: 1 }),
        })
      ).rejects.toThrow()
      await prisma.decision.create({
        data: decisionData({ planId: planB, projectId, number: 1 }),
      })

      await prisma.decision.create({
        data: decisionData({ projectId, number: 1 }),
      })
      await expect(
        prisma.decision.create({ data: decisionData({ projectId, number: 1 }) })
      ).rejects.toThrow()
      await prisma.decision.create({
        data: decisionData({ projectId: otherProjectId, number: 1 }),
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

    it('concurrent creates in one Plan end with numbers 1-5, none duplicated', async () => {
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
      const creates = Array.from({ length: 5 }, (_, i) =>
        createDecision({
          id: `impdec_conc_${suffix}_${i}`,
          tenantId,
          projectId,
          planId: planConcurrent,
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
      )
      const results = await Promise.all(creates)
      const numbers = results
        .map((r) => r.number)
        .sort((a, b) => (a ?? 0) - (b ?? 0))
      expect(numbers).toEqual([1, 2, 3, 4, 5])
    })

    it('upserting the same reference twice keeps one row', async () => {
      const decId = `impdec_ref_${suffix}`
      await prisma.decision.create({
        data: {
          id: decId,
          tenantId,
          projectId,
          planId: planA,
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
  }
)
