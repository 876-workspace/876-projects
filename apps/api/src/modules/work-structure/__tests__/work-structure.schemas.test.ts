import { describe, expect, it } from 'vitest'

import {
  applyPresetBodySchema,
  createCustomFieldBodySchema,
  createGoalBodySchema,
  createWorkItemTypeBodySchema,
  createWorkflowStateBodySchema,
  customFieldValueInputSchema,
  deleteGoalQuerySchema,
  goalListQuerySchema,
  organizationParamsSchema,
  updateCustomFieldBodySchema,
  updateGoalBodySchema,
  updateWorkItemTypeBodySchema,
  updateWorkflowStateBodySchema,
} from '../work-structure.schemas.js'

describe('work-structure kebab-case keys', () => {
  it('rejects uppercase, spaced, and leading-digit keys', () => {
    for (const key of [
      'Task',
      'BUG',
      'sub task',
      '1-task',
      '-task',
      'task-',
      '',
    ]) {
      const parsed = createWorkItemTypeBodySchema.safeParse({
        key,
        name: 'Task',
        iconKey: 'check-square',
        color: '#2563eb',
      })
      expect(parsed.success).toBe(false)
    }
  })
})

describe('createWorkItemTypeBodySchema', () => {
  it('rejects hierarchy level 3 and negative levels', () => {
    for (const hierarchyLevel of [-1, 3, 99]) {
      const parsed = createWorkItemTypeBodySchema.safeParse({
        key: 'task',
        name: 'Task',
        iconKey: 'check-square',
        color: '#2563eb',
        hierarchyLevel,
      })
      expect(parsed.success).toBe(false)
    }
  })

  it('rejects unknown fields to keep the contract closed', () => {
    const parsed = createWorkItemTypeBodySchema.safeParse({
      key: 'task',
      name: 'Task',
      iconKey: 'check-square',
      color: '#2563eb',
      archived: false,
    })

    expect(parsed.success).toBe(false)
  })

  it('rejects a blank name and an overlong name', () => {
    for (const name of ['   ', 'n'.repeat(101)]) {
      const parsed = createWorkItemTypeBodySchema.safeParse({
        key: 'task',
        name,
        iconKey: 'check-square',
        color: '#2563eb',
      })
      expect(parsed.success).toBe(false)
    }
  })
})

describe('updateWorkItemTypeBodySchema', () => {
  it('rejects an empty update without applying create-time defaults', () => {
    expect(updateWorkItemTypeBodySchema.safeParse({}).success).toBe(false)
  })

  it('rejects a key change through the update schema', () => {
    const parsed = updateWorkItemTypeBodySchema.safeParse({ key: 'bug' })

    expect(parsed.success).toBe(false)
  })
})

describe('createWorkflowStateBodySchema', () => {
  it('rejects a category outside the platform set', () => {
    for (const category of ['active', 'archived', 'DONE', '']) {
      const parsed = createWorkflowStateBodySchema.safeParse({
        key: 'done',
        name: 'Done',
        category,
        color: '#16a34a',
      })
      expect(parsed.success).toBe(false)
    }
  })

  it('rejects unknown fields to keep the contract closed', () => {
    const parsed = createWorkflowStateBodySchema.safeParse({
      key: 'done',
      name: 'Done',
      category: 'completed',
      color: '#16a34a',
      terminal: true,
    })

    expect(parsed.success).toBe(false)
  })
})

describe('updateWorkflowStateBodySchema', () => {
  it('rejects an empty update with no fields', () => {
    expect(updateWorkflowStateBodySchema.safeParse({}).success).toBe(false)
  })

  it('rejects a key change through the update schema', () => {
    const parsed = updateWorkflowStateBodySchema.safeParse({ key: 'done' })

    expect(parsed.success).toBe(false)
  })
})

describe('goalListQuerySchema', () => {
  it('requires the project id every goal listing filters on', () => {
    expect(goalListQuerySchema.safeParse({ projectId: 'prj_1' }).success).toBe(
      true
    )
    expect(goalListQuerySchema.safeParse({}).success).toBe(false)
  })

  it('rejects an unknown status filter', () => {
    expect(
      goalListQuerySchema.safeParse({ projectId: 'prj_1', status: 'late' })
        .success
    ).toBe(false)
  })
})

describe('createGoalBodySchema', () => {
  it('rejects fractional dates that are not unix seconds', () => {
    const parsed = createGoalBodySchema.safeParse({
      projectId: 'prj_1',
      key: 'v1',
      name: 'Version 1',
      targetDate: 1788767200.5,
    })

    expect(parsed.success).toBe(false)
  })

  it('rejects unknown fields to keep the contract closed', () => {
    const parsed = createGoalBodySchema.safeParse({
      projectId: 'prj_1',
      key: 'v1',
      name: 'Version 1',
      owner: 'usr_1',
    })

    expect(parsed.success).toBe(false)
  })
})

