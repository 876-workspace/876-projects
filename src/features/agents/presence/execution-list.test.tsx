/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { linkRelaunches } from './attempt-groups'
import { LiveWorkers, WorkerRow, WorkerTimeline } from './execution-list'
import type { PresenceExecution } from './types'

function worker(depth: number): PresenceExecution {
  return {
    id: `w${depth}`,
    parentId: depth ? `w${depth - 1}` : null,
    depth,
    startedAt: 1,
    finishedAt: null,
    lastActivityAt: 1,
    state: 'live',
    live: true,
    harnessName: 'Codex',
    harnessIconKey: null,
    modelName: null,
    modelIconKey: null,
    title: `https://example.com/${'a'.repeat(200)}`,
    todos: [],
    taskCounts: { total: 0, completed: 0, inProgress: 0 },
    role: 'worker',
    reasoning: null,
    currentTask: null,
  }
}

describe('WorkerRow nesting', () => {

  it('keeps the summary off the face and in Details', () => {
    render(
      <WorkerRow
        execution={{ ...worker(0), summary: 'Wired the retry path.' }}
        depth={0}
        now={2}
      />
    )
    expect(screen.queryByText('Wired the retry path.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Show details for/ }))
    expect(screen.getByTestId('row-details')).toHaveTextContent(
      'Wired the retry path.'
    )
  })

  it('prefers the harness mark over the model mark and tints with the brand', () => {
    render(
      <WorkerRow
        execution={{
          ...worker(0),
          modelName: 'GPT 6.1 Terra',
          modelIconKey: 'providers/openai',
          harnessIconKey: 'harnesses/codex-cli',
        }}
        depth={0}
        now={2}
      />
    )
    const avatar = screen.getByRole('img', { name: 'GPT 6.1 Terra · Codex' })
    expect(avatar.querySelector('img')).toHaveAttribute(
      'src',
      '/harnesses/codex-cli.svg'
    )
    expect(avatar.style.getPropertyValue('--agent-accent')).toBe('#3b6cff')
  })
})

describe('WorkerRow expansion', () => {
  const base = (): PresenceExecution => ({
    ...worker(1),
    title: 'Fix the card',
    role: 'general-purpose',
    currentTask: 'Editing the card',
    stage: 'verifying',
    todos: [{ id: 't1', title: 'Write tests', status: 'in-progress' }],
  })

  it('expands in place to the current task, stage, todos and a session link', () => {
    const picked: string[] = []
    render(
      <WorkerRow
        execution={base()}
        depth={1}
        now={2}
        onSelect={(id) => picked.push(id)}
      />
    )
    const toggle = screen.getByRole('button', {
      name: 'Show details for Fix the card',
    })
    expect(toggle).toHaveClass('size-11')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByText(/Stage:/)).toBeNull()
    expect(screen.getByText('Editing the card')).toBeInTheDocument()
    expect(screen.getByText('Write tests')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open session' }))
    expect(picked).toEqual(['w1'])
  })

  it('does not show a role that every sub-agent shares', () => {
    render(<WorkerRow execution={base()} depth={1} now={2} />)
    expect(screen.queryByText(/General purpose/i)).not.toBeInTheDocument()
  })
})

describe('WorkerRow activity line', () => {
  it('shows the activity with an honest age and nothing when absent', () => {
    const live = {
      ...worker(1),
      title: 'Fix the card',
      activity: {
        text: 'Editing agent-row.tsx',
        kind: 'editing',
        at: 100,
        title: null,
      },
    }
    const { rerender } = render(
      <WorkerRow execution={live} depth={1} now={190} />
    )
    expect(screen.queryByText('Editing agent-row.tsx')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Show details for/ }))
    expect(screen.getByText('Editing agent-row.tsx')).toBeInTheDocument()
    expect(screen.getByText(/1m ago/)).toBeInTheDocument()
    rerender(
      <WorkerRow execution={{ ...live, activity: null }} depth={1} now={190} />
    )
    expect(screen.queryByTestId('agent-current-task')).not.toBeInTheDocument()
  })
})

