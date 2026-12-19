import { describe, expect, it } from 'vitest'

import {
  apiIntroduction,
  apiOperationOf,
  apiOperationRank,
  type ApiIntroductionEvidence,
} from './docs-templates'

describe('apiOperationOf', () => {
  it.each([
    ['Create a customer', 'create'],
    ['Retrieve a customer', 'retrieve'],
    ['customers.list', 'list'],
    ['Search customers', 'search'],
    ['Delete a customer', 'delete'],
    ['Merge two customers', null],
    ['The Customer object', null],
  ])('reads %s as %s', (label, operation) =>
    expect(apiOperationOf(label)).toBe(operation)
  )

  it('ranks the object first and unknown operations last', () => {
    expect(apiOperationRank('The Customer object', true)).toBe(0)
    expect(apiOperationRank('Create a customer')).toBe(1)
    expect(apiOperationRank('Delete a customer')).toBeLessThan(
      apiOperationRank('List all customers')
    )
    expect(apiOperationRank('Merge two customers')).toBe(7)
  })
})

const EMPTY: ApiIntroductionEvidence = {
  projectName: 'CRM',
  endpointCount: 0,
  resourceNames: [],
  versionPrefixes: [],
  baseUrls: [],
  authSchemes: [],
  organizationScoped: false,
  paginationParameters: [],
  idempotencyHeaders: [],
  rateLimitCodes: [],
  requestIdHeaders: [],
  errorCount: 0,
  eventCount: 0,
  sdkNames: [],
}

describe('apiIntroduction', () => {
  it('lists the thirteen sections in order and invents nothing without evidence', () => {
    const sections = apiIntroduction(EMPTY)
    expect(sections.map((section) => section.key)).toEqual([
      'introduction',
      'base-url',
      'authentication',
      'authorization',
      'requests-and-responses',
      'errors',
      'pagination',
      'idempotency',
      'rate-limits',
      'request-ids',
      'versioning',
      'webhooks',
      'sdks',
    ])
    for (const section of sections) expect(section.facts).toEqual([])
    expect(sections.find((section) => section.key === 'webhooks')?.status).toBe(
      'not-supported'
    )
    expect(
      sections.find((section) => section.key === 'authentication')?.status
    ).toBe('not-documented')
  })

  it('fills sections from the evidence it has', () => {
    const sections = apiIntroduction({
      ...EMPTY,
      endpointCount: 3,
      resourceNames: ['customers'],
      versionPrefixes: ['v1'],
      idempotencyHeaders: [],
      errorCount: 2,
      sdkNames: ['@876/crm'],
    })
    const byKey = Object.fromEntries(sections.map((s) => [s.key, s]))
    expect(byKey.introduction?.facts[0]).toBe(
      'The CRM API has 3 endpoints across 1 resource.'
    )
    expect(byKey.versioning?.facts).toEqual([
      'The version is part of the path: /v1.',
    ])
    expect(byKey.idempotency?.status).toBe('not-supported')
    expect(byKey.sdks?.status).toBe('documented')
  })
})
