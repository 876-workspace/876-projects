import { renderToStaticMarkup } from 'react-dom/server'
import type { Issue } from '@876/projects/contracts'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

import { IssueMetaRail } from './issue-meta-rail.js'
import { IssueOverview } from './issue-overview.js'

type IssueFixtureOverrides = Omit<
  Partial<Issue>,
  'type' | 'state' | 'labels'
> & {
  type?: Partial<NonNullable<Issue['type']>> | null
  state?: Partial<NonNullable<Issue['state']>> | null
  labels?: Array<Partial<Issue['labels'][number]>>
}

function makeIssue(overrides: IssueFixtureOverrides = {}): Issue {
  return {
    object: 'projects.issue',
    id: 'iss_2',
    tenantId: 'tnt_1',
    projectId: 'prj_1',
    projectKey: 'CONSOLE',
    number: 2,
    identifier: 'CONSOLE-2',
    title: 'Verify the release',
    description: 'Check the **production** build.',
    status: 'in-progress',
    typeKey: 'task',
    type: { name: 'Task', hierarchyLevel: 1 },
    state: { name: 'In Progress', category: 'started' },
    goal: null,
    taskListId: null,
    cycleId: null,
    customFields: [],
    priority: 'high',
    assigneeUserId: null,
    creatorUserId: null,
    parentIssueId: null,
    estimate: 4,
    dueDate: null,
    plannedStartDate: null,
    plannedFinishDate: null,
    plannedDurationMinutes: null,
    percentComplete: null,
    blocked: false,
    relationCount: 0,
    dependencyCount: 0,
    position: 0,
    labels: [],
    commentCount: 3,
    subIssueCount: 0,
    startedAt: null,
    completedAt: null,
    canceledAt: null,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  } as Issue
}

describe('IssueOverview', () => {

  it('renders container progress for container types', () => {
    const markup = renderToStaticMarkup(
      <IssueOverview
        issue={makeIssue({
          type: { name: 'Epic', hierarchyLevel: 2 },
        })}

        subIssues={[
          makeIssue({ id: 's1', state: { category: 'completed' } }),
          makeIssue({ id: 's2', state: { category: 'started' } }),
        ]}
      />
    )

    expect(markup).toContain('Container work summary')
    expect(markup).toContain('1 of 2 done')
    expect(markup).toContain('role="meter"')
  })
})

describe('IssueMetaRail', () => {

  it('shows resolved agent attribution without exposing the execution or automation ID', () => {
    const issue = makeIssue({ creatorActorType: 'agent', creatorActorId: 'agex_creator_1' })
    const named = renderToStaticMarkup(<IssueMetaRail issue={issue} creatorAgentLabel="GPT Codex · Codex" />)
    const unknown = renderToStaticMarkup(<IssueMetaRail issue={issue} />)
    const automation = renderToStaticMarkup(<IssueMetaRail issue={makeIssue({
      creatorActorType: 'system', creatorActorId: 'automation:rule_secret_1',
    })} />)
    expect(named).toContain('GPT Codex · Codex (AI)')
    expect(unknown).toContain('Agent (AI)')
    expect(named + unknown).not.toContain('agex_creator_1')
    expect(automation).toContain('Automation')
    expect(automation).not.toContain('rule_secret_1')
  })

  it('marks an overdue open issue', () => {
    const markup = renderToStaticMarkup(
      <IssueMetaRail issue={makeIssue({ dueDate: 1 })} />
    )

    expect(markup).toContain('Overdue')
  })
})
