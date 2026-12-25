import { describe, expect, it } from 'vitest'
import type { AgentSession } from '@876/projects/contracts'
import { toPresenceCard, toPresenceExecution } from './adapter'

const RUN = 'Resume PROJ restructure: delegate PROJ-61, PROJ-59 to Codex'
const field = (value: string | null) => ({ value, source: null })

function session(over: Partial<AgentSession> = {}): AgentSession {
  return {
    id: 's',
    rootId: 'root',
    parentId: 'root',
    depth: 1,
    projectId: 'p',
    issueId: 'i',
    issueKey: 'PROJ-61',
    runId: 'r',
    goalId: null,
    title: RUN,
    stage: 'implementing',
    executionStatus: 'running',
    state: 'active',
    outcome: null,
    summary: null,
    note: null,
    identity: {
      harness: field('codex-cli'),
      harnessVersion: field(null),
      model: field('gpt-5.5'),
      reasoningEffort: field(null),
      role: 'implementer',
    },
    taskCounts: { total: 0, done: 0 },
    currentTask: null,
    startedAt: '2026-01-01T00:00:00.000Z',
    lastActivityAt: '2026-01-01T00:00:00.000Z',
    endedAt: null,
    ...over,
  } as AgentSession
}
const title = (over: Partial<AgentSession>) =>
  toPresenceExecution(session(over), 1_767_225_600).title

describe('presence worker title', () => {
  it('cleans keys and harness notes from the server title', () => {
    expect(
      title({
        title: 'PROJ-61 goals over MCP + Feature work-item type (Codex)',
      })
    ).toBe('Goals over MCP + Feature work-item type')
    expect(title({ title: 'Goals over MCP · PROJ-61' })).toBe('Goals over MCP')
  })
  it('falls through generic titles: brief, task, current, pending, done', () => {
    const assignment = {
      task: { id: 't', title: 'Task name' },
      brief: { id: 'b', title: 'PROJ-61 Brief name' },
    }
    expect(title({ title: 'general-purpose', assignment })).toBe('Brief name')
    expect(
      title({
        title: 'subagent',
        assignment: { ...assignment, brief: null },
      })
    ).toBe('Task name')
    const tasks = [
      { id: '1', title: 'Done step', status: 'done', position: 0 },
      { id: '2', title: 'Next step', status: 'pending', position: 1 },
    ] as AgentSession['tasks']
    expect(title({ title: 'codex session', currentTask: 'Now' })).toBe('Now')
    expect(title({ title: 'worker', tasks })).toBe('Next step')
    expect(title({ title: 'worker', tasks: tasks!.slice(0, 1) })).toBe(
      'Done step'
    )
    expect(title({ title: 'Untitled work' })).toBe('Untitled work')
  })
  it('keeps the Run title for the root', () => {
    expect(title({ parentId: null, title: RUN })).toBe(RUN)
  })
})

describe('presence summary', () => {
  const summary = (over: Partial<AgentSession>) =>
    toPresenceExecution(session(over), 1_767_225_600).summary
  const report = (text: string | null) => ({
    id: 'r',
    status: 'final',
    result: 'completed',
    title: 'Report',
    summary: text,
    submittedAt: '2026-01-01T00:00:00.000Z',
  })
  it('prefers the final report, then the session summary, never the note', () => {
    expect(
      summary({ report: report('From report'), summary: 'Session', note: 'n' })
    ).toBe('From report')
    expect(summary({ summary: 'Session', note: 'n' })).toBe('Session')
    expect(summary({ note: 'Waiting on review' })).toBeNull()
    expect(summary({})).toBeNull()
  })
  it('normalises whitespace, trims long text and drops boilerplate', () => {
    expect(summary({ summary: ' Did\n  the\tthing ' })).toBe('Did the thing')
    const long = summary({ summary: 'lorem ipsum '.repeat(40) })!
    expect(long.length).toBeLessThanOrEqual(181)
    expect(long.endsWith('…')).toBe(true)
    expect(
      summary({
        summary: 'Auto-ended after one hour without server activity.',
      })
    ).toBeNull()
  })
})

