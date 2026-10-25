import 'server-only'

import type { Project } from '@876/projects/contracts'

import { projects } from '../clients/projects.js'

/** Loads per-project goals concurrently for forms and settings summaries. */
export function listProjectGoals(orgId: string, projectItems: Project[]) {
  return Promise.all(
    projectItems.map((project) => projects.goals.list(orgId, project.id))
  )
}

/** Loads per-project task lists concurrently for forms and settings summaries. */
export function listProjectTaskLists(orgId: string, projectItems: Project[]) {
  return Promise.all(
    projectItems.map((project) => projects.taskLists.list(orgId, project.id))
  )
}
