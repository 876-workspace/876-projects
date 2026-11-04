import { describe, expect, it } from 'vitest'
import {
  parseProviderSelections,
  validateProviderConfiguration,
  ProviderConfigurationError,
} from './providers.js'

const local = {
  IDENTITY_PROVIDER: 'local',
  FLAGS_PROVIDER: 'local',
  STORAGE_PROVIDER: 'disk',
  BILLING_PROVIDER: 'local',
  WORK_PROVIDER: 'local',
  TIME_PROVIDER: 'local',
  LOCAL_AUTH_SECRET: 'a'.repeat(32),
  LOCAL_STORAGE_DIR: '/srv/projects/files',
  LOCAL_STORAGE_URL: 'http://localhost:4030',
}

describe('provider startup configuration', () => {
  it('starts the local provider set without any 876 origin or secret', () => {
    expect(validateProviderConfiguration(local)).toEqual({
      identity: 'local',
      entitlements: 'local',
      flags: 'local',
      storage: 'local',
      billing: 'local',
      work: 'local',
      time: 'local',
    })
  })
  it('reports all invalid selectors without exposing their supplied values', () => {
    expect(() =>
      parseProviderSelections({
        ...local,
        STORAGE_PROVIDER: 'private-secret',
        FLAGS_PROVIDER: 'other-secret',
      })
    ).toThrow(/FLAGS_PROVIDER[\s\S]*STORAGE_PROVIDER/)
    expect(() =>
      parseProviderSelections({ ...local, IDENTITY_PROVIDER: 'secret-value' })
    ).toThrow('IDENTITY_PROVIDER must be 876 or local.')
  })
  it('collects selected-provider requirements into one actionable startup report', () => {
    expect(() =>
      validateProviderConfiguration({
        ...local,
        LOCAL_AUTH_SECRET: '',
        LOCAL_STORAGE_DIR: 'relative',
        LOCAL_STORAGE_URL: '',
      })
    ).toThrow(
      /LOCAL_AUTH_SECRET[\s\S]*LOCAL_STORAGE_DIR[\s\S]*LOCAL_STORAGE_URL/
    )
  })
  it('validates an explicitly selected hosted capability without silently using local', () => {
    expect(() =>
      validateProviderConfiguration({ ...local, ENTITLEMENTS_PROVIDER: '876' })
    ).toThrow(/API_URL[\s\S]*API_876_SECRET_KEY/)
  })
  it('rejects invalid or credential-bearing origins', () => {
    expect(() =>
      validateProviderConfiguration({
        ...local,
        LOCAL_STORAGE_URL: 'https://user:secret@example.test',
      })
    ).toThrow(ProviderConfigurationError)
    expect(() =>
      validateProviderConfiguration({
        ...local,
        LOCAL_STORAGE_URL: 'file:///tmp',
      })
    ).toThrow(ProviderConfigurationError)
  })
})
