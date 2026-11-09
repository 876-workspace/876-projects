import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  ConfigError,
  DEFAULT_PROJECTS_API_URL,
  validateConfig,
  withCredentialsFile,
} from './config.js'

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

  it('defaults PROJECTS_MCP_PROFILE to agent', () => {
    const config = validateConfig({
      API_876_SECRET_KEY: '876_sk_test_secret',
      PROJECTS_ORGANIZATION_ID: 'org_test',
    })
    expect(config.profile).toBe('agent')
  })
})

describe('credentials file', () => {
  const write = (home: string, body: unknown) => {
    mkdirSync(join(home, '.config', '876'), { recursive: true })
    writeFileSync(
      join(home, '.config', '876', 'credentials.json'),
      JSON.stringify(body)
    )
  }
  it('fills absent env vars from ~/.config/876/credentials.json', () => {
    const home = mkdtempSync(join(tmpdir(), 'cred-'))
    write(home, {
      apiKey: '876_sk_file',
      apiUrl: 'https://api.example',
      projectsApiUrl: 'https://projects.example',
      organizationId: 'org_file',
      userId: 'usr_file',
    })
    const config = validateConfig(withCredentialsFile({}, home))
    expect(config.secretKey).toBe('876_sk_file')
    expect(config.organizationId).toBe('org_file')
    expect(config.apiUrl).toBe('https://projects.example')
    expect(config.defaultUserId).toBe('usr_file')
    expect(withCredentialsFile({}, home).API_URL).toBe('https://api.example')
  })
  it('lets env vars win over the file', () => {
    const home = mkdtempSync(join(tmpdir(), 'cred-'))
    write(home, { apiKey: '876_sk_file', organizationId: 'org_file' })
    const config = validateConfig(
      withCredentialsFile(
        {
          API_876_SECRET_KEY: '876_sk_env',
          PROJECTS_ORGANIZATION_ID: 'org_env',
        },
        home
      )
    )
    expect(config.secretKey).toBe('876_sk_env')
    expect(config.organizationId).toBe('org_env')
  })
  it('does not inject the file key next to a delegation token', () => {
    const home = mkdtempSync(join(tmpdir(), 'cred-'))
    write(home, { apiKey: '876_sk_file', organizationId: 'org_file' })
    const config = validateConfig(
      withCredentialsFile({ PROJECTS_DELEGATION_TOKEN: 'pjdt_x' }, home)
    )
    expect(config.secretKey).toBe('')
  })
  it('is a no-op when the file is missing or malformed', () => {
    const home = mkdtempSync(join(tmpdir(), 'cred-'))
    expect(withCredentialsFile({ A: 'b' }, home)).toEqual({ A: 'b' })
    mkdirSync(join(home, '.config', '876'), { recursive: true })
    writeFileSync(join(home, '.config', '876', 'credentials.json'), '{nope')
    expect(withCredentialsFile({ A: 'b' }, home)).toEqual({ A: 'b' })
  })
})
