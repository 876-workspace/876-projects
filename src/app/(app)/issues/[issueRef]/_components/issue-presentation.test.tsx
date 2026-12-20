import { renderToStaticMarkup } from 'react-dom/server'
import type { Issue } from '@876/projects/contracts'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

import { IssueActivityTimeline } from './issue-activity.js'
import { IssueHeader } from './issue-header.js'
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

describe('IssueHeader', () => {
  it('renders title, meta, Edit, and the inline controls', () => {
    const markup = renderToStaticMarkup(
      <IssueHeader
        issue={makeIssue()}
        canEdit
        controls={<button type="button">Follow</button>}
      />
    )

    expect(markup).toContain('CONSOLE-2')
    expect(markup).toContain('Verify the release')
    expect(markup).toContain('High')
    expect(markup).toContain('Task')
    expect(markup).toContain('href="/issues/CONSOLE-2/edit"')
    expect(markup).toContain('Follow')
  })

  it('links the parent issue when present', () => {
    const markup = renderToStaticMarkup(
      <IssueHeader
        issue={makeIssue()}
        parentIssue={makeIssue({ identifier: 'CONSOLE-1' })}
      />
    )

    expect(markup).toContain('CONSOLE-1')
    expect(markup).toContain('/issues/CONSOLE-1')
  })

  it('omits the work-item icon on the open issue page', () => {
    const markup = renderToStaticMarkup(
      <IssueHeader
        issue={makeIssue({
          typeKey: 'bug',
          type: { name: 'Bug', hierarchyLevel: 1 },
        })}
      />
    )

    expect(markup).toContain('Verify the release')
    expect(markup).not.toContain('role="img"')
    expect(markup).not.toContain('🐛')
  })
})

describe('IssueOverview', () => {
  it('renders the description markdown and criteria slot', () => {
    const markup = renderToStaticMarkup(
      <IssueOverview
        issue={makeIssue()}

        editHref="/issues/CONSOLE-2/edit"
        acceptanceCriteria={<div>Criteria panel</div>}
      />
    )

    expect(markup).toContain('Description')
    expect(markup).toContain('production')
    expect(markup).toContain('Criteria panel')
    expect(markup).toContain('data-slot="card"')
  })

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

  it('groups child work by goal', () => {
    const markup = renderToStaticMarkup(
      <IssueOverview
        issue={makeIssue({
          type: { name: 'Epic', hierarchyLevel: 2 },
        })}

        subIssues={[makeIssue({ id: 's1' })]}
      />
    )

    expect(markup).toContain('Child work by goal')
    expect(markup).not.toContain('Child work by phase')
  })
})

describe('IssueMetaRail', () => {
  it('renders fact rows with labels and values', () => {
    const markup = renderToStaticMarkup(
      <IssueMetaRail
        issue={makeIssue({
          assigneeUserId: 'usr_1',
          labels: [{ id: 'l1', name: 'bug', color: '#e5338a' }],
        })}

        userLabels={{ usr_1: 'Alex S' }}
        projectHref="/projects/prj_1"
      />
    )

    expect(markup).toContain('Details')
    expect(markup).toContain('CONSOLE')
    expect(markup).toContain('Alex S')
    expect(markup).toContain('AS')
    expect(markup).toContain('4 points')
    expect(markup).toContain('bug')
  })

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

  it('shows custom issue type names', () => {
    const markup = renderToStaticMarkup(
      <IssueMetaRail
        issue={makeIssue({
          typeKey: 'initiative',
          type: { key: 'initiative', name: 'Initiative', hierarchyLevel: 2 },
        })}
      />
    )

    expect(markup).toContain('Initiative')
    expect(markup).not.toContain('Epic')
    expect(markup).not.toContain('Introduced in')
  })

  it('renders the type control when editable with options', () => {
    const markup = renderToStaticMarkup(
      <IssueMetaRail
        issue={makeIssue()}
        typeOptions={[
          { key: 'task', name: 'Task' },
          { key: 'bug', name: 'Bug' },
        ]}
        editable={{
          canEdit: true,
          issueRef: 'CONSOLE-2',
          revision: 1,
          currentUserId: 'usr_1',
        }}
      />
    )

    expect(markup).toContain('aria-label="Type"')
    expect(markup).toContain('<option value="task" selected="">Task</option>')
  })

  it('renders the type as plain text when not editable', () => {
    const markup = renderToStaticMarkup(
      <IssueMetaRail
        issue={makeIssue()}
        typeOptions={[
          { key: 'task', name: 'Task' },
          { key: 'bug', name: 'Bug' },
        ]}
      />
    )

    expect(markup).toContain('Task')
    expect(markup).not.toContain('aria-label="Type"')
  })

  it('shows Introduced in release only for bug issues', () => {
    const markup = renderToStaticMarkup(
      <IssueMetaRail
        issue={makeIssue({
          typeKey: 'bug',
          introducedInReleaseId: 'rel_1',
        })}
        releaseOptions={[
          {
            id: 'rel_1',
            projectId: 'prj_1',
            name: 'Web',
            version: '1.2.0',
          },
        ]}
      />
    )

    expect(markup).toContain('Introduced in')
    expect(markup).toContain('Web (1.2.0)')
  })
})

