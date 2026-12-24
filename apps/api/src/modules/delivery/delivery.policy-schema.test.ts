import { describe, expect, it } from 'vitest'

import { updateDevelopmentPolicyBodySchema } from './delivery.schemas.js'

describe('updateDevelopmentPolicyBodySchema capture options', () => {

  it('rejects an unknown live capture level with the trace capture error shape', () => {
    const live = updateDevelopmentPolicyBodySchema.safeParse({
      liveCapture: 'unsupported',
    })
    const trace = updateDevelopmentPolicyBodySchema.safeParse({
      traceCapture: 'unsupported',
    })

    expect(live.success).toBe(false)
    expect(trace.success).toBe(false)
    if (!live.success && !trace.success) {
      expect(live.error.issues).toEqual(
        trace.error.issues.map((issue) => ({ ...issue, path: ['liveCapture'] }))
      )
    }
  })

  it('rejects not-yet-supported raw and payload capture modes', () => {
    expect(
      updateDevelopmentPolicyBodySchema.safeParse({
        transcriptCapture: 'raw-restricted',
      }).success
    ).toBe(false)
    expect(
      updateDevelopmentPolicyBodySchema.safeParse({
        traceCapture: 'full-redacted',
      }).success
    ).toBe(false)
    expect(
      updateDevelopmentPolicyBodySchema.safeParse({
        captureToolPayloads: true,
      }).success
    ).toBe(false)
  })

  it('bounds enabled capture retention while allowing explicit no expiry', () => {
    expect(
      updateDevelopmentPolicyBodySchema.safeParse({
        transcriptRetentionDays: null,
        traceRetentionDays: 3650,
      }).success
    ).toBe(true)
    expect(
      updateDevelopmentPolicyBodySchema.safeParse({
        transcriptRetentionDays: 0,
      }).success
    ).toBe(false)
    expect(
      updateDevelopmentPolicyBodySchema.safeParse({
        traceRetentionDays: 3651,
      }).success
    ).toBe(false)
  })
})
