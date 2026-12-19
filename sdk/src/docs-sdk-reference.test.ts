import { describe, expect, it } from 'vitest'

import {
  DOCS_TEMPLATES,
  sdkQualifiedName,
  sdkResultDelivery,
  sdkSetup,
  type SdkSetupEvidence,
} from './docs-templates'

describe('sdkResultDelivery', () => {
  it.each([
    ['Promise<Issue>', 'object'],
    [
      'Promise<{ data: Issue; error: null } | { data: null; error: ApiError }>',
      'envelope',
    ],
    [
      'Promise<{ ok: true; issue: Issue } | { ok: false; reason: string }>',
      'discriminated-result',
    ],
    ['Promise<void>', null],
    [null, null],
  ])('reads %s as %s', (returns, delivery) =>
    expect(sdkResultDelivery(returns)).toBe(delivery)
  )
})

describe('SDK templates (D05)', () => {
  it('has a type template with properties, members and a discriminator', () => {
    const names = DOCS_TEMPLATES.type.fields.map((field) => field.name)
    expect(names).toEqual(
      expect.arrayContaining([
        'typeKind',
        'properties',
        'members',
        'discriminator',
      ])
    )
  })

  it('names the call from the client', () => {
    expect(sdkQualifiedName('projects', 'issues.list')).toBe(
      'projects.issues.list'
    )
    expect(sdkQualifiedName(null, 'issues.list')).toBe('client.issues.list')
  })
})

describe('sdkSetup', () => {
  const evidence: SdkSetupEvidence = {
    packageName: '@876/projects',
    packageVersion: '2.1.0',
    client: 'projects',
    entries: ['.'],
    methodCount: 12,
    resourceNames: ['issues', 'goals'],
    typeCount: 30,
    deliveries: { envelope: 12 },
    pagingMethods: [],
    errorCount: 5,
  }

  it('lists the eight set-up sections and never infers client options', () => {
    const sections = sdkSetup(evidence)
    expect(sections.map((section) => section.key)).toEqual([
      'introduction',
      'installation',
      'client-setup',
      'configuration',
      'error-handling',
      'typescript',
      'pagination',
      'compatibility',
    ])
    const byKey = Object.fromEntries(sections.map((s) => [s.key, s]))
    expect(byKey.installation?.facts).toEqual([
      'Install @876/projects (version 2.1.0) with your package manager.',
    ])
    expect(byKey['error-handling']?.facts[0]).toBe(
      '12 methods return a data and error envelope.'
    )
    expect(byKey.configuration?.status).toBe('not-documented')
    expect(byKey.compatibility?.status).toBe('not-documented')
    expect(byKey.pagination?.status).toBe('not-supported')
  })
})
