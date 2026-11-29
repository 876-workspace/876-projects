import { render, screen } from '@testing-library/react'
import { executionSchema, runTaskSchema } from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'
import { IssueAgentWorkSummary } from './issue-agent-work-summary'

describe('IssueAgentWorkSummary', () => {
  it('shows attributed agent work and only that execution’s assigned todos', () => {
    const execution = executionSchema.parse({
      object: 'projects.execution', id: 'agex_1', tenantId: 'tenant_1', runId: 'run_1',
      stepId: null, briefId: null, parentExecutionId: null, role: 'implementer',
      harnessKey: 'codex', harnessVersion: null, routeKey: null, rawProfile: null,
      modelKey: 'gpt-6-sol', rawModelIdentifier: null, reasoningEffort: null,
      rawReasoningEffort: null, status: 'running', startedAt: 100, finishedAt: null,
      exitCode: null, terminationReason: null, reportMarkdown: null, reportSummary: null,
      reportResult: null, accepted: false, createdAt: 100, updatedAt: 200,
    })
    const task = (id: string, assignedExecutionId: string, status: 'completed' | 'in-progress') => runTaskSchema.parse({
      object: 'projects.run-task', id, tenantId: 'tenant_1', projectId: 'project_1',
      issueId: 'iss_1', planId: null, goalKey: null, parentTaskId: null, key: null,
      title: id, description: '', status, position: 0, priority: 'medium', origin: 'agent',
      revision: 1, sourceRef: null, createdByUserId: null, createdByExecutionId: null,
      assignedExecutionId, blockingReason: null, startedAt: 100, completedAt: null,
      canceledAt: null, createdAt: 100, updatedAt: 200,
    })
    render(<IssueAgentWorkSummary executions={[execution]} tasks={[
      task('Finished setup', 'agex_1', 'completed'),
      task('Build panel', 'agex_1', 'in-progress'),
      task('Other worker', 'agex_2', 'in-progress'),
    ]} />)
    expect(screen.getByText(/2 todos · Build panel/)).toHaveTextContent('1 of 2 todos')
    expect(screen.queryByText(/Other worker/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View in Agents' })).toHaveAttribute('href', '/agents?session=agex_1')
    expect(screen.getByText(/GPT 6 Sol · Codex · implementer/)).toBeInTheDocument()
  })
})
