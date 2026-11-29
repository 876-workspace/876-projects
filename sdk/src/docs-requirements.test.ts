import { describe, expect, it } from 'vitest'
import { DOCS_MESSAGES, DOCS_RULES, DOCS_STATE_RULES } from './docs-rules.js'
import {
  resolveDocsRequirements,
  validateNoImpact,
} from './docs-requirements.js'

const profile = {
  containers: [
    {
      path: 'apps/billing-api',
      name: 'billing-api',
      type: 'service-api',
      prototype: false,
      signals: [],
    },
    {
      path: 'apps/api',
      name: 'api',
      type: 'service-api',
      prototype: false,
      signals: [],
    },
    {
      path: 'sdk',
      name: 'sdk',
      type: 'library-sdk',
      prototype: false,
      signals: [],
    },
  ],
} as const

const one = (path: string, extra = {}) =>
  resolveDocsRequirements({
    paths: [path],
    profile: profile as never,
    ...extra,
  })

describe('resolveDocsRequirements', () => {
  it.each([
    'src/metrics/sales.ts',
    'src/reports/sales.tsx',
    'src/statistics/catalog.mjs',
    'src/statistics.cts',
  ])('requires the statistics generator for %s', (path) => {
    expect(one(path)).toEqual([
      expect.objectContaining({
        rule: 'statistics',
        kind: 'metric',
        tier: 'behaviour',
      }),
    ])
  })
  it('keeps route and event contracts ahead of the statistics rule', () => {
    expect(one('src/metrics/events/sales.ts')[0]!.rule).toBe('event')
    expect(one('src/reports/sales.routes.ts')[0]!.rule).toBe('http-route')
    expect(one('src/metrics/sales.test.ts')).toEqual([])
  })
  it.each([
    [
      'apps/billing-api/src/services/late-fees.ts',
      'business-rule',
      'behaviour',
      'business-rule:apps/billing-api/late-fees',
    ],
    ['sdk/src/index.ts', 'sdk-surface', 'contract', 'sdk-method:sdk/index'],
    [
      'apps/api/src/modules/invoices/invoices.routes.ts',
      'http-route',
      'contract',
      'endpoint:apps/api/invoices',
    ],
    [
      'apps/billing-api/prisma/schema/invoice.prisma',
      'data-model',
      'contract',
      'data-model:apps/billing-api/invoice',
    ],
    [
      'apps/billing-api/src/lib/helpers.ts',
      'module',
      'informational',
      'module:apps/billing-api/src/lib',
    ],
  ])('%s -> %s', (path, rule, tier, unit) => {
    const [req] = one(path)
    expect(req).toMatchObject({
      rule,
      tier,
      suggestedUnitKey: unit,
      id: `${rule}:${unit}`,
    })
    expect(req.requires).toBe(DOCS_RULES.find((r) => r.id === rule)!.requires)
  })

  it('exempts tests', () => {
    expect(one('apps/api/src/a.test.ts')).toEqual([])
  })

  it('groups files under the module rule by directory', () => {
    const reqs = resolveDocsRequirements({
      paths: ['apps/api/src/lib/a.ts', 'apps/api/src/lib/b.ts'],
      profile: profile as never,
    })
    expect(reqs).toHaveLength(1)
    expect(reqs[0].paths).toHaveLength(2)
  })

  it('uses the owner entity key as the name', () => {
    const [req] = one('apps/api/src/modules/invoices/invoices.routes.ts', {
      owners: {
        'apps/api/src/modules/invoices/invoices.routes.ts': 'invoicing',
      },
    })
    expect(req.suggestedUnitKey).toBe('endpoint:apps/api/invoicing')
    expect(req.entityKey).toBe('invoicing')
  })

  it('raises container overview only when documentedContainers is given', () => {
    const p = 'apps/billing-api/src/lib/helpers.ts'
    expect(one(p).some((r) => r.rule === 'container-overview')).toBe(false)
    const reqs = one(p, { documentedContainers: [] })
    expect(reqs.find((r) => r.rule === 'container-overview')).toMatchObject({
      tier: 'contract',
      container: 'apps/billing-api',
    })
    expect(
      one(p, { documentedContainers: ['apps/billing-api'] }).some(
        (r) => r.rule === 'container-overview'
      )
    ).toBe(false)
  })

  it('raises a feature requirement per owner', () => {
    const reqs = resolveDocsRequirements({
      paths: ['apps/api/src/x/a.ts', 'apps/api/src/y/b.ts'],
      profile: profile as never,
      owners: { 'apps/api/src/x/a.ts': 'x', 'apps/api/src/y/b.ts': 'y' },
      featureIssue: true,
    })
    expect(
      reqs
        .filter((r) => r.rule === 'feature-issue')
        .map((r) => r.entityKey)
        .sort()
    ).toEqual(['x', 'y'])
  })

  it('filters path rules by depth in a web-app container', () => {
    const webProfile = {
      containers: [
        {
          path: '.',
          name: 'web',
          type: 'web-app',
          prototype: false,
          signals: [],
        },
      ],
    } as const
    const paths = [
      'src/app/invoices/page.tsx',
      'src/server/routes/invoices.ts',
      'src/lib/late-fees.ts',
    ]

    // D11: invoices are money, a risk area, so their rule page is owed at
    // every depth; the two invoice files owe one page.
    const money = [
      'business-rule',
      ['src/app/invoices/page.tsx', 'src/server/routes/invoices.ts'],
    ]
    expect(
      resolveDocsRequirements({
        paths,
        profile: webProfile as never,
        depth: 'basic',
      }).map((r) => [r.kind, r.paths])
    ).toEqual([money])

    const standardReqs = resolveDocsRequirements({
      paths,
      profile: webProfile as never,
      depth: 'standard',
    })
    expect(standardReqs.map((r) => [r.kind, r.paths])).toEqual([
      money,
      ['endpoint', ['src/server/routes/invoices.ts']],
      ['business-rule', ['src/lib/late-fees.ts']],
    ])
    expect(standardReqs.some((r) => r.kind === 'ui-surface')).toBe(false)

    const extensiveReqs = resolveDocsRequirements({
      paths,
      profile: webProfile as never,
      depth: 'extensive',
    })
    expect(extensiveReqs.map((r) => [r.kind, r.paths])).toEqual([
      money,
      ['ui-surface', ['src/app/invoices/page.tsx']],
      ['endpoint', ['src/server/routes/invoices.ts']],
      ['business-rule', ['src/lib/late-fees.ts']],
    ])
  })

  it.each(['basic', 'standard', 'extensive'] as const)(
    'owes a permissions page for a changed permissions.ts at %s depth (D11)',
    (depth) => {
      expect(one('apps/api/src/permissions.ts', { depth })).toEqual([
        expect.objectContaining({
          rule: 'permissions',
          kind: 'permissions',
          tier: 'behaviour',
          suggestedUnitKey: 'permissions:apps/api/permissions',
        }),
      ])
    }
  )

  it('owes both the endpoint and the sign-in page for a route that handles sign-in', () => {
    const reqs = one('apps/api/src/modules/host-services/auth.routes.ts', {
      depth: 'basic',
    })
    expect(reqs.map((r) => [r.rule, r.kind])).toEqual([
      ['authentication', 'workflow'],
    ])
    const standard = one('apps/api/src/modules/host-services/auth.routes.ts')
    expect(standard.map((r) => [r.rule, r.kind, r.suggestedUnitKey])).toEqual([
      ['http-route', 'endpoint', 'endpoint:apps/api/auth'],
      ['authentication', 'workflow', 'workflow:apps/api/auth'],
    ])
  })

  it('owes both the endpoint and the permissions page for a route that checks permissions', () => {
    expect(
      one('apps/api/src/modules/teams/permissions.routes.ts').map((r) => r.kind)
    ).toEqual(['endpoint', 'permissions'])
  })

  it('owes one page when two files are bound to one entity', () => {
    const reqs = resolveDocsRequirements({
      paths: [
        'apps/api/src/modules/billing/invoice.service.ts',
        'apps/api/src/modules/billing/invoice.repository.ts',
      ],
      profile: profile as never,
      owners: {
        'apps/api/src/modules/billing/invoice.service.ts': 'invoicing',
        'apps/api/src/modules/billing/invoice.repository.ts': 'invoicing',
      },
    })
    expect(reqs).toHaveLength(1)
    expect(reqs[0]).toMatchObject({
      kind: 'business-rule',
      entityKey: 'invoicing',
      suggestedUnitKey: 'business-rule:apps/api/invoicing',
      paths: [
        'apps/api/src/modules/billing/invoice.service.ts',
        'apps/api/src/modules/billing/invoice.repository.ts',
      ],
    })
  })

  it("points at the owning entity's existing page instead of a new one", () => {
    const [req] = resolveDocsRequirements({
      paths: ['apps/api/src/modules/billing/refunds.ts'],
      profile: profile as never,
      owners: { 'apps/api/src/modules/billing/refunds.ts': 'refunds' },
      pages: [
        {
          unitKey: 'business-rule:apps/api/how-refunds-work',
          unitKind: 'business-rule',
          unitStatus: 'verified',
          entityKey: 'refunds',
        },
      ],
    })
    expect(req?.suggestedUnitKey).toBe(
      'business-rule:apps/api/how-refunds-work'
    )
  })

  it('owes a message page for an email template', () => {
    expect(
      one('apps/api/src/modules/invoices/email-templates/reminder.tsx', {
        depth: 'basic',
      }).map((r) => [r.kind, r.suggestedUnitKey])
    ).toEqual([
      ['business-rule', 'business-rule:apps/api/invoices'],
      ['message', 'message:apps/api/email-templates'],
    ])
  })

  it.each([
    ['apps/api/src/providers/identity/oidc.ts', 'authentication'],
    ['apps/console/src/vault/secrets.ts', 'secrets'],
    ['apps/billing-api/src/tax-rates/rates.ts', 'money'],
    [
      'apps/api/src/modules/webhooks/webhooks.service.ts',
      'external-integration',
    ],
    ['packages/notifications/src/send.ts', 'messages'],
  ])('applies the risk rule for %s at basic depth', (path, rule) => {
    expect(one(path, { depth: 'basic' }).map((r) => r.rule)).toContain(rule)
  })

  it.each([
    'apps/invoice/src/app/layout.tsx',
    'apps/api/src/modules/delivery/agent-sessions.ts',
    'src/features/templates/template-list.tsx',
    'apps/api/src/modules/docs/authoring.ts',
  ])('does not treat %s as a risk area', (path) => {
    expect(one(path, { depth: 'basic' })).toEqual([])
  })

  it('falls through to the next matching path rule when a higher-depth rule is skipped', () => {
    expect(
      one('apps/api/src/deploy/config.ts', { depth: 'extensive' })[0]?.kind
    ).toBe('runbook')
    expect(
      one('apps/api/src/deploy/config.ts', { depth: 'standard' })[0]?.kind
    ).toBe('config')
  })

  it('raises packageQuickstart at extensive for a library-sdk container with sdk-resource and no quickstart', () => {
    const pagesWithResource = [
      {
        unitKey: 'sdk-resource:sdk/issues',
        unitKind: 'sdk-resource',
        unitStatus: 'verified',
      },
    ]
    const extensiveReqs = resolveDocsRequirements({
      paths: ['sdk/src/index.ts'],
      profile: profile as never,
      depth: 'extensive',
      pages: pagesWithResource,
    })
    expect(
      extensiveReqs.find((r) => r.rule === 'package-quickstart')
    ).toMatchObject({
      rule: 'package-quickstart',
      kind: 'quickstart',
      tier: 'behaviour',
      container: 'sdk',
      suggestedUnitKey: 'quickstart:sdk/sdk',
      requires: DOCS_STATE_RULES.packageQuickstart.requires,
    })

    const standardReqs = resolveDocsRequirements({
      paths: ['sdk/src/index.ts'],
      profile: profile as never,
      depth: 'standard',
      pages: pagesWithResource,
    })
    expect(standardReqs.some((r) => r.rule === 'package-quickstart')).toBe(
      false
    )

    const withQuickstart = resolveDocsRequirements({
      paths: ['sdk/src/index.ts'],
      profile: profile as never,
      depth: 'extensive',
      pages: [
        ...pagesWithResource,
        {
          unitKey: 'quickstart:sdk/sdk',
          unitKind: 'quickstart',
          unitStatus: 'draft',
        },
      ],
    })
    expect(withQuickstart.some((r) => r.rule === 'package-quickstart')).toBe(
      false
    )
  })
})

describe('validateNoImpact', () => {
  it.each([
    [
      'contract',
      'A long and perfectly specific reason here',
      'noImpactRejectedContract',
    ],
    ['behaviour', 'refactor', 'noImpactRejectedReason'],
    ['behaviour', 'short', 'noImpactRejectedReason'],
    [
      'behaviour',
      'Renamed a private variable; the page describes only the public rule.',
      null,
    ],
  ] as const)('%s %s', (tier, reason, expected) => {
    expect(validateNoImpact(tier, reason)).toBe(expected)
    if (expected) expect(DOCS_MESSAGES[expected]).toBeTruthy()
  })
})
