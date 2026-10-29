import { describe, expect, it } from 'vitest'
import { resolveAutoRoute } from './auto-routing.js'

const routing = {
  policy: {
    harnessOrder: ['claude', 'codex'],
    modelsByHarness: { codex: 'preferred', claude: 'other' },
  },
  resolvedModels: { codex: 'catalog-model' },
}

describe('automatic delegation routing', () => {
  it('uses policy order, installed binaries and catalog model bindings', () => {
    expect(
      resolveAutoRoute({
        harness: 'auto',
        model: 'auto',
        access: 'standard',
        installed: ['codex', 'claude'],
        routing,
      })
    ).toEqual({ harness: 'codex', model: 'catalog-model' })
  })
  it('fails closed when no installed candidate or catalog binding exists', () => {
    expect(() =>
      resolveAutoRoute({
        harness: 'auto',
        model: 'auto',
        access: 'standard',
        installed: [],
        routing,
      })
    ).toThrow(expect.objectContaining({ code: 'HARNESS_NOT_INSTALLED' }))
    expect(() =>
      resolveAutoRoute({
        harness: 'claude',
        model: 'auto',
        access: 'standard',
        installed: ['claude'],
        routing,
      })
    ).toThrow(expect.objectContaining({ code: 'MODEL_UNSUPPORTED' }))
  })
  it('does not fall back outside an explicit organization harness order', () => {
    expect(() =>
      resolveAutoRoute({
        harness: 'auto',
        access: 'standard',
        installed: ['opencode'],
        routing,
      })
    ).toThrow(expect.objectContaining({ code: 'HARNESS_NOT_INSTALLED' }))
  })
  it('keeps an explicit model when only the harness is automatic', () => {
    expect(
      resolveAutoRoute({
        harness: 'auto',
        model: 'custom-model',
        access: 'standard',
        installed: ['codex'],
        routing,
      })
    ).toEqual({ harness: 'codex', model: 'custom-model' })
  })
})
