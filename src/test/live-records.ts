import type {
  LiveAgentCounts,
  LiveCursorList,
  LiveOrchestrator,
} from '@876/projects/contracts'

export const liveCounts = (
  counts: Partial<Omit<LiveAgentCounts, 'total'>> = {}
): LiveAgentCounts => {
  const all = { queued: 0, running: 0, finished: 0, failed: 0, ...counts }
  return {
    ...all,
    total: all.queued + all.running + all.finished + all.failed,
  }
}

/** A running orchestrator of level 1. */
export function liveOrchestrator(
  id: string,
  extra: Partial<LiveOrchestrator> = {}
): LiveOrchestrator {
  return {
    object: 'live.orchestrator',
    id,
    title: `Session ${id}`,
    state: 'running',
    health: 'active',
    outcome: null,
    stage: 'implementing',
    project: 'project',
    run: 'run',
    user: null,
    harness: 'claude-code',
    model: 'claude-sonnet-5-5',
    effort: null,
    agent_counts: liveCounts(),
    todo_state: 'none',
    todo_counts: { done: 0, total: 0 },
    current_todo: null,
    activity: null,
    started_at: 1,
    last_active_at: 900,
    ended_at: null,
    goal: null,
    issues: [],
    issue_keys: ['PROJ-1'],
    ...extra,
  }
}

export const liveList = (
  data: LiveOrchestrator[]
): LiveCursorList<LiveOrchestrator> => ({
  object: 'list',
  url: '',
  has_more: false,
  data,
  cursor: 'lc_1',
})
