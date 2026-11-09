import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { runLabel } from './run-label.js'

function findSourceFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.next') {
        files.push(...findSourceFiles(fullPath))
      }
    } else if (
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
      !entry.name.includes('.test.') &&
      !entry.name.includes('__tests__')
    ) {
      files.push(fullPath)
    }
  }
  return files
}

describe('runLabel', () => {
  it('formats titles without attempt for number 1', () => {
    expect(runLabel({ title: 'Build API', number: 1 })).toBe('Build API')
    expect(
      runLabel({
        issueIdentifier: 'PROJ-1',
        title: 'Build API',
        number: 1,
      })
    ).toBe('PROJ-1 · Build API')
  })

  it('renders titles with "attempt 2" for number 2', () => {
    expect(runLabel({ title: 'Build API', number: 2 })).toBe(
      'Build API · attempt 2'
    )
    expect(
      runLabel({
        issueIdentifier: 'PROJ-1',
        title: 'Build API',
        number: 2,
      })
    ).toBe('PROJ-1 · Build API · attempt 2')
  })

  it('falls back to "Run <number>" when title is missing', () => {
    expect(runLabel({ number: 1 })).toBe('Run 1')
    expect(runLabel({ number: 2 })).toBe('Run 2')
  })

  it('ensures no "Run #" text remains in non-test source', () => {
    const srcDir = path.resolve(__dirname, '../../../')
    const files = findSourceFiles(srcDir)
    const matches: string[] = []

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8')
      if (content.includes('Run #')) {
        matches.push(path.relative(srcDir, file))
      }
    }

    expect(matches).toEqual([])
  })
})
