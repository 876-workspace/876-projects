import type { Comment, IssueEvent } from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'
import { buildIssueTimeline, issueEventActor, issueEventText, issueEventGroupText } from './issue-timeline.js'

const event = (type: string, createdAt = 100, extra: Partial<IssueEvent> = {}): IssueEvent => ({
  object: 'projects.issue-event', id: `${type}-${createdAt}`, issueId: 'iss_1',
  actorType: 'user', actorId: 'usr_1', actorUserId: 'usr_1', type,
  fromValue: null, toValue: null, createdAt, ...extra,
})
const comment = (createdAt: number): Comment => ({
  object: 'projects.comment', id: `c-${createdAt}`, tenantId: 'tnt_1', issueId: 'iss_1',
  authorUserId: 'usr_1', body: 'Hello', createdAt, updatedAt: createdAt,
})

describe('buildIssueTimeline', () => {
  it('sorts events and comments without changing their source arrays', () => {
    const events = [event('created', 300), event('closed', 100)]
    const comments = [comment(200)]
    expect(buildIssueTimeline(events, comments).map((entry) => entry.createdAt)).toEqual([100, 200, 300])
    expect(events[0].createdAt).toBe(300)
  })

  it('collapses consecutive property changes by the same actor within two minutes', () => {
    const result = buildIssueTimeline([event('priority-changed', 100), event('assigned', 220)], [])
    expect(result).toHaveLength(1)
    expect(result[0].kind === 'event' && issueEventGroupText(result[0].events)).toBe('changed priority and assignee')
  })

  it('keeps comments, other actors and later changes separate', () => {
    const entries = buildIssueTimeline([
      event('priority-changed', 100), event('assigned', 101, { actorId: 'usr_2', actorUserId: 'usr_2' }),
      event('cycle-changed', 220), event('goal-changed', 341),
    ], [comment(110)])
    expect(entries).toHaveLength(5)
  })
})

describe('issue event wording and attribution', () => {
  it.each([
    ['created', 'created this issue'], ['status-changed', 'changed status from Backlog to In Progress'],
    ['closed', 'closed this issue'], ['reopened', 'reopened this issue'],
    ['priority-changed', 'changed priority to High'], ['assigned', 'assigned this issue to Rae'],
    ['unassigned', 'removed the assignee'], ['project-changed', 'changed project to Platform'],
    ['issue.team_changed', 'changed team to Design'], ['goal-changed', 'changed goal to Launch'],
    ['task-list-changed', 'changed task list to Ready'], ['cycle-changed', 'changed cycle to October'],
    ['labeled', 'added label Urgent'], ['unlabeled', 'removed label Backlog'],
    ['properties-changed', 'changed issue properties'],
    ['relation-added', 'Marked as blocking PROJ-12'],
    ['relation-removed', 'Removed the relation to PROJ-12'],
    ['dependency-added', 'Added a finish-to-start dependency on PROJ-12 with 1 day lag'],
    ['dependency-updated', 'Updated the finish-to-start dependency on PROJ-12 with 1 day lag'],
    ['dependency-removed', 'Removed the dependency on PROJ-12'],
    ['custom-thing_added', 'custom thing added'],
  ])('describes %s', (type, expected) => {
    const link = type.startsWith('relation') || type.startsWith('dependency')
    expect(issueEventText(event(type, 100, {
      fromValue: link ? 'PROJ-12' : 'Backlog', toValue: link ? 'PROJ-12' : type === 'unlabeled' ? null :
        ({ 'status-changed': 'In Progress', 'priority-changed': 'High', assigned: 'Rae', 'project-changed': 'Platform', 'issue.team_changed': 'Design', 'goal-changed': 'Launch', 'task-list-changed': 'Ready', 'cycle-changed': 'October', labeled: 'Urgent' } as Record<string, string>)[type] ?? null,
      metadata: { type: type === 'relation-added' ? 'blocks' : 'finish-to-start', lagMinutes: 1440 },
    }))).toBe(expected)
  })

  it('never calls an agent System and resolves execution identity', () => {
    expect(issueEventActor(event('created', 100, { actorType: 'agent', actorId: 'agex_1' }), {}, { agex_1: 'Codex · CLI' })).toBe('Agent · Codex · CLI')
    expect(issueEventActor(event('created', 100, { actorType: 'agent', actorId: 'agex_1' }))).toBe('Agent · Unknown')
    expect(issueEventActor(event('created', 100, { actorType: 'system', actorId: 'svc_1' }))).toBe('System')
    expect(issueEventActor(event('created'), { usr_1: 'Rae' })).toBe('Rae')
    expect(issueEventActor(event('created'))).toBe('Former member')
    expect(issueEventActor(event('created', 100, {
      actorType: 'agent', actorId: 'agex_1', metadata: { agentName: 'agex_1' },
    }))).toBe('Agent · Unknown')
  })
})
