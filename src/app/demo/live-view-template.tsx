'use client'

import { useEffect, useState } from 'react'
import type { FleetStatus, WorkHandoff } from '@876/projects/contracts'

import { FleetFactsProvider } from '@/features/agents/fleet/fleet-facts'
import {
  GroupPlace,
  UserGroupHeading,
} from '@/features/agents/fleet/group-heading'
import { HandoffGroup } from '@/features/agents/handoffs/handoff-group'
import { Button } from '@/design-system/primitives/button'
import { LiveScopeCard } from '@/features/agents/presence/live-scope-card'
import type {
  PresenceCardModel,
  PresenceExecution,
} from '@/features/agents/presence/types'

const MINUTE = 60
const HOUR = 60 * MINUTE

const FLEET = {
  machines: [
    {
      id: 'machine',
      label: 'Machine name',
      online: true,
      draining: false,
      stopCandidates: [],
    },
  ],
  suspendedRoutes: [],
} as unknown as FleetStatus

function agent(
  now: number,
  id: string,
  overrides: Partial<PresenceExecution> = {}
): PresenceExecution {
  return {
    id,
    parentId: 'lead',
    depth: 1,
    startedAt: now - 25 * MINUTE,
    finishedAt: null,
    lastActivityAt: now - MINUTE,
    state: 'live',
    live: true,
    harnessName: 'Tool name',
    harnessIconKey: null,
    modelName: 'Worker model',
    modelIconKey: null,
    title: 'Worker name',
    todos: [],
    taskCounts: { total: 0, completed: 0, inProgress: 0 },
    role: 'implementer',
    reasoning: 'Medium',
    currentTask: null,
    runtime: {
      provider: 'template',
      authority: 'projects',
      accessMode: null,
      machineId: 'machine',
    },
    ...overrides,
  }
}

const ended = (now: number): Partial<PresenceExecution> => ({
  state: 'ended',
  live: false,
  startedAt: now - 2 * HOUR,
  finishedAt: now - HOUR,
  lastActivityAt: now - HOUR,
})

function lead(now: number, overrides: Partial<PresenceExecution> = {}) {
  return agent(now, 'lead', {
    parentId: null,
    depth: 0,
    startedAt: now - 3 * HOUR,
    lastActivityAt: now - 7 * MINUTE,
    modelName: 'Lead model name',
    title: 'Session name',
    role: 'orchestrator',
    reasoning: 'High',
    ...overrides,
  })
}

