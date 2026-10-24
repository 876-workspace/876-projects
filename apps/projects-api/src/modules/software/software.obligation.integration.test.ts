import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../db/index.js'
import { softwareReconcileInputSchema } from '@876/projects/contracts'
import * as repository from './software.obligation-repository.js'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'durable reconciliation obligations',
  () => {
    const tenantId = `test-${randomUUID()}`
    const input = softwareReconcileInputSchema.parse({
      runId: 'run-test',
      sourceRef: 'commit:abc',
      changes: [],
      contracts: [],
      behavioralHints: [],
    })
    let id: string
    afterAll(async () => {
      await prisma.reconciliationObligation.deleteMany({ where: { tenantId } })
      await disconnectDb()
    })
    it('deduplicates stable source identities and reports payload drift', async () => {
      const a = await repository.enqueue(
        tenantId,
        'org-test',
        'project-test',
        input
      )
      const b = await repository.enqueue(
        tenantId,
        'org-test',
        'project-test',
        input
      )
      expect(a!.id).toBe(b!.id)
      id = a!.id
      expect(
        await repository.enqueue(tenantId, 'org-test', 'project-test', {
          ...input,
          newFeature: true,
        })
      ).toBeNull()
    })
    it('claims once under concurrency and persists retry evidence', async () => {
      const claims = await Promise.all([
        repository.claim(id),
        repository.claim(id),
      ])
      expect(claims.filter(Boolean)).toHaveLength(1)
      const row = claims.find(Boolean)!
      expect(row.attempts).toBe(1)
      await repository.settle(id, 1, {
        status: 'pending',
        errorCode: 'projects/internal-error',
      })
      const pending = await prisma.reconciliationObligation.findUniqueOrThrow({
        where: { id },
      })
      expect(pending.status).toBe('pending')
      expect(pending.lastErrorCode).toBe('projects/internal-error')
      expect(pending.nextAttemptAt).toBeGreaterThan(pending.updatedAt)
    })
    it('recovers an expired claim and ignores stale attempt completion', async () => {
      await prisma.reconciliationObligation.update({
        where: { id },
        data: { nextAttemptAt: 0n, claimedUntil: 0n },
      })
      const recovered = await repository.claim(id)
      expect(recovered!.attempts).toBe(2)
      const outcome = {
        status: 'fulfilled' as const,
        result: {
          object: 'projects.software-reconciliation' as const,
          runId: 'run-test',
          docsStatus: 'failing',
          docsHealth: 'failing' as const,
          units: { covered: 0, missing: [], stale: [] },
          obligations: {
            open: 1,
            satisfied: 0,
            attested: 0,
            blocked: 0,
            waived: 0,
          },
          unresolvedFlags: [],
          staleGeneratedSections: [],
          possiblyStaleSections: [],
          linkedEntities: 0,
          staleBindings: 0,
          warnings: [],
        },
      }
      expect((await repository.settle(id, 1, outcome)).count).toBe(0)
      await repository.settle(id, 2, outcome)
      expect(
        (
          await prisma.reconciliationObligation.findUniqueOrThrow({
            where: { id },
          })
        ).status
      ).toBe('fulfilled')
      expect(await repository.claim(id)).toBeNull()
    })
  }
)