describe('LiveWorkers grouping, counts and order', () => {
  it('orders live first, then needs attention, then done, with truthful counts', () => {
    const live = {
      ...worker(1),
      id: 'w-live',
      title: 'Live worker',
      state: 'live' as const,
      live: true,
    }
    const attention = {
      ...worker(1),
      id: 'w-attn',
      title: 'Attention worker',
      state: 'ended' as const,
      live: false,
      outcome: 'failed' as const,
      endReason: { reason: 'usage-limit' as const, detail: 'Quota hit' },
      changedPathCount: 2,
      finishedAt: 10,
    }
    const done = {
      ...worker(1),
      id: 'w-done',
      title: 'Done worker',
      state: 'ended' as const,
      live: false,
      outcome: 'completed' as const,
      report: { title: 'Final Report', status: 'final' },
      taskCounts: { total: 1, completed: 1, inProgress: 0 },
      finishedAt: 10,
    }
    const quiet = {
      ...worker(1),
      id: 'w-quiet',
      title: 'Quiet worker',
      state: 'ended' as const,
      live: false,
      startedAt: 90,
      finishedAt: 100,
      outcome: null,
    }

    render(
      <LiveWorkers executions={[done, quiet, live, attention]} now={100} />
    )

    // Truthful header count: quiet row excluded from live workers
    expect(
      screen.getByText(/1 running · 1 need attention · 1 done/)
    ).toBeInTheDocument()

    // Live and stopped rows stay; done rows wait behind the line
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: '1 finished' }))

    // Order check: live, attention, done
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items[0]).toHaveTextContent('Live worker')
    expect(items[1]).toHaveTextContent('Attention worker')
    expect(items[2]).toHaveTextContent('Done worker')
    expect(screen.queryByText('Quiet worker')).toBeNull()
  })
})

describe('launch failures and earlier attempts', () => {
  it('shows failed launches as a short row and keeps replaced rows in the disclosure', () => {
    const stopped = {
      ...worker(1),
      id: 'w-stopped',
      title: 'Stopped worker',
      state: 'ended' as const,
      live: false,
      startedAt: 90,
      finishedAt: 100,
      outcome: null,
    }
    const superseded = {
      ...worker(1),
      id: 'w-superseded',
      title: 'Replaced worker',
      state: 'ended' as const,
      live: false,
      outcome: 'failed' as const,
      supersededBy: 'w-newer',
      finishedAt: 95,
    }

    render(<LiveWorkers executions={[stopped, superseded]} now={100} />)

    // A failed launch is one short row, not a card, and expands in place.
    const failures = screen.getByRole('button', { name: /^1 launch failed$/ })
    expect(failures).toHaveClass('min-h-11')
    expect(screen.queryByTestId('launch-failure')).toBeNull()
    fireEvent.click(failures)
    expect(failures).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByTestId('launch-failure')).toBeInTheDocument()
    expect(screen.queryByText('Stopped worker')).toBeNull()

    const disclosure = screen.getByRole('button', {
      name: /^1 earlier attempt/i,
    })
    expect(disclosure).toHaveAttribute('aria-expanded', 'false')
    expect(disclosure).toHaveClass('min-h-11')
    fireEvent.click(disclosure)
    expect(disclosure).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Replaced worker')).toBeInTheDocument()
    expect(screen.getByText(/Stopped: taken over/)).toBeInTheDocument()
  })
})

