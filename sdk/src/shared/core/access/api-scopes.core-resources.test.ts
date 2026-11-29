import { describe, expect, it } from 'vitest'

import {
  API_KEY_BOUNDARIES,
  apiScopeCatalog,
  getApiScope,
  grantedScopesForService,
  isApiScope,
  validateApiScopeGrant,
} from './api-scopes.js'

const PLATFORM_ONLY_RESOURCES = [
  'access-policies',
  'api-keys',
  'app-access',
  'apps',
  'auth',
  'auth-attempts',
  'devices',
  'onboarding',
  'provisioning',
  'security',
  'sessions',
  'users',
]

describe('core resource scopes', () => {
  it('exposes read and write scopes for every core resource', () => {
    for (const resource of [
      ...PLATFORM_ONLY_RESOURCES,
      'organizations',
      'memberships',
    ]) {
      expect(isApiScope(`core.${resource}.read`)).toBe(true)
      expect(isApiScope(`core.${resource}.write`)).toBe(true)
    }
  })

  it('keeps sensitive resources platform-only', () => {
    for (const resource of PLATFORM_ONLY_RESOURCES) {
      for (const action of ['read', 'write']) {
        expect(getApiScope(`core.${resource}.${action}`)?.boundaries).toEqual([
          'platform',
        ])
      }
    }
  })

  it('allows organizations and memberships on every boundary', () => {
    for (const resource of ['organizations', 'memberships']) {
      for (const action of ['read', 'write']) {
        expect(getApiScope(`core.${resource}.${action}`)?.boundaries).toEqual([
          ...API_KEY_BOUNDARIES,
        ])
      }
    }
  })

  it('rejects a platform-only scope on an organization grant', () => {
    expect(validateApiScopeGrant(['core.users.read'], 'organization')).toEqual([
      {
        code: 'boundary-not-allowed',
        scope: 'core.users.read',
        boundary: 'organization',
      },
    ])
  })

  it('accepts an organization grant of an all-boundary scope', () => {
    expect(
      validateApiScopeGrant(['core.organizations.read'], 'organization')
    ).toEqual([])
  })

  it('reports unknown scopes in a grant', () => {
    expect(validateApiScopeGrant(['core.nope.read'], 'platform')).toEqual([
      { code: 'unknown-scope', scope: 'core.nope.read' },
    ])
  })

  it('filters a mixed grant down to one service', () => {
    const scopes = [
      'core.users.read',
      'billing.invoices.read',
      'core.organizations.write',
    ]

    expect(grantedScopesForService(scopes, 'billing')).toEqual([
      'billing.invoices.read',
    ])
    expect(grantedScopesForService(scopes, 'core')).toEqual([
      'core.users.read',
      'core.organizations.write',
    ])
  })

  it('grants core.auth.session on the platform boundary only', () => {
    expect(getApiScope('core.auth.session')?.boundaries).toEqual(['platform'])
    expect(
      apiScopeCatalog.some(
        (definition) => definition.key === 'core.auth.session'
      )
    ).toBe(true)
  })

  it('limits transcript capture to a platform-bound capture capability', () => {
    expect(getApiScope('projects.capture.write')).toMatchObject({
      service: 'projects',
      resource: 'capture',
      action: 'write',
      boundaries: ['platform'],
    })
    expect(
      validateApiScopeGrant(['projects.capture.write'], 'organization')
    ).toEqual([
      {
        code: 'boundary-not-allowed',
        scope: 'projects.capture.write',
        boundary: 'organization',
      },
    ])
  })
})
