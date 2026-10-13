/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { ActiveExecutionSummary } from '@876/projects/contracts'
import { liveWork } from '../../live/live-fixtures'
import { AgentRow } from '../../live/components/agent-row'
import { LiveWorkRow } from '../home-dashboard'

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={typeof href === 'string' ? href : '#'}>{children}</a>
  ),
}))

const NOW = 1000

function execution(
  overrides: Partial<ActiveExecutionSummary> = {}
): ActiveExecutionSummary {
  const [base] = liveWork().activeExecutions
  return {
    ...base,
    modelKey: null,
    modelName: 'Muse Spark',
    harnessKey: null,
    harnessName: 'Muse Code',
    reasoningEffort: null,
    rawReasoningEffort: null,
    runtimeConfiguration: null,
    ...overrides,
  } as ActiveExecutionSummary
}

describe('AgentRow identity contract', () => {
  it('shows the harness logo and keeps the harness name visible as text', () => {
    render(<AgentRow execution={execution()} now={NOW} />)
    const chip = screen.getByRole('img', { name: 'Muse Code · Live' })
    expect(chip).toHaveAttribute('title', 'Muse Code · Live')
    expect(chip.querySelector('[aria-hidden]')).not.toBeNull()
    expect(screen.getByTestId('agent-meta')).toHaveTextContent('Muse Code')
  })

  it('formats raw model keys and keeps the full name in a tooltip', () => {
    render(
      <AgentRow execution={execution({ modelName: 'gpt-6.1-sol' })} now={NOW} />
    )
    const name = screen.getByTestId('agent-model-name')
    expect(name).toHaveTextContent('GPT 6.1 Sol')
    expect(name).toHaveAttribute('title', 'GPT 6.1 Sol')
    expect(screen.queryByText('gpt-6.1-sol')).not.toBeInTheDocument()
  })

  it('shows reasoning only when reported, runtime value first', () => {
    const { rerender } = render(<AgentRow execution={execution()} now={NOW} />)
    expect(screen.queryByTestId('agent-reasoning')).not.toBeInTheDocument()

    rerender(
      <AgentRow execution={execution({ reasoningEffort: 'high' })} now={NOW} />
    )
    expect(screen.getByTestId('agent-reasoning')).toHaveTextContent('High')

    rerender(
      <AgentRow
        execution={execution({
          reasoningEffort: 'low',
          runtimeConfiguration: {
            model: { modelKey: null, rawIdentifier: null },
            harness: { harnessKey: null, version: null },
            route: { routeKey: null, rawProfile: null },
            options: [
              {
                semanticKey: 'reasoning.effort',
                canonicalValue: 'max',
                effectiveValue: 'high',
              },
            ],
          } as ActiveExecutionSummary['runtimeConfiguration'],
        })}
        now={NOW}
      />
    )
    expect(screen.getByTestId('agent-reasoning')).toHaveTextContent('Max')
  })

  it('capitalizes the role from the execution record', () => {
    const { rerender } = render(<AgentRow execution={execution()} now={NOW} />)
    expect(screen.getByTestId('agent-identity')).toHaveTextContent(
      'Implementer'
    )
    expect(screen.queryByText('implementer')).not.toBeInTheDocument()

    rerender(
      <AgentRow execution={execution({ role: 'orchestrator' })} now={NOW} />
    )
    expect(screen.getByTestId('agent-identity')).toHaveTextContent(
      'Orchestrator'
    )
  })

  it('shows queued state without a live label', () => {
    render(<AgentRow execution={execution({ status: 'queued' })} now={NOW} />)
    expect(screen.getByTestId('agent-identity')).toHaveTextContent('Queued')
    expect(screen.queryByText('Live')).not.toBeInTheDocument()
  })

  it('keeps the activity age compact and non-wrapping', () => {
    render(<AgentRow execution={execution()} now={NOW} />)
    const age = screen.getByTestId('agent-activity-age')
    expect(age).toHaveTextContent('30s ago')
    expect(age.parentElement?.className).toContain('truncate')
  })
})

