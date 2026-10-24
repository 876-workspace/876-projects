import { describe, expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { z } from 'zod'
import {
  mockIssue,
  mockMilestone,
  mockWorkItemType,
} from './handlers.test-fixtures'
import {
  developmentWorkPrepareOutputSchema,
  developmentWorkPrepareSchema,
  registerDevelopmentWorkTools,
} from './development-work-tools'

type PreparedWorkResult = {
  structuredContent: z.infer<typeof developmentWorkPrepareOutputSchema>
  isError?: boolean
}

const project = { id: 'prj_1', key: 'PROJ', name: 'Projects' }
const milestone = {
  ...mockMilestone,
  id: 'ms_1',
  projectId: 'prj_1',
  key: 'planning-v1',
  name: 'Planning V1',
}
const featureType = {
  ...mockWorkItemType,
  id: 'type_feature',
  key: 'feature',
  name: 'Feature',
}
const goalType = {
  ...mockWorkItemType,
  id: 'type_goal',
  key: 'goal',
  name: 'Goal',
}

function issue(overrides: Record<string, unknown> = {}) {
  return {
    ...mockIssue,
    id: 'iss_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    projectKey: 'PROJ',
    identifier: 'PROJ-1',
    title: 'Add planning feature',
    typeKey: 'feature',
    type: featureType,
    milestone: milestone,
    parentIssueId: null,
    ...overrides,
  }
}

function createHarness() {
  const handlers = new Map<string, (input: unknown) => Promise<unknown>>()
  const client = {
    projects: {
      list: vi.fn(async () => ({ data: { data: [project] }, error: null })),
      retrieve: vi.fn(async () => ({ data: project, error: null })),
    },
    guidance: {
      resolve: vi.fn(async () => ({
        data: null,
        error: {
          code: 'test/offline',
          message: 'Guidance unavailable in fixture',
        },
      })),
    },
    delivery: {
      sessions: {
        createOrResume: vi.fn(async () => ({
          data: { id: 'hses_auth' },
          error: null,
        })),
        recordAuthorization: vi.fn(async () => ({ data: {}, error: null })),
      },
      active: {
        list: vi.fn(async () => ({ data: { data: [] }, error: null })),
      },
      policy: {
        retrieve: vi.fn(async () => ({
          data: {
            workItemRoles: { feature: 'feature', goal: 'goal' },
          },
          error: null,
        })),
      },
    },
    workItemTypes: {
      list: vi.fn(async () => ({
        data: { data: [featureType, goalType] },
        error: null,
      })),
    },
    workflowStates: {
      list: vi.fn(async () => ({
        data: {
          data: [
            { key: 'todo', name: 'Todo', isDefault: true, archivedAt: null },
          ],
        },
        error: null,
      })),
    },
    milestones: {
      retrieve: vi.fn(async () => ({ data: milestone, error: null })),
      list: vi.fn(async () => ({ data: { data: [] }, error: null })),
      create: vi.fn(async (_org: string, input: Record<string, unknown>) => ({
        data: { ...milestone, ...input },
        error: null,
      })),
    },
    cycles: {
      retrieve: vi.fn(async () => ({
        data: { id: 'cyc_1', projectId: 'prj_1', name: 'October Cycle' },
        error: null,
      })),
    },
    issues: {
      list: vi.fn(async () => ({
        data: { data: [] as ReturnType<typeof issue>[] },
        error: null,
      })),
      retrieve: vi.fn(async () => ({ data: issue(), error: null })),
      create: vi.fn(async (_org: string, input: Record<string, unknown>) => ({
        data: issue({
          ...input,
          id: `iss_${String(input.title).replaceAll(' ', '_')}`,
          identifier: `PROJ-${String(input.title).length}`,
          title: input.title,
          typeKey: input.typeKey,
          type: input.typeKey === 'goal' ? goalType : featureType,
          parentIssueId: input.parentIssueId ?? null,
          cycleId: input.cycleId ?? null,
          milestone: input.milestoneId ? milestone : null,
        }),
        error: null,
      })),
      update: vi.fn(
        async (_org: string, id: string, input: Record<string, unknown>) => ({
          data: issue({ id, ...input }),
          error: null,
        })
      ),
    },
  }
  const fakeServer = {
    registerTool(
      name: string,
      _options: unknown,
      handler: (args: unknown) => Promise<unknown>
    ) {
      handlers.set(name, handler)
    },
  } as unknown as McpServer
  registerDevelopmentWorkTools(
    fakeServer,
    client as unknown as ProjectsOperatorClient,
    {
      organizationId: 'org_1',
      apiUrl: 'https://projects.example',
      secretKey: 'test',
    }
  )
  return {
    client,
    invoke: (input: unknown) =>
      handlers.get('development_work_prepare')!(input),
  }
}

const defaults = {
  project: 'PROJ',
  milestone: { mode: 'reuse', id: 'ms_1' },
  parent: { mode: 'none' },
  items: [],
}

describe('development_work_prepare', () => {
  it('warns about single-change Milestone structure and preserves the submitted title', async () => {
    const { client, invoke } = createHarness()
    const result = (await invoke({
      ...defaults,
      intent: {
        shape: 'single-change',
        summary: 'Add Issue preview from Milestone.',
      },
      milestone: {
        mode: 'create',
        key: 'issue-preview',
        name: 'M1: Issue preview',
      },
    })) as PreparedWorkResult

    expect(result.isError).not.toBe(true)
    expect(client.milestones.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ name: 'M1: Issue preview' })
    )
    expect(result.structuredContent.trackingWarnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'projects/unnecessary-milestone' }),
        expect.objectContaining({ code: 'projects/human-title-sequence' }),
      ])
    )
    expect(result.structuredContent.executionStarted).toBe(false)
  })

  it('creates a configured Feature in the reused Milestone and selects it without starting a Run', async () => {
    const { client, invoke } = createHarness()
    const result = (await invoke({
      ...defaults,
      intent: { shape: 'feature', summary: 'Add the planning capability.' },
      items: [
        {
          mode: 'create',
          title: 'Add planning feature',
          typeRole: 'feature',
          implementNow: true,
        },
      ],
    })) as PreparedWorkResult

    expect(client.workItemTypes.list).toHaveBeenCalledOnce()
    expect(client.workflowStates.list).toHaveBeenCalledOnce()
    expect(client.issues.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        typeKey: 'feature',
        milestoneId: 'ms_1',
      })
    )
    expect(result.structuredContent.executionStarted).toBe(false)
    expect(result.structuredContent.intent.issueId).toBeDefined()
    expect(result.structuredContent.issues[0].implementNow).toBe(true)
  })

  it('warns when implementation work has no selected Issue without starting a Run', async () => {
    const { client, invoke } = createHarness()
    const result = (await invoke({
      ...defaults,
      intent: { shape: 'feature', summary: 'Add the planning capability.' },
      items: [
        {
          mode: 'create',
          title: 'Add planning feature',
          implementNow: false,
        },
      ],
    })) as PreparedWorkResult

    expect(result.isError).not.toBe(true)
    expect(result.structuredContent.intent.issueId).toBeUndefined()
    expect(result.structuredContent.executionStarted).toBe(false)
    expect(result.structuredContent.trackingWarnings).toContainEqual(
      expect.objectContaining({
        code: 'projects/no-implementation-issue-selected',
      })
    )
    expect(client.issues.create).toHaveBeenCalledOnce()
  })

  it('creates a Milestone, Goal, and Cycle-assigned Feature children for multi-issue work, preserving hierarchy', async () => {
    const { client, invoke } = createHarness()
    const result = (await invoke({
      project: 'PROJ',
      intent: {
        shape: 'multi-issue-work',
        summary: 'Deliver the planning program.',
      },
      milestone: {
        mode: 'create',
        key: 'planning-program',
        name: 'Planning Program',
        description: 'Ship the approved planning milestone.',
      },
      cycleId: 'cyc_1',
      parent: { mode: 'create', title: 'Planning Program Goal' },
      items: [
        {
          mode: 'create',
          title: 'Planning workspace',
          implementNow: true,
        },
        { mode: 'create', title: 'Rich editor', implementNow: false },
      ],
    })) as PreparedWorkResult

    expect(client.milestones.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        description: 'Ship the approved planning milestone.',
      })
    )
    const createdIssues = client.issues.create.mock.calls.map((call) => call[1])
    expect(createdIssues[0]).toMatchObject({
      typeKey: 'goal',
      milestoneId: milestone.id,
      cycleId: 'cyc_1',
    })
    expect(createdIssues.slice(1)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          typeKey: 'feature',
          milestoneId: milestone.id,
          cycleId: 'cyc_1',
          parentIssueId: expect.any(String),
        }),
      ])
    )
    expect(result.structuredContent.issues).toHaveLength(2)
    expect(result.structuredContent.executionStarted).toBe(false)
  })

  it('rejects the retired initiative work shape', () => {
    expect(
      developmentWorkPrepareSchema.safeParse({
        project: 'PROJ',
        intent: {
          shape: 'initiative',
          summary: 'Deliver the planning program.',
        },
      }).success
    ).toBe(false)
  })

  it('reuses an existing same-title Feature rather than creating a duplicate', async () => {
    const { client, invoke } = createHarness()
    client.issues.list.mockResolvedValue({
      data: { data: [issue()] },
      error: null,
    })
    const result = (await invoke({
      ...defaults,
      intent: { shape: 'feature', summary: 'Add the planning capability.' },
      items: [
        {
          mode: 'create',
          title: 'Add planning feature',
          typeRole: 'feature',
          implementNow: false,
        },
      ],
    })) as PreparedWorkResult

    expect(client.issues.create).not.toHaveBeenCalled()
    expect(result.structuredContent.issues[0]).toMatchObject({
      issue: { id: 'iss_1', identifier: 'PROJ-1' },
      created: false,
    })
  })

  it('warns when Feature work reuses a Task Issue without blocking tracking', async () => {
    const { client, invoke } = createHarness()
    const taskType = {
      ...mockWorkItemType,
      id: 'type_task',
      key: 'task',
      name: 'Task',
    }
    client.issues.retrieve.mockResolvedValue({
      data: issue({ typeKey: 'task', type: taskType }),
      error: null,
    })

    const result = (await invoke({
      ...defaults,
      intent: { shape: 'feature', summary: 'Add the planning capability.' },
      items: [{ mode: 'reuse', id: 'iss_1', implementNow: true }],
    })) as PreparedWorkResult

    expect(result.isError).not.toBe(true)
    expect(result.structuredContent.issues[0]).toMatchObject({
      issue: { id: 'iss_1', typeKey: 'task' },
      created: false,
      implementNow: true,
    })
    expect(result.structuredContent.trackingWarnings).toContainEqual(
      expect.objectContaining({
        code: 'projects/feature-defaulted-to-task',
      })
    )
    expect(client.issues.create).not.toHaveBeenCalled()
    expect(client.issues.update).not.toHaveBeenCalled()
  })

  it('applies selected Milestone, Cycle, and parent to an explicitly reused Issue', async () => {
    const { client, invoke } = createHarness()
    client.issues.retrieve
      .mockResolvedValueOnce({
        data: issue({
          id: 'iss_goal',
          identifier: 'PROJ-EPIC',
          typeKey: 'goal',
          type: goalType,
        }),
        error: null,
      })
      .mockResolvedValueOnce({
        data: issue({ milestone: null, cycleId: null, parentIssueId: null }),
        error: null,
      })

    await invoke({
      ...defaults,
      cycleId: 'cyc_1',
      parent: { mode: 'reuse', id: 'iss_goal' },
      intent: { shape: 'feature', summary: 'Add the planning capability.' },
      items: [{ mode: 'reuse', id: 'iss_1', implementNow: true }],
    })

    expect(client.issues.update).toHaveBeenCalledWith('org_1', 'iss_1', {
      milestoneId: 'ms_1',
      cycleId: 'cyc_1',
      parentIssueId: 'iss_goal',
    })
  })

  it('rejects a cross-Project parent before creating Issue work', async () => {
    const { client, invoke } = createHarness()
    client.issues.retrieve.mockResolvedValue({
      data: issue({ projectId: 'prj_other' }),
      error: null,
    })
    const result = (await invoke({
      ...defaults,
      intent: { shape: 'feature', summary: 'Add the planning capability.' },
      parent: { mode: 'reuse', id: 'iss_other' },
      items: [{ mode: 'create', title: 'Add planning feature' }],
    })) as { isError?: boolean }

    expect(result.isError).toBe(true)
    expect(client.issues.create).not.toHaveBeenCalled()
  })

  it('rejects cross-Project reused Issues before creating a Milestone', async () => {
    const { client, invoke } = createHarness()
    client.issues.retrieve.mockResolvedValue({
      data: issue({ projectId: 'prj_other' }),
      error: null,
    })
    const result = (await invoke({
      project: 'PROJ',
      intent: { shape: 'initiative', summary: 'Deliver the planning program.' },
      milestone: {
        mode: 'create',
        key: 'planning-program',
        name: 'Planning Program',
      },
      parent: { mode: 'none' },
      items: [{ mode: 'reuse', id: 'iss_other' }],
    })) as { isError?: boolean }

    expect(result.isError).toBe(true)
    expect(client.milestones.create).not.toHaveBeenCalled()
    expect(client.issues.create).not.toHaveBeenCalled()
  })

  it('rejects an invalid WorkItemType before creating a Milestone or Goal', async () => {
    const { client, invoke } = createHarness()
    const result = (await invoke({
      project: 'PROJ',
      intent: {
        shape: 'multi-issue-work',
        summary: 'Deliver the planning program.',
      },
      milestone: {
        mode: 'create',
        key: 'planning-program',
        name: 'Planning Program',
      },
      parent: { mode: 'create', title: 'Planning Program Goal' },
      items: [
        {
          mode: 'create',
          title: 'Planning workspace',
          typeKey: 'fabricated-feature-type',
        },
      ],
    })) as { isError?: boolean }

    expect(result.isError).toBe(true)
    expect(client.milestones.create).not.toHaveBeenCalled()
    expect(client.issues.create).not.toHaveBeenCalled()
  })

  it('rejects a cross-Milestone before creating Issue work', async () => {
    const { client, invoke } = createHarness()
    client.milestones.retrieve.mockResolvedValue({
      data: { ...milestone, projectId: 'prj_other' },
      error: null,
    })
    const result = (await invoke({
      project: 'PROJ',
      intent: { shape: 'feature', summary: 'Add the planning capability.' },
      milestone: { mode: 'reuse', id: 'ms_other' },
      parent: { mode: 'none' },
      items: [{ mode: 'create', title: 'Planning workspace' }],
    })) as { isError?: boolean }

    expect(result.isError).toBe(true)
    expect(client.issues.create).not.toHaveBeenCalled()
  })

  it('returns a non-blocking warning when the configured Feature role is absent', async () => {
    const { client, invoke } = createHarness()
    client.workItemTypes.list.mockResolvedValue({
      data: { data: [{ ...mockWorkItemType, key: 'task', name: 'Task' }] },
      error: null,
    })
    const result = (await invoke({
      project: 'PROJ',
      intent: { shape: 'feature', summary: 'Add the planning capability.' },
      milestone: { mode: 'none' },
      parent: { mode: 'none' },
      items: [
        { mode: 'create', title: 'Planning workspace', implementNow: true },
      ],
    })) as PreparedWorkResult

    expect(result.isError).not.toBe(true)
    expect(client.issues.create).not.toHaveBeenCalled()
    expect(result.structuredContent.issues).toEqual([])
    expect(result.structuredContent.trackingWarnings).toContainEqual(
      expect.objectContaining({ code: 'projects/feature-role-unavailable' })
    )
  })

  it('warns when Feature-classified work explicitly selects the Task type', async () => {
    const { client, invoke } = createHarness()
    const taskType = {
      ...mockWorkItemType,
      id: 'type_task',
      key: 'task',
      name: 'Task',
    }
    client.workItemTypes.list.mockResolvedValue({
      data: { data: [featureType, goalType, taskType] },
      error: null,
    })

    const result = (await invoke({
      ...defaults,
      intent: { shape: 'feature', summary: 'Add the planning capability.' },
      items: [
        {
          mode: 'create',
          title: 'Planning feature',
          typeKey: 'task',
          implementNow: true,
        },
      ],
    })) as PreparedWorkResult

    expect(result.isError).not.toBe(true)
    expect(client.issues.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ typeKey: 'task' })
    )
    expect(result.structuredContent.trackingWarnings).toContainEqual(
      expect.objectContaining({
        code: 'projects/feature-defaulted-to-task',
      })
    )
  })
})

it('exposes a docs count summary instead of page bodies in prepare output', () => {
  const docs = developmentWorkPrepareOutputSchema.shape.docs
  expect(
    docs.safeParse('docs: 2 units cover these paths, 1 missing').success
  ).toBe(true)
  expect(
    docs.safeParse({ pages: [{ bodyMarkdown: 'private body' }] }).success
  ).toBe(false)
})
