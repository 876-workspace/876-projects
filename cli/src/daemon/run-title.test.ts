import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  firstHeading,
  resolveRunTitle,
  titleFromPromptFile,
} from './run-title.js'

let dir: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'run-title-'))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('firstHeading', () => {
  it('takes the first level-one heading and skips fenced code', () => {
    expect(
      firstHeading(
        'intro\n```\n# not this\n```\n## sub\n# Real title ##\n# Next'
      )
    ).toBe('Real title')
    expect(firstHeading('no heading here\n## only level two')).toBeUndefined()
  })
})

describe('titleFromPromptFile', () => {
  it('reads the heading of a file the prompt names, relative or absolute', async () => {
    await mkdir(join(dir, 'plans'))
    await writeFile(
      join(dir, 'plans', 'brief.md'),
      '\n# Phase 6: Module pages\n\nBody'
    )
    expect(
      await titleFromPromptFile('Read plans/brief.md and do it.', dir)
    ).toBe('Phase 6: Module pages')
    expect(
      await titleFromPromptFile(`Read ${join(dir, 'plans', 'brief.md')}`, '/')
    ).toBe('Phase 6: Module pages')
  })

  it('ignores words that are not files and files without a heading', async () => {
    await writeFile(join(dir, 'plain.md'), 'no heading')
    expect(await titleFromPromptFile('Read plain.md now', dir)).toBeUndefined()
    expect(await titleFromPromptFile('fix the bug', dir)).toBeUndefined()
  })
})

describe('resolveRunTitle', () => {
  it('sends no title for a Brief: the Brief title wins server-side', async () => {
    expect(
      await resolveRunTitle({ brief: 'b1', title: 'x', prompt: '', cwd: dir })
    ).toBeUndefined()
  })

  it('prefers --title, then the file heading, and never the slug', async () => {
    await writeFile(join(dir, 'b.md'), '# From file')
    expect(
      await resolveRunTitle({ title: 'Given', prompt: 'Read b.md', cwd: dir })
    ).toBe('Given')
    expect(await resolveRunTitle({ prompt: 'Read b.md', cwd: dir })).toBe(
      'From file'
    )
    expect(await resolveRunTitle({ prompt: 'do it', cwd: dir })).toBeUndefined()
  })
})