describe('WorkerRow failure reason tap target', () => {
  it('reveals failure reason and actionable hint without raw logs on tap', () => {
    const failedWorker = {
      ...worker(1),
      id: 'w-failed',
      title: 'Quota worker',
      state: 'ended' as const,
      live: false,
      outcome: 'failed' as const,
      endReason: {
        reason: 'usage-limit' as const,
        detail: 'Exceeded model quota',
      },
      finishedAt: 10,
      changedPathCount: 3,
    }

    render(<WorkerRow execution={failedWorker} depth={1} now={100} />)

    const whyBtn = screen.getByRole('button', {
      name: 'Show details for Quota worker',
    })
    expect(whyBtn).toHaveClass('size-11')
    expect(whyBtn).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('failure-reason')).toBeNull()
    expect(screen.getByTestId('row-face')).toHaveTextContent(
      'Stopped: out of quota · ended 1m ago'
    )

    fireEvent.click(whyBtn)
    expect(whyBtn).toHaveAttribute('aria-expanded', 'true')
    const failureSection = screen.getByTestId('failure-reason')
    expect(screen.getByTestId('raw-end-text')).toHaveTextContent(
      'Exceeded model quota'
    )
    expect(failureSection).toHaveTextContent('Usage limit reached.')
    expect(failureSection).toHaveTextContent(/Resume or retry/i)
  })
})

