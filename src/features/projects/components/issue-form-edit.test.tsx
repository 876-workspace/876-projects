// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type {
  CustomField,
  Issue,
  Label,
  Goal,
  Project,
  WorkItemType,
  WorkflowState,
} from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createIssue: vi.fn(),
  updateIssue: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
}))

vi.mock('@/lib/client', () => ({
  issuesClient: {
    create: mocks.createIssue,
    update: mocks.updateIssue,
  },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mocks.push,
    refresh: mocks.refresh,
    back: mocks.back,
  }),
}))

import { EditIssueForm } from './issue-form.js'

const workItemType: WorkItemType = {
  object: 'projects.work-item-type',
  id: 'type_task',
  tenantId: 'tenant_1',
  key: 'task',
  name: 'Task',
  iconKey: 'check-square',
  color: '#3b82f6',
  hierarchyLevel: 1,
  description: null,
  isDefault: true,
  position: 0,
  archivedAt: null,
  createdAt: 1,
  updatedAt: 1,
}

const workflowState: WorkflowState = {
  object: 'projects.workflow-state',
  id: 'state_ready',
  tenantId: 'tenant_1',
  key: 'ready-for-qa',
  name: 'Ready for QA',
  category: 'started',
  color: '#64748b',
  description: null,
  isDefault: true,
  position: 1,
  archivedAt: null,
  createdAt: 1,
  updatedAt: 1,
}

const project: Project = {
  object: 'projects.project',
  id: 'project_1',
  tenantId: 'tenant_1',
  name: 'Console',
  key: 'CONSOLE',
  slug: 'console',
  description: null,
  leadUserId: 'user_1',
  leadMembershipId: null,
  visibility: 'organization',
  priority: 'none',
  startDatePrecision: 'day',
  targetDatePrecision: 'day',
  revision: 0,
  status: 'active',
  health: 'on-track',
  startDate: null,
  targetDate: null,
  nextIssueNumber: 3,
  customerId: null,
  defaultWorkItemTypeId: workItemType.id,
  position: 0,
  archivedAt: null,
  createdAt: 1,
  updatedAt: 1,
  memberCount: 2,
  updateCadence: 'off',
  updateStale: false,
  nextUpdateDue: null,
  customFields: [],
}

const goal: Goal = {
  object: 'projects.goal',
  id: 'goal_1',
  tenantId: 'tenant_1',
  projectId: project.id,
  parentGoalId: null,
  key: 'M1',
  name: 'Release one',
  description: null,
  status: 'active',
  startDate: null,
  targetDate: null,
  completedAt: null,
  position: 0,
  createdAt: 1,
  updatedAt: 1,
}

const label: Label = {
  object: 'projects.label',
  id: 'label_bug',
  tenantId: 'tenant_1',
  name: 'Bug',
  color: '#ef4444',
  description: null,
  createdAt: 1,
  updatedAt: 1,
}

const environmentField: CustomField = {
  object: 'projects.custom-field',
  id: 'field_environment',
  tenantId: 'tenant_1',
  key: 'environment',
  label: 'Environment',
  fieldType: 'select',
  options: [
    { key: 'production', label: 'Production' },
    { key: 'staging', label: 'Staging' },
  ],
  required: false,
  description: null,
  position: 0,
  typeIds: [workItemType.id],
  archivedAt: null,
  createdAt: 1,
  updatedAt: 1,
}