/** An orchestrator with a plan and a worker in each state. */
function orchestratorCard(now: number): PresenceCardModel {
  const earlier = agent(now, 'first-attempt', {
    ...ended(now),
    title: 'Worker name',
    outcome: 'failed',
    supersededBy: 'running',
    modelName: 'First model',
    endReason: { reason: 'usage-limit', detail: null },
    taskCounts: { total: 2, completed: 1, inProgress: 0 },
  })
  const launch = agent(now, 'second-attempt', {
    ...ended(now),
    title: 'Worker name',
    outcome: 'failed',
    supersededBy: 'running',
    modelName: 'Second model',
    finishedAt: now - 2 * HOUR + 10,
    launchFailed: true,
    endReason: { reason: 'auth', detail: null },
  })
  return {
    id: 'lead',
    title: 'Goal name',
    sessionTitle: 'Session name',
    goalSummary:
      'Goal summary, one to three sentences on what this Goal is for and who gains from it. It can be up to 280 characters long.',
    launchedBy: 'name of the session that started it',
    issueKey: 'Issue key',
    projectName: null,
    destination: null,
    status: 'Live',
    terminal: false,
    phase: { label: 'Implementing', tone: 'neutral' },
    stage: 'implementing',
    stageHistory: [
      { stage: 'planning', at: '1' },
      { stage: 'implementing', at: '2' },
    ],
    milestones: [
      {
        kind: 'plan-posted',
        at: now - HOUR,
        source: { type: 'development-link', id: 'plan', url: '#' },
      },
      {
        kind: 'pr-opened',
        at: now - HOUR,
        source: { type: 'development-link', id: 'pr', url: '#' },
      },
    ],
    note: null,
    shape: 'orchestrated',
    description: 'Current step on the lead’s to-do list',
    summary: 'Summary the lead wrote about its work',
    lastActivityAt: now - 7 * MINUTE,
    executions: [
      lead(now, {
        runtime: {
          provider: 'template',
          authority: 'projects',
          accessMode: null,
          machineId: 'machine',
        },
        runtimeSummary: {
          source: 'stream',
          observerHealth: 'live',
          currentTool: {
            name: 'Tool in use',
            category: null,
            startedAt: new Date((now - 20) * 1000).toISOString(),
          },
          filesTouched: { count: 12, recent: ['path/of/a/file'] },
          tokens: { in: 48_000, out: 9_000, cached: 0 },
          lastActivityAt: new Date((now - 7 * MINUTE) * 1000).toISOString(),
          waiting: null,
          endClass: null,
        } as unknown as PresenceExecution['runtimeSummary'],
      }),
      agent(now, 'running', {
        title: 'Worker name',
        earlierAttempts: [earlier, launch],
        summary: 'Summary the worker wrote',
        assignment: {
          task: { id: 'task', title: 'Task title' },
          brief: { id: 'brief', title: 'Brief title' },
        },
        todos: [
          { id: 'a', title: 'Finished worker to-do', status: 'completed' },
          { id: 'b', title: 'Current worker to-do', status: 'in-progress' },
        ],
        taskCounts: { total: 2, completed: 1, inProgress: 1 },
      }),
      agent(now, 'queued', {
        title: 'Worker name',
        role: 'reviewer',
        state: 'inactive',
        live: false,
        queued: true,
        startedAt: now - 2 * MINUTE,
      }),
      agent(now, 'quota', {
        ...ended(now),
        title: 'Worker name',
        role: 'researcher',
        outcome: 'failed',
        endReason: { reason: 'usage-limit', detail: null },
        changedPathCount: 3,
        taskCounts: { total: 3, completed: 1, inProgress: 0 },
      }),
      agent(now, 'done-step', {
        ...ended(now),
        title: 'Worker name',
        outcome: 'completed',
        report: { title: 'Report title', status: 'final' },
      }),
      agent(now, 'done', {
        ...ended(now),
        title: 'Worker name',
        outcome: 'completed',
        report: { title: 'Report title', status: 'final' },
      }),
      agent(now, 'failed-launch', {
        ...ended(now),
        title: 'Worker name',
        finishedAt: now - 2 * HOUR + 10,
        outcome: 'failed',
        launchFailed: true,
        endReason: { reason: 'auth', detail: null },
      }),
    ],
    todos: [
      {
        id: 'one',
        title: 'Finished plan step',
        status: 'completed',
        workerIds: ['done-step'],
      },
      {
        id: 'two',
        title: 'Current plan step',
        status: 'in-progress',
        workerIds: ['running', 'queued', 'quota'],
      },
      { id: 'three', title: 'Next plan step', status: 'pending' },
    ],
    taskCounts: {
      total: 3,
      completed: 1,
      inProgress: 1,
      blocked: 0,
      failed: 0,
    },
  }
}

const FRAME_MS = 2_600
/** What happens in the played run, one change or two at a time. */
const LAST_FRAME = 5

/** The card after the first `frame` events of a made-up run. */
function playedCard(now: number, frame: number): PresenceCardModel {
  const card = orchestratorCard(now)
  if (frame >= 1) card.description = 'Next step on the lead’s to-do list'
  if (frame >= 2) {
    card.executions.push(
      agent(now, 'arrived', { startedAt: now, role: 'reviewer' })
    )
    card.todos = card.todos.map((todo) =>
      todo.id === 'two'
        ? { ...todo, workerIds: [...(todo.workerIds ?? []), 'arrived'] }
        : todo
    )
  }
  if (frame >= 3)
    card.executions = card.executions.map((execution) =>
      execution.id === 'running'
        ? {
            ...execution,
            state: 'ended',
            live: false,
            finishedAt: now,
            outcome: 'completed',
            report: { title: 'Report title', status: 'final' },
          }
        : execution
    )
  if (frame >= 4) {
    card.stage = 'reviewing'
    card.lastActivityAt = now
    card.milestones = [
      ...(card.milestones ?? []),
      {
        kind: 'verification-passed',
        at: now,
        source: { type: 'development-link', id: 'check', url: '#' },
      },
    ]
  }
  if (frame >= 5) {
    card.description = 'Last step on the lead’s to-do list'
    card.executions = card.executions.map((execution) =>
      execution.id === 'arrived'
        ? {
            ...execution,
            state: 'ended',
            live: false,
            finishedAt: now,
            outcome: 'completed',
            report: { title: 'Report title', status: 'final' },
          }
        : execution
    )
    card.executions.push(
      agent(now, 'last', { startedAt: now, role: 'verifier' })
    )
    card.todos = card.todos.map((todo) => ({
      ...todo,
      status: todo.id === 'three' ? 'in-progress' : 'completed',
      workerIds: todo.id === 'three' ? ['last'] : todo.workerIds,
    }))
    card.taskCounts = { ...card.taskCounts, completed: 2 }
  }
  return card
}

