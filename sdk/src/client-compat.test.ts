import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import {
  CLIENT_NAME_HEADER,
  CLIENT_REVISION_HEADER,
  CLIENT_VERSION_HEADER,
  MIN_CLIENT_VERSION,
  clientIdentityHeaders,
  clientOutdatedMessage,
  compareVersions,
  evaluateClientCompatibility,
  parseClientHeader,
  parseClientVersion,
} from './client-compat.js'
import { SDK_VERSION } from './sdk-version.js'

const sdkPackageVersion = (
  JSON.parse(
    readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'),
      'utf8'
    )
  ) as { version: string }
).version

describe('client compatibility', () => {
  it('matches SDK_VERSION to package.json version', () => {
    expect(SDK_VERSION).toBe(sdkPackageVersion)
    expect(parseClientVersion(SDK_VERSION)).toBe(SDK_VERSION)
    expect(compareVersions(SDK_VERSION, MIN_CLIENT_VERSION)).toBeGreaterThanOrEqual(
      0
    )
  })

  it('treats a missing version as unidentified, not unsupported', () => {
    expect(evaluateClientCompatibility({ version: null })).toEqual({
      status: 'unidentified',
    })
  })

  it('compares SemVer release and prerelease versions strictly', () => {
    expect(compareVersions('0.1.0-alpha.1', '0.1.0')).toBe(-1)
    expect(compareVersions('0.1.0', '0.1.1')).toBe(-1)
    expect(compareVersions('0.1.1', '0.2.0')).toBe(-1)
    expect(compareVersions('0.1.0-alpha', '0.1.0-alpha.1')).toBe(-1)
    expect(compareVersions('0.1.0-2', '0.1.0-10')).toBe(-1)
    expect(compareVersions('0.1.0-1', '0.1.0-alpha')).toBe(-1)
    expect(compareVersions('1.2.3+build.42', '1.2.3')).toBe(0)
    expect(compareVersions('0.2.0', '0.1.0')).toBe(1)
    expect(() => compareVersions('not-a-version', '0.1.0')).toThrow(RangeError)
  })

  it('flags clients older than the minimum version with an actionable message', () => {
    const result = evaluateClientCompatibility(
      { version: '0.1.0', name: 'projects-mcp', revision: 'abc1234' },
      '0.2.0'
    )

    expect(result.status).toBe('unsupported')
    if (result.status !== 'unsupported') return
    expect(result.message).toBe(
      clientOutdatedMessage({
        name: 'projects-mcp',
        revision: 'abc1234',
        version: '0.1.0',
        minVersion: '0.2.0',
      })
    )
    expect(result.message).toContain(
      'This MCP build is older than the Projects API; rebuild or update.'
    )
    expect(result.message).toContain(
      'This projects-mcp revision abc1234 (version 0.1.0) is older than this Projects API supports (minimum 0.2.0).'
    )
    expect(result.message).toContain('pnpm --dir <repo> agent-tools:build')
  })

  it('flags clients whose revision does not match a configured minimum revision', () => {
    const result = evaluateClientCompatibility(
      { version: '0.1.0', name: 'mcp', revision: 'cec0cb44' },
      '0.1.0',
      '3e53bacf'
    )

    expect(result.status).toBe('unsupported')
    if (result.status !== 'unsupported') return
    expect(result.message).toContain('cec0cb44')
    expect(result.message).toContain('3e53bacf')
  })

  it('supports clients at or above the minimum version', () => {
    expect(
      evaluateClientCompatibility({ version: '0.1.0' }, '0.1.0')
    ).toEqual({ status: 'supported' })
    expect(
      evaluateClientCompatibility({ version: '0.2.0' }, '0.1.0')
    ).toEqual({ status: 'supported' })
    expect(() =>
      evaluateClientCompatibility({ version: '0.1.0' }, 'invalid')
    ).toThrow(RangeError)
  })

  it('parses SemVer strings and strips build metadata', () => {
    expect(parseClientVersion('0.1.0')).toBe('0.1.0')
    expect(parseClientVersion(' 0.1.0-alpha.1+build.5 ')).toBe('0.1.0-alpha.1')
    expect(parseClientVersion('v0.1.0')).toBeNull()
    expect(parseClientVersion('2')).toBeNull()
    expect(parseClientVersion('01.0.0')).toBeNull()
    expect(parseClientVersion('')).toBeNull()
    expect(parseClientVersion(undefined)).toBeNull()
  })

  it('parses combined x-projects-client headers', () => {
    expect(parseClientHeader('mcp/0.1.0+cec0cb44')).toEqual({
      name: 'mcp',
      version: '0.1.0',
      revision: 'cec0cb44',
    })
    expect(parseClientHeader('projects-mcp')).toEqual({
      name: 'projects-mcp',
    })
  })

  it('builds identity headers with optional revision', () => {
    const withoutRevision = clientIdentityHeaders({
      name: 'projects-sdk',
      version: SDK_VERSION,
    })
    expect(withoutRevision).toEqual({
      [CLIENT_NAME_HEADER]: `projects-sdk/${SDK_VERSION}`,
      [CLIENT_VERSION_HEADER]: SDK_VERSION,
    })
    expect(CLIENT_REVISION_HEADER in withoutRevision).toBe(false)

    const withRevision = clientIdentityHeaders({
      name: 'projects-mcp',
      version: '0.2.0',
      revision: 'abc1234',
    })
    expect(withRevision).toEqual({
      [CLIENT_NAME_HEADER]: 'projects-mcp/0.2.0+abc1234',
      [CLIENT_VERSION_HEADER]: '0.2.0',
      [CLIENT_REVISION_HEADER]: 'abc1234',
    })
  })
})
