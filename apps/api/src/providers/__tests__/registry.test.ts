import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  initializeProviders,
  providers,
  setProvidersForTest,
} from '../index.js'
import { createHostedProviders } from '../hosted-compose.js'

const originalIdentityProvider = process.env.IDENTITY_PROVIDER

afterEach(() => {
  if (originalIdentityProvider === undefined)
    delete process.env.IDENTITY_PROVIDER
  else process.env.IDENTITY_PROVIDER = originalIdentityProvider
  setProvidersForTest()
  vi.unstubAllEnvs()
})

describe('provider registry', () => {
  it('defaults to the local implementation', () => {
    delete process.env.IDENTITY_PROVIDER
    expect(providers.identity).toBeDefined()
    expect(providers.identity.verifySessionToken).toBeTypeOf('function')
  })

  it('rejects selecting 876 when no hosted providers are installed', () => {
    expect(() =>
      initializeProviders({
        IDENTITY_PROVIDER: '876',
        API_URL: 'https://core.example',
        API_876_SECRET_KEY: 'key',
        OAUTH_ISSUER: 'https://core.example',
        OAUTH_AUDIENCE: 'projects',
        LOCAL_STORAGE_DIR: '/var/projects',
        LOCAL_STORAGE_URL: 'https://files.example',
      })
    ).toThrow('876 providers are not installed in this build.')
    expect(() => createHostedProviders()).toThrow(
      '876 providers are not installed in this build.'
    )
  })

  it('rejects unknown provider values on first use', () => {
    process.env.IDENTITY_PROVIDER = 'missing'
    expect(() => providers.identity).toThrow(
      'IDENTITY_PROVIDER must be 876 or local.'
    )
  })

  it('allows a test override', () => {
    const replacement = { ...providers.identity }
    setProvidersForTest({ identity: replacement })
    expect(providers.identity).toBe(replacement)
  })

  it('selects every local provider and the disk alias without contacting services', () => {
    for (const key of [
      'IDENTITY',
      'FLAGS',
      'STORAGE',
      'BILLING',
      'WORK',
      'TIME',
      'RUNTIME_FEATURES',
      'PREFERENCE_POLICY',
    ])
      vi.stubEnv(`${key}_PROVIDER`, 'local')
    expect(providers.identity.verifySessionToken).toBeTypeOf('function')
    expect(providers.flags.evaluateTeamFlags).toBeTypeOf('function')
    expect(providers.storage.createClient().uploads.create).toBeTypeOf(
      'function'
    )
    expect(providers.billing.createClient().invoices.create).toBeTypeOf(
      'function'
    )
    expect(providers.work.workClient().events.create).toBeTypeOf('function')
    expect(providers.time.kind).toBe('local')
    expect(providers.runtimeFeatures.getCapabilities).toBeTypeOf('function')
    expect(providers.preferencePolicy.profileFor).toBeTypeOf('function')
    setProvidersForTest()
    vi.stubEnv('STORAGE_PROVIDER', 'disk')
    expect(providers.storage.createClient().files.retrieve).toBeTypeOf(
      'function'
    )
  })

  it('defaults runtimeFeatures to all off and allows test override', async () => {
    const caps = await providers.runtimeFeatures.getCapabilities('org_1')
    expect(caps).toEqual({
      transcriptUpload: false,
      remoteContinue: false,
      cloudRunners: false,
      modelGuidance: false,
      traceRetentionDays: null,
    })
    setProvidersForTest({
      runtimeFeatures: {
        async getCapabilities() {
          return {
            transcriptUpload: true,
            remoteContinue: true,
            cloudRunners: true,
            modelGuidance: false,
            traceRetentionDays: 90,
          }
        },
      },
    })
    const overridden = await providers.runtimeFeatures.getCapabilities('org_1')
    expect(overridden.transcriptUpload).toBe(true)
    expect(overridden.traceRetentionDays).toBe(90)
  })
})
