import { describe, expect, it } from 'vitest'

import {
  ConfigError,
  hasWriteScope,
  loadCaptureConfig,
  validateConfig,
} from './config.js'

describe('write scopes', () => {
  it('treats a missing PROJECTS_SCOPES as full operator access', () => {
    const config = validateConfig({
      API_876_SECRET_KEY: '876_sk_test_secret',
      PROJECTS_ORGANIZATION_ID: 'org_1',
    })
    expect(config.scopes).toBeUndefined()
    expect(hasWriteScope(config)).toBe(true)
  })

  it('parses comma-separated scopes and enforces projects:write', () => {
    const allowed = validateConfig({
      API_876_SECRET_KEY: '876_sk_test_secret',
      PROJECTS_ORGANIZATION_ID: 'org_1',
      PROJECTS_SCOPES: 'projects:read, projects:write',
    })
    expect(allowed.scopes).toEqual(['projects:read', 'projects:write'])
    expect(hasWriteScope(allowed)).toBe(true)

    const denied = validateConfig({
      API_876_SECRET_KEY: '876_sk_test_secret',
      PROJECTS_ORGANIZATION_ID: 'org_1',
      PROJECTS_SCOPES: 'projects:read',
    })
    expect(hasWriteScope(denied)).toBe(false)
  })

  it('deduplicates scopes and ignores blank entries', () => {
    const config = validateConfig({
      API_876_SECRET_KEY: '876_sk_test_secret',
      PROJECTS_ORGANIZATION_ID: 'org_1',
      PROJECTS_SCOPES: ' projects:read,, projects:read ',
    })
    expect(config.scopes).toEqual(['projects:read'])
    expect(hasWriteScope(config)).toBe(false)
  })
})

describe('capture credential configuration', () => {
  it('requires the dedicated capture key instead of falling back to the MCP key', () => {
    expect(() =>
      loadCaptureConfig({
        API_876_SECRET_KEY: '876_sk_operator',
        PROJECTS_ORGANIZATION_ID: 'org_1',
      })
    ).toThrow(ConfigError)
  })

  it('requires a Project so the runtime can apply the correct capture policy', () => {
    expect(() =>
      loadCaptureConfig({
        PROJECTS_CAPTURE_TOKEN: '876_sk_capture',
        PROJECTS_ORGANIZATION_ID: 'org_1',
      })
    ).toThrow(ConfigError)
  })

  it('uses the capture key for the capture runtime client', () => {
    const config = loadCaptureConfig({
      API_876_SECRET_KEY: '876_sk_operator',
      PROJECTS_CAPTURE_TOKEN: '876_sk_capture',
      PROJECTS_ORGANIZATION_ID: 'org_1',
      PROJECTS_PROJECT_ID: 'prj_1',
    })

    expect(config.secretKey).toBe('876_sk_capture')
  })
})
