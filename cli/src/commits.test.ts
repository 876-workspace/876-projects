import { describe, expect, it, vi } from 'vitest'

import { recordCommitCommand } from './commits.js'
import type { DelegationApi } from './daemon/delegations.js'

describe('recordCommitCommand', () => {
  const fakeShowOutput = [
    '8eb4b06920b3a4794e7a2acb5cc54d4f2f871482',
    'd24728d9d99caf6f0fbeb264e5f78c3f6c6000dc',
    '1794260739',
    '',
    'M\tapps/api/src/index.ts',
    'A\tsdk/src/new-file.ts',
    'D\tcli/src/deleted.ts',
  ].join('\n')

  it('parses fake git show output into the right body and prints exact success line', async () => {
    const recordCommitMock = vi.fn().mockResolvedValue({
      data: { id: 'repchg_1' },
      error: null,
    })
    const fakeApi = {
      organizationId: 'org_123',
      projects: {
        delivery: {
          attribution: {
            recordCommit: recordCommitMock,
          },
        },
      },
    } as unknown as DelegationApi

    const gitMock = vi.fn().mockImplementation(async (args: string[]) => {
      if (args[0] === 'show') {
        expect(args).toEqual([
          'show',
          '--name-status',
          '--format=%H%n%P%n%ct',
          '--no-renames',
          'HEAD',
        ])
        return fakeShowOutput
      }
      if (args[0] === 'remote' && args[1] === 'get-url') {
        return 'git@github.com:eight76/repo.git\n'
      }
      throw new Error(`Unexpected git args: ${args.join(' ')}`)
    })

    const printed: string[] = []
    const code = await recordCommitCommand(['--run', 'imprun_abc'], {
      cwd: '/test/cwd',
      api: fakeApi,
      print: (line) => printed.push(line),
      git: gitMock,
    })

    expect(code).toBe(0)
    expect(recordCommitMock).toHaveBeenCalledWith('org_123', 'imprun_abc', {
      sha: '8eb4b06920b3a4794e7a2acb5cc54d4f2f871482',
      parentSha: 'd24728d9d99caf6f0fbeb264e5f78c3f6c6000dc',
      committedAt: 1794260739,
      remoteUrl: 'git@github.com:eight76/repo.git',
      paths: [
        { path: 'apps/api/src/index.ts', status: 'modified' },
        { path: 'sdk/src/new-file.ts', status: 'added' },
        { path: 'cli/src/deleted.ts', status: 'deleted' },
      ],
    })
    expect(printed).toEqual([
      'Recorded commit 8eb4b06 (3 files) on Run imprun_abc.',
    ])
  })

  it('handles explicit sha argument', async () => {
    const recordCommitMock = vi.fn().mockResolvedValue({
      data: { id: 'repchg_1' },
      error: null,
    })
    const fakeApi = {
      organizationId: 'org_123',
      projects: {
        delivery: {
          attribution: {
            recordCommit: recordCommitMock,
          },
        },
      },
    } as unknown as DelegationApi

    const gitMock = vi.fn().mockImplementation(async (args: string[]) => {
      if (args[0] === 'show') {
        expect(args[args.length - 1]).toBe('abcdef1234567890')
        return fakeShowOutput
      }
      if (args[0] === 'remote') {
        throw new Error('No remote')
      }
      throw new Error(`Unexpected git args: ${args.join(' ')}`)
    })

    const printed: string[] = []
    const code = await recordCommitCommand(
      ['abcdef1234567890', '--run', 'imprun_abc'],
      {
        cwd: '/test/cwd',
        api: fakeApi,
        print: (line) => printed.push(line),
        git: gitMock,
      }
    )

    expect(code).toBe(0)
    expect(printed).toEqual([
      'Recorded commit 8eb4b06 (3 files) on Run imprun_abc.',
    ])
  })

  it('handles missing --run and returns 2', async () => {
    const printed: string[] = []
    const code = await recordCommitCommand(['HEAD'], {
      cwd: '/test/cwd',
      api: null,
      print: (line) => printed.push(line),
    })

    expect(code).toBe(2)
    expect(printed).toEqual([
      'Usage: eight76 commits record [<sha>] --run <runId>',
    ])

    printed.length = 0
    const codeWithEmptyRun = await recordCommitCommand(['--run'], {
      cwd: '/test/cwd',
      api: null,
      print: (line) => printed.push(line),
    })
    expect(codeWithEmptyRun).toBe(2)
    expect(printed).toEqual([
      'Usage: eight76 commits record [<sha>] --run <runId>',
    ])
  })

  it('handles no credentials (api null) and returns 1', async () => {
    const gitMock = vi.fn().mockResolvedValue(fakeShowOutput)
    const printed: string[] = []
    const code = await recordCommitCommand(['--run', 'imprun_abc'], {
      cwd: '/test/cwd',
      api: null,
      print: (line) => printed.push(line),
      git: gitMock,
    })

    expect(code).toBe(1)
    expect(printed).toEqual([
      'Could not record commit 8eb4b06: not logged in to 876 Projects',
    ])
  })

  it('handles API error and returns 1', async () => {
    const recordCommitMock = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: 'projects/not-found',
        message: 'Run imprun_abc not found',
      },
    })
    const fakeApi = {
      organizationId: 'org_123',
      projects: {
        delivery: {
          attribution: {
            recordCommit: recordCommitMock,
          },
        },
      },
    } as unknown as DelegationApi

    const gitMock = vi.fn().mockImplementation(async (args: string[]) => {
      if (args[0] === 'show') return fakeShowOutput
      return ''
    })

    const printed: string[] = []
    const code = await recordCommitCommand(['--run', 'imprun_abc'], {
      cwd: '/test/cwd',
      api: fakeApi,
      print: (line) => printed.push(line),
      git: gitMock,
    })

    expect(code).toBe(1)
    expect(printed).toEqual([
      'Could not record commit 8eb4b06: Run imprun_abc not found',
    ])
  })

  it('handles git failure and returns 1', async () => {
    const gitMock = vi
      .fn()
      .mockRejectedValue(new Error('fatal: not a git repository'))
    const printed: string[] = []
    const code = await recordCommitCommand(['--run', 'imprun_abc'], {
      cwd: '/test/cwd',
      api: null,
      print: (line) => printed.push(line),
      git: gitMock,
    })

    expect(code).toBe(1)
    expect(printed).toEqual([
      'Could not record commit HEAD: fatal: not a git repository',
    ])
  })
})
