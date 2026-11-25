import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const modules = path.resolve(import.meta.dirname, '../modules')

describe('record IDs in delivery and software repositories are time-ordered', () => {
  it.each([
    'delivery/delivery.historical-repository.ts',
    'delivery/delivery.machine-service.ts',
    'software/software.obligation-repository.ts',
  ])('%s builds no ID from a UUIDv4', (file) => {
    expect(readFileSync(path.join(modules, file), 'utf8')).not.toMatch(
      /\brandomUUID\s*\(/
    )
  })
})
