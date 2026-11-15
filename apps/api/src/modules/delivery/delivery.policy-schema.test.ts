import { describe, expect, it } from 'vitest'
import { TAP_LEVELS } from '@876/projects/runtime/tap'

import { updateDevelopmentPolicyBodySchema } from './delivery.schemas.js'

describe('updateDevelopmentPolicyBodySchema capture options', () => {
  it.each(TAP_LEVELS)('accepts the live capture level %s', (liveCapture) => {
    expect(updateDevelopmentPolicyBodySchema.parse({ liveCapture })).toEqual({
      liveCapture,
    })
  })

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

  it('accepts the supported human archive policies', () => {
    const result = updateDevelopmentPolicyBodySchema.safeParse({
      transcriptCapture: 'redacted',
      traceCapture: 'tool-metadata',
      captureMainAgent: true,
      captureSubagents: true,
      transcriptRetentionDays: 90,
      traceRetentionDays: 90,
    })

    expect(result.success).toBe(true)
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

  it('accepts explicit Docs enforcement and Tier 1 gate opt-ins', () => {
    const result = updateDevelopmentPolicyBodySchema.safeParse({
      docsEnforcementPolicy: 'required-for-health',
      docsTier1Gate: true,
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.docsEnforcementPolicy).toBe('required-for-health')
      expect(result.data.docsTier1Gate).toBe(true)
    }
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
