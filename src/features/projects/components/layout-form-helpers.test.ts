// @vitest-environment jsdom
import type { Layout } from '@876/projects/layout-rules'
import { describe, expect, it } from 'vitest'

import {
  customFieldDescriptor,
  customFieldInputValue,
  isLayoutRuleError,
  issueToLayoutValues,
  layoutDateInput,
  layoutDateTimestamp,
  missingLayoutFields,
  goalToLayoutValues,
  projectToLayoutValues,
  readLayoutFormValues,
  splitLayoutCustomValues,
} from './layout-form-helpers.js'

const layout: Layout = {
  object: 'projects.layout',
  id: 'layout_1',
  entity: 'work-item',
  workItemTypeId: null,
  name: 'Default',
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
        { fieldKey: 'priority', width: 1, visible: true },
        { fieldKey: 'cf:environment', width: 1, visible: true },
      ],
    },
  ],
  rules: [
    {
      key: 'rule-1',
      when: [{ fieldKey: 'priority', op: 'equals', value: 'urgent' }],
      then: [{ fieldKey: 'cf:environment', effect: 'require' }],
    },
  ],
}

describe('isLayoutRuleError', () => {
  it('matches the field-disabled code', () => {
    expect(isLayoutRuleError('projects/layout-field-disabled')).toBe(true)
  })
})

describe('customFieldDescriptor', () => {
  it('maps select fields to select controls', () => {
    const descriptor = customFieldDescriptor({
      key: 'environment',
      label: 'Environment',
      fieldType: 'select',
      options: [{ key: 'production', label: 'Production' }],
    })
    expect(descriptor.fieldKey).toBe('cf:environment')
    expect(descriptor.control).toEqual({
      kind: 'select',
      options: [{ value: 'production', label: 'Production' }],
    })
  })
})

describe('readLayoutFormValues', () => {
  function buildForm() {
    const form = document.createElement('form')
    form.innerHTML = `
      <input name="title" value="Ship it" />
      <input name="priority" value="urgent" />
      <input name="cf:environment" value="production" />
    `
    document.body.appendChild(form)
    return form
  }

  it('reads named inputs keyed by layout field', () => {
    const form = buildForm()
    try {
      expect(readLayoutFormValues(form, layout)).toMatchObject({
        title: 'Ship it',
        priority: 'urgent',
        'cf:environment': 'production',
      })
    } finally {
      form.remove()
    }
  })

  it('collects repeated names into arrays', () => {
    const form = document.createElement('form')
    form.innerHTML = `
      <input type="checkbox" name="title" value="a" checked />
      <input type="checkbox" name="title" value="b" checked />
    `
    document.body.appendChild(form)
    try {
      const single: Layout = {
        ...layout,
        sections: [
          {
            key: 'section-1',
            title: 'Details',
            columns: 1,
            fields: [{ fieldKey: 'title', width: 1, visible: true }],
          },
        ],
        rules: [],
      }
      expect(readLayoutFormValues(form, single).title).toEqual(['a', 'b'])
    } finally {
      form.remove()
    }
  })
})

describe('missingLayoutFields', () => {
  it('lists required-but-empty fields', () => {
    expect(
      missingLayoutFields(layout, {
        priority: 'urgent',
        'cf:environment': null,
      })
    ).toEqual(['cf:environment'])
  })

  it('ignores the rule when the condition does not match', () => {
    expect(
      missingLayoutFields(layout, { priority: 'low', 'cf:environment': null })
    ).toEqual([])
  })

  it('passes when the required field has a value', () => {
    expect(
      missingLayoutFields(layout, {
        priority: 'urgent',
        'cf:environment': 'production',
      })
    ).toEqual([])
  })
})

describe('customFieldInputValue', () => {
  it('converts booleans and numbers', () => {
    expect(customFieldInputValue('boolean', 'true')).toBe(true)
    expect(customFieldInputValue('number', '42')).toBe(42)
  })

  it('passes arrays through and nulls blanks', () => {
    expect(customFieldInputValue('multi-select', ['a'])).toEqual(['a'])
    expect(customFieldInputValue('text', '')).toBeNull()
    expect(customFieldInputValue('text', null)).toBeNull()
  })
})

describe('entity value seeds', () => {
  it('seeds work-item values from an issue', () => {
    const values = issueToLayoutValues({
      title: 'Fix login',
      description: null,
      status: 'triage',
      priority: 'high',
      assigneeUserId: null,
      dueDate: null,
      plannedStartDate: null,
      estimate: 3,
      labels: [{ id: 'label_1' }],
      goal: { id: 'goal_1' },
      taskListId: null,
      customFields: [
        {
          fieldId: 'field_1',
          fieldKey: 'environment',
          fieldType: 'select',
          value: 'production',
        },
      ],
    })
    expect(values.title).toBe('Fix login')
    expect(values.state).toBe('triage')
    expect(values.estimate).toBe('3')
    expect(values.labels).toEqual(['label_1'])
    expect(values.goal).toBe('goal_1')
    expect(values['cf:environment']).toBe('production')
  })

  it('seeds goal dates and owner', () => {
    const values = goalToLayoutValues({
      name: 'Launch',
      description: null,
      status: 'open',
      ownerUserId: 'user_1',
      startDate: 1_700_000_000,
      targetDate: null,
      customFields: [],
    })
    expect(values.title).toBe('Launch')
    expect(values.assignee).toBe('user_1')
    expect(values.startDate).toBe(layoutDateInput(1_700_000_000))
  })

  it('seeds project values with custom fields', () => {
    const values = projectToLayoutValues({
      name: 'Console',
      description: 'Revamp',
      customFields: [
        { fieldKey: 'business-unit', fieldType: 'text', value: 'Retail' },
      ],
    })
    expect(values).toMatchObject({
      title: 'Console',
      description: 'Revamp',
      'cf:business-unit': 'Retail',
    })
  })
})

describe('splitLayoutCustomValues', () => {
  const fieldByKey = new Map([
    ['environment', { id: 'field_1', key: 'environment', fieldType: 'select' }],
  ])

  it('maps cf keys to field writes', () => {
    expect(
      splitLayoutCustomValues(
        { 'cf:environment': 'production' },
        fieldByKey,
        false
      )
    ).toEqual([{ fieldId: 'field_1', value: 'production' }])
  })

  it('skips empty values for creates', () => {
    expect(
      splitLayoutCustomValues({ 'cf:environment': '' }, fieldByKey, false)
    ).toEqual([])
  })

  it('includes empty values for edits', () => {
    expect(
      splitLayoutCustomValues({ 'cf:environment': '' }, fieldByKey, true)
    ).toEqual([{ fieldId: 'field_1', value: null }])
  })
})

describe('layout dates', () => {
  it('round-trips timestamps through date inputs', () => {
    const input = layoutDateInput(1_700_000_000)
    expect(input).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(layoutDateTimestamp(input)).toBe(
      1_700_000_000 - (1_700_000_000 % 86_400)
    )
  })
})
