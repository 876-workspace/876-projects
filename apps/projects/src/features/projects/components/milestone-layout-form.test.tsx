// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Layout } from '@876/projects/layout-rules'
import type { MilestoneCustomField, Project } from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createMilestone: vi.fn(),
  updateMilestone: vi.fn(),
  setMilestoneFields: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
}))

vi.mock('@/lib/client', () => ({
  milestonesClient: {
    create: mocks.createMilestone,
    update: mocks.updateMilestone,
    customFields: { set: mocks.setMilestoneFields },
  },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mocks.push,
    refresh: mocks.refresh,
    back: mocks.back,
  }),
}))

import { MilestoneForm } from './milestone-form'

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
  customFields: [],
}

const regionField: MilestoneCustomField = {
  object: 'projects.milestone-custom-field',
  id: 'milestone_field_1',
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

const layout: Layout = {
  object: 'projects.layout',
  id: 'layout_milestone',
  entity: 'milestone',
  workItemTypeId: null,
  name: 'Default milestone layout',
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
  mocks.createMilestone.mockResolvedValue({
    data: { id: 'milestone_1' },
    error: null,
  })
  mocks.setMilestoneFields.mockResolvedValue({ data: [], error: null })
})

describe('MilestoneForm with a resolved layout', () => {
  it('renders fields through the resolved layout', () => {
    render(
      <MilestoneForm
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
      <MilestoneForm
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
    fireEvent.click(screen.getByRole('button', { name: 'Create milestone' }))

    await waitFor(() =>
      expect(mocks.createMilestone).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Launch readiness',
          projectId: 'project_1',
        })
      )
    )
    await waitFor(() =>
      expect(mocks.setMilestoneFields).toHaveBeenCalledWith('milestone_1', [
        { fieldId: 'milestone_field_1', value: 'EMEA' },
      ])
    )
    expect(mocks.push).toHaveBeenCalledWith('/milestones/milestone_1')
  })

  it('keeps entered values when the server reports rule errors', async () => {
    mocks.createMilestone.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/layout-required-fields',
        message: 'The active layout requires additional fields.',
      },
    })
    render(
      <MilestoneForm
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
    fireEvent.click(screen.getByRole('button', { name: 'Create milestone' }))

    expect(await screen.findByText('Milestone not saved')).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Launch readiness')
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it('requires a name before submitting', async () => {
    render(
      <MilestoneForm
        mode="create"
        projects={[project]}
        members={[]}
        layout={layout}
        customFields={[regionField]}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Create milestone' }))

    expect(await screen.findByText('Milestone not saved')).toBeInTheDocument()
    expect(mocks.createMilestone).not.toHaveBeenCalled()
  })
})
