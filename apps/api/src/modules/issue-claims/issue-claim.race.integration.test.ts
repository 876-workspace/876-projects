import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { createIssueFixture } from '../../test/issue-fixture.js'
import { prisma, disconnectDb } from '../../db/index.js'
import { bulkUpdate, update } from '../issues/index.js'
import { claimIssue, claimRefusal } from './index.js'

vi.mock('../../platform/team-identity.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../platform/team-identity.js')>()),
  resolveTeamFlags: async () => new Set(),
  loadCoreTeamPeople: async () => [],
}))

const RACES = 15
const ONE_WINNER = Array.from({ length: RACES }, () => ['ISSUE_CLAIMED', 'won'])

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'two sessions taking one Issue at the same moment',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`,
      organizationId = `org_${suffix}`,
      projectId = `prj_${suffix}`
    const first = {
      runId: `imprun_a_${suffix}`,
      executionId: `agex_a_${suffix}`,
    }
    const second = {
      runId: `imprun_b_${suffix}`,
      executionId: `agex_b_${suffix}`,
    }
    const at = BigInt(Math.floor(Date.now() / 1000))
    let issueNumber = 0

    beforeAll(async () => {
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: at, updatedAt: at },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'RACE',
          slug: suffix,
          name: 'Claim races',
          createdAt: at,
          updatedAt: at,
        },
      })
      for (const [index, session] of [first, second].entries()) {
        const anchor = await freshIssue()
        await prisma.run.create({
          data: {
            id: session.runId,
            tenantId,
            projectId,
            issueId: anchor.id,
            number: index + 1,
            title: 'Racing run',
            targets: [],
            status: 'implementing',
            executionPattern: 'direct',
            createdAt: at,
            updatedAt: at,
          },
        })
        await prisma.execution.create({
          data: {
            id: session.executionId,
            tenantId,
            runId: session.runId,
            role: 'implementer',
            status: 'running',
            startedAt: at,
            createdAt: at,
            updatedAt: at,
          },
        })
      }
    })

    afterAll(async () => {
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await disconnectDb()
    })

    async function freshIssue() {
      issueNumber += 1
      return createIssueFixture({
        data: {
          id: `iss_${issueNumber}_${suffix}`,
          tenantId,
          projectId,
          number: issueNumber,
          identifier: `RACE-${issueNumber}`,
          title: 'Contested',
          createdAt: at,
          updatedAt: at,
        },
      })
    }

    function mutationBy(session: typeof first) {
      return {
        actor: { type: 'agent' as const, id: session.executionId },
        createSource: 'mcp' as const,
        sessionId: session.executionId,
      }
    }

    async function setInProgress(issueId: string, session: typeof first) {
      const result = await update(
        organizationId,
        issueId,
        { status: 'in-progress' },
        mutationBy(session)
      )
      return result.error?.code ?? 'won'
    }

    /** A bulk refusal carries each Issue's own refusal in its details. */
    async function setAllInProgress(issueIds: string[], session: typeof first) {
      const { error } = await bulkUpdate(
        organizationId,
        {
          issueIds,
          operations: [{ type: 'set-status', value: 'in-progress' }],
        },
        mutationBy(session)
      )
      if (!error) return 'won'
      const failures = error.details?.failures as { code: string }[] | undefined
      return failures?.map(({ code }) => code).join() ?? error.code
    }

    /** A worker launch claims inside its own transaction. */
    async function launchOn(issueId: string, session: typeof first) {
      try {
        await prisma.$transaction((tx) =>
          claimIssue(tx, {
            organizationId,
            tenantId,
            projectId,
            issueId,
            ...session,
            timestamp: at,
          })
        )
        return 'won'
      } catch (error) {
        const refusal = claimRefusal(error)
        if (refusal) return refusal.code
        throw error
      }
    }

    async function race(contenders: (issueId: string) => Promise<string>[]) {
      const outcomes: string[][] = []
      const holds: number[] = []
      for (let round = 0; round < RACES; round += 1) {
        const issue = await freshIssue()
        const settled = await Promise.allSettled(contenders(issue.id))
        outcomes.push(
          settled
            .map((entry) =>
              entry.status === 'fulfilled' ? entry.value : String(entry.reason)
            )
            .sort()
        )
        holds.push(
          await prisma.issueClaim.count({
            where: { tenantId, issueId: issue.id, releasedAt: null },
          })
        )
      }
      return { outcomes, holds }
    }

    const oneHold = Array.from({ length: RACES }, () => 1)

    it('gives one of two status changes the Issue', async () => {
      const { outcomes, holds } = await race((issueId) => [
        setInProgress(issueId, first),
        setInProgress(issueId, second),
      ])

      expect(outcomes).toEqual(ONE_WINNER)
      expect(holds).toEqual(oneHold)
    }, 60_000)

    it('gives a status change or a launch the Issue without deadlocking', async () => {
      const { outcomes, holds } = await race((issueId) => [
        setInProgress(issueId, first),
        launchOn(issueId, second),
      ])

      expect(outcomes).toEqual(ONE_WINNER)
      expect(holds).toEqual(oneHold)
    }, 60_000)

    it('gives a bulk status change or a launch the Issue without deadlocking', async () => {
      const outcomes: string[][] = []
      for (let round = 0; round < RACES; round += 1) {
        const issueIds = [(await freshIssue()).id, (await freshIssue()).id]
        const settled = await Promise.allSettled([
          setAllInProgress(issueIds, first),
          launchOn(issueIds[1]!, second),
        ])
        outcomes.push(
          settled
            .map((entry) =>
              entry.status === 'fulfilled' ? entry.value : String(entry.reason)
            )
            .sort()
        )
        for (const issueId of issueIds)
          expect(
            await prisma.issueClaim.count({
              where: { tenantId, issueId, releasedAt: null },
            })
          ).toBeLessThanOrEqual(1)
      }

      expect(outcomes).toEqual(ONE_WINNER)
    }, 60_000)
  }
)
