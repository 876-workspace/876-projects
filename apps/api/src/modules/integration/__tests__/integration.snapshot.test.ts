import { describe, expect, it } from 'vitest'

import { collectIntegrationOperationsSnapshot } from '../integration.snapshot.js'

describe('integration operations snapshot', () => {
  it('maps the typed registry to the generator snapshot', () => {
    const snapshot = collectIntegrationOperationsSnapshot()
    expect(snapshot.title).toBe('Integration API')
    expect(snapshot.operations.length).toBeGreaterThan(0)
    const ids = snapshot.operations.map((op) => op.operationId)
    expect(ids).toContain('integration.listProjects')
    expect(new Set(ids).size).toBe(ids.length)
    for (const op of snapshot.operations) {
      expect(op.method).toMatch(/^(get|post|patch|delete)$/)
      expect(op.path.startsWith('/v1/')).toBe(true)
    }
  })
})
