/** Reference data collected while fetching, kept in ImportJob.bundle.linear. */
export type LinearRefs = {
  teams: Array<{ id: string; key: string; name: string; private: boolean }>
  projects: Array<{ id: string; name: string; teamKeys: string[] }>
  initiatives: Array<{
    id: string
    name: string
    description: string | null
    status: string | null
    targetDate: number | null
    projectIds: string[]
  }>
  milestones: Array<{
    id: string
    name: string
    projectId: string | null
    description: string | null
    targetDate: number | null
  }>
  users: Array<{ id: string; name: string | null; email: string | null }>
}

export function emptyLinearRefs(): LinearRefs {
  return { teams: [], projects: [], initiatives: [], milestones: [], users: [] }
}

export type LinearComment = {
  id: string
  body: string
  createdAt: number | null
  authorId: string | null
  authorName: string | null
  authorEmail: string | null
}

export type LinearAttachment = {
  id: string
  title: string | null
  url: string
}

/** One Linear user and the 876 member they map to; null means historical attribution only. */
export type LinearPerson = {
  linearId: string
  name: string | null
  email: string | null
  userId: string | null
  matchedBy: 'email' | 'manual' | null
}

export const REPORT_ENTITIES = [
  'issues',
  'relations',
  'projectTeams',
  'initiatives',
  'initiativeProjects',
  'milestones',
  'comments',
  'attachments',
] as const
export type ReportEntity = (typeof REPORT_ENTITIES)[number]

export type ReportOutcome =
  | 'created'
  | 'updated'
  | 'skipped'
  | 'failed'
  | 'unsupported'
  | 'conflict'

export type ReportItem = {
  sourceId: string
  outcome: ReportOutcome
  reason?: string
}

export type EntityReport = {
  source: number
  created: number
  updated: number
  skipped: number
  failed: number
  unsupported: number
  conflicts: number
  items: ReportItem[]
}

export type ReconciliationReport = {
  generatedAt: number
  entities: Record<ReportEntity, EntityReport>
}

export function readPeople(preview: unknown): LinearPerson[] {
  const people = (preview as { people?: unknown } | null)?.people
  return Array.isArray(people) ? (people as LinearPerson[]) : []
}
