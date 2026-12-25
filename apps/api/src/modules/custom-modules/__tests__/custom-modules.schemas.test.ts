import { describe, expect, it } from 'vitest'

import {
  createLinkBodySchema,
  createModuleBodySchema,
  createModuleFieldBodySchema,
  createModuleStatusBodySchema,
  createRecordBodySchema,
  createWidgetBodySchema,
  listRecordsQuerySchema,
  reorderStatusesBodySchema,
  updateModuleBodySchema,
  updateRecordBodySchema,
} from '../custom-modules.schemas.js'

describe('createModuleBodySchema', () => {
  it('rejects a project scope without projectId', () => {
    expect(() =>
      createModuleBodySchema.parse({
        scope: 'project',
        key: 'k',
        singularName: 'S',
        pluralName: 'P',
      })
    ).toThrow()
  })

  it('rejects an org scope carrying projectId', () => {
    expect(() =>
      createModuleBodySchema.parse({
        scope: 'org',
        projectId: 'prj_1',
        key: 'k',
        singularName: 'S',
        pluralName: 'P',
      })
    ).toThrow()
  })

  it('rejects a non-kebab key', () => {
    expect(() =>
      createModuleBodySchema.parse({
        scope: 'org',
        key: 'Bad Key',
        singularName: 'S',
        pluralName: 'P',
      })
    ).toThrow()
  })
})

describe('updateModuleBodySchema', () => {
  it('rejects an empty update', () => {
    expect(() => updateModuleBodySchema.parse({})).toThrow()
  })
})

describe('createModuleFieldBodySchema', () => {
  it('rejects an unknown field type', () => {
    expect(() =>
      createModuleFieldBodySchema.parse({
        key: 'x',
        label: 'X',
        fieldType: 'fax',
      })
    ).toThrow()
  })
})

describe('createModuleStatusBodySchema', () => {
  it('rejects an unknown category', () => {
    expect(() =>
      createModuleStatusBodySchema.parse({
        key: 'x',
        label: 'X',
        category: 'archived',
      })
    ).toThrow()
  })
})

describe('reorderStatusesBodySchema', () => {
  it('rejects an empty ordered list', () => {
    expect(() => reorderStatusesBodySchema.parse({ orderedIds: [] })).toThrow()
  })
})

describe('createRecordBodySchema', () => {
  it('rejects a blank title', () => {
    expect(() => createRecordBodySchema.parse({ title: '  ' })).toThrow()
  })
})

describe('updateRecordBodySchema', () => {
  it('rejects an empty update', () => {
    expect(() => updateRecordBodySchema.parse({})).toThrow()
  })
})

describe('listRecordsQuerySchema', () => {
  it('coerces limit from a string', () => {
    expect(listRecordsQuerySchema.parse({ limit: '10' }).limit).toBe(10)
  })

  it('rejects a limit above the ceiling', () => {
    expect(() => listRecordsQuerySchema.parse({ limit: 500 })).toThrow()
  })
})

describe('createLinkBodySchema', () => {
  it('rejects an unknown target type', () => {
    expect(() =>
      createLinkBodySchema.parse({
        targetType: 'sprint',
        targetId: 'x',
        relation: 'r',
      })
    ).toThrow()
  })
})

describe('createWidgetBodySchema', () => {
  it('rejects an unknown kind', () => {
    expect(() =>
      createWidgetBodySchema.parse({ kind: 'pie', moduleId: 'cmod_1' })
    ).toThrow()
  })
})
