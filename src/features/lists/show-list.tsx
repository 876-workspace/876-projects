import type { ReactElement } from 'react'
import type { ListRows } from '@876/projects/contracts'
import type { ListScope } from '@876/projects/list-views'
import { moduleKeyOf, type ModuleResourceKey } from '@876/projects/views'
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

import { ActionCommandsProvider } from '@/design-system/adaptive/actions/action-commands'
import { address } from '@/test/navigation'

import { UsersList } from '@/app/(app)/settings/users/_components/users-list'

import { AgreementsList } from './agreements-list'
import { AiModelsList } from './ai-models-list'
import { ApprovalsList } from './approvals-list'
import { AutomationRunsList } from './automation-runs-list'
import { CapturesList } from './captures-list'
import { ClientRequestsList } from './client-requests-list'
import { CustomerDocumentsList } from './customer-documents-list'
import { CustomersList } from './customers-list'
import { CyclesList } from './cycles-list'
import { DecisionsList } from './decisions-list'
import { EngagementsList } from './engagements-list'
import { GoalsList } from './goals-list'
import { InitiativesList } from './initiatives-list'
import { LabelsList } from './labels-list'
import { ListViewScope } from './list-context'
import { LIST_ROWS, TICKET, TICKETS } from './list-fixtures'
import { NotificationsList } from './notifications-list'
import { PlansList } from './plans-list'
import { ProjectsList } from './projects-list'
import { RecordsList } from './records-list'
import { ReleasesList } from './releases-list'
import { RenewalsList } from './renewals-list'
import { ReportsList } from './reports-list'
import { ReviewsList } from './reviews-list'
import { RunsList } from './runs-list'
import { TaskListsList } from './task-lists-list'
import { TeamsList } from './teams-list'
import { TimeEntriesList } from './time-entries-list'
import { TimesheetsList } from './timesheets-list'
import { TriageList } from './triage-list'
import { UpdatesList } from './updates-list'
import { VerificationList } from './verification-list'
import { WebhookDeliveriesList } from './webhook-deliveries-list'

/*
 * Draws any list in a test, over a server that answers with its fixture. A
 * test file mocks `next/navigation` with `@/test/navigation` itself.
 */

type BuiltInKey = Exclude<keyof ListRows, ModuleResourceKey>

const unread = { key: null, rows: null } as const
const LISTS: Record<BuiltInKey, () => ReactElement> = {
  'projects.projects': () => <ProjectsList served={unread} actions={[]} />,
  'projects.goals': () => <GoalsList served={unread} actions={[]} />,
  'projects.initiatives': () => (
    <InitiativesList served={unread} actions={[]} />
  ),
  'projects.cycles': () => <CyclesList served={unread} />,
  'projects.labels': () => (
    <LabelsList served={unread} actions={[]} groups={null} />
  ),
  'projects.teams': () => <TeamsList served={unread} />,
  'projects.task-lists': () => (
    <TaskListsList
      projectId="prj_1"
      served={unread}
      actions={[]}
      order={['tsl_0', 'tsl_1', 'tsl_2']}
    />
  ),
  'projects.updates': () => <UpdatesList served={unread} />,
  'projects.runs': () => <RunsList served={unread} />,
  'projects.plans': () => <PlansList served={unread} actions={[]} />,
  'projects.execution-reports': () => <ReportsList served={unread} />,
  'projects.decisions': () => (
    <DecisionsList projectId="prj_1" served={unread} mayReview />
  ),
  'projects.releases': () => <ReleasesList served={unread} />,
  'projects.reviews': () => (
    <ReviewsList served={unread} basePath="/review" canMaintain />
  ),
  'projects.verification': () => <VerificationList served={unread} />,
  'projects.ai-models': () => <AiModelsList served={unread} />,
  'projects.customers': () => <CustomersList served={unread} />,
  'projects.engagements': () => (
    <EngagementsList served={unread} userId="usr_me" canEdit />
  ),
  'projects.client-requests': () => (
    <ClientRequestsList served={unread} canEdit />
  ),
  'projects.approvals': () => <ApprovalsList served={unread} canEdit />,
  'projects.agreements': () => <AgreementsList served={unread} canEdit />,
  'projects.customer-documents': () => (
    <CustomerDocumentsList served={unread} canEdit />
  ),
  'projects.renewals': () => <RenewalsList served={unread} />,
  'projects.time-entries': () => (
    <TimeEntriesList
      served={unread}
      userId="usr_ana"
      today="2026-01-01"
      canEdit
    />
  ),
  'projects.timesheets': () => (
    <TimesheetsList served={unread} userId="usr_me" />
  ),
  'projects.triage': () => <TriageList served={unread} canEdit />,
  'projects.captures': () => <CapturesList served={unread} canEdit />,
  'projects.notifications': () => <NotificationsList served={unread} />,
  'projects.users': () => (
    <UsersList served={unread} canManageMembers canInviteMembers />
  ),
  'projects.webhook-deliveries': () => (
    <WebhookDeliveriesList served={unread} />
  ),
  'projects.automation-runs': () => <AutomationRunsList served={unread} />,
}
export const LIST_KEYS = Object.keys(LISTS) as BuiltInKey[]

