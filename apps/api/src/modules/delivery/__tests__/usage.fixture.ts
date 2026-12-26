import { randomUUID } from 'node:crypto'
import type { UsageObservationInput } from '@876/projects'
import type { Prisma } from '../../../db/generated/prisma/client.js'
import { prisma } from '../../../db/index.js'

/** An organization with one project, one Issue and one Run, for usage tests on a real database. */
export async function createUsageOrganization() {
  const suffix = randomUUID().replaceAll('-', '').slice(0, 12)
  const id = (name: string) => `${name}_${suffix}`
  const tenantId = id('prjten')
  const organizationId = id('org')
  const at = 1_798_000_000n
  const stamps = { createdAt: at, updatedAt: at }
  await prisma.tenant.create({
    data: { id: tenantId, organizationId, ...stamps },
  })

  async function addProject(name: string) {
    const projectId = id(`prj_${name}`)
    await prisma.project.create({
      data: {
        id: projectId,
        tenantId,
        name,
        key: name.toUpperCase(),
        slug: name,
        status: 'active',
        visibility: 'organization',
        ...stamps,
      },
    })
    const stateId = id(`wfs_${name}`)
    await prisma.workflowState.create({
      data: {
        id: stateId,
        tenantId,
        key: name,
        name,
        category: 'started',
        color: 'gray',
        ...stamps,
      },
    })
    const issueId = id(`iss_${name}`)
    await prisma.issue.create({
      data: {
        id: issueId,
        tenantId,
        projectId,
        workflowStateId: stateId,
        number: 1,
        identifier: `${name.toUpperCase()}-1`,
        title: name,
        ...stamps,
      },
    })
    return { projectId, issueId }
  }

  let runs = 0
  async function addRun(
    project: { projectId: string; issueId: string },
    data: Partial<Prisma.RunUncheckedCreateInput> = {}
  ) {
    runs += 1
    const runId = id(`run_${runs}`)
    await prisma.run.create({
      data: {
        id: runId,
        tenantId,
        projectId: project.projectId,
        issueId: project.issueId,
        number: runs,
        title: `Run ${runs}`,
        status: 'implementing',
        targets: [],
        ...stamps,
        ...data,
      },
    })
    return runId
  }

  const main = await addProject('main')
  const runId = await addRun(main)

  async function addExecution(
    name: string,
    data: Partial<Prisma.ExecutionUncheckedCreateInput> = {}
  ) {
    const executionId = id(`agex_${name}`)
    await prisma.execution.create({
      data: {
        id: executionId,
        tenantId,
        runId,
        role: 'implementer',
        status: 'running',
        ...stamps,
        ...data,
      },
    })
    return executionId
  }

  return {
    id,
    tenantId,
    organizationId,
    at: Number(at),
    stamps,
    main,
    runId,
    addProject,
    addRun,
    addExecution,
    remove: () => prisma.tenant.delete({ where: { id: tenantId } }),
  }
}

/** One Claude request as a reader sends it. */
export function usageReading(
  requestKey: string,
  overrides: Partial<UsageObservationInput> = {}
): UsageObservationInput {
  return {
    requestKey,
    source: 'transcript',
    grain: 'request',
    inputTokens: 1_000,
    cachedInputTokens: 800,
    cacheWrite5mTokens: 0,
    cacheWrite1hTokens: 100,
    outputTokens: 1,
    reasoningTokens: null,
    observedAt: 1_798_000_000,
    ...overrides,
  }
}
