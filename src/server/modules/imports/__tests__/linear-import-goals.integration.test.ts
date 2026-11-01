import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { prisma } from '../../../db/index.js'
import * as projectsService from '../../projects/projects.service.js'
import * as tenants from '../../tenants/index.js'
import { commitJob, createJob } from '../imports.service.js'

const org = 'org_linear_import_goals'

async function clean() {
  const stale = await prisma.tenant.findFirst({
    where: { organizationId: org },
    select: { id: true },
  })
  if (!stale) return
  await prisma.importJobRow.deleteMany({ where: { tenantId: stale.id } })
  await prisma.importJob.deleteMany({ where: { tenantId: stale.id } })
  await prisma.issue.deleteMany({ where: { tenantId: stale.id } })
  await prisma.goal.deleteMany({ where: { tenantId: stale.id } })
  await prisma.project.deleteMany({ where: { tenantId: stale.id } })
  await prisma.tenant.deleteMany({ where: { organizationId: org } })
}

describe.runIf(process.env.PROJECTS_PROJECT_DB_TESTS === '1')(
  'Linear CSV commit with milestones',
  () => {
    beforeAll(async () => {
      await clean()
      await tenants.ensure(org)
    })
    afterAll(clean)

    it('commits milestone rows into find-or-created Goals, using Team as the Project', async () => {
      const project = await projectsService.create(org, {
        name: 'Linear import',
        key: 'LIN',
      })
      expect(project.error).toBeNull()
      const csv = [
        'ID,Team,Title,Status,Project ID,Project,Project Milestone ID,Project Milestone',
        'ENG-1,LIN,First,Todo,lin_proj_foreign,Alpha,ms_1,Phase 1',
        'ENG-2,LIN,Second,Todo,lin_proj_foreign,Alpha,ms_1,phase 1',
        'ENG-3,LIN,Third,Todo,lin_proj_foreign,Alpha,ms_2,Phase 2',
        'ENG-4,LIN,No milestone,Todo,lin_proj_foreign,Alpha,,',
      ].join('\n')
      const job = await createJob(org, { source: 'linear-csv', content: csv })
      expect(job.error).toBeNull()
      const committed = await commitJob(org, job.data!.id)
      expect(committed.error).toBeNull()
      expect(committed.data?.failureCount).toBe(0)
      expect(committed.data?.successCount).toBe(4)

      const goals = await prisma.goal.findMany({
        where: { projectId: project.data!.id },
        orderBy: { name: 'asc' },
      })
      expect(goals.map((goal) => goal.name)).toEqual(['Phase 1', 'Phase 2'])
      const issues = await prisma.issue.findMany({
        where: { projectId: project.data!.id },
        orderBy: { title: 'asc' },
      })
      const phase1 = goals[0]!.id
      const byTitle = new Map(issues.map((issue) => [issue.title, issue]))
      expect(byTitle.get('First')?.goalId).toBe(phase1)
      expect(byTitle.get('Second')?.goalId).toBe(phase1)
      expect(byTitle.get('Third')?.goalId).toBe(goals[1]!.id)
      expect(byTitle.get('No milestone')?.goalId).toBeNull()
    })
  }
)
