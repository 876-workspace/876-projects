import { describe, expect, it } from 'vitest'
import { contractEntityKey, docsUnitKey } from './docs-templates.js'

describe('contract entity kinds', () => {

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
