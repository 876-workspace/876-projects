import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import * as projects from '../projects/index.js'

/** Health restored when a subject has no live Update. Plain string on purpose. */
export const NO_SIGNAL_HEALTH = 'no-signal'

export type CoordinationSubjectType = 'project' | 'initiative'

export type CoordinationSubject = {
  type: 'project'
  id: string
  projectId: string
}

/**
 * The single place that knows how a subject type maps to a record. Initiative
 * support is a new case here (resolve, set health) plus its cleanup case.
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
    case 'initiative':
      return {
        subject: null,
        error: getError('projects/subject-not-supported'),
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
  }
}
