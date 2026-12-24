import { describe, expect, it } from 'vitest'

import { workStructurePresets } from '../presets.js'

describe('workStructurePresets catalog', () => {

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
        '../../../../prisma/migrations/20261029003000_work_item_type_feature/migration.sql',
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
