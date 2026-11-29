import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { parseClientVersion } from '@876/projects/client-compat'

import { cliClientIdentity, cliClientVersion } from './version.js'

const cliPackageVersion = (
  JSON.parse(
    readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'),
      'utf8'
    )
  ) as { version: string }
).version

describe('CLI client version helpers', () => {
  it('reads cliClientVersion from cli/package.json when unbundled', () => {
    const version = cliClientVersion()

    expect(version).toBe(cliPackageVersion)
    expect(parseClientVersion(version)).toBe(version)
  })

  it('builds a projects-cli identity carrying cli/package.json version', () => {
    const identity = cliClientIdentity()

    expect(identity.name).toBe('projects-cli')
    expect(identity.version).toBe(cliPackageVersion)
  })
})
