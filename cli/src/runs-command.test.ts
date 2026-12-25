import { describe, expect, it, vi } from 'vitest'

import { commandRuns } from './runs-command.js'

const env = { homeDir: '/nowhere' } as never

const run = (runId: string, action: string, extra: object = {}) => ({
  runId,
  issueId: 'iss_1',
  issueKey: 'PROJ-1',
  action,
  ids: [],
  ...extra,
})

function setup() {
  const closeFinished = vi
    .fn()
    .mockResolvedValueOnce({
      data: {
        runs: [
          run('run_1', 'completed'),
          run('run_2', 'open', { reason: 'issue-open', ids: ['PROJ-2'] }),
        ],
        nextCursor: 'run_2',
      },
      error: null,
    })
    .mockResolvedValue({
      data: { runs: [run('run_3', 'canceled')], nextCursor: null },
      error: null,
    })
  const lines: string[] = []
  return {
    closeFinished,
    lines,
    invoke: (...args: string[]) =>
      commandRuns(
        env,
        { log: (line: string) => lines.push(line) } as never,
        args,
        async () =>
          ({
            organizationId: 'org_1',
            projects: { delivery: { runs: { closeFinished } } },
          }) as never
      ),
  }
}

describe('eight76 runs close-finished', () => {
  it('follows every page and says what happened to each Run', async () => {
    const { closeFinished, lines, invoke } = setup()

    expect(await invoke('close-finished', '--dry-run')).toBe(0)

    expect(closeFinished.mock.calls.map(([, input]) => input)).toEqual([
      { dryRun: true, limit: 25 },
      { dryRun: true, limit: 25, cursor: 'run_2' },
    ])
    expect(lines).toEqual([
      'PROJ-1 run_1 would be completed',
      'PROJ-1 run_2 open: issue-open (PROJ-2)',
      'PROJ-1 run_3 would be canceled',
      '3 open Run(s): 2 would close, 1 left open.',
    ])
  })

  it('stops at --limit Runs', async () => {
    const { closeFinished, invoke } = setup()

    await invoke('close-finished', '--limit', '2')

    expect(closeFinished).toHaveBeenCalledTimes(1)
    expect(closeFinished).toHaveBeenCalledWith('org_1', {
      dryRun: false,
      limit: 2,
    })
  })

  it('refuses a mistyped flag instead of closing for real', async () => {
    const { closeFinished, invoke } = setup()

    expect(await invoke('close-finished', '--dryrun')).toBe(2)
    expect(closeFinished).not.toHaveBeenCalled()
  })
})
