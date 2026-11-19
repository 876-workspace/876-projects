import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  CANONICAL_CHARTER_RELATIVE_PATH,
  checkCharterBlock,
  extractCharterBlock,
} from './charter-block.js'

const tempDirs: string[] = []

function makeTempDir(prefix = 'eight76-charter-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

const CANONICAL_SAMPLE = [
  '<!-- BEGIN:876-ecosystem (synced from 876-projects; edit there, then run eight76 guidance sync) -->',
  '',
  '## 876 ecosystem rules',
  '',
  'Presence first.',
  '',
  '<!-- END:876-ecosystem -->',
].join('\n')

describe('charter block extraction and comparison', () => {
  it('extracts the exact block including markers and normalizes CRLF', () => {
    const markdown = `# Repo\r\n\r\n${CANONICAL_SAMPLE.replace(/\n/g, '\r\n')}\r\n\r\n## Local\r\n`
    expect(extractCharterBlock(markdown)).toBe(CANONICAL_SAMPLE)
    expect(extractCharterBlock('# Repo\nNo markers here.\n')).toBeNull()
    expect(
      extractCharterBlock('<!-- BEGIN:876-ecosystem -->\nunclosed\n')
    ).toBeNull()
  })

  it('reports matches, differs, missing-block, missing-file, and present-unverified', () => {
    const canonicalDir = makeTempDir()
    const canonicalPath = path.join(canonicalDir, 'charter-block.md')
    fs.writeFileSync(canonicalPath, CANONICAL_SAMPLE + '\n', 'utf8')

    const repo = makeTempDir()
    expect(checkCharterBlock(repo, canonicalPath)).toEqual({
      status: 'missing-file',
      agentsPath: path.join(repo, 'AGENTS.md'),
    })

    fs.writeFileSync(
      path.join(repo, 'AGENTS.md'),
      '# Repo\nNo charter block yet.\n',
      'utf8'
    )
    expect(checkCharterBlock(repo, canonicalPath)).toEqual({
      status: 'missing-block',
      agentsPath: path.join(repo, 'AGENTS.md'),
    })

    fs.writeFileSync(
      path.join(repo, 'AGENTS.md'),
      `# Repo\n\n${CANONICAL_SAMPLE}\n\n## Local\n`,
      'utf8'
    )
    expect(checkCharterBlock(repo, canonicalPath)).toEqual({
      status: 'matches',
      agentsPath: path.join(repo, 'AGENTS.md'),
      canonicalPath,
    })

    expect(checkCharterBlock(repo, null)).toEqual({
      status: 'present-unverified',
      agentsPath: path.join(repo, 'AGENTS.md'),
    })

    fs.writeFileSync(
      path.join(repo, 'AGENTS.md'),
      `# Repo\n\n${CANONICAL_SAMPLE.replace('Presence first.', 'Presence optional.')}\n`,
      'utf8'
    )
    expect(checkCharterBlock(repo, canonicalPath)).toEqual({
      status: 'differs',
      agentsPath: path.join(repo, 'AGENTS.md'),
      canonicalPath,
    })
  })

  it('matches the canonical charter block in this repository', () => {
    const repoRoot = path.resolve(import.meta.dirname, '..', '..')
    const canonicalPath = path.join(repoRoot, CANONICAL_CHARTER_RELATIVE_PATH)
    if (!fs.existsSync(canonicalPath)) return
    expect(checkCharterBlock(repoRoot, canonicalPath)).toEqual({
      status: 'matches',
      agentsPath: path.join(repoRoot, 'AGENTS.md'),
      canonicalPath,
    })
  })
})