describe('LiveWorkRow redesign contract', () => {
  it('removes run counters, placeholders and duplicate titles, and shows harness text', () => {
    render(
      <ul>
        <LiveWorkRow item={liveWork()} now={NOW} />
      </ul>
    )
    expect(screen.queryByText(/Run #/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Step \d+ of \d+/)).not.toBeInTheDocument()
    expect(screen.queryByText('No cycle assigned')).not.toBeInTheDocument()
    expect(screen.queryByText('No Milestone')).not.toBeInTheDocument()
    expect(screen.getByTestId('agent-meta')).toHaveTextContent('Codex')
    expect(screen.getAllByText('Dashboard work')).toHaveLength(1)
    expect(screen.getByText('Projects')).toBeInTheDocument()
    expect(screen.queryByText('PROJ', { exact: true })).not.toBeInTheDocument()
    expect(screen.getByText('Implementing')).toBeInTheDocument()
    expect(screen.getByText('PROJ-1')).toBeInTheDocument()
  })

  it('renders the run embedded without a nested card surface', () => {
    const { container } = render(
      <ul>
        <LiveWorkRow item={liveWork()} now={NOW} />
      </ul>
    )
    const article = container.querySelector('article')!
    expect(article.className).not.toContain('rounded-')
    expect(article.className).not.toContain('border')
    expect(article.className).not.toContain('bg-surface')
  })

  it('shows a cycle chip only when a cycle is assigned', () => {
    const { rerender } = render(
      <ul>
        <LiveWorkRow item={liveWork()} now={NOW} />
      </ul>
    )
    expect(screen.queryByText('Sprint 12')).not.toBeInTheDocument()

    rerender(
      <ul>
        <LiveWorkRow
          item={liveWork({
            cycle: {
              id: 'cycle-1',
              number: 12,
              name: 'Sprint 12',
              startsAt: 1,
              endsAt: 2,
            },
          })}
          now={NOW}
        />
      </ul>
    )
    expect(screen.getByText('Sprint 12')).toBeInTheDocument()
  })

  it('renders countable rectangular blocks as the only progress indicator', () => {
    render(
      <ul>
        <LiveWorkRow
          item={liveWork({
            taskCounts: {
              total: 9,
              pending: 0,
              inProgress: 1,
              blocked: 0,
              completed: 8,
              canceled: 0,
              skipped: 0,
              failed: 0,
            },
          })}
          now={NOW}
        />
      </ul>
    )
    const bar = screen.getByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuemax', '9')
    expect(bar).toHaveAttribute('aria-valuenow', '8')
    expect(bar.querySelectorAll('[aria-hidden="true"]')).toHaveLength(9)
    expect(screen.getByText('8/9 · 1 active')).toBeInTheDocument()
  })

  it('summarizes true subagents as chips with live counts and overflow', () => {
    const orchestrator = {
      ...execution(),
      id: 'orchestrator-1',
      role: 'orchestrator' as const,
    }
    const children = Array.from({ length: 6 }, (_, index) => ({
      ...execution(),
      id: `child-${index}`,
      parentExecutionId: 'orchestrator-1',
    }))
    render(
      <ul>
        <LiveWorkRow
          item={liveWork({
            run: { ...liveWork().run!, executionPattern: 'orchestrated' },
            orchestrator,
            activeExecutions: [orchestrator, ...children],
          })}
          now={NOW}
        />
      </ul>
    )
    expect(screen.getByText('Subagents 6 · 6 live')).toBeInTheDocument()
    expect(screen.getByText('+2')).toBeInTheDocument()
    expect(screen.queryByText(/Subagents \(\d+\)/)).not.toBeInTheDocument()
  })

  it('hides the subagent summary for resumed replacement roots', () => {
    render(
      <ul>
        <LiveWorkRow
          item={liveWork({
            run: { ...liveWork().run!, executionPattern: 'continued' },
            activeExecutions: [
              { ...execution(), id: 'root-old', parentExecutionId: null },
              { ...execution(), id: 'root-new', parentExecutionId: null },
            ],
          })}
          now={NOW}
        />
      </ul>
    )
    expect(screen.queryByText(/Subagents/)).not.toBeInTheDocument()
  })

  it('keeps the executing count inside the agent identity group', () => {
    render(
      <ul>
        <LiveWorkRow item={liveWork()} now={NOW} />
      </ul>
    )
    const count = screen.getByTestId('agent-count')
    expect(count).toHaveTextContent('1')
    expect(count).toHaveAttribute('aria-label', '1 executing')
    expect(screen.getByTestId('agent-identity')).toContainElement(count)
  })
})
