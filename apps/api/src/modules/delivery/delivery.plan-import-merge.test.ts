import { describe, expect, it } from 'vitest'
import { resolveImportContent } from './delivery.plan-import-merge.js'

const base = { title: 'Plan', body: 'one\ntwo\nthree\nfour\nfive\n' }

describe('resolveImportContent', () => {
  it('treats a newer 876 timestamp with unchanged content as no edit', () => {
    const result = resolveImportContent(
      'plan.md',
      base,
      { ...base },
      base,
      undefined,
      true
    )
    expect(result).toEqual({
      action: 'unchanged',
      content: base,
      sync: { base },
    })
  })

  it('sends a repo edit when 876 content still matches the last import', () => {
    const repo = { ...base, body: 'one\nTWO\nthree\nfour\nfive\n' }
    const result = resolveImportContent(
      'plan.md',
      repo,
      { ...base },
      base,
      undefined,
      true
    )
    expect(result).toMatchObject({ action: 'updated', content: repo })
    expect(result.sync.repo).toBeUndefined()
  })

  it('takes an 876 edit into the repo when the repo file is unchanged', () => {
    const remote = { ...base, title: 'Renamed in 876' }
    const result = resolveImportContent(
      'plan.md',
      { ...base },
      remote,
      base,
      undefined,
      true
    )
    expect(result).toMatchObject({ action: 'unchanged', content: remote })
    expect(result.sync).toEqual({ base: remote, repo: remote })
  })

  it('merges edits to different lines from both sides', () => {
    const repo = { ...base, body: 'one\nTWO\nthree\nfour\nfive\n' }
    const remote = { ...base, body: 'one\ntwo\nthree\nfour\nFIVE\n' }
    const result = resolveImportContent(
      'plan.md',
      repo,
      remote,
      base,
      undefined,
      true
    )
    const merged = { ...base, body: 'one\nTWO\nthree\nfour\nFIVE\n' }
    expect(result).toEqual({
      action: 'updated',
      content: merged,
      sync: { base: merged, repo: merged },
    })
  })

  it('merges list fields changed on one side only', () => {
    const brief = { title: 'A', scopePaths: ['a'], size: null as string | null }
    const result = resolveImportContent(
      'briefs/01-a.md',
      { ...brief, title: 'B' },
      { ...brief, scopePaths: ['a', 'b'] },
      brief,
      undefined,
      true
    )
    expect(result).toMatchObject({
      action: 'updated',
      content: { title: 'B', scopePaths: ['a', 'b'], size: null },
    })
  })

  it('reports a diff for the same line edited on both sides, and --prefer resolves it', () => {
    const repo = { ...base, body: 'one\nrepo\nthree\nfour\nfive\n' }
    const remote = { ...base, body: 'one\nremote\nthree\nfour\nfive\n' }
    const conflict = resolveImportContent(
      'plan.md',
      repo,
      remote,
      base,
      undefined,
      true
    )
    expect(conflict.action).toBe('conflict')
    expect(conflict.sync.diff).toContain('--- repo/plan.md')
    expect(conflict.sync.diff).toContain('+++ 876/plan.md')
    expect(conflict.sync.diff).toContain('-repo')
    expect(conflict.sync.diff).toContain('+remote')

    expect(
      resolveImportContent('plan.md', repo, remote, base, 'repo', true)
    ).toMatchObject({ action: 'updated', content: repo })
    expect(
      resolveImportContent('plan.md', repo, remote, base, '876', true)
    ).toMatchObject({ action: 'unchanged', content: remote })
  })

  it('keeps the repo version without a base when 876 has not changed since the last import', () => {
    const repo = { ...base, body: 'new\n' }
    const remote = { ...base, body: 'old\n' }
    expect(
      resolveImportContent('plan.md', repo, remote, undefined, undefined, false)
    ).toMatchObject({ action: 'updated', content: repo })
  })

  it('is a conflict without a base when 876 changed and the content differs', () => {
    const repo = { ...base, body: 'new\n' }
    const remote = { ...base, body: 'old\n' }
    expect(
      resolveImportContent('plan.md', repo, remote, undefined, undefined, true)
        .action
    ).toBe('conflict')
  })
})


it('does not flag a remote edit caused only by Markdown line endings or its final newline', () => {
  const repo = { title: 'Plan', body: '## Scope\r\nBody  \r\n' }
  const remote = { title: 'Plan', body: '## Scope\nBody  ' }
  const result = resolveImportContent('plan.md', repo, remote, undefined, undefined, true)
  expect(result.action).toBe('unchanged')
  expect(result.sync.repo).toBeUndefined()
})