/** What the server got and what it answers; `null` rows are the fixture. */
export const server: {
  requests: URL[]
  rows: unknown[] | null
  /** What rows answer when they are read again by ID. */
  newer: unknown[] | null
  totals?: unknown
  error: { code: string; message: string } | null
} = { requests: [], rows: null, newer: null, error: null }

export function setWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: width,
  })
}

export const rowRequests = () =>
  server.requests.filter(({ pathname }) => pathname === '/api/list-views/rows')

export function serveLists() {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.assign(server, {
      requests: [],
      rows: null,
      newer: null,
      totals: undefined,
      error: null,
    })
    vi.stubGlobal('fetch', async (input: string) => {
      const url = new URL(input, 'https://p.test')
      server.requests.push(url)
      const resource = url.searchParams.get('resource')!
      if (url.pathname === '/api/list-views/rows' && server.error)
        return Response.json(
          { data: null, error: server.error },
          { status: 503 }
        )
      const data =
        url.pathname === '/api/list-views/rows'
          ? {
              data: (url.searchParams.has('ids') ? server.newer : null) ??
                server.rows ?? [
                  moduleKeyOf(resource)
                    ? TICKET
                    : LIST_ROWS[resource as BuiltInKey],
                ],
              has_more: false,
              totals: server.totals,
            }
          : url.pathname === '/api/list-views/fields'
            ? { object: 'view_fields', data: [] }
            : url.pathname === '/api/list-views/counts'
              ? { object: 'view_counts', data: [] }
              : { options: [], nextCursor: null }
      return Response.json({ data, error: null })
    })
  })
  afterEach(() => {
    cleanup()
    setWidth(1280)
    vi.unstubAllGlobals()
  })
}

export function showList(
  resource: keyof ListRows,
  {
    width = 1280,
    query = '',
    canEdit = true,
    scope = {},
  }: {
    width?: number
    query?: string
    canEdit?: boolean
    scope?: ListScope
  } = {}
) {
  setWidth(width)
  address.go(`/list${query}`)
  const isModule = moduleKeyOf(resource) !== null
  const List = isModule ? null : LISTS[resource as BuiltInKey]
  return render(
    <ListViewScope
      resource={resource}
      basePath="/list"
      scope={scope}
      views={{ available: false }}
      module={isModule ? TICKETS : undefined}
      canEdit={canEdit}
      people={{ usr_ana: 'Ana Brown', usr_me: 'Me Myself' }}
      avatars={{}}
      peopleError={null}
    >
      {List ? (
        <List />
      ) : (
        <RecordsList module={TICKETS} served={unread} actions={[]} />
      )}
    </ListViewScope>,
    { wrapper: ActionCommandsProvider }
  )
}
