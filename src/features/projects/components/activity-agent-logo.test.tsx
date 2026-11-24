// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render } from '@testing-library/react'
import type { DeliveryEvent, Execution } from '@876/projects/contracts'
import type { ProjectActivityUnionItem } from '@876/projects/project-reads'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { retrieveExecution } = vi.hoisted(() => ({
  retrieveExecution: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      executions: {
        retrieve: retrieveExecution,
      },
    },
  },
}))

import { ActivityFeed } from '@/features/collaboration/components/activity-feed'
import { ActivityTimeline } from '@/features/delivery/components/activity-timeline'
import { ProjectActivityUnionView } from '@/features/projects/activity/project-activity-union-view'
import { ActivityList } from '@/features/projects/overview/activity-list'
import { resolveActivityAgentIcon } from '@/features/projects/activity-agent'
import { loadActivityAgentMap } from '@/features/projects/load-activity-agents'

afterEach(cleanup)

const codexExecution = {
  object: 'projects.execution',
  id: 'agex_codex',
  tenantId: 'tnt_1',
  runId: 'run_1',
  stepId: null,
  briefId: null,
  parentExecutionId: null,
  sourceRef: null,
  role: 'implementer',
  harnessKey: 'codex',
  harnessVersion: null,
  routeKey: null,
  modelProviderKey: 'openai',
  gatewayProviderKey: null,
  rawProfile: null,
  modelKey: 'gpt-5',
  rawModelIdentifier: 'gpt-5',
  reasoningEffort: null,
  rawReasoningEffort: null,
  status: 'completed',
  startedAt: 100,
  finishedAt: 200,
  exitCode: 0,
  terminationReason: null,
  reportMarkdown: null,
  reportSummary: null,
  reportResult: null,
  accepted: false,
  acceptedAt: null,
  acceptedByUserId: null,
  acceptedByExecutionId: null,
  createdAt: 100,
  updatedAt: 200,
} as Execution

