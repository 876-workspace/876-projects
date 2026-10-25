import { describe, expect, it } from 'vitest'
import { modelIdentityFrom, resolveHarnessIdentity } from './otlp-shared.js'
import { scrubToTier0 } from './content-policy.js'

describe('runtime identity evidence', () => {
  it('preserves requested and response IDs and serving provider independently', () => {
    const evidence = modelIdentityFrom({
      'gen_ai.request.model': 'org/latest',
      'gen_ai.response.model': 'revision-20261022',
      'gen_ai.provider.name': 'private-gateway',
      'gen_ai.prompt': 'private prompt',
    })
    expect(evidence).toEqual({
      model: 'revision-20261022',
      requestedModel: 'org/latest',
      responseModel: 'revision-20261022',
      provider: 'private-gateway',
    })
    expect(scrubToTier0(evidence)).toEqual({
      attributes: evidence,
      omitted: [],
    })
  })

  it('keeps a request-only model as request evidence', () => {
    expect(modelIdentityFrom({ 'gen_ai.request.model': 'brand/new' })).toEqual({
      model: 'brand/new',
      requestedModel: 'brand/new',
    })
    expect(modelIdentityFrom({})).toEqual({})
  })

  it('allows a new explicitly reported harness without deriving it from a model', () => {
    expect(
      resolveHarnessIdentity(
        null,
        null,
        { harnessKey: 'new-agent', harnessVersion: '1' },
        {}
      )
    ).toEqual({ harnessKey: 'new-agent', harnessVersion: '1' })
    expect(
      resolveHarnessIdentity(
        'new-agent',
        null,
        { harnessKey: null, harnessVersion: null },
        {}
      )
    ).toEqual({ error: 'unknown-harness' })
  })

  it('rejects a resource that contradicts an explicit harness', () => {
    expect(
      resolveHarnessIdentity(
        'claude-code',
        '1',
        { harnessKey: 'codex-cli', harnessVersion: '1' },
        { 'claude-code': 'claude-code' }
      )
    ).toEqual({ error: 'harness-identity-mismatch' })
  })
})