describe('display standard (PROJ-214)', () => {
  const raw =
    "You've hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit https://chatgpt.com/codex/settings/usage to purchase more credits or try again at 9:15 PM."
  const NOW = 1_800_000_000
  const iso = (at: number) => new Date(at * 1000).toISOString()

  const openTool = (
    name = 'mcp__876-projects__projects_workflow',
    openTurnStartedAt: string | null = iso(NOW - 300),
    startedAt = iso(NOW - 120)
  ): NonNullable<PresenceExecution['runtimeSummary']> => ({
    source: 'transcript',
    observerHealth: 'healthy',
    endClass: null,
    waiting: null,
    currentTool: {
      name,
      category: null,
      startedAt,
    },
    filesTouched: { count: 0, recent: [] },
    tokens: null,
    lastActivityAt: iso(NOW - 120),
    openTurnStartedAt,
  })

  it.each([
    'mcp__876-projects__projects_workflow',
    'mcp__876_projects__projects_workflow',
    '876-projects.projects_workflow',
    'projects876.projects_workflow',
  ])(
    'replaces the working status and runtime for %s with one stuck tool status',
    (name) => {
      render(
        <WorkerRow
          execution={{ ...worker(1), runtimeSummary: openTool(name) }}
          depth={1}
          now={NOW}
        />
      )
      expect(screen.getByTestId('row-face')).toHaveTextContent(
        /^Stuck: waiting on projects_workflow for 2 min$/
      )
      expect(screen.queryByTestId('row-elapsed')).toBeNull()
    }
  )

  it.each([
    ['a shell command', { runtimeSummary: openTool('shell') }],
    [
      'another MCP server',
      { runtimeSummary: openTool('github.projects_read') },
    ],
    ['a closed turn', { runtimeSummary: openTool(undefined, null) }],
    ['an earlier turn', { runtimeSummary: openTool(undefined, iso(NOW - 90)) }],
    [
      'a tool with an invalid start timestamp',
      { runtimeSummary: openTool(undefined, undefined, 'invalid') },
    ],
    [
      'a tool with a future start timestamp',
      { runtimeSummary: openTool(undefined, undefined, iso(NOW + 1)) },
    ],
    ['an ended session', { state: 'ended', live: false, finishedAt: NOW }],
    ['a queued session', { queued: true }],
  ] satisfies [string, Partial<PresenceExecution>][])(
    'keeps %s off the stuck face',
    (_, patch) => {
      render(
        <WorkerRow
          execution={{ ...worker(1), runtimeSummary: openTool(), ...patch }}
          depth={1}
          now={NOW}
        />
      )
      expect(screen.getByTestId('row-face')).not.toHaveTextContent('Stuck')
    }
  )

  const codex = (patch: Partial<PresenceExecution> = {}): PresenceExecution => ({
    ...worker(1),
    id: 'w-codex',
    title: 'Phase 2: Session lifetime follows policy',
    stableTitle: 'Phase 2: Session lifetime follows policy',
    summary:
      '876 wrote this report because the worker ended without one. 0 changed paths.',
    state: 'ended',
    live: false,
    harnessName: 'Codex',
    modelName: 'GPT 6.2 Sol',
    reasoning: 'Low',
    role: 'implementer',
    startedAt: NOW - 1280,
    finishedAt: NOW - 1260,
    lastActivityAt: NOW - 1260,
    outcome: 'failed',
    report: { title: 'Recovery report (synthetic): quota reached', status: 'final' },
    endReason: { reason: 'usage-limit', detail: raw },
    assignment: {
      task: null,
      brief: { id: 'b1', title: 'Phase 2: Session lifetime follows policy' },
    },
    runtime: {
      provider: 'codex',
      authority: 'projects',
      accessMode: 'workspace-write',
    },
    runtimeSummary: {
      source: 'none',
      observerHealth: 'unsupported',
      endClass: 'quota',
      waiting: null,
      currentTool: null,
      filesTouched: { count: 3, recent: ['a.ts'] },
      tokens: { in: 1000, out: 10, cached: 0 },
      lastActivityAt: null,
      openTurnStartedAt: null,
    } as never,
    ...patch,
  })

  it('reads as name · identity · status: reason (reset) · one time', () => {
    const { container } = render(
      <WorkerRow execution={codex()} depth={1} now={NOW} />
    )
    expect(screen.getByTestId('worker-title')).toHaveTextContent(
      /^Session lifetime follows policy$/
    )
    const meta = screen.getByTestId('worker-meta')
    expect(meta).toHaveTextContent(/^GPT 6\.2 Sol · Low$/)
    expect(meta).not.toHaveTextContent('Codex')
    expect(meta.querySelector('[data-testid="harness-mark"]')).toHaveAttribute(
      'aria-label',
      'Codex'
    )
    expect(screen.getByTestId('row-face')).toHaveTextContent(
      /^Stopped: out of quota \(resets 9:15 PM\) · ended 21m ago$/
    )
    const face = container.textContent ?? ''
    for (const banned of [
      'https://',
      'chatgpt.com',
      "You've hit",
      '876 wrote this report',
      'Not observable',
      'Managed',
      'Observed',
      'Out of quota',
      '0 min',
      'Brief:',
      'Runtime:',
      'Implementer',
      'in ·',
    ])
      expect(face).not.toContain(banned)
  })

  it('keeps raw end text, Brief, runtime and telemetry in Details', () => {
    render(<WorkerRow execution={codex()} depth={1} now={NOW} />)
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Show details for Session lifetime follows policy',
      })
    )
    const details = screen.getByTestId('row-details')
    expect(screen.getByTestId('raw-end-text')).toHaveTextContent(
      'https://chatgpt.com/explore/pro'
    )
    expect(details).toHaveTextContent('Brief: Phase 2: Session lifetime')
    expect(details).toHaveTextContent('Runtime: codex (projects)')
    expect(details).toHaveTextContent('Not observable')
    // Out of quota is said once, not as both an end badge and a quota line.
    expect(details.textContent?.match(/Out of quota/g)?.length ?? 0).toBeLessThanOrEqual(1)
  })

  it.each([
    [{ endReason: { reason: 'crashed' as const, detail: 'Exited with code 1. https://x.io' } }, 'Stopped: crashed · ended 21m ago'],
    [{ endReason: { reason: 'canceled' as const, detail: null }, outcome: 'cancelled' }, 'Stopped: cancelled · ended 21m ago'],
    [{ endReason: { reason: 'lost' as const, detail: null }, report: null, taskCounts: { total: 1, completed: 1, inProgress: 0 } }, 'Stopped: lost · ended 21m ago'],
    [{ endReason: { reason: 'auth' as const, detail: 'Please log in at https://x.io' } }, 'Stopped: never started · ended 21m ago'],
    [{ supersededBy: 'w-next', endReason: null }, 'Stopped: taken over · ended 21m ago'],
    [{ outcome: 'completed', endReason: null, report: { title: 'r', status: 'final' } }, 'Done · ended 21m ago'],
    [{ state: 'live' as const, live: true, finishedAt: null, outcome: null, endReason: null, lastActivityAt: NOW - 5 }, 'Working · running for 21m'],
    [{ state: 'inactive' as const, queued: true, finishedAt: null, outcome: null, endReason: null }, 'Queued · queued for 21m'],
  ] as const)('face %#: %s', (patch, text) => {
    render(
      <WorkerRow
        execution={codex(patch as Partial<PresenceExecution>)}
        depth={1}
        now={NOW}
      />
    )
    const face = screen.getByTestId('row-face')
    expect(face).toHaveTextContent(text)
    expect(face.textContent).not.toMatch(/https?:|log in|Exited with code/)
  })
})

