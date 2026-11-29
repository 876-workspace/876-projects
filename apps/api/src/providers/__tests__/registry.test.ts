import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  initializeProviders,
  providers,
  setProvidersForTest,
} from '../index.js'
import { HOSTED_PROVIDER_PACKAGE } from '../hosted-package.js'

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

  const hostedEnv = {
    PROJECTS_PROVIDERS: '876',
    API_URL: 'https://core.example',
    API_876_SECRET_KEY: 'key',
    OAUTH_ISSUER: 'https://core.example',
    OAUTH_AUDIENCE: 'projects',
    BILLING_API_URL: 'https://billing.example',
    STORAGE_API_URL: 'https://storage.example',
    WORK_API_URL: 'https://work.example',
  }
  const capabilityKeys = [
    'identity',
    'entitlements',
    'flags',
    'storage',
    'billing',
    'work',
    'time',
    'runtimeFeatures',
    'preferencePolicy',
  ] as const
  const fakePackage = (marker = '876') => ({
    hostedProvidersInstalled: true,
    createHostedProviders: vi.fn((selected: readonly string[]) =>
      Object.fromEntries(selected.map((key) => [key, { marker, key }]))
    ),
  })

  it('fails startup when the selected 876 package is not installed', async () => {
    const missing = Object.assign(
      new Error(
        `Cannot find package '${HOSTED_PROVIDER_PACKAGE}' imported from /srv/app`
      ),
      { code: 'ERR_MODULE_NOT_FOUND' }
    )
    await expect(
      initializeProviders(hostedEnv, async () => {
        throw missing
      })
    ).rejects.toThrow(`${HOSTED_PROVIDER_PACKAGE} is not installed`)
  })

  it('surfaces a broken install instead of calling it missing', async () => {
    const broken = Object.assign(
      new Error(
        `Cannot find package 'jose' imported from /srv/node_modules/${HOSTED_PROVIDER_PACKAGE}/dist/index.js`
      ),
      { code: 'ERR_MODULE_NOT_FOUND' }
    )
    await expect(
      initializeProviders(hostedEnv, async () => {
        throw broken
      })
    ).rejects.toBe(broken)
  })

  it('fails startup for an incompatible package', async () => {
    await expect(
      initializeProviders(hostedEnv, async () => ({
        createHostedProviders() {},
      }))
    ).rejects.toThrow('is incompatible with this release')
    await expect(
      initializeProviders(hostedEnv, async () => ({
        hostedProvidersInstalled: true,
        createHostedProviders: () => ({ identity: {} }),
      }))
    ).rejects.toThrow('does not provide the entitlements capability')
  })

  it('fails startup when the package rejects its configuration', async () => {
    await expect(
      initializeProviders(hostedEnv, async () => ({
        hostedProvidersInstalled: true,
        createHostedProviders() {
          throw new Error('API_876_SECRET_KEY is required.')
        },
      }))
    ).rejects.toThrow(
      'rejected its configuration: API_876_SECRET_KEY is required.'
    )
  })

  it('fails startup for missing required configuration before loading the package', async () => {
    const load = vi.fn()
    await expect(
      initializeProviders({ PROJECTS_PROVIDERS: '876' }, load)
    ).rejects.toThrow('API_URL is required for the selected provider.')
    expect(load).not.toHaveBeenCalled()
  })

  it('uses 876 defaults for the profile and keeps explicit overrides', async () => {
    const entry = fakePackage()
    await initializeProviders(
      {
        ...hostedEnv,
        STORAGE_PROVIDER: 's3',
        S3_BUCKET: 'projects',
        S3_REGION: 'auto',
        S3_ACCESS_KEY_ID: 'id',
        S3_SECRET_ACCESS_KEY: 'secret',
        FLAGS_PROVIDER: 'local',
        LOCAL_AUTH_SECRET: 'x'.repeat(32),
      },
      async (specifier) => {
        expect(specifier).toBe(HOSTED_PROVIDER_PACKAGE)
        return entry
      }
    )
    expect(entry.createHostedProviders).toHaveBeenCalledWith(
      capabilityKeys.filter((key) => key !== 'storage' && key !== 'flags')
    )
    expect(providers.identity).toEqual({ marker: '876', key: 'identity' })
    expect(providers.storage.createClient().uploads.create).toBeTypeOf(
      'function'
    )
    expect(providers.flags).not.toHaveProperty('marker')
  })

  it('keeps the IDENTITY_PROVIDER alias for entitlements', async () => {
    const entry = fakePackage()
    await initializeProviders(
      {
        ...hostedEnv,
        PROJECTS_PROVIDERS: 'local',
        IDENTITY_PROVIDER: '876',
        LOCAL_STORAGE_DIR: '/var/projects',
        LOCAL_STORAGE_URL: 'https://files.example',
        LOCAL_AUTH_SECRET: 'x'.repeat(32),
      },
      async () => entry
    )
    expect(entry.createHostedProviders).toHaveBeenCalledWith([
      'identity',
      'entitlements',
    ])
    expect(providers.entitlements).toEqual({
      marker: '876',
      key: 'entitlements',
    })
  })

  it('does not load the package for the standalone default', async () => {
    const load = vi.fn()
    await initializeProviders(
      {
        LOCAL_STORAGE_DIR: '/var/projects',
        LOCAL_STORAGE_URL: 'https://files.example',
        LOCAL_AUTH_SECRET: 'x'.repeat(32),
      },
      load
    )
    expect(load).not.toHaveBeenCalled()
    expect(providers.identity.verifySessionToken).toBeTypeOf('function')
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
