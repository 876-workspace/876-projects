import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { parseClientVersion } from '@876/projects/client-compat'

import { mcpClientVersion } from './build-info.js'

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
})
