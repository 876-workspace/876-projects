import { describe, expect, it } from 'vitest'

import {
  attributeSessions,
  checkoutKey,
  collectCheckoutReports,
  parseStatusZ,
  reportSignature,
  type GitRunner,
} from './uncommitted.js'

describe('parseStatusZ', () => {
  it('lists modified, added and untracked paths, and both sides of a rename', () => {
    const out = [
      ' M apps/api/a.ts',
      '?? new dir/b.ts',
      'A  c.ts',
      'R  new.ts',
      'old.ts',
      '',
    ].join('\0')
    expect(parseStatusZ(out)).toEqual([
      'apps/api/a.ts',
      'c.ts',
      'new dir/b.ts',
      'new.ts',
      'old.ts',
    ])
  })
})

describe('attributeSessions', () => {
  it('attributes a checkout to the session whose cwd is inside it, preferring the deepest checkout', () => {
    const owners = attributeSessions(
      ['/repo', '/repo/.worktrees/x'],
      [
        { cwd: '/repo/apps/api', executionId: 'ex_a' },
        { cwd: '/repo/.worktrees/x/sdk', executionId: 'ex_w' },
        { cwd: '/elsewhere', executionId: 'ex_z' },
        { cwd: '/repo', executionId: null },
      ]
    )
    expect(owners.get('/repo')).toBe('ex_a')
    expect(owners.get('/repo/.worktrees/x')).toBe('ex_w')
    expect(owners.size).toBe(2)
  })
  it('does not match a sibling directory sharing a name prefix', () => {
    expect(
      attributeSessions(
        ['/repo'],
        [{ cwd: '/repo-two/x', executionId: 'ex_a' }]
      ).size
    ).toBe(0)
  })
})

function fakeGit(
  trees: Record<string, { status: string; remote?: string; branch?: string }>
): GitRunner {
  return async (cwd, args) => {
    if (args[0] === 'worktree')
      return Object.keys(trees)
        .map((path) => `worktree ${path}\nHEAD abc\n`)
        .join('\n')
    const tree = trees[cwd]
    if (!tree) return undefined
    if (args[0] === 'status') return tree.status
    if (args[0] === 'remote') return tree.remote
    if (args[0] === 'rev-parse') return tree.branch
    return undefined
  }
}

describe('collectCheckoutReports', () => {
  it('reports dirty checkouts with branch, paths and attribution, paths only', async () => {
    const reports = await collectCheckoutReports({
      roots: ['/repo'],
      processes: [{ cwd: '/repo/apps', executionId: 'ex_a' }],
      git: fakeGit({
        '/repo': {
          status: ' M a.ts\0?? b.ts\0',
          remote: 'git@github.com:Acme/Repo.git\n',
          branch: 'main\n',
        },
        '/wt/clean': {
          status: '',
          remote: 'git@github.com:Acme/Repo.git',
          branch: 'x',
        },
        '/wt/noremote': { status: ' M z.ts\0', branch: 'x' },
      }),
    })
    expect(reports).toEqual([
      {
        checkout: checkoutKey('/repo'),
        repository: 'github.com/acme/repo',
        branch: 'main',
        executionId: 'ex_a',
        paths: ['a.ts', 'b.ts'],
      },
    ])
  })
  it('leaves a detached HEAD without a branch and an unwatched checkout unattributed', async () => {
    const [report] = await collectCheckoutReports({
      roots: ['/repo'],
      processes: [],
      git: fakeGit({
        '/repo': {
          status: ' M a.ts\0',
          remote: 'https://github.com/acme/repo',
          branch: 'HEAD\n',
        },
      }),
    })
    expect(report).toMatchObject({ branch: null, executionId: null })
  })
  it('never puts the checkout path in the report', async () => {
    const reports = await collectCheckoutReports({
      roots: ['/home/secret/repo'],
      processes: [],
      git: fakeGit({
        '/home/secret/repo': {
          status: ' M a.ts\0',
          remote: 'https://github.com/acme/repo',
          branch: 'main',
        },
      }),
    })
    expect(JSON.stringify(reports)).not.toContain('secret')
  })
})

describe('reportSignature', () => {
  it('is stable for the same set in any order and changes with the paths', () => {
    const a = { checkout: 'a', repository: 'r', branch: 'main', paths: ['x'] }
    const b = { checkout: 'b', repository: 'r', branch: 'main', paths: ['y'] }
    expect(reportSignature([a, b])).toBe(reportSignature([b, a]))
    expect(reportSignature([a])).not.toBe(
      reportSignature([{ ...a, paths: ['x', 'z'] }])
    )
  })
})
