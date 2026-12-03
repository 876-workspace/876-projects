import { describe, expect, it } from 'vitest'

import { classifyExit, kernelOomKilled, type ExitFacts } from './classify.js'

const facts = (change: Partial<ExitFacts>): ExitFacts => ({
  exitCode: 0,
  signal: null,
  exitKnown: true,
  connected: true,
  managed: true,
  outputTail: '',
  reportResult: null,
  maxRuntimeMs: null,
  cause: 'exit',
  detail: null,
  ...change,
})

describe('classifyExit', () => {
  it('classifies a clean exit without a report as exited-without-report', () => {
    expect(classifyExit(facts({}))).toMatchObject({
      runtimeStatus: 'exited',
      endReason: 'exited-without-report',
      outcome: 'completed',
    })
  })

  it('treats an unobserved exit as a clean one', () => {
    expect(
      classifyExit(facts({ exitKnown: false, exitCode: null, managed: false }))
    ).toMatchObject({ endReason: 'exited-without-report' })
  })

  it('marks a managed worker whose exit nobody saw and that filed no report as lost', () => {
    expect(
      classifyExit(facts({ exitKnown: false, exitCode: null, connected: true }))
    ).toMatchObject({ runtimeStatus: 'lost', endReason: 'lost' })
  })

  it('keeps a worker lost-proof once it filed a report or did work', () => {
    expect(
      classifyExit(
        facts({ exitKnown: false, exitCode: null, reportResult: 'completed' })
      )
    ).toMatchObject({ runtimeStatus: 'exited' })
    expect(
      classifyExit(facts({ exitKnown: false, exitCode: null, worked: true }))
    ).toMatchObject({ runtimeStatus: 'exited' })
  })

  it('does not report a worker that edited files as a startup failure', () => {
    expect(
      classifyExit(facts({ connected: false, worked: false }))
    ).toMatchObject({ runtimeStatus: 'startup_failed' })
    expect(
      classifyExit(facts({ connected: false, worked: true }))
    ).toMatchObject({ runtimeStatus: 'exited' })
  })

  it('reuses the worker end classification for usage limits', () => {
    expect(
      classifyExit(
        facts({
          exitCode: 1,
          outputTail: '{"type":"error","message":"You hit your usage limit"}',
        })
      )
    ).toMatchObject({ endReason: 'usage-limit', outcome: 'failed' })
  })

  it('classifies a kill signal as a crash', () => {
    expect(
      classifyExit(facts({ exitCode: null, signal: 'SIGKILL' }))
    ).toMatchObject({ endReason: 'crashed', endDetail: 'Ended by SIGKILL.' })
  })

  it('reports max-runtime with the limit', () => {
    expect(
      classifyExit(
        facts({ cause: 'max-runtime', maxRuntimeMs: 500, signal: 'SIGTERM' })
      )
    ).toEqual({
      outcome: 'failed',
      runtimeStatus: 'exited',
      endReason: 'max-runtime',
      endDetail: 'killed by maxRuntimeMs after 500 ms',
      endClass: 'killed',
      quota: null,
    })
  })

  it('reports a cancel with its reason', () => {
    expect(
      classifyExit(facts({ cause: 'cancelled', detail: 'wrong Brief' }))
    ).toMatchObject({
      runtimeStatus: 'cancelled',
      endReason: 'canceled',
      endDetail: 'cancelled by orchestrator: wrong Brief',
    })
  })

  it('reports a process that vanished while the daemon was down as lost', () => {
    expect(
      classifyExit(
        facts({
          cause: 'lost',
          detail: 'process ended while the daemon was not running',
        })
      )
    ).toMatchObject({ runtimeStatus: 'lost', endReason: 'lost' })
  })

  it('lets a filed report decide the end of a process whose exit was not seen', () => {
    expect(
      classifyExit(
        facts({
          cause: 'lost',
          exitKnown: false,
          reportResult: 'completed',
          detail:
            'The worker PID disappeared before the daemon received an exit status.',
        })
      )
    ).toMatchObject({
      runtimeStatus: 'exited',
      endReason: 'completed',
      endClass: 'ok',
    })
  })

  it('fails a managed worker that exited 0 having done no work (PROJ-226)', () => {
    const noWork = facts({ connected: false, worked: true, noWork: true })
    expect(classifyExit(noWork)).toMatchObject({
      outcome: 'failed',
      runtimeStatus: 'exited',
      endReason: 'no-work',
      endClass: 'crash',
    })
    expect(
      classifyExit({
        ...noWork,
        outputTail: 'Available models:\n  gemini-4-hydrogen-xhigh\n',
      }).endDetail
    ).toContain('Last output: Available models: gemini-4-hydrogen-xhigh')
    expect(classifyExit({ ...noWork, managed: false }).endReason).not.toBe(
      'no-work'
    )
    expect(classifyExit({ ...noWork, exitCode: 2 }).endReason).toBe('crashed')
    expect(
      classifyExit({ ...noWork, reportResult: 'completed' }).endReason
    ).not.toBe('no-work')
    expect(
      classifyExit(facts({ connected: false, worked: true }))
    ).toMatchObject({
      outcome: 'completed',
      endReason: 'exited-without-report',
    })
  })

  it('marks a managed process that never connected as startup_failed', () => {
    expect(classifyExit(facts({ connected: false })).runtimeStatus).toBe(
      'startup_failed'
    )
    expect(
      classifyExit(facts({ connected: false, managed: false })).runtimeStatus
    ).toBe('exited')
  })

  it('classifies an unobserved managed worker that ran and exited cleanly as exited, reserving startup_failed for processes that never started or died during startup', () => {
    expect(
      classifyExit(
        facts({
          connected: false,
          managed: true,
          exitCode: 0,
          observerRefused: true,
        })
      ).runtimeStatus
    ).toBe('exited')

    expect(
      classifyExit(
        facts({
          connected: false,
          managed: true,
          exitCode: null,
          signal: null,
          exitKnown: true,
          observerRefused: true,
        })
      ).runtimeStatus
    ).toBe('startup_failed')

    expect(
      classifyExit(
        facts({
          connected: false,
          managed: true,
          exitCode: 1,
          exitKnown: true,
          observerRefused: true,
          diedDuringStartup: true,
        })
      ).runtimeStatus
    ).toBe('startup_failed')
  })

  describe('end classes', () => {
    it('ok: a clean exit', () => {
      expect(classifyExit(facts({ exitCode: 0 }))).toMatchObject({
        endClass: 'ok',
        quota: null,
      })
    })

    it('ok: a filed completed report wins over a teardown signal', () => {
      expect(
        classifyExit(
          facts({
            exitCode: null,
            signal: 'SIGTERM',
            reportResult: 'completed',
          })
        )
      ).toMatchObject({ endClass: 'ok', endReason: 'completed' })
    })

    it('error: a non-zero exit with no other evidence', () => {
      expect(
        classifyExit(facts({ exitCode: 2, outputTail: 'boom' }))
      ).toMatchObject({ endClass: 'crash', endReason: 'crashed' })
    })

    it('killed: the process died of a signal', () => {
      expect(
        classifyExit(facts({ exitCode: null, signal: 'SIGKILL' }))
      ).toMatchObject({ endClass: 'killed' })
      expect(
        classifyExit(facts({ cause: 'cancelled', detail: 'wrong Brief' }))
      ).toMatchObject({ endClass: 'killed' })
    })

    it('quota: limit text and reset time come from the log tail', () => {
      const now = 1_800_000_000
      expect(
        classifyExit(
          facts({
            exitCode: 1,
            now,
            outputTail:
              'working...\nClaude AI usage limit reached. Resets in 2h30m',
          })
        )
      ).toMatchObject({
        endClass: 'quota',
        endReason: 'usage-limit',
        quota: {
          limitText: 'Claude AI usage limit reached. Resets in 2h30m',
          resetAt: now + 9000,
        },
      })
    })

    it('quota: RESOURCE_EXHAUSTED counts, with no reset time when none is printed', () => {
      expect(
        classifyExit(
          facts({
            exitCode: 1,
            outputTail: 'Error: RESOURCE_EXHAUSTED: quota exceeded for model',
          })
        )
      ).toMatchObject({
        endClass: 'quota',
        quota: { resetAt: null },
      })
    })

    it('oom: a SIGKILL the kernel log attributes to the process', () => {
      expect(
        classifyExit(
          facts({ exitCode: null, signal: 'SIGKILL', oomKilled: true })
        )
      ).toMatchObject({
        endClass: 'oom',
        endReason: 'oom',
        outcome: 'failed',
      })
    })

    it('oom: a build killed inside the worker, then the worker ended by SIGTERM (PROJ-216)', () => {
      expect(
        classifyExit(
          facts({ exitCode: null, signal: 'SIGTERM', oomKilled: true })
        )
      ).toMatchObject({ endClass: 'oom', endReason: 'oom', outcome: 'failed' })
      expect(
        classifyExit(facts({ exitCode: 1, signal: null, oomKilled: true }))
          .endClass
      ).toBe('oom')
    })

    it('oom: needs a failed end; a clean or completed end and a plain SIGKILL are not oom', () => {
      expect(
        classifyExit(facts({ exitCode: 0, signal: null, oomKilled: true }))
          .endClass
      ).not.toBe('oom')
      expect(
        classifyExit(
          facts({
            exitCode: 1,
            signal: null,
            oomKilled: true,
            reportResult: 'completed',
          })
        ).endClass
      ).not.toBe('oom')
      expect(
        classifyExit(facts({ exitCode: null, signal: 'SIGKILL' })).endClass
      ).toBe('killed')
    })

    it('lost: the process is gone and no exit was seen', () => {
      expect(
        classifyExit(facts({ cause: 'lost', detail: 'machine restarted' }))
      ).toMatchObject({
        endClass: 'crash',
        runtimeStatus: 'lost',
        endDetail: 'machine restarted',
      })
    })
  })

  describe('kernelOomKilled', () => {
    const log = (text: string) => async () => text
    const only = (pid: number) => ({ pids: [pid], unit: null })
    it('matches the kernel kill lines for this pid only', async () => {
      const killed =
        'Out of memory: Killed process 4242 (claude) total-vm:1kB\n'
      expect(await kernelOomKilled(only(4242), 0, log(killed))).toBe(true)
      expect(await kernelOomKilled(only(424), 0, log(killed))).toBe(false)
      expect(
        await kernelOomKilled(
          only(7),
          0,
          log('oom-kill:constraint=CONSTRAINT_NONE,task=node,pid=7,uid=0')
        )
      ).toBe(true)
    })

    it('matches a descendant the worker started, such as its tsgo (PROJ-216)', async () => {
      const killed =
        'oom-kill:constraint=CONSTRAINT_NONE,nodemask=(null),task_memcg=/user.slice,task=tsgo,pid=9191,uid=0\n' +
        'Out of memory: Killed process 9191 (tsgo) total-vm:6291456kB\n'
      expect(
        await kernelOomKilled({ pids: [100, 9191], unit: null }, 0, log(killed))
      ).toBe(true)
      expect(
        await kernelOomKilled({ pids: [100, 919], unit: null }, 0, log(killed))
      ).toBe(false)
    })

    it("matches any kill inside the worker's scope cgroup, including its own memory cap", async () => {
      const unit = 'eight76-worker-agex_1.scope'
      const capKill =
        'oom-kill:constraint=CONSTRAINT_MEMCG,nodemask=(null),oom_memcg=/system.slice/eight76-worker-agex_1.scope,task_memcg=/system.slice/eight76-worker-agex_1.scope,task=tsgo,pid=5,uid=0\n'
      expect(await kernelOomKilled({ pids: [], unit }, 0, log(capKill))).toBe(
        true
      )
      expect(
        await kernelOomKilled(
          { pids: [], unit: 'eight76-worker-agex_2.scope' },
          0,
          log(capKill)
        )
      ).toBe(false)
      expect(
        await kernelOomKilled(
          { pids: [], unit: 'eight76-worker-agex_1.scope' },
          0,
          log(capKill.replaceAll('agex_1', 'agex_10'))
        )
      ).toBe(false)
    })

    it('asks the log only for lines since the process started', async () => {
      let since = 0
      await kernelOomKilled(only(1), 5_000_000, async (seconds) => {
        since = seconds
        return ''
      })
      expect(since).toBe(5000)
    })

    it('is false when the kernel log cannot be read', async () => {
      expect(
        await kernelOomKilled(only(1), 0, async () => {
          throw new Error('Operation not permitted')
        })
      ).toBe(false)
    })
  })
})
