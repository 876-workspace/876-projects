import { describe, expect, it } from 'vitest'
import { getError, isError, toAppError } from './helpers.js'
import { CRM_ERRORS, type CrmErrorCode } from './crm.js'
import { ERRORS } from './helpers.js'
import { HttpStatus } from '../../types/errors.js'

describe('CRM catalog - exhaustive contract', () => {
  const allCodes = Object.keys(CRM_ERRORS) as CrmErrorCode[]

  it('distinguishes each way a Work call can fail', () => {
    // CRM once mapped every Work failure onto crm/work-unavailable, so a
    // missing app connection presented as an unreachable service and took a
    // manual reproduction to diagnose. These codes are what keep the causes
    // apart; losing one silently returns to that behaviour.
    for (const code of [
      'crm/work-unavailable',
      'crm/work-not-connected',
      'crm/work-workspace-missing',
      'crm/work-workspace-inactive',
      'crm/work-forbidden',
      'crm/work-invalid-response',
    ] as const)
      expect(allCodes).toContain(code)
  })

  it('every message is non-empty, trimmed, ends with period, and has no raw stack/provider leakage', () => {
    for (const code of allCodes) {
      const def = CRM_ERRORS[code]
      expect(def.message.length).toBeGreaterThan(5)
      expect(def.message).toBe(def.message.trim())
      expect(def.message.endsWith('.')).toBe(true)
      expect(def.message.toLowerCase()).not.toContain('stack')
      expect(def.message.toLowerCase()).not.toContain('prisma')
      expect(def.message.toLowerCase()).not.toContain('select *')
    }
  })
})

describe('getError / toAppError / isError - value semantics', () => {

  it('returns independent objects on each call (no shared mutation)', () => {
    const a = getError('crm/request-not-found')
    const b = getError('crm/request-not-found')
    expect(a).not.toBe(b)
    expect(a).toEqual(b)
    a.message = 'mutated'
    expect(b.message).not.toBe('mutated')
  })

  it('toAppError never mutates original', () => {
    const err = getError('crm/team-not-found')
    const app = toAppError(err)
    expect(err.httpStatus).toBe(HttpStatus.NOT_FOUND)
    expect(
      ({ ...app } as unknown as Record<string, unknown>).httpStatus
    ).toBeUndefined()
  })

  it('isError correctly identifies value errors and rejects non-errors', () => {
    expect(isError(getError('crm/task-not-found'))).toBe(true)
    expect(
      isError({ code: 'crm/task-not-found', message: 'x', httpStatus: 404 })
    ).toBe(true)
    expect(isError(null)).toBe(false)
    expect(isError(undefined)).toBe(false)
    expect(isError('crm/task-not-found')).toBe(false)
    expect(isError({ code: 'crm/task-not-found', message: 'x' })).toBe(false)
    expect(isError({ code: 123, message: 'x', httpStatus: 404 })).toBe(false)
    expect(isError(new Error('boom'))).toBe(false)
  })

  it('fallback for unknown crm/ prefix returns crm/internal', () => {
    const err = getError('crm/unknown-weird-code')
    expect(err.code).toBe('crm/internal')
    expect(err.httpStatus).toBe(HttpStatus.INTERNAL_SERVER_ERROR)
  })

  it('fallback for completely unknown returns auth/unknown-error', () => {
    const err = getError('totally-unknown')
    expect(err.code).toBe('auth/unknown-error')
  })

  it('JSON round-trip preserves code but httpStatus only on server error', () => {
    const err = getError('crm/subcategory-category-mismatch')
    const serverJson = JSON.stringify(err)
    const parsed = JSON.parse(serverJson)
    expect(parsed.code).toBe('crm/subcategory-category-mismatch')
    expect(parsed.httpStatus).toBe(422)
    const clientJson = JSON.stringify(toAppError(err))
    const clientParsed = JSON.parse(clientJson)
    expect(clientParsed.code).toBe('crm/subcategory-category-mismatch')
    expect(clientParsed.httpStatus).toBeUndefined()
  })

  it('every CRM error serializes without losing code/message', () => {
    for (const code of Object.keys(CRM_ERRORS) as CrmErrorCode[]) {
      const err = getError(code)
      const parsed = JSON.parse(JSON.stringify(err))
      expect(parsed.code).toBe(code)
      expect(typeof parsed.message).toBe('string')
    }
  })
})

describe('CRM catalog - security and contract invariants', () => {
  it('no message contains SQL, path, or secret-like tokens', () => {
    for (const code of Object.keys(CRM_ERRORS) as CrmErrorCode[]) {
      const msg = CRM_ERRORS[code].message.toLowerCase()
      expect(msg).not.toContain('password')
      expect(msg).not.toContain('secret')
      expect(msg).not.toContain('token')
      expect(msg).not.toContain('prisma')
      expect(msg).not.toContain('select')
    }
  })

  it('every code appears in global ERRORS registry with same httpStatus', () => {
    for (const code of Object.keys(CRM_ERRORS) as CrmErrorCode[]) {
      const global = ERRORS[code as keyof typeof ERRORS]
      expect(global).toBeDefined()
      expect(global.httpStatus).toBe(CRM_ERRORS[code].httpStatus)
      expect(global.message).toBe(CRM_ERRORS[code].message)
    }
  })

  it('4xx family never uses 500 and 5xx never uses 4xx incorrectly', () => {
    const fourOhFour = getError('crm/request-not-found')
    const fiveHundred = getError('crm/internal')
    expect(fourOhFour.httpStatus).toBeGreaterThanOrEqual(400)
    expect(fourOhFour.httpStatus).toBeLessThan(500)
    expect(fiveHundred.httpStatus).toBeGreaterThanOrEqual(500)
  })

  it('client-safe error never exposes httpStatus', () => {
    for (const code of Object.keys(CRM_ERRORS) as CrmErrorCode[]) {
      const app = toAppError(getError(code))
      expect(Object.prototype.hasOwnProperty.call(app, 'httpStatus')).toBe(
        false
      )
    }
  })
})
