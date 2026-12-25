import { describe, expect, it } from 'vitest'
import { ACTIVITY_EVENT_KINDS } from '@876/projects/activity-kinds'

import {
  toActivityEntries,
  toActivityEntry,
  type ProjectsActivityEvent,
} from './to-activity-entry'

const ID = 'iss_01a2aaa1c7bc7289b6a3480b5495a5fb'

function event(
  type: string,
  extra: Partial<ProjectsActivityEvent> = {}
): ProjectsActivityEvent {
  return {
    id: 'evt',
    subject: 'issue',
    type,
    createdAt: 1_000,
    actorType: 'user',
    actorUserId: 'usr_1',
    ...extra,
  }
}

const headline = (entry: ReturnType<typeof toActivityEntry>) =>
  entry.sentence.join('')

describe('toActivityEntry', () => {
  it.each(ACTIVITY_EVENT_KINDS)('has a sentence for %s', (kind) => {
    const subject = kind.slice(0, kind.indexOf('.'))
    const entry = toActivityEntry(event(kind, { subject }))

    expect(headline(entry)).not.toBe('Activity recorded')
  })

  // The stored spellings differ from the kinds: dashes, a repeated subject.
  it.each([
    ['issue', 'status-changed'],
    ['issue', 'issue_created'],
    ['issue', 'issue.team_changed'],
    ['issue', 'work-item.state-changed'],
    ['issue', 'plan.superseded'],
    ['goal', 'comment-added'],
    ['project', 'release.status_changed'],
    ['run', 'run.status-changed'],
    ['execution-policy', 'execution-policy.refused'],
    ['reply', 'replied-to-post'],
    ['automation', 'SHADOW_ONLY'],
  ])('recognises the stored %s event %s', (subject, type) => {
    const entry = toActivityEntry(event(type, { subject }))

    expect(headline(entry)).not.toBe('Activity recorded')
  })

  it('gives an unknown kind a neutral sentence with no stored data', () => {
    const entry = toActivityEntry(
      event('something.new', {
        to: ID,
        metadata: { secret: 'raw' },
      }),
      { people: { usr_1: 'Ada' } }
    )

    expect(entry).toEqual({
      id: 'evt',
      occurredAt: 1_000,
      icon: 'system',
      tone: 'neutral',
      actor: 'Ada',
      sentence: ['Activity recorded'],
    })
  })

  it('shows values by name and never an id or JSON', () => {
    const people = { usr_2: 'Ada' }
    const change = (extra: Partial<ProjectsActivityEvent>) =>
      toActivityEntry(event('cycle-changed', extra), { people }).change

    expect(change({ from: ID, to: ID, toName: 'Week 3' })).toMatchObject({
      before: null,
      after: 'Week 3',
    })
    expect(change({ from: 'in_progress', to: 'usr_2' })).toMatchObject({
      before: 'In progress',
      after: 'Ada',
    })
    expect(change({ from: '{"state":"open"}', to: ID })).toBeUndefined()
  })

  it('words a link between Issues, with its lag', () => {
    const entry = toActivityEntry(
      event('dependency-added', {
        to: 'PROJ-3',
        metadata: { type: 'finish-to-start', lagMinutes: 2880 },
      })
    )

    expect(entry.detail).toEqual(['Finish to start · PROJ-3 · 2 days lag'])
  })

  it('marks long text so it opens on request', () => {
    const entry = toActivityEntry(
      event('status_changed', { from: 'Short', to: 'Long text. '.repeat(12) })
    )

    expect(entry.change?.long).toBe(true)
  })

  it('names an agent, its mark and who launched it, not its ids', () => {
    const agent = event('created', {
      actorType: 'agent',
      actorUserId: null,
      actorId: 'agex_01a2acb5ba907426a6150aa3207a597e',
      metadata: { launchedByUserId: 'usr_1' },
    })

    const known = toActivityEntry(agent, {
      people: { usr_1: 'Ada' },
      agents: {
        agex_01a2acb5ba907426a6150aa3207a597e: {
          label: 'Opus · Claude Code',
          iconKey: 'harnesses/claude-code',
          iconName: 'Claude Code',
        },
      },
    })
    expect(known.actor).toBe('Opus · Claude Code, launched by Ada')
    expect(known.actorMark).toEqual({
      iconKey: 'harnesses/claude-code',
      name: 'Claude Code',
    })
    expect(toActivityEntry({ ...agent, metadata: null }).actor).toBe('Agent')
  })

  it('never calls a person or an agent the system', () => {
    expect(toActivityEntry(event('created')).actor).toBe('Former member')
    expect(
      toActivityEntry(event('created', { actorType: 'system' })).actor
    ).toBe('System')
  })
})

describe('toActivityEntries', () => {
  it('folds one actor’s field changes made close together', () => {
    const entries = toActivityEntries([
      event('assigned', { id: 'a', createdAt: 500 }),
      event('priority-changed', { id: 'b', createdAt: 400 }),
      // Another actor, a comment and a later change each stand alone.
      event('assigned', { id: 'c', createdAt: 390, actorUserId: 'usr_2' }),
      event('comment.added', { id: 'd', createdAt: 380 }),
      event('assigned', { id: 'e', createdAt: 200 }),
    ])

    expect(entries.map((entry) => entry.id)).toEqual(['a', 'c', 'd', 'e'])
    expect(entries[0]!.children?.map((entry) => entry.id)).toEqual(['b'])
  })
})
