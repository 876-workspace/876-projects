import { describe, expect, it } from 'vitest'

import {
  automationActionSchema,
  automationRuleSchema,
  automationTriggerSchema,
} from './types.js'

describe('workflow automation contracts', () => {
  it('rejects unknown triggers', () => {
    expect(() => automationTriggerSchema.parse('issue.exploded')).toThrow()
  })

  it('discriminates automation actions by type', () => {
    expect(
      automationActionSchema.parse({
        type: 'call-webhook',
        url: 'https://hooks.example.test/x',
      })
    ).toMatchObject({ type: 'call-webhook' })
    expect(() =>
      automationActionSchema.parse({ type: 'fax', number: '1' })
    ).toThrow()
  })

  it('parses automation rules without ever carrying a secret', () => {
    const rule = automationRuleSchema.parse({
      object: 'projects.automation-rule',
      id: 'arl_1',
      projectId: null,
      name: 'R',
      enabled: true,
      trigger: 'work-item.created',
      conditions: [],
      actions: [{ type: 'notify', userId: 'u', title: 't' }],
      hasWebhookSecret: true,
      createdAt: 1,
      updatedAt: 1,
    })
    expect(rule.hasWebhookSecret).toBe(true)
    expect(rule).not.toHaveProperty('webhookSecret')
  })
})
