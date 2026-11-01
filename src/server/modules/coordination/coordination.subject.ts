import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import * as discussions from '../discussions/index.js'
import * as initiatives from '../initiatives/index.js'
import * as projects from '../projects/index.js'

/** Health restored when a subject has no live Update. Plain string on purpose. */
export const NO_SIGNAL_HEALTH = 'no-signal'

export type CoordinationSubjectType = 'project' | 'initiative'

export type CoordinationSubject =
  | { type: 'project'; id: string; projectId: string }
  | { type: 'initiative'; id: string; projectId: null }

/**
 * The single place that knows how a subject type maps to a record: resolve,
 * set health, publish event and actor validation each have one case per type.
 */
export async function resolveSubject(
  tenantId: string,
  type: CoordinationSubjectType,
  ref: string
): Promise<
  | { subject: CoordinationSubject; error: null }
  | { subject: null; error: ProjectsError }
> {
  switch (type) {
    case 'project': {
      const project = await projects.resolveProject(tenantId, ref)
      if (!project)
        return { subject: null, error: getError('projects/project-not-found') }
      return {
        subject: { type: 'project', id: project.id, projectId: project.id },
        error: null,
      }
    }
    case 'initiative': {
      const initiative = await initiatives.resolveInitiative(tenantId, ref)
      if (!initiative)
        return {
          subject: null,
          error: getError('projects/initiative-not-found'),
        }
      return {
        subject: { type: 'initiative', id: initiative.id, projectId: null },
        error: null,
      }
    }
  }
}

/** Writes the subject's health with the caller's client (same transaction). */
export async function setSubjectHealth(
  client: Prisma.TransactionClient,
  tenantId: string,
  subject: CoordinationSubject,
  health: string
): Promise<void> {
  switch (subject.type) {
    case 'project':
      await projects.setHealth(client, tenantId, subject.id, health)
      return
    case 'initiative':
      await initiatives.setHealth(client, tenantId, subject.id, health)
      return
  }
}

/** Records the subject's own activity event when one of its Updates is published. */
export async function recordSubjectUpdatePublished(
  client: Prisma.TransactionClient,
  tenantId: string,
  subject: CoordinationSubject,
  update: { id: string; health: string },
  publishedByUserId: string | null
): Promise<void> {
  if (subject.type !== 'initiative') return
  await initiatives.recordUpdatePublished(
    client,
    tenantId,
    subject.id,
    update.id,
    update.health,
    publishedByUserId ? { type: 'user', id: publishedByUserId } : undefined
  )
}

/**
 * The Project an agent execution must belong to for it to author on the
 * subject: the Project itself, or any Project attached to the Initiative.
 */
export async function executionBelongsToSubject(
  tenantId: string,
  subject: CoordinationSubject,
  runProjectId: string
): Promise<boolean> {
  if (subject.type === 'project') return subject.projectId === runProjectId
  return initiatives.isProjectAttached(tenantId, subject.id, runProjectId)
}

/**
 * Validates and describes the author of a write. For an Initiative, an agent
 * execution is accepted when its Run belongs to a Project attached to it.
 */
export async function resolveSubjectActor(
  organizationId: string,
  tenantId: string,
  subject: CoordinationSubject,
  body: { authorUserId?: string; authorExecutionId?: string }
) {
  if (subject.type === 'project' || !body.authorExecutionId)
    return discussions.resolveActor(
      organizationId,
      subject.projectId ?? '',
      body
    )
  // Delivery also consumes coordination helpers; load it only when needed.
  const delivery = await import('../delivery/index.js')
  const execution = await delivery.retrieveExecution(
    organizationId,
    body.authorExecutionId
  )
  if (execution.error) return execution
  const run = await delivery.retrieveRun(organizationId, execution.data.runId)
  if (run.error) return run
  if (!(await executionBelongsToSubject(tenantId, subject, run.data.projectId)))
    return { data: null, error: getError('projects/execution-not-found') }
  return discussions.resolveActor(organizationId, run.data.projectId, body)
}
