import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { getError } from '../errors.js'
import {
  parseRequestInput,
  tenantFieldError,
  withErrorField,
  zodErrorToProjectsError,
} from '../result.js'

describe('parseRequestInput and zodErrorToProjectsError', () => {
  it('names missing required fields and includes a readable reason', () => {
    const schema = z.object({
      externalSessionId: z.string().min(1),
      harnessKey: z.string().min(1),
    })

    const result = parseRequestInput(schema, { harnessKey: 'codex-cli' })

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'externalSessionId',
      details: {
        issues: [{ param: 'externalSessionId' }],
      },
    })
    expect(result.error?.message).toContain('Invalid externalSessionId:')
    expect(result.error?.description).toBeTruthy()
  })

  it('formats nested array field paths cleanly', () => {
    const schema = z.object({
      tasks: z.array(
        z.object({
          workerExecutionIds: z.array(z.string().min(1)).min(1),
        })
      ),
    })

    const result = parseRequestInput(schema, {
      tasks: [{ workerExecutionIds: [] }],
    })

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'tasks.0.workerExecutionIds',
    })
    expect(result.error?.message).toContain(
      'Invalid tasks.0.workerExecutionIds:'
    )
  })

  it('attributes unrecognized_keys to the exact extra key', () => {
    const schema = z
      .object({
        provider: z.string().min(1),
      })
      .strict()

    const result = parseRequestInput(schema, {
      provider: 'remote',
      organizationId: 'org_forged',
    })

    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'organizationId',
    })
    expect(result.error?.message).toContain('Invalid organizationId:')
  })

  it('attributes root-level non-object payloads using rootParam', () => {
    const schema = z.object({
      provider: z.string().min(1),
    })

    const parsed = schema.safeParse('not-an-object')
    expect(parsed.success).toBe(false)
    if (!parsed.success) {
      const error = zodErrorToProjectsError(parsed.error, { rootParam: 'body' })
      expect(error.param).toBe('body')
      expect(error.message).toContain('Invalid body:')
    }
  })

  it('strips duplicated leaf field prefixes from custom error messages', () => {
    const schema = z.object({
      status: z.enum(['active', 'completed'], {
        message: 'status: accepted values: active, completed',
      }),
    })

    const result = parseRequestInput(schema, { status: 'bogus' })

    expect(result.data).toBeNull()
    expect(result.error?.param).toBe('status')
    expect(result.error?.message).toBe(
      'Invalid status: accepted values: active, completed'
    )
  })

  it('extracts readable branch reasons for union validation failures', () => {
    const schema = z.object({
      target: z.union([z.string().min(1), z.number().int().positive()]),
    })

    const result = parseRequestInput(schema, { target: false })

    expect(result.data).toBeNull()
    expect(result.error?.param).toBe('target')
    expect(result.error?.message).toContain('Invalid target:')
    expect(result.error?.message).not.toBe('Invalid target: Invalid input')
  })
})

describe('withErrorField and tenantFieldError', () => {
  it('attaches param and reason detail while preserving explicit messages', () => {
    const base = getError('projects/execution-not-found')
    const attributed = withErrorField(
      base,
      'executionId',
      'Execution exec_1 was not found for this organization.'
    )

    expect(attributed).toMatchObject({
      code: 'projects/execution-not-found',
      param: 'executionId',
      message: 'Execution exec_1 was not found for this organization.',
      description: 'Execution exec_1 was not found for this organization.',
    })
  })

  it('attributes organizationId when tenantFieldError receives a blank tenant id', () => {
    const base = getError('projects/unauthorized')
    const attributed = tenantFieldError(base, '   ')

    expect(attributed).toMatchObject({
      code: 'projects/unauthorized',
      param: 'organizationId',
    })
    expect(attributed.message).toContain('organizationId')
  })
})
