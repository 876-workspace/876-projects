import { describe, expect, it } from 'vitest'

import { getError, isErrorCode } from './helpers.js'
import { HttpStatus } from '../../types/errors.js'

describe('access-policy error registry', () => {
  it('registers access-policy/not-found as 404', () => {
    expect(isErrorCode('access-policy/not-found')).toBe(true)
    const error = getError('access-policy/not-found')
    expect(error.code).toBe('access-policy/not-found')
    expect(error.httpStatus).toBe(HttpStatus.NOT_FOUND)
    expect(error.message.length).toBeGreaterThan(0)
  })

  it('registers access-policy/invalid-rule as 400', () => {
    expect(isErrorCode('access-policy/invalid-rule')).toBe(true)
    const error = getError('access-policy/invalid-rule')
    expect(error.code).toBe('access-policy/invalid-rule')
    expect(error.httpStatus).toBe(HttpStatus.BAD_REQUEST)
    expect(error.message.length).toBeGreaterThan(0)
  })

  it('registers access-policy/group-archived as 409', () => {
    expect(isErrorCode('access-policy/group-archived')).toBe(true)
    const error = getError('access-policy/group-archived')
    expect(error.code).toBe('access-policy/group-archived')
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT)
    expect(error.message.length).toBeGreaterThan(0)
  })

  it('carries the param through to the resolved error', () => {
    const error = getError('access-policy/invalid-rule', { param: 'rule' })
    expect(error.code).toBe('access-policy/invalid-rule')
    expect(error.param).toBe('rule')
  })
})
