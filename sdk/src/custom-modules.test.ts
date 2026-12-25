import { describe, expect, it } from 'vitest'

import {
  customModuleSchema,
  customModuleStatusSchema,
  layoutEntitySchema,
} from './types.js'

describe('custom module layout entities', () => {
  it('rejects malformed custom module entities', () => {
    expect(() => layoutEntitySchema.parse('custom-module:Bad')).toThrow()
  })
})

describe('custom module contracts', () => {
  it('rejects an unknown module scope', () => {
    expect(() =>
      customModuleSchema.parse({
        object: 'projects.custom-module',
        id: 'cmod_1',
        scope: 'team',
        projectId: null,
        key: 'k',
        singularName: 'S',
        pluralName: 'P',
        icon: null,
        version: 1,
        restrictedToRoleKeys: [],
        createdAt: 1,
        updatedAt: 1,
      })
    ).toThrow()
  })

  it('rejects an unknown status category', () => {
    expect(() =>
      customModuleStatusSchema.parse({
        object: 'projects.custom-module-status',
        id: 'cmods_1',
        moduleId: 'cmod_1',
        key: 'x',
        label: 'X',
        category: 'archived',
        position: 0,
        isDefault: false,
        createdAt: 1,
        updatedAt: 1,
      })
    ).toThrow()
  })
})
