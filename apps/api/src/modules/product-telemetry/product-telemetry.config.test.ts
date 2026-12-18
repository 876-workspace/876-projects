import { describe, expect, it } from 'vitest'

import { resolveTelemetryConfig } from './product-telemetry.config.js'

const KEY = 'phc_test_key'

describe('resolveTelemetryConfig', () => {
  it('is off without any configuration', () => {
    expect(resolveTelemetryConfig({})).toEqual({
      enabled: false,
      edition: 'community',
      reason: 'community-not-opted-in',
    })
  })

  it('keeps Community Edition off with a key but no opt-in (D12)', () => {
    expect(
      resolveTelemetryConfig({ PROJECTS_POSTHOG_KEY: KEY })
    ).toMatchObject({ enabled: false, reason: 'community-not-opted-in' })
    expect(
      resolveTelemetryConfig({
        PROJECTS_PROVIDERS: 'local',
        PROJECTS_POSTHOG_KEY: KEY,
      })
    ).toMatchObject({ enabled: false, edition: 'community' })
  })

  it('keeps Community Edition off when opted in without a key', () => {
    expect(resolveTelemetryConfig({ PROJECTS_TELEMETRY: 'on' })).toMatchObject(
      { enabled: false, reason: 'no-key' }
    )
  })

  it('turns Community Edition on only with the opt-in and a key', () => {
    expect(
      resolveTelemetryConfig({
        PROJECTS_TELEMETRY: 'on',
        PROJECTS_POSTHOG_KEY: KEY,
      })
    ).toEqual({
      enabled: true,
      edition: 'community',
      apiKey: KEY,
      host: 'https://us.i.posthog.com',
      environment: 'development',
    })
  })

  it('keeps Projects Cloud off until a key is set', () => {
    expect(resolveTelemetryConfig({ PROJECTS_PROVIDERS: '876' })).toEqual({
      enabled: false,
      edition: 'cloud',
      reason: 'no-key',
    })
  })

  it('turns Projects Cloud on with a key', () => {
    expect(
      resolveTelemetryConfig({
        PROJECTS_PROVIDERS: '876',
        PROJECTS_POSTHOG_KEY: KEY,
        PROJECTS_POSTHOG_HOST: 'https://eu.i.posthog.com/',
        ENVIRONMENT: 'production',
      })
    ).toEqual({
      enabled: true,
      edition: 'cloud',
      apiKey: KEY,
      host: 'https://eu.i.posthog.com',
      environment: 'production',
    })
  })

  it('switches off everywhere with PROJECTS_TELEMETRY=off', () => {
    expect(
      resolveTelemetryConfig({
        PROJECTS_PROVIDERS: '876',
        PROJECTS_POSTHOG_KEY: KEY,
        PROJECTS_TELEMETRY: 'off',
      })
    ).toMatchObject({ enabled: false, reason: 'switched-off' })
  })

  it('refuses a non-HTTPS or credentialed host', () => {
    for (const host of [
      'http://posthog.internal',
      'https://user:pass@us.i.posthog.com',
      'not a url',
    ])
      expect(
        resolveTelemetryConfig({
          PROJECTS_PROVIDERS: '876',
          PROJECTS_POSTHOG_KEY: KEY,
          PROJECTS_POSTHOG_HOST: host,
        })
      ).toMatchObject({ enabled: false, reason: 'invalid-host' })
  })
})
