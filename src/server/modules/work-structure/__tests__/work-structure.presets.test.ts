import { describe, expect, it } from 'vitest'

import { getWorkStructurePreset, workStructurePresets } from '../presets.js'

describe('workStructurePresets catalog', () => {
  it('ships exactly the three documented presets', () => {
    expect(workStructurePresets.map((preset) => preset.key)).toEqual([
      'software-development',
      'business-operations',
      'general',
    ])
  })

  it('gives every preset exactly one default work item type', () => {
    for (const preset of workStructurePresets) {
      const defaults = preset.workItemTypes.filter((type) => type.isDefault)
      expect(defaults).toHaveLength(1)
    }
  })

  it('gives every preset exactly one default workflow state', () => {
    for (const preset of workStructurePresets) {
      const defaults = preset.workflowStates.filter((state) => state.isDefault)
      expect(defaults).toHaveLength(1)
    }
  })

  it('keeps preset positions gapless from zero within each family', () => {
    for (const preset of workStructurePresets) {
      const typePositions = preset.workItemTypes
        .map((type) => type.position)
        .sort((a, b) => a - b)
      const statePositions = preset.workflowStates
        .map((state) => state.position)
        .sort((a, b) => a - b)
      expect(typePositions).toEqual(
        preset.workItemTypes.map((_, index) => index)
      )
      expect(statePositions).toEqual(
        preset.workflowStates.map((_, index) => index)
      )
    }
  })

  it('keeps every state key kebab-case and every category on the platform set', () => {
    const categories = new Set([
      'backlog',
      'unstarted',
      'started',
      'completed',
      'canceled',
    ])
    for (const preset of workStructurePresets) {
      for (const state of preset.workflowStates) {
        expect(state.key).toMatch(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
        expect(categories.has(state.category)).toBe(true)
      }
    }
  })
})

describe('software-development preset', () => {
  it('seeds the legacy status keys so existing rows stay valid', () => {
    const preset = getWorkStructurePreset('software-development')

    expect(preset?.workflowStates.map((state) => state.key)).toEqual([
      'backlog',
      'todo',
      'in-progress',
      'in-review',
      'done',
      'canceled',
    ])
  })

  it('maps legacy keys onto categories the board and metrics can read', () => {
    const preset = getWorkStructurePreset('software-development')
    const byKey = new Map(
      preset?.workflowStates.map((state) => [state.key, state.category])
    )

    expect(byKey.get('backlog')).toBe('backlog')
    expect(byKey.get('todo')).toBe('unstarted')
    expect(byKey.get('in-progress')).toBe('started')
    expect(byKey.get('in-review')).toBe('started')
    expect(byKey.get('done')).toBe('completed')
    expect(byKey.get('canceled')).toBe('canceled')
  })

  it('defaults new issues to the task type in the todo state', () => {
    const preset = getWorkStructurePreset('software-development')

    expect(preset?.workItemTypes.find((type) => type.isDefault)?.key).toBe(
      'task'
    )
    expect(preset?.workflowStates.find((state) => state.isDefault)?.key).toBe(
      'todo'
    )
  })

  it('keeps issue types separate from Goals', () => {
    const preset = getWorkStructurePreset('software-development')
    const byKey = new Map(
      preset?.workItemTypes.map((type) => [type.key, type.hierarchyLevel])
    )

    expect(byKey.get('subtask')).toBe(0)
    expect(byKey.get('task')).toBe(1)
    expect(byKey.get('bug')).toBe(1)
    expect(byKey.get('feature')).toBe(2)
    expect(byKey.has('goal')).toBe(false)
  })
})

describe('business-operations preset', () => {
  it('renames states for business tracking while keeping the same keys', () => {
    const preset = getWorkStructurePreset('business-operations')
    const byKey = new Map(
      preset?.workflowStates.map((state) => [state.key, state.name])
    )

    expect(byKey.get('todo')).toBe('Not started')
    expect(byKey.get('done')).toBe('Complete')
  })

  it('keeps renamed states rolling up to the same categories', () => {
    const preset = getWorkStructurePreset('business-operations')
    const byKey = new Map(
      preset?.workflowStates.map((state) => [state.key, state.category])
    )

    expect(byKey.get('todo')).toBe('unstarted')
    expect(byKey.get('done')).toBe('completed')
  })

  it('uses tasks without a duplicate Goal issue type', () => {
    const preset = getWorkStructurePreset('business-operations')

    expect(preset?.workItemTypes.map((type) => type.key)).toEqual([
      'task',
      'feature',
    ])
  })
})

describe('getWorkStructurePreset', () => {
  it('returns the general preset by key', () => {
    expect(getWorkStructurePreset('general')?.name).toBe('General')
  })

  it('returns null for an unknown preset key', () => {
    expect(getWorkStructurePreset('marketing')).toBeNull()
    expect(getWorkStructurePreset('')).toBeNull()
  })

  it('names every preset for display', () => {
    for (const preset of workStructurePresets)
      expect(preset.name.trim().length).toBeGreaterThan(0)
  })
})

describe('level-2 Feature type seed', () => {
  it('seeds a non-default Feature type above Task so Tasks can have a parent', () => {
    for (const preset of workStructurePresets) {
      const feature = preset?.workItemTypes.find(
        (type) => type.key === 'feature'
      )
      const task = preset?.workItemTypes.find((type) => type.key === 'task')

      expect(feature).toMatchObject({
        name: 'Feature',
        hierarchyLevel: 2,
        isDefault: false,
      })
      expect(feature!.hierarchyLevel).toBeGreaterThan(task!.hierarchyLevel)
    }
  })

  it('ships an additive, idempotent migration for existing tenants', async () => {
    const { readFileSync } = await import('node:fs')
    const sql = readFileSync(
      new URL(
        '../../../../../prisma/migrations/20261029003000_work_item_type_feature/migration.sql',
        import.meta.url
      ),
      'utf8'
    )

    expect(sql).toContain("'feature', 'Feature'")
    expect(sql).toContain('NOT EXISTS')
    expect(sql).toContain('ON CONFLICT ("tenant_id", "key") DO NOTHING')
    expect(sql).not.toMatch(/^\s*(UPDATE|DELETE|DROP|ALTER)\b/im)
  })
})
