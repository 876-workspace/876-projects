import { describe, expect, it } from 'vitest'
import { resolveDocsRequirements } from './docs-requirements.js'

/**
 * Plan stripe-style-documentation §8 (Phase 10): the requirement row of the
 * acceptance matrix, "Changed `permissions.ts` at default depth: Permissions
 * requirement owed".
 */
const profile = {
  containers: [
    {
      path: 'apps/api',
      name: 'api',
      type: 'service-api',
      prototype: false,
      signals: [],
    },
    {
      path: '.',
      name: 'web',
      type: 'web-app',
      prototype: false,
      signals: [],
    },
  ],
} as const

const kinds = (path: string, depth?: 'basic' | 'standard' | 'extensive') =>
  resolveDocsRequirements({
    paths: [path],
    profile: profile as never,
    ...(depth ? { depth } : {}),
  }).map((requirement) => requirement.kind)

describe('acceptance: a changed permissions.ts owes a permissions page', () => {
  for (const path of [
    'apps/api/src/modules/teams/permissions.ts',
    'src/lib/auth/permissions.ts',
  ]) {
    it(`owes it for ${path} at the default depth`, () => {
      expect(kinds(path)).toContain('permissions')
    })
    it(`owes it for ${path} at basic depth (risk rule, D11)`, () => {
      expect(kinds(path, 'basic')).toContain('permissions')
    })
  }
})
