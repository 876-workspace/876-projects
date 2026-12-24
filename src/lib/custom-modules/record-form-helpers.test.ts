import type { CustomModuleField } from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'

import {
  recordInitialValues,
  toLayoutFieldDescriptors,
  toRecordFieldInputs,
  toWidgetViews,
} from './record-form-helpers.js'

function makeField(
  overrides: Partial<CustomModuleField> = {}
): CustomModuleField {
  return {
    object: 'projects.custom-module-field' as const,
    id: 'cmodf_1',
    moduleId: 'cmod_1',
    key: 'severity',
    label: 'Severity',
    fieldType: 'select',
    options: [
      { key: 'low', label: 'Low' },
      { key: 'high', label: 'High' },
    ],
    required: false,
    position: 0,
    createdAt: 1,
    updatedAt: 2,
    ...overrides,
  }
}

describe('layout field descriptors', () => {
  it('prefixes module fields with cf: and maps select controls', () => {
    const descriptors = toLayoutFieldDescriptors([makeField()])
    expect(descriptors[1]).toMatchObject({
      fieldKey: 'cf:severity',
      label: 'Severity',
      control: {
        kind: 'select',
        options: [
          { value: 'low', label: 'Low' },
          { value: 'high', label: 'High' },
        ],
      },
    })
  })

  it('sorts fields by position', () => {
    const descriptors = toLayoutFieldDescriptors([
      makeField({
        id: 'cmodf_2',
        key: 'b',
        label: 'B',
        fieldType: 'text',
        options: null,
        position: 2,
      }),
      makeField({
        id: 'cmodf_1',
        key: 'a',
        label: 'A',
        fieldType: 'text',
        options: null,
        position: 0,
      }),
    ])
    expect(descriptors.map((field) => field.fieldKey)).toEqual([
      'title',
      'cf:a',
      'cf:b',
    ])
  })
})

describe('record values', () => {
  it('maps service fields to cf: initial values', () => {
    expect(
      recordInitialValues({
        object: 'projects.custom-record',
        id: 'cmodr_1',
        moduleId: 'cmod_1',
        moduleKey: 'risks',
        projectId: null,
        title: 'Risk one',
        statusKey: 'triage',
        fields: { severity: 'high', score: 3, confirmed: true, note: null },
        createdBy: null,
        updatedBy: null,
        createdAt: 1,
        updatedAt: 2,
      })
    ).toEqual({
      title: 'Risk one',
      'cf:severity': 'high',
      'cf:score': '3',
      'cf:confirmed': 'true',
      'cf:note': null,
    })
  })

  it('splits submitted layout values into title plus field inputs', () => {
    expect(
      toRecordFieldInputs({
        title: 'Risk one',
        'cf:severity': 'high',
        'cf:tags': ['a', 'b'],
      })
    ).toEqual({
      title: 'Risk one',
      fields: [
        { key: 'severity', value: 'high' },
        { key: 'tags', value: ['a', 'b'] },
      ],
    })
  })

  it('normalizes empty submitted values to null', () => {
    expect(toRecordFieldInputs({ title: 'Risk one', 'cf:note': '' })).toEqual({
      title: 'Risk one',
      fields: [{ key: 'note', value: null }],
    })
  })
})

describe('widgets', () => {
  it('orders widget views by position with resolved titles', () => {
    const views = toWidgetViews(
      [
        {
          object: 'projects.dashboard-widget',
          id: 'dshw_2',
          userId: null,
          kind: 'recent-records',
          moduleId: 'cmod_1',
          config: null,
          position: 1,
          createdAt: 1,
          updatedAt: 2,
        },
        {
          object: 'projects.dashboard-widget',
          id: 'dshw_1',
          userId: null,
          kind: 'record-count',
          moduleId: 'cmod_1',
          config: { title: 'Open risks' },
          position: 0,
          createdAt: 1,
          updatedAt: 2,
        },
      ],
      { cmod_1: 'Risks' }
    )
    expect(views.map((view) => view.id)).toEqual(['dshw_1', 'dshw_2'])
    expect(views[0]?.title).toBe('Open risks')
    expect(views[1]?.title).toBe('Recent Risks')
  })
})
