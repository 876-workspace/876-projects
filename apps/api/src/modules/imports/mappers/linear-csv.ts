import type {
  ImportRowError,
  ImportRowInput,
  MapperResult,
} from '../import.types.js'
import { normalizeHeader, parseCsv, rowToRecord } from './csv.js'
import {
  normalizePriority,
  normalizeStatus,
  parseInteger,
  parseUnixDate,
  splitList,
} from './normalize.js'

// Unverified Linear CSV export column list: ID, Team, Title, Description,
// Status, Estimate, Priority, Project ID, Project, Project Milestone ID,
// Project Milestone, Creator, Assignee, Labels, Cycle Number, Cycle Name,
// Cycle Start, Cycle End, Created, Updated, Started, Triaged, Completed,
// Canceled, Archived, Due Date, Parent issue, Initiatives, SLA Status.
const KNOWN = new Set([
  'id',
  'team',
  'title',
  'description',
  'status',
  'estimate',
  'priority',
  'projectid',
  'project',
  'projectmilestoneid',
  'projectmilestone',
  'milestoneid',
  'milestone',
  'creator',
  'assignee',
  'labels',
  'cyclenumber',
  'cyclename',
  'cyclestart',
  'cycleend',
  'created',
  'updated',
  'started',
  'triaged',
  'completed',
  'canceled',
  'archived',
  'duedate',
  'parentissue',
  'initiatives',
  'slastatus',
])

const COLUMN_ALIASES: Record<string, string> = {
  'issue-id': 'id',
  identifier: 'id',
  'project-id': 'projectid',
  'project-milestone-id': 'projectmilestoneid',
  'project-milestone': 'projectmilestone',
  'milestone-id': 'milestoneid',
  'due-date': 'duedate',
  'parent-issue': 'parentissue',
  'cycle-number': 'cyclenumber',
  'cycle-name': 'cyclename',
  'cycle-start': 'cyclestart',
  'cycle-end': 'cycleend',
  'sla-status': 'slastatus',
}

const LINEAR_PRIORITY_ALIASES: Record<
  string,
  'none' | 'low' | 'medium' | 'high' | 'urgent'
> = {
  'no priority': 'none',
  nopriority: 'none',
  '0': 'none',
  '1': 'urgent',
  '2': 'high',
  '3': 'medium',
  '4': 'low',
}

function canonical(header: string): string {
  const normalized = normalizeHeader(header)
  return COLUMN_ALIASES[normalized] ?? normalized
}

function parseLinearPriority(
  raw: string
): 'none' | 'low' | 'medium' | 'high' | 'urgent' | null {
  const cleaned = raw.trim().toLowerCase()
  if (cleaned === '') return null
  return LINEAR_PRIORITY_ALIASES[cleaned] ?? normalizePriority(cleaned)
}

export function mapLinearCsv(text: string): MapperResult {
  const table = parseCsv(text)
  const unmappedFields = table.headers.filter(
    (header) => !KNOWN.has(canonical(header))
  )
  const rows: ImportRowInput[] = []
  const rowErrors: ImportRowError[] = []
  const notes: string[] = [
    'Linear issue IDs are preserved as externalRef; the importer does not reuse Linear identifiers.',
    'Linear project milestones map to 876 Goals, found or created by name in the target Project (goalName).',
  ]
  table.rows.forEach((sourceRow, rowIndex) => {
    const raw = rowToRecord(table.headers, sourceRow)
    const record: Record<string, string> = {}
    for (const [key, value] of Object.entries(raw))
      record[canonical(key)] = value
    const title = record.title ?? ''
    if (title === '') {
      rowErrors.push({ rowIndex, message: 'Title is required.' })
      return
    }
    const rawPriority = record.priority ?? ''
    const priority =
      rawPriority === '' ? null : parseLinearPriority(rawPriority)
    if (rawPriority !== '' && priority === null)
      notes.push(
        `Row ${rowIndex}: Linear priority '${rawPriority}' is not recognized and was dropped.`
      )
    const estimateRaw = record.estimate ?? ''
    const goalName = (record.projectmilestone || record.milestone || '').trim()
    if (goalName === '' && (record.projectmilestoneid || record.milestoneid))
      notes.push(
        `Row ${rowIndex}: Linear milestone has an ID but no name, so no Goal was set.`
      )
    rows.push({
      kind: 'work-item',
      workItem: {
        title,
        description: record.description || null,
        status: record.status ? normalizeStatus(record.status) : null,
        priority,
        projectKey: record.team || null,
        goalName: goalName !== '' ? goalName : null,
        dueDate: record.duedate ? parseUnixDate(record.duedate) : null,
        estimate: estimateRaw !== '' ? parseInteger(estimateRaw) : null,
        labels: record.labels ? splitList(record.labels) : null,
        externalRef: record.id || null,
      },
    })
  })
  return { bundle: { rows }, rowErrors, unmappedFields, notes }
}
