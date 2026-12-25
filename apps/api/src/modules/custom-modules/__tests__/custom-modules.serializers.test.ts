import { describe, expect, it } from 'vitest'

import {
  createdPerDay,
  dayKeyForUnixSeconds,
  serializeCustomRecord,
} from '../custom-modules.serializers.js'

const SECOND = 1787767200n

describe('serializeCustomRecord', () => {
  function recordRow(overrides = {}) {
    return {
      id: 'cmodr_1',
      tenantId: 'prjten_1',
      moduleId: 'cmod_1',
      projectId: null,
      title: 'Risk one',
      statusKey: 'triage',
      createdBy: null,
      updatedBy: null,
      deletedAt: null,
      deletedBy: null,
      createdAt: SECOND,
      updatedAt: SECOND,
      ...overrides,
    }
  }

  it('reads text and select values back onto fields', () => {
    const serialized = serializeCustomRecord(recordRow(), 'risk-log', [
      {
        id: 'cmodrv_1',
        tenantId: 'prjten_1',
        recordId: 'cmodr_1',
        fieldId: 'cmodf_1',
        stringValue: 'ada',
        integerValue: null,
        decimalValue: null,
        booleanValue: null,
        dateValue: null,
        selectKey: null,
        selectKeys: [],
        updatedBy: null,
        createdAt: SECOND,
        updatedAt: SECOND,
        field: { key: 'owner', fieldType: 'text' },
      },
      {
        id: 'cmodrv_2',
        tenantId: 'prjten_1',
        recordId: 'cmodr_1',
        fieldId: 'cmodf_2',
        stringValue: null,
        integerValue: null,
        decimalValue: null,
        booleanValue: null,
        dateValue: null,
        selectKey: 'high',
        selectKeys: [],
        updatedBy: null,
        createdAt: SECOND,
        updatedAt: SECOND,
        field: { key: 'severity', fieldType: 'select' },
      },
    ])
    expect(serialized.fields).toEqual({ owner: 'ada', severity: 'high' })
    expect(serialized.moduleKey).toBe('risk-log')
  })
})

describe('dayKeyForUnixSeconds', () => {
  it('buckets midnight UTC boundaries', () => {
    expect(dayKeyForUnixSeconds(0)).toBe('1970-01-01')
    expect(dayKeyForUnixSeconds(86400)).toBe('1970-01-02')
  })
})

describe('createdPerDay', () => {
  it('counts records per UTC day within the period', () => {
    expect(createdPerDay([0, 10, 86400, 86401, 9999999], 0, 200000)).toEqual([
      { day: '1970-01-01', count: 2 },
      { day: '1970-01-02', count: 2 },
    ])
  })

  it('returns days in ascending order', () => {
    expect(createdPerDay([86400, 0], 0, 100000)).toEqual([
      { day: '1970-01-01', count: 1 },
      { day: '1970-01-02', count: 1 },
    ])
  })
})