describe('presence live activity title', () => {
  const now = Date.parse('2026-01-01T00:00:30.000Z') / 1000
  const run = (over: Partial<AgentSession>) =>
    toPresenceExecution(session(over), now)
  const base = { title: 'PROJ-61 goals over MCP (Codex)' }
  it('follows the active task while live, cleaned', () => {
    const e = run({
      ...base,
      currentTask: 'PROJ-61 Wiring goals over MCP (Codex)',
    })
    expect(e.live).toBe(true)
    expect(e.title).toBe('Wiring goals over MCP')
    expect(e.stableTitle).toBe('Goals over MCP')
  })
  it('keeps the stable name when live without an active task', () => {
    expect(run(base).title).toBe('Goals over MCP')
  })
  it('reads as the stable name once ended', () => {
    const e = run({
      ...base,
      currentTask: 'Wiring goals over MCP',
      state: 'ended',
      endedAt: '2026-01-01T00:00:20.000Z',
      outcome: 'completed',
    })
    expect(e.live).toBe(false)
    expect(e.title).toBe('Goals over MCP')
  })
  it('never lets a generic label win over a real activity', () => {
    expect(
      run({ title: 'general-purpose', currentTask: 'Fixing the sync bug' })
        .title
    ).toBe('Fixing the sync bug')
    expect(run({ title: 'real name', currentTask: 'subagent' }).title).toBe(
      'real name'
    )
  })
})

describe('presence card rows', () => {
  const root = (children: AgentSession[]) =>
    session({
      id: 'root',
      parentId: null,
      title: 'Ship the live view',
      children,
    })
  const worker = (over: Partial<AgentSession>) =>
    session({
      id: 'w',
      title: 'Untitled work',
      state: 'ended',
      outcome: 'completed',
      endedAt: '2026-01-01T00:10:00.000Z',
      ...over,
    })
  const NOW = 1_767_225_600 + 3600

  it('falls back to the Issue title for a nameless worker that did real work', () => {
    const card = toPresenceCard(
      root([worker({ taskCounts: { total: 2, done: 2 } })]),
      NOW
    )
    expect(card.executions[1]!.title).toBe('Ship the live view')
  })
  it('keeps a nameless worker that did nothing as untitled', () => {
    const card = toPresenceCard(
      root([worker({ endedAt: '2026-01-01T00:00:20.000Z' })]),
      NOW
    )
    expect(card.executions[1]!.title).toBe('Untitled work')
  })
  it('reads auto-end from the recorded reason, not worker-written summary text', () => {
    const spoof = worker({
      outcome: 'cancelled',
      summary: 'Auto-ended after one hour without server activity.',
    })
    expect(toPresenceExecution(spoof, NOW).endReason).toBeNull()
    const real = worker({
      outcome: 'cancelled',
      endReason: { reason: 'auto-ended', detail: 'No server activity.' },
    })
    expect(toPresenceExecution(real, NOW).endReason?.reason).toBe('auto-ended')
  })
})

