import { listGoals } from '../../statistics/datasets/goals.js'
import { inGoals, listIssueRecords } from '../../statistics/datasets/issues.js'
import { done, percent, type ReportExecutor } from './types.js'

export const goalProgressExecutor: ReportExecutor = async (context) => {
  const goals = await listGoals(context)
  const issues =
    goals.length === 0
      ? []
      : await listIssueRecords(
          { ...context, scope: { type: 'organization' } },
          'all',
          [inGoals(goals.map((goal) => goal.id))]
        )
  const rows = goals.map((goal) => {
    const own = issues.filter(
      (issue) => issue.goalId === goal.id && issue.category !== 'canceled'
    )
    const completed = own.filter(
      (issue) => issue.category === 'completed'
    ).length
    return {
      goal: goal.id,
      'goal-key': goal.key,
      'goal-name': goal.name,
      project: goal.projectId,
      'project-name': goal.project.name,
      status: goal.status,
      owner: goal.ownerUserId,
      'target-date': goal.targetDate === null ? null : Number(goal.targetDate),
      issues: own.length,
      completed,
      'completion-percent': percent(
        own.length > 0 ? completed / own.length : null
      ),
    }
  })
  return done({ rows })
}