/** One agent with no workers, waiting on a person. */
function waitingCard(now: number): PresenceCardModel {
  return {
    id: 'lead',
    title: 'Session name',
    issueKey: null,
    unplanned: true,
    projectName: null,
    destination: null,
    status: 'Live',
    terminal: false,
    phase: { label: 'Waiting on you', tone: 'neutral' },
    stage: 'waiting',
    note: null,
    shape: 'solo',
    description: 'What the agent needs from you',
    summary: null,
    lastActivityAt: now - 4 * MINUTE,
    executions: [lead(now, { startedAt: now - 40 * MINUTE })],
    todos: [],
    pendingAccessRequests: [
      {
        id: 'request',
        executionId: 'worker',
        issueId: 'issue',
        capability: 'Permission asked for',
        reason: 'why the worker needs it',
        status: 'pending',
      },
    ],
    taskCounts: {
      total: 0,
      completed: 0,
      inProgress: 0,
      blocked: 0,
      failed: 0,
    },
  }
}

function handoff(now: number): WorkHandoff {
  const phase = (
    position: number,
    status: WorkHandoff['items'][number]['status']
  ): WorkHandoff['items'][number] => ({
    position,
    briefId: `brief_${position}`,
    briefKey: `phase-${position}`,
    title: 'Phase title',
    issueKey: null,
    issueKeys: [],
    status,
    executionId: null,
    message: status === 'working' ? 'Last message from the agent' : null,
    messageAt: null,
    startedAt: status === 'waiting' ? null : now - HOUR,
    finishedAt: status === 'finished' ? now - HOUR : null,
    pullRequestUrl: null,
    awaitingReview: false,
  })
  return {
    object: 'projects.work-handoff',
    id: 'handoff',
    projectId: 'project',
    projectKey: 'PROJECT',
    planId: 'plan',
    title: 'Plan name',
    harness: 'cloud-agent',
    harnessName: 'Cloud agent name',
    model: null,
    status: 'open',
    closeReason: null,
    key: { lastFour: '0000', expiresAt: now + 24 * HOUR, state: 'active' },
    createdByUserId: null,
    createdByExecutionId: null,
    lastContactAt: now - 12 * MINUTE,
    createdAt: now - 2 * HOUR,
    closedAt: null,
    items: [phase(1, 'finished'), phase(2, 'working'), phase(3, 'waiting')],
  }
}

const noop = () => {}

/**
 * The live view's own cards with the name of each part as its text. Nothing
 * here is real, and a change to the cards shows here as well.
 */
export function LiveViewTemplate({ now }: { now: number }) {
  // Null until Play is pressed; then the number of events shown so far.
  const [frame, setFrame] = useState<number | null>(null)
  const playing = frame !== null && frame < LAST_FRAME
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(
      () => setFrame((value) => (value ?? 0) + 1),
      FRAME_MS
    )
    return () => clearTimeout(timer)
  }, [playing, frame])
  return (
    <FleetFactsProvider fleet={FLEET}>
      <div className="space-y-6">
        <Button
          data-demo-control
          variant="outline"
          size="sm"
          disabled={playing}
          onClick={() => setFrame(0)}
        >
          {playing ? 'Playing…' : frame === null ? 'Play a run' : 'Play again'}
        </Button>
        <section data-testid="user-group" className="space-y-4">
          <UserGroupHeading label="Person name" running={3} stalled={1}>
            <GroupPlace
              project="Project name"
              machine={{
                id: 'machine',
                label: 'Machine name',
                state: 'Online',
              }}
            />
          </UserGroupHeading>
          <ul className="space-y-3">
            {[playedCard(now, frame ?? 0), waitingCard(now)].map((model) => (
              <li key={model.title} className="py-2">
                <LiveScopeCard model={model} now={now} onSelect={noop} />
              </li>
            ))}
          </ul>
        </section>
        <HandoffGroup
          handoffs={[handoff(now)]}
          now={now}
          failed={false}
          canManage={false}
          onChanged={noop}
        />
      </div>
    </FleetFactsProvider>
  )
}
