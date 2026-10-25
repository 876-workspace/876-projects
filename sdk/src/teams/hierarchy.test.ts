import { describe, expect, it } from 'vitest'
import {
  planTeamHierarchyChange,
  type TeamHierarchyNode,
} from './hierarchy.js'

const teams: TeamHierarchyNode[] = [
  { id: 'eng', tenantId: 't1', parentTeamId: null, status: 'active', accessMode: 'open' },
  { id: 'web', tenantId: 't1', parentTeamId: 'eng', status: 'active', accessMode: 'open' },
  { id: 'web-ui', tenantId: 't1', parentTeamId: 'web', status: 'active', accessMode: 'open' },
  { id: 'mobile', tenantId: 't1', parentTeamId: null, status: 'active', accessMode: 'open' },
  { id: 'other', tenantId: 't2', parentTeamId: null, status: 'active', accessMode: 'open' },
]

describe('planTeamHierarchyChange', () => {
  it('previews a detach or attach with affected descendants and resulting depth', () => {
    expect(
      planTeamHierarchyChange({ teams, teamId: 'mobile', parentTeamId: 'web', maxDepth: 3 })
    ).toEqual({
      ok: true,
      change: {
        teamId: 'mobile',
        fromParentTeamId: null,
        toParentTeamId: 'web',
        affectedTeamIds: ['mobile'],
        currentDepth: 1,
        resultingDepth: 3,
      },
    })
    expect(
      planTeamHierarchyChange({ teams, teamId: 'web', parentTeamId: 'mobile', maxDepth: 3 })
    ).toMatchObject({
      ok: true,
      change: {
        affectedTeamIds: ['web', 'web-ui'],
        currentDepth: 3,
        resultingDepth: 3,
      },
    })
  })

  it('rejects cycles and depth that exceeds the entitlement', () => {
    expect(
      planTeamHierarchyChange({ teams, teamId: 'eng', parentTeamId: 'web-ui', maxDepth: null })
    ).toEqual({ ok: false, reason: 'cycle' })
    expect(
      planTeamHierarchyChange({ teams, teamId: 'mobile', parentTeamId: 'web', maxDepth: 2 })
    ).toEqual({ ok: false, reason: 'depth-exceeded' })
  })

  it('rejects missing and cross-tenant parents and missing entitlements', () => {
    expect(
      planTeamHierarchyChange({ teams, teamId: 'mobile', parentTeamId: 'unknown', maxDepth: null })
    ).toEqual({ ok: false, reason: 'parent-not-found' })
    expect(
      planTeamHierarchyChange({ teams, teamId: 'mobile', parentTeamId: 'other', maxDepth: null })
    ).toEqual({ ok: false, reason: 'cross-tenant' })
    expect(
      planTeamHierarchyChange({ teams, teamId: 'mobile', parentTeamId: null, maxDepth: undefined })
    ).toEqual({ ok: false, reason: 'missing-depth-entitlement' })
  })
})
