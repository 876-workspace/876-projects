import { describe, expect, it } from 'vitest'
import { contractEntityKey, docsUnitKey } from './docs-templates.js'
import {
  CONTRACT_ENTITY_KINDS,
  SOFTWARE_ENTITY_KINDS,
  SOFTWARE_RELATION_TYPES,
  isContractEntityKind,
  relationKindsAllowed,
} from './types/software.js'

describe('contract entity kinds', () => {
  it('are software entity kinds', () => {
    for (const kind of CONTRACT_ENTITY_KINDS)
      expect(SOFTWARE_ENTITY_KINDS).toContain(kind)
    expect(isContractEntityKind('sdk-method')).toBe(true)
    expect(isContractEntityKind('api-resource')).toBe(false)
    expect(SOFTWARE_RELATION_TYPES).toEqual(
      expect.arrayContaining(['implements', 'raises', 'uses-type'])
    )
  })

  it('share their key with the page of the matching unit kind', () => {
    expect(contractEntityKey('api-endpoint', 'apps/api/', 'GET /v1/x')).toBe(
      docsUnitKey('endpoint', 'apps/api', 'GET /v1/x')
    )
    expect(contractEntityKey('sdk-method', 'sdk', 'issues.list')).toBe(
      docsUnitKey('sdk-method', 'sdk', 'issues.list')
    )
    expect(contractEntityKey('error', '.', 'not-found')).toBe(
      'error:./not-found'
    )
    expect(contractEntityKey('type', 'sdk', '/Issue')).toBe('type:sdk/Issue')
  })
})

describe('relationKindsAllowed', () => {
  it.each([
    ['implements', 'sdk-method', 'api-endpoint', true],
    ['implements', 'sdk-method', 'error', false],
    ['implements', 'module', 'feature', true],
    ['raises', 'api-endpoint', 'error', true],
    ['raises', 'sdk-method', 'error', true],
    ['raises', 'type', 'error', false],
    ['raises', 'service', 'error', false],
    ['uses-type', 'sdk-method', 'type', true],
    ['uses-type', 'api-endpoint', 'type', true],
    ['uses-type', 'sdk-method', 'data-model', false],
    ['contains', 'sdk', 'sdk-resource', true],
  ] as const)('%s from %s to %s is %s', (type, from, to, allowed) => {
    expect(relationKindsAllowed(type, from, to)).toBe(allowed)
  })
})
