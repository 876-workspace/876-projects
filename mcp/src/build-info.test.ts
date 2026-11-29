import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import {
  CLIENT_NAME_HEADER,
  CLIENT_REVISION_HEADER,
  CLIENT_VERSION_HEADER,
  parseClientVersion,
} from '@876/projects/client-compat'

import {
  MCP_CLIENT_NAME,
  mcpClientIdentity,
  mcpClientVersion,
  mcpIdentityHeaders,
} from './build-info.js'

const mcpPackageVersion = (
  JSON.parse(
    readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'),
      'utf8'
    )
  ) as { version: string }
).version

describe('MCP build info and client identity', () => {
  it('reads MCP version from mcp/package.json when running from source', () => {
    const version = mcpClientVersion()

    expect(version).toBe(mcpPackageVersion)
    expect(parseClientVersion(version)).toBe(version)
  })

  it('builds client identity headers with SemVer version and no contract header', () => {
    const identity = mcpClientIdentity()
    const headers = mcpIdentityHeaders()

    expect(identity.name).toBe(MCP_CLIENT_NAME)
    expect(identity.version).toBe(mcpPackageVersion)
    expect(headers[CLIENT_VERSION_HEADER]).toBe(mcpPackageVersion)
    expect(headers[CLIENT_NAME_HEADER]).toContain(
      `${MCP_CLIENT_NAME}/${mcpPackageVersion}`
    )
    expect(Object.keys(headers).sort()).toEqual(
      [
        CLIENT_NAME_HEADER,
        CLIENT_REVISION_HEADER,
        CLIENT_VERSION_HEADER,
      ].sort()
    )
  })
})