describe('updateGoalBodySchema', () => {
  it('rejects an empty update with no fields', () => {
    expect(updateGoalBodySchema.safeParse({}).success).toBe(false)
  })

  it('rejects a project change through the update schema', () => {
    expect(updateGoalBodySchema.safeParse({ projectId: 'prj_2' }).success).toBe(
      false
    )
  })

  it('rejects a key change through the update schema', () => {
    expect(updateGoalBodySchema.safeParse({ key: 'v2' }).success).toBe(false)
  })
})

describe('deleteGoalQuerySchema', () => {
  it('accepts empty query and query-string booleans with optional actorUserId', () => {
    expect(deleteGoalQuerySchema.parse({})).toEqual({})
    expect(
      deleteGoalQuerySchema.parse({
        clearIssues: 'true',
        actorUserId: 'usr_1',
      })
    ).toEqual({ clearIssues: true, actorUserId: 'usr_1' })
    expect(deleteGoalQuerySchema.parse({ clearIssues: 'false' })).toEqual({
      clearIssues: false,
    })
  })

  it('rejects non-string booleans, invalid values, and unknown keys', () => {
    expect(deleteGoalQuerySchema.safeParse({ clearIssues: true }).success).toBe(
      false
    )
    expect(
      deleteGoalQuerySchema.safeParse({ clearIssues: 'yes' }).success
    ).toBe(false)
    expect(deleteGoalQuerySchema.safeParse({ unknown: '1' }).success).toBe(
      false
    )
  })
})

describe('createCustomFieldBodySchema', () => {
  it('requires options for select and multi-select fields', () => {
    for (const fieldType of ['select', 'multi-select']) {
      expect(
        createCustomFieldBodySchema.safeParse({
          key: 'severity',
          label: 'Severity',
          fieldType,
        }).success
      ).toBe(false)
      expect(
        createCustomFieldBodySchema.safeParse({
          key: 'severity',
          label: 'Severity',
          fieldType,
          options: [{ key: 'high', label: 'High' }],
        }).success
      ).toBe(true)
    }
  })

  it('rejects options on non-select fields', () => {
    expect(
      createCustomFieldBodySchema.safeParse({
        key: 'severity',
        label: 'Severity',
        fieldType: 'text',
        options: [{ key: 'high', label: 'High' }],
      }).success
    ).toBe(false)
  })

  it('rejects an unknown field kind', () => {
    const parsed = createCustomFieldBodySchema.safeParse({
      key: 'severity',
      label: 'Severity',
      fieldType: 'rating',
    })

    expect(parsed.success).toBe(false)
  })

  it('rejects duplicate select option keys', () => {
    const parsed = createCustomFieldBodySchema.safeParse({
      key: 'severity',
      label: 'Severity',
      fieldType: 'select',
      options: [
        { key: 'high', label: 'High' },
        { key: 'high', label: 'Very high' },
      ],
    })

    expect(parsed.success).toBe(false)
  })

  it('rejects select options with non-kebab keys', () => {
    const parsed = createCustomFieldBodySchema.safeParse({
      key: 'severity',
      label: 'Severity',
      fieldType: 'select',
      options: [{ key: 'Very High', label: 'Very High' }],
    })

    expect(parsed.success).toBe(false)
  })
})

describe('updateCustomFieldBodySchema', () => {
  it('rejects an empty update with no fields', () => {
    expect(updateCustomFieldBodySchema.safeParse({}).success).toBe(false)
  })

  it('rejects duplicate option keys', () => {
    expect(
      updateCustomFieldBodySchema.safeParse({
        options: [
          { key: 'high', label: 'High' },
          { key: 'high', label: 'Very high' },
        ],
      }).success
    ).toBe(false)
  })

  it('rejects a key change through the update schema', () => {
    expect(
      updateCustomFieldBodySchema.safeParse({ key: 'impact' }).success
    ).toBe(false)
  })
})

describe('customFieldValueInputSchema', () => {
  it('rejects fractional numbers that match no typed column', () => {
    expect(
      customFieldValueInputSchema.safeParse({ fieldId: 'cf_1', value: 3.5 })
        .success
    ).toBe(false)
  })

  it('rejects blank strings inside multi-select arrays', () => {
    expect(
      customFieldValueInputSchema.safeParse({ fieldId: 'cf_1', value: [''] })
        .success
    ).toBe(false)
  })

  it('rejects a missing field id', () => {
    expect(
      customFieldValueInputSchema.safeParse({ value: 'text' }).success
    ).toBe(false)
  })
})

describe('applyPresetBodySchema', () => {
  it('rejects an unknown preset key', () => {
    expect(applyPresetBodySchema.safeParse({ key: 'marketing' }).success).toBe(
      false
    )
  })
})

describe('organizationParamsSchema', () => {
  it('rejects a blank organization id', () => {
    expect(
      organizationParamsSchema.safeParse({ organizationId: '  ' }).success
    ).toBe(false)
  })

  it('trims the organization id', () => {
    const parsed = organizationParamsSchema.safeParse({
      organizationId: '  org_1  ',
    })

    expect(parsed.success).toBe(true)
    if (parsed.success) expect(parsed.data.organizationId).toBe('org_1')
  })
})
