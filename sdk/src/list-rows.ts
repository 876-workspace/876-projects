import { z, type ZodType } from 'zod'

import { goalDetailSchema } from './goal-details.js'
import { initiativeRollupSchema, initiativeSchema } from './initiatives.js'
import { projectProgressSchema } from './project-progress.js'
import { serializedTeamSchema } from './teams/contracts.js'
import {
  cycleSchema,
  labelSchema,
  projectSchema,
  taskListSchema,
} from './types.js'
import { statusUpdateFeedSubjectSchema } from './types/status-update-feed.js'

/*
 * The rows of the lists that run on views. Each is the record with the names
 * and totals its columns show, so a page never has to ask for them row by row.
 */

const name = z.string().nullable()
const count = z.number().int().nonnegative()
/** Work done out of all work; canceled work is in neither. */
export const workProgressSchema = z.object({ total: count, completed: count })
export type WorkProgress = z.infer<typeof workProgressSchema>

export const projectListRowSchema = projectSchema.extend({
  teams: z.array(
    z.object({ id: z.string(), key: z.string(), name: z.string() })
  ),
  progress: projectProgressSchema,
  blockedIssueCount: count,
  lastUpdateAt: z.number().nullable(),
})
export type ProjectListRow = z.infer<typeof projectListRowSchema>

export const goalListRowSchema = goalDetailSchema.extend({
  projectName: name,
  teamName: name,
  progress: workProgressSchema,
})
export type GoalListRow = z.infer<typeof goalListRowSchema>

export const initiativeListRowSchema = initiativeSchema.extend({
  leadTeamName: name,
  rollup: initiativeRollupSchema.nullable(),
})
export type InitiativeListRow = z.infer<typeof initiativeListRowSchema>

export const cycleListRowSchema = cycleSchema.extend({
  projectName: name,
  teamName: name,
})
export type CycleListRow = z.infer<typeof cycleListRowSchema>

export const labelListRowSchema = labelSchema.extend({
  groupName: name,
  /** Labels in this group; 0 for a label. */
  childCount: count,
})
export type LabelListRow = z.infer<typeof labelListRowSchema>

export const teamListRowSchema = serializedTeamSchema.extend({
  parentTeamName: name,
  memberCount: count,
})
export type TeamListRow = z.infer<typeof teamListRowSchema>

export const taskListRowSchema = taskListSchema.extend({ goalName: name })
export type TaskListRow = z.infer<typeof taskListRowSchema>

export const updateListRowSchema = z.object({
  id: z.string(),
  subjectType: statusUpdateFeedSubjectSchema,
  subjectId: z.string(),
  subjectName: z.string(),
  health: z.string(),
  excerpt: z.string(),
  authorUserId: name,
  /** Null while it is a draft. */
  publishedAt: z.number().nullable(),
  createdAt: z.number(),
  followed: z.boolean(),
  directlyFollowed: z.boolean(),
})
export type UpdateListRow = z.infer<typeof updateListRowSchema>

/** The row each list returns, by resource key. */
export type ListRows = {
  'projects.projects': ProjectListRow
  'projects.goals': GoalListRow
  'projects.initiatives': InitiativeListRow
  'projects.cycles': CycleListRow
  'projects.labels': LabelListRow
  'projects.teams': TeamListRow
  'projects.task-lists': TaskListRow
  'projects.updates': UpdateListRow
}

export const LIST_ROW_SCHEMAS: {
  [Key in keyof ListRows]: ZodType<ListRows[Key]>
} = {
  'projects.projects': projectListRowSchema,
  'projects.goals': goalListRowSchema,
  'projects.initiatives': initiativeListRowSchema,
  'projects.cycles': cycleListRowSchema,
  'projects.labels': labelListRowSchema,
  'projects.teams': teamListRowSchema,
  'projects.task-lists': taskListRowSchema,
  'projects.updates': updateListRowSchema,
}
