// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { AutomationRuleList } from './automation-rule-list.js'
import type { AutomationRule } from './types.js'

function makeRule(overrides?: Partial<AutomationRule>): AutomationRule {
  return {
    object: 'projects.automation-rule',
    id: 'rule_1',
    projectId: null,
    name: 'Ping on review',
    enabled: true,
    trigger: 'work-item.state-changed',
    conditions: [],
    actions: [{ type: 'notify', params: { message: 'hi' } }],
    hasWebhookSecret: false,
    updatedAt: Date.UTC(2026, 2, 4) / 1000,
    ...overrides,
  }
}

describe('AutomationRuleList', () => {
  afterEach(cleanup)

  it('encodes the rule id in the href', () => {
    render(
      <AutomationRuleList
        rules={[makeRule({ id: 'rule/one two' })]}
        hrefBase="/rules"
      />
    )

    expect(
      within(screen.getByRole('table')).getByRole('link', {
        name: 'Ping on review',
      })
    ).toHaveAttribute('href', '/rules/rule%2Fone%20two')
  })

  it('trims a trailing slash on hrefBase', () => {
    render(<AutomationRuleList rules={[makeRule()]} hrefBase="/rules/" />)

    expect(
      within(screen.getByRole('table')).getByRole('link', {
        name: 'Ping on review',
      })
    ).toHaveAttribute('href', '/rules/rule_1')
  })

  it('pluralizes the action count', () => {
    render(
      <AutomationRuleList
        rules={[
          makeRule({
            actions: [
              { type: 'notify', params: {} },
              { type: 'assign', params: {} },
            ],
          }),
        ]}
        hrefBase="/rules"
      />
    )

    expect(
      within(screen.getByRole('table')).getByText('2 actions')
    ).toBeInTheDocument()
  })
})
