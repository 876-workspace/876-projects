import { describe, expect, it } from 'vitest'
import { liveCounts, liveOrchestrator } from '@/test/live-records'
import { groupOrchestratorsByRun, toLivePresenceCard } from './live-adapter'

const card = (...records: Parameters<typeof groupOrchestratorsByRun>[0]) =>
  toLivePresenceCard(
    groupOrchestratorsByRun(records)[0]!.orchestrators,
    1_000,
    'Projects'
  )

describe('toLivePresenceCard', () => {
  it('never titles a card with the no-Issue placeholder', () => {
    const model = card(
      liveOrchestrator('a', {
        title: 'Agent sessions without an Issue',
        issue_keys: [],
      })
    )

    expect(model).toMatchObject({
      title: 'Projects',
      unplanned: true,
      issueKey: null,
    })
  })

  it('titles the card with the Goal when there is one', () => {
    const model = card(
      liveOrchestrator('a', {
        goal: { object: 'goal', id: 'g', key: 'g', name: 'One data format' },
      })
    )

    expect(model.title).toBe('One data format')
  })

  // Regression: PROJ-1792, no worker logos on a closed card.
  it('draws up to four agents of both orchestrators, those at work first', () => {
    const agent = (state: 'running' | 'failed' | 'finished') => ({
      state,
      harness: 'grok',
      model: null,
    })

    const model = card(
      liveOrchestrator('lead', {
        agent_counts: liveCounts({ running: 1, finished: 3 }),
        agent_preview: [
          agent('running'),
          agent('finished'),
          agent('finished'),
          agent('finished'),
        ],
      }),
      liveOrchestrator('peer', {
        last_active_at: 100,
        health: 'stalled',
        agent_counts: liveCounts({ failed: 1 }),
        agent_preview: [agent('failed')],
      })
    )

    expect(
      model.workerLogos?.shown.map((logo) => [logo.harnessName, logo.live])
    ).toEqual([
      ['Grok Build', true],
      // The stalled orchestrator, then its failed agent.
      ['Claude Code', false],
      ['Grok Build', false],
      ['Grok Build', false],
    ])
    // Six agents: the four of the lead, the other orchestrator and its one.
    expect(model.workerLogos?.more).toBe(2)
  })

  it('adds up two orchestrators of one person on one Run', () => {
    const records = [
      liveOrchestrator('old', {
        last_active_at: 100,
        agent_counts: liveCounts({ running: 2, finished: 1 }),
      }),
      liveOrchestrator('new', {
        agent_counts: liveCounts({ running: 1, queued: 1, failed: 1 }),
      }),
      liveOrchestrator('theirs', { user: 'someone-else' }),
    ]

    expect(groupOrchestratorsByRun(records)).toHaveLength(2)
    const model = card(...records)
    expect(model.id).toBe('new')
    // The second orchestrator is itself one of the running agents.
    expect(model.agentCounts).toEqual(
      liveCounts({ running: 4, queued: 1, finished: 1, failed: 1 })
    )
  })
})
