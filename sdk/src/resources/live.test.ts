import { describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'
vi.mock('server-only', () => ({}))
import { createProjectsClient } from '../client.js'
import {
  LIVE_AGENT_EXPAND,
  LIVE_ORCHESTRATOR_EXPAND,
  liveText,
  parseLiveExpand,
} from '../types/live-records.js'

describe('parseLiveExpand', () => {
  it('refuses a list path without data.', () => {
    expect(
      parseLiveExpand(['data.goal', 'user'], LIVE_ORCHESTRATOR_EXPAND, true)
    ).toEqual({ paths: null, invalid: 'user' })
  })

  it('refuses a record path with data.', () => {
    expect(parseLiveExpand(['data.issue'], LIVE_AGENT_EXPAND, false)).toEqual({
      paths: null,
      invalid: 'data.issue',
    })
  })

  it('refuses an unknown path', () => {
    expect(
      parseLiveExpand(['data.machine'], LIVE_ORCHESTRATOR_EXPAND, true)
    ).toEqual({ paths: null, invalid: 'data.machine' })
  })

  it('expands the agents for a path inside them', () => {
    const result = parseLiveExpand(
      ['data.agents.data.todos'],
      LIVE_ORCHESTRATOR_EXPAND,
      true
    )
    expect(result.invalid).toBeNull()
    expect([...(result.paths ?? [])].sort()).toEqual([
      'agents',
      'agents.data.todos',
    ])
  })
})

describe('liveText', () => {
  it('keeps a text at the limit', () => {
    expect(liveText('abcde', 5)).toBe('abcde')
  })

  it('cuts a text one over the limit, the ellipsis included', () => {
    expect(liveText('abcdef', 5)).toBe('abcd…')
  })

  it('does not cut an emoji in half', () => {
    expect(liveText('abc😀ef', 5)).toBe('abc…')
  })
})

const orchestrator = {
  object: 'live.orchestrator',
  id: 'agex_1',
  title: 'Deliver',
  state: 'running',
  health: 'active',
  outcome: null,
  stage: 'reviewing',
  project: 'prj_1',
  goal: null,
  issues: ['iss_1'],
  issue_keys: ['PROJ-1'],
  run: 'imprun_1',
  user: 'user_1',
  harness: 'claude-code',
  model: null,
  effort: null,
  agent_counts: {
    queued: 0,
    running: 1,
    finished: 0,
    failed: 0,
    total: 1,
  },
  todo_state: 'none',
  todo_counts: { done: 0, total: 0 },
  current_todo: null,
  activity: null,
  started_at: 1798188200,
  last_active_at: null,
  ended_at: null,
}

describe('live resource', () => {
  it('reads changed records, deleted ids, new fields and new kinds', async () => {
    const data = {
      object: 'list',
      url: '/v1/organizations/org/delivery/live/changes',
      has_more: false,
      cursor: 'lc_1',
      data: [
        { ...orchestrator, added_later: true },
        { object: 'live.agent', id: 'agex_2', deleted: true },
        { object: 'live.handoff', note: 'a later kind' },
      ],
    }
    const client = createProjectsClient({
      baseUrl: 'http://projects.test',
      credential: testCredential().credential,
      fetch: vi.fn(async () => Response.json({ data, error: null })),
    })

    const result = await client.live.changes('org', { since: 'lc_0' })

    expect(result).toEqual({ data, error: null })
  })
})
