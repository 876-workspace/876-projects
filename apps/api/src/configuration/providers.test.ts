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
      runtimeFeatures: 'local',
      preferencePolicy: 'local',
    })
  })
  it('uses the hosted profile while honoring explicit capability overrides', () => {
    const selected = parseProviderSelections({
      PROJECTS_PROVIDERS: '876',
      IDENTITY_PROVIDER: 'local',
      STORAGE_PROVIDER: 's3',
    })
    expect(selected).toMatchObject({
      identity: 'local',
      entitlements: 'local',
      storage: 's3',
      billing: '876',
      runtimeFeatures: '876',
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
  it('turns hosted time on by the address of Work, and then needs Core', () => {
    const hostedTime = { ...local, TIME_PROVIDER: '876' }

    expect(() => validateProviderConfiguration(hostedTime)).not.toThrow()
    expect(() =>
      validateProviderConfiguration({
        ...hostedTime,
        WORK_API_URL: 'https://work.example',
      })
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

  describe('s3 storage', () => {
    const { LOCAL_STORAGE_DIR, LOCAL_STORAGE_URL, ...rest } = local
    void LOCAL_STORAGE_DIR
    void LOCAL_STORAGE_URL
    const s3 = {
      ...rest,
      STORAGE_PROVIDER: 's3',
      S3_BUCKET: 'projects-files',
      S3_REGION: 'auto',
      S3_ACCESS_KEY_ID: 'access',
      S3_SECRET_ACCESS_KEY: 'secret',
    }
    it('selects s3 without any local storage settings', () => {
      expect(validateProviderConfiguration(s3).storage).toBe('s3')
      expect(
        validateProviderConfiguration({
          ...s3,
          S3_ENDPOINT: 'http://127.0.0.1:9000',
          S3_PUBLIC_URL: 'https://files.example.org',
          S3_FORCE_PATH_STYLE: 'true',
        }).storage
      ).toBe('s3')
    })
    it('names every missing s3 variable in one report', () => {
      expect(() =>
        validateProviderConfiguration({
          ...s3,
          S3_BUCKET: '',
          S3_ACCESS_KEY_ID: undefined,
          S3_SECRET_ACCESS_KEY: ' ',
        })
      ).toThrow(/S3_BUCKET[\s\S]*S3_ACCESS_KEY_ID[\s\S]*S3_SECRET_ACCESS_KEY/)
    })
    it('rejects bad s3 endpoints and path-style flags without echoing values', () => {
      expect(() =>
        validateProviderConfiguration({ ...s3, S3_ENDPOINT: 'not a url' })
      ).toThrow('S3_ENDPOINT must be a valid HTTP(S) URL.')
      expect(() =>
        validateProviderConfiguration({
          ...s3,
          S3_PUBLIC_URL: 'https://user:hunter2@files.example.org',
        })
      ).toThrow(
        /S3_PUBLIC_URL must be an HTTP\(S\) URL without embedded credentials/
      )
      try {
        validateProviderConfiguration({ ...s3, S3_FORCE_PATH_STYLE: 'maybe' })
        expect.unreachable()
      } catch (error) {
        expect(String(error)).toContain(
          'S3_FORCE_PATH_STYLE must be true or false.'
        )
        expect(String(error)).not.toContain('maybe')
      }
    })
  })
})