describe('WorkerRow attempt history', () => {
  it('offers the earlier attempts and why each stopped', () => {
    const earlier: PresenceExecution = {
      ...worker(1),
      id: 'old',
      title: 'Fix the card',
      modelName: 'GPT 6.2 Terra',
      state: 'ended',
      live: false,
      outcome: 'failed',
      startedAt: 1,
      finishedAt: 30,
      endReason: { reason: 'startup-timeout', detail: null },
      supersededBy: 'w1',
    }
    const picked: string[] = []
    render(
      <WorkerRow
        execution={{
          ...worker(1),
          title: 'Fix the card',
          earlierAttempts: [earlier],
        }}
        depth={1}
        now={60}
        onSelect={(id) => picked.push(id)}
      />
    )
    const toggle = screen.getByTestId('row-attempts')
    expect(toggle).toHaveTextContent('2 attempts')
    fireEvent.click(toggle)
    const list = screen.getByTestId('earlier-attempts')
    expect(list).toHaveTextContent('Attempt 1 · GPT 6.2 Terra')
    expect(list).toHaveTextContent('Stopped: never started')
    expect(list).not.toHaveTextContent('taken over')
    fireEvent.click(screen.getByRole('button', { name: 'Open attempt 1' }))
    expect(picked).toEqual(['old'])
  })
})

describe('launch failure row', () => {
  const unavailable = (index: number): PresenceExecution => ({
    ...worker(1),
    id: `f${index}`,
    title: `Task ${index}`,
    modelName: 'GPT 6.2 Terra',
    state: 'ended',
    live: false,
    outcome: 'failed',
    // Past the two-minute quiet window, with todos seeded from its Brief.
    startedAt: 1,
    finishedAt: 400,
    todos: [{ id: 't', title: 'Seeded step', status: 'pending' }],
    taskCounts: { total: 1, completed: 0, inProgress: 0 },
    endReason: { reason: 'crashed', detail: 'model is not supported' },
    runtime: {
      provider: 'codex',
      authority: 'projects',
      accessMode: null,
      metadata: { endFace: { reason: 'never started', resetsAt: null, cause: 'model' } },
    },
  })

  it('collapses four unavailable-model launches into one row with their tasks', () => {
    const picked: string[] = []
    render(
      <LiveWorkers
        executions={[0, 1, 2, 3].map(unavailable)}
        now={500}
        onSelect={(id) => picked.push(id)}
      />
    )
    expect(screen.getAllByTestId('launch-failure-row')).toHaveLength(1)
    const row = screen.getByRole('button', {
      name: '4 launches failed: model not available',
    })
    fireEvent.click(row)
    const lines = screen.getAllByTestId('launch-failure')
    expect(lines).toHaveLength(4)
    expect(lines[0]).toHaveTextContent('GPT 6.2 Terra · model not available')
    fireEvent.click(screen.getAllByRole('button', { name: /^Open Task/ })[0]!)
    expect(picked).toHaveLength(1)
  })

  it('gives each cause its own row', () => {
    const auth = {
      ...unavailable(9),
      runtime: {
        ...unavailable(9).runtime!,
        metadata: { endFace: { reason: 'never started', resetsAt: null, cause: 'auth' } },
      },
    }
    render(
      <LiveWorkers executions={[unavailable(1), unavailable(2), auth]} now={500} />
    )
    expect(
      screen.getByRole('button', { name: '2 launches failed: model not available' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: '1 launch failed: sign-in required' })
    ).toBeInTheDocument()
  })

  it('keeps the launch failures out of the live list', () => {
    render(
      <LiveWorkers executions={[0, 1, 2, 3].map(unavailable)} now={500} />
    )
    expect(screen.queryByTestId('agent-workers')).toBeNull()
  })
})

