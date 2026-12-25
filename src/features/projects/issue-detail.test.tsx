// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Issue, IssueEvent } from '@876/projects/contracts'

import {
  IssueActivityPanel,
  IssueDetail,
  IssueDetailBody,
  IssueDetailHeader,
  IssueMetaRail,
} from './issue-detail.js'

const sampleType = {
  object: 'projects.work-item-type' as const,
  id: 'wit_task_1',
  tenantId: 'tenant_1',
  key: 'task',
  name: 'Task',
  iconKey: 'circle-check',
  color: '#3b82f6',
  hierarchyLevel: 1,
  description: null,
  isDefault: true,
  position: 0,
  revision: 0,
  archivedAt: null,
  createdAt: 1700000000,
  updatedAt: 1700000000,
}

function makeIssue(overrides?: Partial<Issue>): Issue {
  return {
    object: 'projects.issue',
    id: 'issue_console_12',
    tenantId: 'tenant_1',
    projectId: 'proj_console',
    projectKey: 'CONSOLE',
    number: 12,
    identifier: 'CONSOLE-12',
    title: 'Sidebar overlaps the editor on narrow screens',
    description:
      '## Repro steps\n\n- Open the editor below 640px\n- Toggle the sidebar\n\nThe layout breaks in `SidebarShell`.',
    status: 'in-progress',
    typeKey: 'task',
    type: sampleType,
    state: null,
    goal: null,
    customFields: [],
    priority: 'high',
    assigneeUserId: 'user_ana',
    creatorUserId: 'user_ben',
    parentIssueId: null,
    taskListId: null,
    cycleId: null,
    plannedStartDate: null,
    plannedFinishDate: null,
    plannedDurationMinutes: null,
    percentComplete: null,
    blocked: false,
    relationCount: 0,
    dependencyCount: 0,
    estimate: 3,
    dueDate: 1720000000,
    position: 1,
    revision: 0,
    labels: [
      {
        object: 'projects.label',
        id: 'lbl_bug',
        tenantId: 'tenant_1',
        name: 'bug',
        color: '#e5484d',
        description: 'Crashes and broken behavior',
        createdAt: 1700000000,
        updatedAt: 1700000000,
      },
    ],
    commentCount: 1,
    subIssueCount: 0,
    startedAt: 1700000000,
    completedAt: null,
    canceledAt: null,
    createdAt: 1700000000,
    updatedAt: 1700050000,
    ...overrides,
  }
}

function makeEvent(overrides?: Partial<IssueEvent>): IssueEvent {
  return {
    object: 'projects.issue-event',
    id: 'event_1',
    issueId: 'issue_console_12',
    actorUserId: 'user_ben',
    type: 'status_changed',
    fromValue: 'todo',
    toValue: 'in-progress',
    createdAt: 1700020000,
    ...overrides,
  }
}

const statusEvent = makeEvent()
const systemEvent = makeEvent({
  id: 'event_2',
  actorUserId: null,
  type: 'comment_created',
  fromValue: null,
  toValue: null,
})

describe('IssueDetail', () => {
  afterEach(cleanup)

  it('description, with a markdown heading, renders a heading element', () => {
    render(<IssueDetail issue={makeIssue()} />)

    expect(
      screen.getByRole('heading', { name: 'Repro steps' })
    ).toBeInTheDocument()
  })

  it('description, with a markdown list, renders list items', () => {
    render(<IssueDetail issue={makeIssue()} />)

    expect(screen.getByText('Open the editor below 640px')).toBeInTheDocument()
    expect(screen.getByText('Toggle the sidebar')).toBeInTheDocument()
  })

  it('description, with inline code, renders code text without backticks', () => {
    render(<IssueDetail issue={makeIssue()} />)

    expect(screen.getByText('SidebarShell').tagName).toBe('CODE')
    expect(screen.queryByText(/`SidebarShell`/)).toBeNull()
  })

  it('assignee, when missing, shows the clean empty state', () => {
    render(<IssueDetail issue={makeIssue({ assigneeUserId: null })} />)

    expect(screen.getAllByText('Not assigned')).toHaveLength(1)
  })

  it('meta, without an estimate, names the empty estimate state', () => {
    render(<IssueDetail issue={makeIssue({ estimate: null })} />)

    expect(screen.getByText('Estimate').parentElement).toHaveTextContent('—')
  })

  it('activity, with a status change, shows the destination value', () => {
    render(<IssueActivityPanel events={[statusEvent]} />)

    expect(screen.getByText('todo')).toBeInTheDocument()
    expect(screen.getByText('in-progress')).toBeInTheDocument()
  })

  it('activity, with a system event, falls back to System', () => {
    render(<IssueActivityPanel events={[statusEvent, systemEvent]} />)

    expect(screen.getByText('System')).toBeInTheDocument()
    expect(screen.getByText('comment created')).toBeInTheDocument()
  })

  it('record header, on render, identifies the parent project and issue key', () => {
    render(<IssueDetail issue={makeIssue()} />)

    expect(screen.getAllByText('CONSOLE-12').length).toBeGreaterThan(0)
  })
})

