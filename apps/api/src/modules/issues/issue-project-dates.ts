import { PROJECT_DATE_BOUNDARIES_KEY } from '@876/projects/preferences'
import { getError, isProjectsError } from '../../http/errors.js'
import { retrieve } from '../preferences/preferences.service.js'

type DateValue = number | bigint | null | undefined
type ProjectDates = {
  id: string
  startDate: DateValue
  startDatePrecision: string
  targetDate: DateValue
  targetDatePrecision: string
}
export const ISSUE_PROJECT_DATE_FIELDS = [
  'dueDate',
  'plannedStartDate',
  'plannedFinishDate',
] as const
export type IssueProjectDates = Partial<
  Record<(typeof ISSUE_PROJECT_DATE_FIELDS)[number], DateValue>
>

/** UTC start (inclusive) and end (exclusive) of a project date at its selected precision. */
function precisionBoundary(
  value: DateValue,
  precision: string,
  upper: boolean
) {
  if (value == null) return null
  const date = new Date(Number(value) * 1000)
  const month = date.getUTCMonth()
  date.setUTCHours(0, 0, 0, 0)

  const months =
    precision === 'year'
      ? 12
      : precision === 'half'
        ? 6
        : precision === 'quarter'
          ? 3
          : precision === 'month'
            ? 1
            : 0
  if (months) {
    const beginning = Math.floor(month / months) * months
    date.setUTCMonth(beginning + (upper ? months : 0), 1)
  } else if (upper) {
    date.setUTCDate(date.getUTCDate() + 1)
  }
  return date.getTime() / 1000
}

export async function enforceIssueProjectDates(
  organizationId: string,
  project: ProjectDates | null,
  dates: IssueProjectDates
) {
  if (
    !project ||
    (project.startDate == null && project.targetDate == null) ||
    ISSUE_PROJECT_DATE_FIELDS.every((field) => dates[field] == null)
  )
    return null

  // Use the non-best-effort reader: an unavailable setting must not quietly
  // remove an enabled constraint from an Issue write.
  const preference = await retrieve(
    organizationId,
    PROJECT_DATE_BOUNDARIES_KEY,
    { projectId: project.id },
    { userId: null, appId: null, permissions: [] }
  )
  if (isProjectsError(preference)) return preference
  if (preference.value !== true) return null

  const start = precisionBoundary(
    project.startDate,
    project.startDatePrecision,
    false
  )
  const end = precisionBoundary(
    project.targetDate,
    project.targetDatePrecision,
    true
  )
  for (const field of ISSUE_PROJECT_DATE_FIELDS) {
    const date = dates[field]
    if (date == null) continue
    if (
      (start !== null && Number(date) < start) ||
      (end !== null && Number(date) >= end)
    ) {
      const label =
        field === 'dueDate'
          ? 'Due date'
          : field === 'plannedStartDate'
            ? 'Planned start'
            : 'Planned finish'
      return getError('projects/invalid-request', {
        param: field,
        message: `${label} must fall within the project's start and target dates.`,
      })
    }
  }
  return null
}
