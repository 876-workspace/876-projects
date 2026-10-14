import { describe, expect, it } from 'vitest'

import { ConfigError, DEFAULT_PROJECTS_API_URL, validateConfig } from './config'

describe('config', () => {
  it('starts a delegated worker with only its scoped token and no platform secret', () => {
    const config = validateConfig({
      PROJECTS_ORGANIZATION_ID: 'org_test',
      PROJECTS_DELEGATION_TOKEN: 'pjdt_test-token',
    })
    expect(config.secretKey).toBe('')
    expect(config.delegationToken).toBe('pjdt_test-token')
  })
  it('defaults PROJECTS_API_URL to the production 876 Projects API', () => {
    const config = validateConfig({
      API_876_SECRET_KEY: '876_sk_test_secret',
      PROJECTS_ORGANIZATION_ID: 'org_test',
    })

    expect(config.apiUrl).toBe(DEFAULT_PROJECTS_API_URL)
    expect(config.apiUrl).toBe('https://876-projects-api.vercel.app')
  })

  it('accepts the legacy Projects internal key as the service key alias', () => {
    const config = validateConfig({
      PROJECTS_INTERNAL_KEY: '876_sk_legacy_internal',
      PROJECTS_ORGANIZATION_ID: 'org_test',
    })

    expect(config.secretKey).toBe('876_sk_legacy_internal')
  })

  it('defaults PROJECTS_API_URL when the variable is present but blank', () => {
    const config = validateConfig({
      PROJECTS_API_URL: '   ',
      API_876_SECRET_KEY: '876_sk_test_secret',
      PROJECTS_ORGANIZATION_ID: 'org_test',
    })

    expect(config.apiUrl).toBe(DEFAULT_PROJECTS_API_URL)
  })

  it('an explicit PROJECTS_API_URL overrides the production default', () => {
    const config = validateConfig({
      PROJECTS_API_URL: 'http://localhost:4030',
      API_876_SECRET_KEY: '876_sk_test_secret',
      PROJECTS_ORGANIZATION_ID: 'org_test',
    })

    expect(config.apiUrl).toBe('http://localhost:4030')
  })

  it('a missing API_876_SECRET_KEY fails validation', () => {
    expect(() =>
      validateConfig({
        PROJECTS_API_URL: 'http://localhost:4030',
        PROJECTS_ORGANIZATION_ID: 'org_test',
      })
    ).toThrow(ConfigError)

    try {
      validateConfig({
        PROJECTS_API_URL: 'http://localhost:4030',
        PROJECTS_ORGANIZATION_ID: 'org_test',
      })
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError)
      if (error instanceof ConfigError) {
        expect(error.variable).toBe('API_876_SECRET_KEY')
        expect(error.message).toContain('API_876_SECRET_KEY')
      }
    }
  })

  it('a missing PROJECTS_ORGANIZATION_ID fails validation', () => {
    expect(() =>
      validateConfig({
        PROJECTS_API_URL: 'http://localhost:4030',
        API_876_SECRET_KEY: '876_sk_test_secret',
      })
    ).toThrow(ConfigError)

    try {
      validateConfig({
        PROJECTS_API_URL: 'http://localhost:4030',
        API_876_SECRET_KEY: '876_sk_test_secret',
      })
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError)
      if (error instanceof ConfigError) {
        expect(error.variable).toBe('PROJECTS_ORGANIZATION_ID')
        expect(error.message).toContain('PROJECTS_ORGANIZATION_ID')
      }
    }
  })

  it('a secret without the 876_sk_ platform-key shape fails validation', () => {
    expect(() =>
      validateConfig({
        API_876_SECRET_KEY: '876_projects_internal_not_a_service_key',
        PROJECTS_ORGANIZATION_ID: 'org_test',
      })
    ).toThrow(ConfigError)

    try {
      validateConfig({
        PROJECTS_INTERNAL_KEY: '876_projects_internal_not_a_service_key',
        PROJECTS_ORGANIZATION_ID: 'org_test',
      })
      expect.unreachable('legacy alias with a non-service-key value must fail')
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError)
      if (error instanceof ConfigError) {
        expect(error.variable).toBe('API_876_SECRET_KEY')
        expect(error.message).toContain('876_sk_')
      }
    }
  })

  it('an absent PROJECTS_DEFAULT_USER_ID is accepted', () => {
    const config = validateConfig({
      PROJECTS_API_URL: 'http://localhost:4030',
      API_876_SECRET_KEY: '876_sk_test_secret',
      PROJECTS_ORGANIZATION_ID: 'org_test',
    })
    expect(config.apiUrl).toBe('http://localhost:4030')
    expect(config.secretKey).toBe('876_sk_test_secret')
    expect(config.organizationId).toBe('org_test')
    expect(config.defaultUserId).toBeUndefined()
  })

  it('a present PROJECTS_DEFAULT_USER_ID is trimmed and returned', () => {
    const config = validateConfig({
      PROJECTS_API_URL: 'http://localhost:4030',
      API_876_SECRET_KEY: '876_sk_test_secret',
      PROJECTS_ORGANIZATION_ID: 'org_test',
      PROJECTS_DEFAULT_USER_ID: '  usr_123  ',
    })
    expect(config.defaultUserId).toBe('usr_123')
  })
})
