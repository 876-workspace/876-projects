import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

type ManifestEntry = { app: string; scopes: string[] }

function readManifest(): ManifestEntry[] {
  return JSON.parse(
    readFileSync(
      new URL('../../scripts/credential-manifest.json', import.meta.url),
      'utf8'
    )
  ) as ManifestEntry[]
}

function scopesFor(app: string): string[] {
  return readManifest().find((entry) => entry.app === app)?.scopes ?? []
}

describe('Console credential module access', () => {
  it('grants read and write access to the application modules surface', () => {
    expect(scopesFor('console')).toEqual(
      expect.arrayContaining(['core.modules.read', 'core.modules.write'])
    )
  })
})

describe('Projects access-path credential grants', () => {
  it('grants the projects app its self-access scopes', () => {
    // resolvePlatformAppId reads the org subscription and
    // resolveEnabledFeatures evaluates flags; without these grants the app
    // key is denied and access reads as an outage.
    expect(scopesFor('876-projects')).toEqual(
      expect.arrayContaining(['core.organizations.read', 'core.features.read'])
    )
  })

  it('grants the projects api its session-access scopes', () => {
    // resolveSessionAccess resolves the app id by slug before reading the
    // caller membership; without this grant every service request 503s.
    expect(scopesFor('876-projects-api')).toEqual(
      expect.arrayContaining(['core.organizations.read', 'core.modules.read'])
    )
  })
})