function makeIssue(overrides: Partial<Issue> = {}): Issue {
  return {
    object: 'projects.issue',
    id: 'issue_2',
    tenantId: 'tenant_1',
    projectId: project.id,
    projectKey: project.key,
    number: 2,
    identifier: 'CONSOLE-2',
    title: 'Verify the release',
    description: 'Check the production build.',
    status: workflowState.key,
    typeKey: workItemType.key,
    type: workItemType,
    state: workflowState,
    goal,
    customFields: [
      {
        object: 'projects.custom-field-value',
        id: 'value_environment',
        tenantId: 'tenant_1',
        issueId: 'issue_2',
        fieldId: environmentField.id,
        fieldKey: environmentField.key,
        fieldType: environmentField.fieldType,
        value: 'production',
        updatedBy: 'user_1',
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    priority: 'high',
    assigneeUserId: 'user_ana',
    creatorUserId: 'user_ben',
    parentIssueId: 'issue_1',
    taskListId: null,
    cycleId: null,
    plannedStartDate: null,
    plannedFinishDate: null,
    plannedDurationMinutes: null,
    percentComplete: null,
    blocked: false,
    relationCount: 0,
    dependencyCount: 0,
    estimate: 5,
    dueDate: 1704153600,
    position: 1,
    revision: 0,
    labels: [label],
    commentCount: 0,
    subIssueCount: 0,
    startedAt: 1,
    completedAt: null,
    canceledAt: null,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

const parentIssue = makeIssue({
  id: 'issue_1',
  number: 1,
  identifier: 'CONSOLE-1',
  title: 'Ship the release',
  parentIssueId: null,
  customFields: [],
  labels: [],
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.updateIssue.mockResolvedValue({ data: makeIssue(), error: null })
})

function timestamp(date: string) {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / 1000)
}

function renderEditForm(issue: Issue) {
  return render(
    <EditIssueForm
      issue={issue}
      workItemTypes={[workItemType]}
      workflowStates={[workflowState]}
      projects={[project]}
      goals={[goal]}
      customFields={[environmentField]}
      labels={[label]}
      issues={[parentIssue, makeIssue()]}
      members={[{ userId: 'user_ana', label: 'Ana Brown' }]}
    />
  )
}

describe('EditIssueForm', () => {
  it('offers the destination Team status when moving an Issue', async () => {
    render(
      <EditIssueForm
        issue={makeIssue({ teamId: 'team_old' })}
        workItemTypes={[workItemType]}
        workflowStates={[workflowState]}
        workflowStatesByTeam={{
          team_new: [{ ...workflowState, key: 'review', name: 'Review' }],
        }}
        projects={[project]}
        goals={[goal]}
        customFields={[environmentField]}
        labels={[label]}
        issues={[parentIssue, makeIssue()]}
        teams={[
          {
            object: 'projects.team',
            id: 'team_new',
            tenantId: 'tenant_1',
            name: 'New Team',
            key: 'NEW',
            slug: 'new',
            description: null,
            icon: null,
            color: null,
            accessMode: 'open',
            nonMemberAccess: 'contribute',
            allowGuests: false,
            triageEnabled: false,
            triageApiEnabled: false,
            triageOwnerUserId: null,
            triageRotationUserIds: [],
            status: 'active',
            timezone: null,
            retiredAt: null,
            createdAt: 1,
            updatedAt: 1,
          },
        ]}
      />
    )
    fireEvent.change(screen.getByLabelText('Owning Team'), {
      target: { value: 'team_new' },
    })
    expect(screen.getByLabelText('Status')).toHaveValue('review')
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() =>
      expect(mocks.updateIssue).toHaveBeenCalledWith(
        'CONSOLE-2',
        expect.objectContaining({ teamId: 'team_new', status: 'review' })
      )
    )
  })

  it('saves an independent edit without sending values for unavailable options', async () => {
    render(
      <EditIssueForm
        issue={makeIssue()}
        workItemTypes={[workItemType]}
        workflowStates={[workflowState]}
        projects={[project]}
        goals={[]}
        customFields={[]}
        labels={[]}
        members={[]}
        unavailableOptions={['Labels', 'Members', 'Goals', 'Custom fields']}
      />
    )
    expect(screen.getByRole('status')).toHaveTextContent(
      'Labels, Members, Goals, Custom fields'
    )
    expect(screen.getByLabelText('Project')).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Independent edit' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(mocks.updateIssue).toHaveBeenCalled())
    const payload = mocks.updateIssue.mock.calls[0]?.[1]
    expect(payload).toMatchObject({ title: 'Independent edit' })
    for (const protectedField of [
      'projectId',
      'labelIds',
      'assigneeUserId',
      'goalId',
      'customFields',
      'typeKey',
    ]) {
      expect(payload).not.toHaveProperty(protectedField)
    }
  })

  it('initializes the complete editable issue state', () => {
    render(
      <EditIssueForm
        issue={makeIssue()}
        workItemTypes={[workItemType]}
        workflowStates={[workflowState]}
        projects={[project]}
        goals={[goal]}
        customFields={[environmentField]}
        labels={[label]}
        issues={[parentIssue, makeIssue()]}
        members={[
          { userId: 'user_ana', label: 'Ana Brown' },
          { userId: 'user_ben', label: 'Ben Clarke' },
        ]}
      />
    )

    expect(screen.getByLabelText('Title')).toHaveValue('Verify the release')
    expect(screen.getByLabelText('Project')).toHaveValue(project.id)
    expect(screen.getByLabelText('Type')).toHaveValue(workItemType.key)
    expect(screen.getByLabelText('Status')).toHaveValue(workflowState.key)
    expect(screen.getByLabelText('Goal')).toHaveValue(goal.id)
    expect(screen.getByLabelText('Priority')).toHaveValue('high')
    expect(screen.getByLabelText('Assignee')).toHaveValue('user_ana')
    expect(screen.getByLabelText('Parent')).toHaveValue(parentIssue.id)
    expect(screen.getByLabelText('Estimate')).toHaveValue(5)
    expect(screen.getByLabelText('Due date')).toHaveValue('2024-01-02')
    expect(screen.getByLabelText('Environment')).toHaveValue('production')
    expect(screen.getByLabelText('Bug')).toBeChecked()
  })

  it('only renders and submits built-in triage values for the Bug type', async () => {
    const bugType = { ...workItemType, id: 'type_bug', key: 'bug', name: 'Bug', isDefault: false }
    const fields: CustomField[] = [
      { ...environmentField, id: 'field_bug_severity', key: 'bug-severity',
        label: 'Severity', typeIds: [bugType.id], options: [{ key: 'critical', label: 'Critical' }] },
      { ...environmentField, id: 'field_bug_classification', key: 'bug-classification',
        label: 'Classification', typeIds: [bugType.id], options: [{ key: 'functional', label: 'Functional' }] },
    ]
    render(
      <EditIssueForm
        issue={makeIssue({ customFields: [], labels: [] })}
        workItemTypes={[workItemType, bugType]}
        workflowStates={[workflowState]}
        projects={[project]}
        goals={[goal]}
        customFields={fields}
        labels={[]}
        issues={[parentIssue]}
        members={[{ userId: 'user_ana', label: 'Ana Brown' }]}
      />
    )
    expect(screen.queryByLabelText('Severity')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Classification')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'bug' } })
    fireEvent.change(screen.getByLabelText('Severity'), { target: { value: 'critical' } })
    fireEvent.change(screen.getByLabelText('Classification'), { target: { value: 'functional' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(mocks.updateIssue).toHaveBeenCalledWith(
      'CONSOLE-2', expect.objectContaining({
        typeKey: 'bug',
        customFields: [
          { fieldId: 'field_bug_severity', value: 'critical' },
          { fieldId: 'field_bug_classification', value: 'functional' },
        ],
      })
    ))
  })

  it('submits canonical update fields and returns to the issue detail', async () => {
    render(
      <EditIssueForm
        issue={makeIssue()}
        workItemTypes={[workItemType]}
        workflowStates={[workflowState]}
        projects={[project]}
        goals={[goal]}
        customFields={[environmentField]}
        labels={[label]}
        issues={[parentIssue, makeIssue()]}
        members={[{ userId: 'user_ana', label: 'Ana Brown' }]}
      />
    )

    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Verify the release candidate' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() =>
      expect(mocks.updateIssue).toHaveBeenCalledWith('CONSOLE-2', {
        title: 'Verify the release candidate',
        summary: null,
        projectId: project.id,
        description: 'Check the production build.',
        typeKey: workItemType.key,
        workKind: null,
        status: workflowState.key,
        goalId: goal.id,
        priority: 'high',
        assigneeUserId: 'user_ana',
        parentIssueId: parentIssue.id,
        estimate: 5,
        dueDate: 1704153600,
        plannedStartDate: null,
        plannedFinishDate: null,
        plannedDurationMinutes: null,
        labelIds: [label.id],
        customFields: [{ fieldId: environmentField.id, value: 'production' }],
        expectedRevision: 0,
      })
    )
    expect(mocks.push).toHaveBeenCalledWith('/issues/CONSOLE-2')
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('seeds the planned schedule inputs from the issue', () => {
    renderEditForm(
      makeIssue({
        plannedStartDate: timestamp('2026-09-06'),
        plannedFinishDate: timestamp('2026-09-10'),
        plannedDurationMinutes: 240,
      })
    )

    expect(screen.getByLabelText('Planned start')).toHaveValue('2026-09-06')
    expect(screen.getByLabelText('Planned finish')).toHaveValue('2026-09-10')
    expect(screen.getByLabelText('Planned duration (minutes)')).toHaveValue(240)
  })

  it('submits the planned schedule with the update', async () => {
    renderEditForm(makeIssue())

    fireEvent.change(screen.getByLabelText('Planned start'), {
      target: { value: '2026-09-20' },
    })
    fireEvent.change(screen.getByLabelText('Planned finish'), {
      target: { value: '2026-09-23' },
    })
    fireEvent.change(screen.getByLabelText('Planned duration (minutes)'), {
      target: { value: '480' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() =>
      expect(mocks.updateIssue).toHaveBeenCalledWith(
        'CONSOLE-2',
        expect.objectContaining({
          plannedStartDate: timestamp('2026-09-20'),
          plannedFinishDate: timestamp('2026-09-23'),
          plannedDurationMinutes: 480,
        })
      )
    )
  })
})