describe('launch failure line for quota', () => {
  it('keeps the out of quota status and its reset time', () => {
    const quota: PresenceExecution = {
      ...worker(1),
      id: 'q1',
      title: 'Quota launch',
      state: 'ended',
      live: false,
      outcome: 'failed',
      endReason: { reason: 'usage-limit', detail: 'Quota hit' },
      startedAt: 10,
      finishedAt: 20,
    }
    render(<LiveWorkers executions={[quota]} now={100} />)
    fireEvent.click(screen.getByRole('button', { name: /1 launch failed/ }))
    expect(screen.getByTestId('launch-failure')).toHaveTextContent(
      'Stopped: out of quota'
    )
  })
})

describe('failed launches clear once relaunched', () => {
  const failedLaunch = (index: number, startedAt = 1): PresenceExecution => ({
    ...worker(1),
    id: `f${index}-${startedAt}`,
    parentId: 'lead',
    title: `Task ${index}`,
    stableTitle: `Task ${index}`,
    modelName: 'GPT 6.2 Terra',
    state: 'ended',
    live: false,
    outcome: 'failed',
    startedAt,
    finishedAt: startedAt + 300,
    endReason: { reason: 'crashed', detail: null },
    runtime: {
      provider: 'codex',
      authority: 'projects',
      accessMode: null,
      metadata: {
        endFace: { reason: 'never started', resetsAt: null, cause: 'model' },
      },
    },
  })
  const relaunch = (index: number): PresenceExecution => ({
    ...worker(1),
    id: `r${index}`,
    parentId: 'lead',
    title: 'Editing files',
    stableTitle: `Task ${index}`,
    modelName: 'GPT 6.1 Terra',
    startedAt: 500,
    lastActivityAt: 590,
  })
  const failed = [0, 1, 2, 3].map((index) => failedLaunch(index))

  function renderList(executions: PresenceExecution[]) {
    const rows = linkRelaunches(executions)
    return render(
      <LiveWorkers executions={rows} now={600} />
    )
  }

  it('counts down as relaunches start', () => {
    renderList([...failed, relaunch(2)])
    expect(
      screen.getByRole('button', {
        name: '3 launches failed: model not available',
      })
    ).toBeInTheDocument()
    expect(screen.getByTestId('agent-workers')).toHaveTextContent('Task 2')
    expect(screen.getByTestId('agent-workers')).toHaveTextContent('1 running')
  })

  it('leaves no failure row once every task is relaunched', () => {
    renderList([...failed, ...[0, 1, 2, 3].map(relaunch)])
    expect(screen.queryByTestId('launch-failures')).toBeNull()
    expect(screen.queryByTestId('finished-agents')).toBeNull()
    expect(screen.getAllByTestId('row-attempts')).toHaveLength(4)
  })

  it("keeps each failed attempt in its task's history with its end reason", () => {
    renderList([failed[0]!, relaunch(0)])
    fireEvent.click(screen.getByTestId('row-attempts'))
    const history = screen.getByTestId('earlier-attempts')
    expect(history).toHaveTextContent('Attempt 1 · GPT 6.2 Terra')
    expect(history).toHaveTextContent('Never started: model not available.')
  })

  it('shows a relaunch that also failed as the one current failure', () => {
    renderList([failed[1]!, failedLaunch(1, 400)])
    expect(
      screen.getByRole('button', {
        name: '1 launch failed: model not available',
      })
    ).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: '1 launch failed: model not available' })
    )
    expect(screen.getByTestId('launch-failure')).toHaveTextContent(
      '2 attempts'
    )
    expect(screen.queryByTestId('finished-agents')).toBeNull()
  })
})

