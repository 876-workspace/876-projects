import { describe, expect, it } from 'vitest'

import {
  executionRoleReadSchema,
  normalizeExecutionRole,
} from './delivery-enums.js'

describe('execution role reads', () => {
  it('keeps canonical roles', () => {
    expect(normalizeExecutionRole('orchestrator')).toBe('orchestrator')
    expect(normalizeExecutionRole('reviewer')).toBe('reviewer')
  })

  it('maps the server-assigned worker alias to implementer', () => {
    expect(normalizeExecutionRole('worker')).toBe('implementer')
  })

  it('reads empty and unknown stored roles as null instead of failing', () => {
    expect(executionRoleReadSchema.parse('')).toBeNull()
    expect(executionRoleReadSchema.parse('custom-role')).toBeNull()
    expect(executionRoleReadSchema.parse(null)).toBeNull()
  })
})