describe('short live card', () => {
  const NOW = 1_767_225_600 + 3600
  const lead = (over: Partial<AgentSession> = {}) =>
    session({
      id: 'root',
      parentId: null,
      title: 'Orchestrate the live view',
      goalName: 'The owner can steer agents',
      identity: { ...session().identity, role: 'orchestrator' },
      ...over,
    })

  it('never titles a session with the no-Issue placeholder', () => {
    const unplanned = lead({
      title: 'Agent sessions without an Issue',
      goalName: null,
      issueKey: null,
      unplanned: true,
      projectName: '876 Projects',
      tasks: [
        { id: '1', title: 'Review the Codex pull requests', status: 'in_progress', position: 0 },
      ],
    } as Partial<AgentSession>)
    const card = toPresenceCard(unplanned, NOW)
    expect(card.title).not.toMatch(/without an issue/i)
    expect(card.executions[0]!.title).not.toMatch(/without an issue/i)
    const bare = toPresenceCard(
      lead({ title: 'Agent sessions without an Issue', goalName: null, issueKey: null, unplanned: true } as Partial<AgentSession>),
      NOW
    )
    expect(bare.title).not.toMatch(/without an issue/i)
  })

  it("titles an orchestrator's card with its Goal and keeps the session name", () => {
    const card = toPresenceCard(lead(), NOW)
    expect(card.title).toBe('The owner can steer agents')
    expect(card.sessionTitle).toBe('Orchestrate the live view')
  })
  it('falls back to the session name without a Goal', () => {
    const card = toPresenceCard(lead({ goalName: null }), NOW)
    expect(card.title).toBe('Orchestrate the live view')
    expect(card.sessionTitle).toBeNull()
  })
  it('names the Issue of the newest live worker once its own is done (PROJ-343)', () => {
    const at = new Date((NOW - 30) * 1000).toISOString()
    const earlier = new Date((NOW - 90) * 1000).toISOString()
    const done = { issueKey: 'PROJ-1', issueDone: true }
    const card = toPresenceCard(
      lead({
        ...done,
        lastActivityAt: at,
        children: [
          session({ id: 'w1', issueKey: 'PROJ-2', lastActivityAt: earlier }),
          session({ id: 'w2', issueKey: 'PROJ-3', lastActivityAt: at }),
        ],
      }),
      NOW
    )
    expect(card.issueKey).toBe('PROJ-3')
    expect(card.destination).toBe('/issues/PROJ-3')
    const idle = toPresenceCard(lead({ ...done, lastActivityAt: at }), NOW)
    expect(idle.issueKey).toBeNull()
  })
  it('keeps a solo worker card on its own name', () => {
    const card = toPresenceCard(
      session({ id: 'root', parentId: null, goalName: 'A goal' }),
      NOW
    )
    expect(card.title).not.toBe('A goal')
  })
  it('never shows the end-of-turn signal as activity', () => {
    const activity = {
      text: 'Waiting for the next prompt',
      kind: 'waiting',
      at: '2026-01-01T00:59:00.000Z',
      title: null,
    } as AgentSession['activity']
    expect(
      toPresenceExecution(
        lead({ activity, lastActivityAt: '2026-01-01T00:59:00.000Z' }),
        NOW
      ).activity
    ).toBeNull()
  })
  it('marks a pending process as queued, not live', () => {
    const queued = toPresenceExecution(
      session({
        processStatus: 'pending',
        lastActivityAt: '2026-01-01T00:59:30.000Z',
      }),
      NOW
    )
    expect(queued.queued).toBe(true)
    expect(queued.live).toBe(false)
  })
})

describe('one card per task', () => {
  it('folds a relaunched worker over the attempt that never started', () => {
    const brief = { id: 'b1', title: 'Record a navigation timing baseline' }
    const lead = session({
      id: 'root',
      parentId: null,
      depth: 0,
      identity: { ...session().identity, role: 'orchestrator' },
      children: [
        session({
          id: 'old',
          title: brief.title,
          assignment: { brief, task: null },
          state: 'ended',
          outcome: 'failed',
          endedAt: '2026-01-01T00:01:00.000Z',
        }),
        session({
          id: 'new',
          title: brief.title,
          assignment: { brief, task: null },
          startedAt: '2026-01-01T00:02:00.000Z',
          lastActivityAt: '2026-01-01T00:02:00.000Z',
        }),
      ],
    })
    const card = toPresenceCard(lead, Date.parse('2026-01-01T00:02:30Z') / 1000)
    const old = card.executions.find((entry) => entry.id === 'old')!
    const current = card.executions.find((entry) => entry.id === 'new')!
    expect(old.supersededBy).toBe('new')
    expect(current.earlierAttempts?.map((entry) => entry.id)).toEqual(['old'])
  })
})
