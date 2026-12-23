import { randomUUID } from 'node:crypto'
import { SERVICE_TOKEN_HEADER } from '@876/projects/shared/core/service-auth/claims'
import { prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { nowUnixSeconds } from '../../../platform/timestamps.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'

/** The scoped platform token that `src/test/setup.ts` installs. */
export const SERVICE_HEADERS = { [SERVICE_TOKEN_HEADER]: 'scoped-test-token' }

export type Workspace = Awaited<ReturnType<typeof createWorkspace>>

/** One organization with a project and a plan, in a real database. */
export async function createWorkspace() {
  const suffix = randomUUID().replaceAll('-', '').slice(0, 10)
  const at = BigInt(nowUnixSeconds())
  const stamps = { createdAt: at, updatedAt: at }
  const tenantId = generateId('tenant')
  const organizationId = `org_handoff_${suffix}`
  await prisma.tenant.create({
    data: { id: tenantId, organizationId, ...stamps },
  })
  let issueNumber = 0
  let projectNumber = 0

  async function createProject(visibility = 'organization') {
    projectNumber += 1
    const id = generateId('project')
    const key = `H${projectNumber}${suffix.slice(0, 5)}`.toUpperCase()
    await prisma.project.create({
      data: {
        id,
        tenantId,
        key,
        slug: key.toLowerCase(),
        name: `Project ${projectNumber}`,
        visibility,
        ...stamps,
      },
    })
    return { id, key }
  }

  async function createIssue(
    project: { id: string; key: string },
    title: string
  ) {
    issueNumber += 1
    const id = generateId('issue')
    const identifier = `${project.key}-${issueNumber}`
    await createIssueFixture({
      data: {
        id,
        tenantId,
        projectId: project.id,
        number: issueNumber,
        identifier,
        title,
        ...stamps,
      },
    })
    return { id, identifier }
  }

  async function createPlan(project: { id: string }, title: string) {
    const id = generateId('plan')
    await prisma.plan.create({
      data: {
        id,
        tenantId,
        projectId: project.id,
        key: `plan-${id.slice(-12)}`,
        title,
        kind: 'plan',
        status: 'active',
        ...stamps,
      },
    })
    return { id, title, projectId: project.id }
  }

  async function createRun(project: { id: string }, issue: { id: string }) {
    const id = generateId('run')
    await prisma.run.create({
      data: {
        id,
        tenantId,
        projectId: project.id,
        issueId: issue.id,
        number: 1,
        title: 'Run',
        status: 'implementing',
        targets: [],
        ...stamps,
      },
    })
    return { id }
  }

  async function createBrief(
    title: string,
    place: { runId?: string; phaseId?: string },
    kind = 'implementation'
  ) {
    const id = generateId('brief')
    const key = title.toLowerCase().replaceAll(' ', '-')
    await prisma.brief.create({
      data: {
        id,
        tenantId,
        ...place,
        key,
        title,
        kind,
        bodyMarkdown: `# ${title}\n\nBuild it.`,
        status: 'ready',
        issuedAt: at,
        scopePaths: [],
        forbiddenPaths: [],
        ...stamps,
      },
    })
    return { id, key, title }
  }

  /** A phase with one Brief, and Issues linked in the given order. */
  async function createPhaseBrief(
    plan: { id: string; projectId: string },
    number: number,
    title: string,
    issues: { id: string }[],
    kind?: string
  ) {
    const phaseId = generateId('planPhase')
    await prisma.planPhase.create({
      data: {
        id: phaseId,
        tenantId,
        projectId: plan.projectId,
        planId: plan.id,
        number,
        title,
        position: number,
        ...stamps,
        issues: {
          create: issues.map((issue, index) => ({
            issueId: issue.id,
            createdAt: at + BigInt(index),
          })),
        },
      },
    })
    const brief = await createBrief(title, { phaseId }, kind)
    return { ...brief, phaseId }
  }

  const project = await createProject()
  return {
    at,
    tenantId,
    organizationId,
    project,
    base: `/v1/organizations/${organizationId}/delivery/work-handoffs`,
    createProject,
    createIssue,
    createPlan,
    createRun,
    createBrief,
    createPhaseBrief,
  }
}