describe('finished agents behind one line', () => {
  const running = (n: number): PresenceExecution => ({
    ...worker(1),
    id: `run-${n}`,
    title: `Running ${n}`,
  })
  const finished = (n: number): PresenceExecution => ({
    ...worker(1),
    id: `done-${n}`,
    title: `Finished ${n}`,
    state: 'ended',
    live: false,
    outcome: 'completed',
    report: { title: 'Final Report', status: 'final' },
    finishedAt: 50 + n,
  })
  const failed = (patch: Partial<PresenceExecution> = {}) => ({
    ...finished(99),
    id: 'failed',
    title: 'Failed worker',
    outcome: 'failed',
    report: null,
    changedPathCount: 2,
    ...patch,
  })
  const many = (count: number) =>
    Array.from({ length: count }, (_, index) => finished(index + 1))
  const line = (name: string) => screen.getByRole('button', { name })
  const titles = () =>
    screen.getAllByTestId('worker-title').map((node) => node.textContent)

  it.each([
    ['list', LiveWorkers],
    ['run timeline', WorkerTimeline],
  ])('keeps two running rows and one line in the %s', (_, List) => {
    render(
      <List executions={[...many(18), running(1), running(2)]} now={100} />
    )
    expect(titles()).toEqual(['Running 1', 'Running 2'])
    expect(line('18 finished')).toHaveAttribute('aria-expanded', 'false')
    expect(line('18 finished')).toHaveClass('min-h-11')
    fireEvent.click(line('18 finished'))
    // Newest on top, after the running rows.
    expect(titles().slice(0, 4)).toEqual([
      'Running 1',
      'Running 2',
      'Finished 18',
      'Finished 17',
    ])
  })

  it('stays open and counts up when one more agent finishes', () => {
    const { rerender } = render(
      <LiveWorkers executions={[...many(18), running(1)]} now={100} />
    )
    fireEvent.click(line('18 finished'))
    rerender(<LiveWorkers executions={[...many(19), running(1)]} now={100} />)
    expect(line('19 finished')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Finished 19')).toBeInTheDocument()
  })

  it('moves focus from the row of an agent that finishes to the line', () => {
    const agent = { ...running(1), id: 'done-1' }
    const { rerender } = render(
      <LiveWorkers executions={[agent, running(2)]} now={100} />
    )
    line('Show details for Running 1').focus()
    rerender(<LiveWorkers executions={[finished(1), running(2)]} now={100} />)
    expect(line('1 finished')).toHaveFocus()
  })

  it('leaves focus alone when another agent finishes', () => {
    const agent = { ...running(1), id: 'done-1' }
    const { rerender } = render(
      <LiveWorkers executions={[agent, running(2)]} now={100} />
    )
    line('Show details for Running 2').focus()
    rerender(<LiveWorkers executions={[finished(1), running(2)]} now={100} />)
    expect(line('Show details for Running 2')).toHaveFocus()
  })

  it.each([
    [
      'failed and needs a decision',
      failed({ endReason: { reason: 'usage-limit', detail: 'Quota hit' } }),
    ],
    [
      'failed with its own final report',
      failed({ report: { title: 'Final Report', status: 'final' } }),
    ],
    [
      'stopped without a report',
      failed({ outcome: null, startedAt: 1, finishedAt: 400 }),
    ],
    [
      'waits for an answer',
      { ...running(1), title: 'Failed worker', stage: 'waiting' as const },
    ],
  ])('never folds an agent that %s', (_, agent) => {
    render(<LiveWorkers executions={[finished(1), agent]} now={500} />)
    expect(titles()).toEqual(['Failed worker'])
    expect(line('1 finished')).toBeInTheDocument()
  })

  it('keeps finished parents above their running child', () => {
    const grandparent = finished(1)
    const parent = { ...finished(2), parentId: 'done-1', depth: 2 }
    const child = { ...running(1), parentId: 'done-2', depth: 3 }
    render(
      <LiveWorkers
        executions={[finished(3), parent, child, grandparent]}
        now={100}
      />
    )
    expect(titles()).toEqual(['Finished 1', 'Finished 2', 'Running 1'])
    expect(line('1 finished')).toBeInTheDocument()
  })

  const heading = () => screen.getByRole('heading', { level: 4 })

  it.each([
    ['for lack of memory', { reason: 'oom' as const, detail: null }],
    ['at its time limit', { reason: 'max-runtime' as const, detail: null }],
    ['when it was killed', { reason: 'canceled' as const, detail: null }],
    ['with no recorded reason', null],
  ])(
    'reads a failed agent with a final report %s as stopped, report in reach',
    (_, endReason) => {
      const picked: string[] = []
      render(
        <LiveWorkers
          executions={[
            failed({
              endReason,
              report: { title: 'Final Report', status: 'final' },
            }),
          ]}
          now={500}
          onSelect={(id) => picked.push(id)}
        />
      )
      expect(screen.getByTestId('row-status')).toHaveAttribute(
        'data-status',
        'attention'
      )
      expect(screen.getByTestId('row-face')).toHaveTextContent(/^Stopped/)
      expect(heading()).toHaveTextContent('Agents · 1 need attention')
      fireEvent.click(line('Review'))
      expect(picked).toEqual(['failed'])
    }
  )

  it('counts an agent that stopped without a report as needing attention', () => {
    render(
      <LiveWorkers
        executions={[
          finished(1),
          failed({ outcome: null, startedAt: 1, finishedAt: 400 }),
        ]}
        now={500}
      />
    )
    expect(screen.getByTestId('row-face')).toHaveTextContent(/^Stopped/)
    expect(heading()).toHaveTextContent('Agents · 1 need attention · 1 done')
  })

  it.each([
    [
      'canceled',
      { outcome: 'cancelled', endReason: null, supersededBy: null },
      '1 stopped',
    ],
    ['replaced', { supersededBy: 'run-2', endReason: null }, '1 stopped'],
    [
      'finished, workless',
      { outcome: 'completed', startedAt: 40, changedPathCount: 0 },
      '1 done',
    ],
  ])('keeps and counts a %s parent before its child', (_, patch, word) => {
    const parent = failed(patch)
    const child = { ...running(2), parentId: 'failed', depth: 2 }
    render(
      <LiveWorkers executions={[running(1), child, parent]} now={500} />
    )
    expect(titles()).toEqual(['Running 1', 'Failed worker', 'Running 2'])
    expect(heading()).toHaveTextContent(`Agents · 2 running · ${word}`)
    expect(screen.queryByTestId('finished-agents')).toBeNull()
  })

  it('shows the line alone when every agent has finished', () => {
    render(<LiveWorkers executions={many(2)} now={100} />)
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    expect(screen.getByText(/2 done/)).toBeInTheDocument()
    expect(line('2 finished')).toHaveAttribute('aria-expanded', 'false')
  })

  it('counts finished agents and earlier attempts on one line', () => {
    const earlier = (n: number) =>
      failed({
        id: `old-${n}`,
        title: `Earlier ${n}`,
        supersededBy: 'elsewhere',
        finishedAt: 200 + n,
      })
    render(
      <LiveWorkers
        executions={[earlier(1), earlier(2), ...many(18), running(1)]}
        now={300}
      />
    )
    expect(screen.getAllByTestId('finished-agents')).toHaveLength(1)
    fireEvent.click(line('18 finished · 2 earlier attempts'))
    expect(titles().slice(-3)).toEqual(['Finished 1', 'Earlier 2', 'Earlier 1'])
  })
})