describe('agent logo in activity history views', () => {
  it('renders the agent brand logo in Run ActivityTimeline', () => {
    const events: DeliveryEvent[] = [
      {
        object: 'projects.delivery-event',
        id: 'dev_1',
        tenantId: 'tnt_1',
        projectId: 'prj_1',
        issueId: 'iss_1',
        runId: 'run_1',
        subjectType: 'execution',
        subjectId: 'agex_codex',
        stepId: null,
        briefId: null,
        executionId: 'agex_codex',
        reportId: null,
        eventType: 'execution.completed',
        actorType: 'execution',
        actorUserId: null,
        actorExecutionId: 'agex_codex',
        metadata: {},
        occurredAt: 1760000000,
        createdAt: 1760000000,
      },
      {
        object: 'projects.delivery-event',
        id: 'dev_2',
        tenantId: 'tnt_1',
        projectId: 'prj_1',
        issueId: 'iss_1',
        runId: 'run_1',
        subjectType: 'run',
        subjectId: 'run_1',
        stepId: null,
        briefId: null,
        executionId: null,
        reportId: null,
        eventType: 'run.created',
        actorType: 'user',
        actorUserId: 'usr_1',
        actorExecutionId: null,
        metadata: {},
        occurredAt: 1760000010,
        createdAt: 1760000010,
      },
    ]

    const { container } = render(
      <ActivityTimeline events={events} executions={[codexExecution]} />
    )
    const logos = container.querySelectorAll(
      '[data-slot="activity-agent-logo"]'
    )
    expect(logos).toHaveLength(1)
    expect(logos[0]?.querySelector('img')).not.toBeNull()
  })

  it('renders the agent brand logo and resolved name in ProjectActivityUnionView', () => {
    const items: ProjectActivityUnionItem[] = [
      {
        id: 'act_1',
        entityType: 'issue',
        entityId: 'iss_1',
        entityLabel: 'PROJ-125 · Agent logo',
        href: '/issues/iss_1',
        eventType: 'issue.status_changed',
        actorKind: 'agent',
        actorId: 'agex_codex',
        fromValue: 'todo',
        toValue: 'in-progress',
        field: 'status',
        metadata: {},
        createdAt: 1760000000,
      },
      {
        id: 'act_2',
        entityType: 'project',
        entityId: 'prj_1',
        entityLabel: 'PROJ · Projects',
        href: '/projects/prj_1',
        eventType: 'project.status_changed',
        actorKind: 'human',
        actorId: 'usr_1',
        fromValue: 'planned',
        toValue: 'active',
        field: 'status',
        metadata: {},
        createdAt: 1760000010,
      },
    ]

    const { container } = render(
      <ProjectActivityUnionView
        projectId="prj_1"
        items={items}
        nextCursor={null}
        hasMore={false}
        userLabels={{ usr_1: 'Rae' }}
        agentActors={{
          agex_codex: {
            label: 'GPT 5 · Codex',
            iconKey: 'harnesses/codex-cli',
            iconName: 'Codex',
          },
        }}
      />
    )

    expect(container.textContent).toContain('Agent · GPT 5 · Codex')
    const logos = container.querySelectorAll(
      '[data-slot="activity-agent-logo"]'
    )
    expect(logos).toHaveLength(1)
    expect(logos[0]?.querySelector('img')).not.toBeNull()
  })

  it('renders the agent brand logo in Global ActivityFeed and Project Overview ActivityList', () => {
    const feed = render(
      <ActivityFeed
        items={[
          {
            object: 'projects.activity',
            id: 'post:1',
            kind: 'post',
            subjectType: 'discussion',
            subjectId: 'disc_1',
            subjectLabel: 'Release notes',
            actorLabel: 'Claude Code · Owner: Rae',
            summary: 'Posted',
            createdAt: 1760000000,
          },
        ]}
        agentActors={{
          'post:1': {
            label: 'Claude Code',
            iconKey: 'harnesses/claude-code',
            iconName: 'Claude Code',
          },
        }}
        hrefBases={{
          project: '/projects',
          goal: '/goals',
          'work-item': '/issues',
          timesheet: '/time',
          'automation-run': '/settings/automation',
          discussion: '/projects',
        }}
        nextHref={null}
      />
    )
    expect(
      feed.container.querySelector('[data-slot="activity-agent-logo"] img')
    ).not.toBeNull()

    const list = render(
      <ActivityList
        events={[
          {
            id: 'ev_1',
            eventType: 'project.status_changed',
            actorType: 'agent',
            actorId: 'agex_codex',
            metadata: {},
            createdAt: 1760000000,
          },
        ]}
        memberLabels={{}}
        agentActors={{
          agex_codex: {
            label: 'GPT 5 · Codex',
            iconKey: 'harnesses/codex-cli',
            iconName: 'Codex',
          },
        }}
        now={1760000100}
      />
    )
    expect(list.container.textContent).toContain('GPT 5 · Codex')
    expect(
      list.container.querySelector('[data-slot="activity-agent-logo"] img')
    ).not.toBeNull()
  })

  it('resolves icons from metadata or label fallback and degrades cleanly for unknown agents', () => {
    expect(
      resolveActivityAgentIcon({ metadata: { harnessKey: 'claude-code' } })
    ).toEqual({
      iconKey: 'harnesses/claude-code',
      iconName: 'Claude Code',
    })
    expect(resolveActivityAgentIcon({ label: 'Agent · Gemini 3 Pro' })).toEqual(
      {
        iconKey: 'providers/google',
        iconName: 'Gemini 3 Pro',
      }
    )
    expect(resolveActivityAgentIcon({ label: 'Unknown Bot' })).toEqual({
      iconKey: null,
      iconName: 'Unknown Bot',
    })
  })

  it('scopes loadActivityAgentMap execution lookups to the requesting organization', async () => {
    retrieveExecution.mockImplementation(
      async (organizationId: string, id: string) =>
        organizationId === 'org_1' && id === 'agex_codex'
          ? { data: codexExecution, error: null }
          : { data: null, error: { code: 'projects/execution-not-found' } }
    )

    const org1Actors = await loadActivityAgentMap('org_1', [
      'agex_codex',
      'usr_1',
      'agex_codex',
    ])
    expect(retrieveExecution).toHaveBeenCalledTimes(1)
    expect(retrieveExecution).toHaveBeenCalledWith('org_1', 'agex_codex')
    expect(org1Actors.agex_codex).toMatchObject({
      iconKey: 'harnesses/codex-cli',
    })

    const org2Actors = await loadActivityAgentMap('org_2', ['agex_codex'])
    expect(retrieveExecution).toHaveBeenLastCalledWith('org_2', 'agex_codex')
    expect(org2Actors).toEqual({})
  })
})
