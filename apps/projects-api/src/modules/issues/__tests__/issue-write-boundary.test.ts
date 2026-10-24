import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory())
      return entry.name === 'generated' ||
        entry.name === '__tests__' ||
        entry.name === 'test'
        ? []
        : files(path)
    return entry.name.endsWith('.ts') && !entry.name.includes('.test.')
      ? [path]
      : []
  })
}
describe('Issue mutation ownership', () => {
  it('keeps Issue and IssueEvent persistence writes inside the Issue repository', () => {
    const root = join(import.meta.dirname, '../../..')
    const drift = files(root)
      .filter((file) => !file.endsWith('/issues/issues.repository.ts'))
      .filter((file) =>
        /\.issue(?:Event)?\.(?:create|createMany|update|updateMany|delete|deleteMany)\s*\(/.test(
          readFileSync(file, 'utf8')
        )
      )
    expect(drift.map((file) => file.replace(root, ''))).toEqual([])
  })
})