describe('IssueActivityTimeline', () => {
  it('renders events with actor and timestamp', () => {
    const markup = renderToStaticMarkup(
      <IssueActivityTimeline
        events={[
          {
            object: 'projects.issue-event',
            id: 'e1',
            issueId: 'iss_2',
            type: 'status_changed',
            actorUserId: 'usr_1',
            fromValue: 'Todo',
            toValue: 'In Progress',
            createdAt: 1760000000,
          },
        ]}
        userLabels={{ usr_1: 'Alex S' }}
      />
    )

    expect(markup).toContain('Activity')
    expect(markup).toContain('Alex S')
    expect(markup).toContain('Todo')
    expect(markup).toContain('In Progress')
  })

  it('renders a quiet empty state', () => {
    const markup = renderToStaticMarkup(<IssueActivityTimeline events={[]} />)

    expect(markup).toContain('No activity yet.')
  })

  it('renders an agent logo and resolved attribution for agent activity events', () => {
    const markup = renderToStaticMarkup(
      <IssueActivityTimeline
        events={[
          {
            object: 'projects.issue-event',
            id: 'e2',
            issueId: 'iss_2',
            type: 'status-changed',
            actorType: 'agent',
            actorId: 'agex_1',
            actorUserId: null,
            fromValue: 'todo',
            toValue: 'in-progress',
            createdAt: 1760000100,
          },
        ]}
        agentActors={{
          agex_1: {
            label: 'Claude Sonnet · Claude Code',
            iconKey: 'harnesses/claude-code',
            iconName: 'Claude Code',
          },
        }}
      />
    )

    expect(markup).toContain('data-slot="activity-agent-logo"')
    expect(markup).toContain('<img ')
    expect(markup).toContain('Agent · Claude Sonnet · Claude Code')
  })
  it('shows the human principal beside an accessible Codex mark on Issue creation', () => {
    const markup = renderToStaticMarkup(
      <IssueActivityTimeline
        events={[{
          object: 'projects.issue-event', id: 'event', issueId: 'iss_2',
          type: 'created', actorType: 'agent', actorId: 'agex_codex',
          actorUserId: 'usr_raheem', fromValue: null, toValue: 'PROJ-1', createdAt: 1760000100,
        }]}
        userLabels={{ usr_raheem: 'Raheem McDonald' }}
        agentActors={{ agex_codex: { label: 'GPT · Codex', iconKey: 'harnesses/codex-cli', iconName: 'Codex' } }}
      />
    )
    expect(markup).toContain('aria-label="AI agent: Codex"')
    expect(markup).toContain('Raheem McDonald')
    expect(markup).toContain('created this issue')
    expect(markup).not.toContain('agex_codex')
  })

})
