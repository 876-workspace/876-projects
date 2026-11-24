// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Layout } from '@876/projects/layout-rules'
import type { GoalCustomField, GoalDetail, Project } from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createGoal: vi.fn(),
  updateGoal: vi.fn(),
  setGoalFields: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
}))

vi.mock('@/lib/client', () => ({
  goalsClient: {
    create: mocks.createGoal,
    update: mocks.updateGoal,
    customFields: { set: mocks.setGoalFields },
  },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mocks.push,
    refresh: mocks.refresh,
    back: mocks.back,
  }),
}))

import { GoalForm } from './goal-form.js'

const project: Project = {
  object: 'projects.project',
  id: 'project_1',
  tenantId: 'tenant_1',
  name: 'Console',
  key: 'CONSOLE',
  slug: 'console',
  description: null,
  leadUserId: null,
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
  nextIssueNumber: 1,
  customerId: null,
  defaultWorkItemTypeId: null,
  position: 0,
  archivedAt: null,
  createdAt: 1,
  updatedAt: 1,
  memberCount: 1,
  updateCadence: 'off',
  updateStale: false,
  nextUpdateDue: null,
  customFields: [],
}

const regionField: GoalCustomField = {
  object: 'projects.goal-custom-field',
  id: 'goal_field_1',
  tenantId: 'tenant_1',
  key: 'region',
  label: 'Region',
  fieldType: 'text',
  options: [],
  required: false,
  description: null,
  position: 0,
  archivedAt: null,
  createdAt: 1,
  updatedAt: 1,
}

const childGoal: GoalDetail = {
  object: 'projects.goal',
  id: 'goal_child',
  tenantId: project.tenantId,
  projectId: project.id,
  parentGoalId: 'goal_parent',
  key: 'child',
  name: 'Child Goal',
  description: null,
  status: 'open',
  ownerUserId: null,
  startDate: null,
  targetDate: null,
  completedAt: null,
  position: 0,
  createdAt: 1,
  updatedAt: 1,
}

const layout: Layout = {
  object: 'projects.layout',
  id: 'layout_goal',
  entity: 'goal',
  workItemTypeId: null,
  name: 'Default goal layout',
  version: 1,
  isDefault: true,
  builtIn: false,
  sections: [
    {
      key: 'section-1',
      title: 'Details',
      columns: 1,
      fields: [
        { fieldKey: 'title', width: 1, visible: true },
        { fieldKey: 'description', width: 1, visible: true },
        { fieldKey: 'cf:region', width: 1, visible: true },
      ],
    },
  ],
  rules: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.createGoal.mockResolvedValue({
    data: { id: 'goal_1' },
    error: null,
  })
  mocks.setGoalFields.mockResolvedValue({ data: [], error: null })
})

describe('GoalForm with a resolved layout', () => {
  it('renders fields through the resolved layout', () => {
    render(
      <GoalForm
        mode="create"
        projects={[project]}
        members={[]}
        layout={layout}
        customFields={[regionField]}
      />
    )
    expect(screen.getByText('Details')).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toBeInTheDocument()
    expect(screen.getByLabelText('Region')).toBeInTheDocument()
  })

  it('maps named layout inputs to the create body', async () => {
    render(
      <GoalForm
        mode="create"
        projects={[project]}
        members={[]}
        layout={layout}
        customFields={[regionField]}
      />
    )
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Launch readiness' },
    })
    fireEvent.change(screen.getByLabelText('Region'), {
      target: { value: 'EMEA' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create goal' }))

    await waitFor(() =>
      expect(mocks.createGoal).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Launch readiness',
          projectId: 'project_1',
        })
      )
    )
    await waitFor(() =>
      expect(mocks.setGoalFields).toHaveBeenCalledWith('goal_1', [
        { fieldId: 'goal_field_1', value: 'EMEA' },
      ])
    )
    expect(mocks.push).toHaveBeenCalledWith('/goals/goal_1')
  })

  it('keeps entered values when the server reports rule errors', async () => {
    mocks.createGoal.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/layout-required-fields',
        message: 'The active layout requires additional fields.',
      },
    })
    render(
      <GoalForm
        mode="create"
        projects={[project]}
        members={[]}
        layout={layout}
        customFields={[regionField]}
      />
    )
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Launch readiness' },
    })
    fireEvent.change(screen.getByLabelText('Region'), {
      target: { value: 'EMEA' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create goal' }))

    expect(await screen.findByText('Goal not saved')).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Launch readiness')
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it('requires a name before submitting', async () => {
    render(
      <GoalForm
        mode="create"
        projects={[project]}
        members={[]}
        layout={layout}
        customFields={[regionField]}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Create goal' }))

    expect(await screen.findByText('Goal not saved')).toBeInTheDocument()
    expect(mocks.createGoal).not.toHaveBeenCalled()
  })
})

describe('GoalForm parent Goal picker', () => {
  it.each([null, layout])('saves a cleared parent with layout %j', async (activeLayout) => {
    mocks.updateGoal.mockResolvedValue({ data: childGoal, error: null })
    render(
      <GoalForm
        mode="edit"
        projects={[project]}
        members={[]}
        goal={childGoal}
        parentGoals={[{ id: 'goal_parent', key: 'parent', name: 'Parent Goal' }]}
        layout={activeLayout}
      />
    )

    const picker = screen.getByRole('combobox', { name: 'Parent Goal' })
    expect(picker).toHaveValue('goal_parent')
    fireEvent.change(picker, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() =>
      expect(mocks.updateGoal).toHaveBeenCalledWith(childGoal.id, expect.objectContaining({ parentGoalId: null }))
    )
  })

  it('submits the goal summary on create and clears it to null on edit', async () => {
    render(
      <GoalForm
        mode="create"
        projects={[project]}
        members={[]}
        layout={layout}
        customFields={[regionField]}
      />
    )
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Launch readiness' },
    })
    fireEvent.change(screen.getByLabelText('Summary'), {
      target: { value: '  Ship the release checklist cleanly.  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create goal' }))

    await waitFor(() =>
      expect(mocks.createGoal).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Launch readiness',
          summary: 'Ship the release checklist cleanly.',
        })
      )
    )
  })
})
