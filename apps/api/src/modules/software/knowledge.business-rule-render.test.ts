import type { SoftwareStatement } from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'

import { renderBusinessRuleFieldsFromStatements } from './knowledge.statements.js'

const rule = (key: string, statement: string): SoftwareStatement =>
  ({
    object: 'projects.software-statement',
    id: `st_${key}`,
    entityId: 'ent_1',
    key,
    kind: 'rule',
    statement,
    question: null,
    intent: 'agreed',
    observed: 'matches',
  }) as unknown as SoftwareStatement

describe('renderBusinessRuleFieldsFromStatements by unitKey (audit-a #9)', () => {
  const statements = [
    rule('refund-window', 'Refunds within 14 days.'),
    rule('late-fee', 'Late fee is 2 percent.'),
  ]

  it('renders each page with its own rule, not the first of the entity', () => {
    const refund = renderBusinessRuleFieldsFromStatements(
      {},
      statements,
      'business-rule:refund-window'
    )
    const fee = renderBusinessRuleFieldsFromStatements(
      {},
      statements,
      'business-rule:late-fee'
    )
    expect(refund.rule).toBe('Refunds within 14 days.')
    expect(fee.rule).toBe('Late fee is 2 percent.')
  })

  it('keeps the page rule when no statement carries its key', () => {
    const other = renderBusinessRuleFieldsFromStatements(
      { rule: 'Page text', status: 'specified' },
      statements,
      'business-rule:unsynced'
    )
    expect(other.rule).toBe('Page text')
    expect(other.status).toBe('specified')
  })
})