describe('Issue detail composition', () => {
  afterEach(cleanup)

  it('renders the header identifier and title', () => {
    render(<IssueDetailHeader issue={makeIssue()} />)

    expect(screen.getAllByText('CONSOLE-12').length).toBeGreaterThan(0)
    expect(
      screen.getByRole('heading', {
        name: 'Sidebar overlaps the editor on narrow screens',
      })
    ).toBeInTheDocument()
  })

  it('renders the empty-description state in the body', () => {
    render(<IssueDetailBody issue={makeIssue({ description: null })} />)

    expect(screen.getByText('No description yet.')).toBeInTheDocument()
  })

  it('renders Not assigned for a null assignee in the meta rail', () => {
    render(<IssueMetaRail issue={makeIssue({ assigneeUserId: null })} />)

    expect(screen.getAllByText('Not assigned')).toHaveLength(1)
  })

  it('formats custom field values in the meta rail', () => {
    render(
      <IssueMetaRail
        issue={makeIssue({
          customFields: [
            {
              object: 'projects.custom-field-value',
              id: 'value_1',
              tenantId: 'tenant_1',
              issueId: 'issue_console_12',
              fieldId: 'field_1',
              fieldKey: 'release',
              fieldType: 'checkbox',
              value: true,
              updatedBy: null,
              createdAt: 1,
              updatedAt: 1,
            },
          ],
        })}
        customFields={[
          {
            object: 'projects.custom-field',
            id: 'field_1',
            tenantId: 'tenant_1',
            key: 'release',
            label: 'Release ready',
            fieldType: 'checkbox',
            options: [],
            required: false,
            description: null,
            position: 0,
            typeIds: [],
            archivedAt: null,
            createdAt: 1,
            updatedAt: 1,
          },
        ]}
      />
    )

    expect(screen.getAllByText('Release ready')).toHaveLength(1)
    expect(screen.getAllByText('Yes')).toHaveLength(1)
  })

  it('omits an empty custom field row', () => {
    render(
      <IssueMetaRail
        issue={makeIssue({
          customFields: [
            {
              object: 'projects.custom-field-value',
              id: 'value_1',
              tenantId: 'tenant_1',
              issueId: 'issue_console_12',
              fieldId: 'field_1',
              fieldKey: 'release',
              fieldType: 'text',
              value: '',
              updatedBy: null,
              createdAt: 1,
              updatedAt: 1,
            },
          ],
        })}
      />
    )

    expect(screen.queryByText('release')).not.toBeInTheDocument()
  })

  it('renders all issue events in the activity timeline', () => {
    const events = Array.from({ length: 6 }, (_, index) =>
      makeEvent({
        id: `event_${index}`,
        type: `event_${index}`,
        createdAt: index,
      })
    )
    render(<IssueActivityPanel events={events} />)

    expect(screen.getAllByRole('listitem')).toHaveLength(6)
  })

  it('composes the header body and rail for back-compatible IssueDetail callers', () => {
    render(<IssueDetail issue={makeIssue()} />)

    expect(screen.getAllByText('CONSOLE-12').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Description')).toHaveLength(1)
    expect(screen.getAllByText('Details')).toHaveLength(1)
  })
})
