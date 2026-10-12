/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { ActiveExecutionSummary } from '@876/projects/contracts'
import { liveWork } from '../../live/live-fixtures'
import { AgentIdentity, LiveWorkRow } from '../home-dashboard'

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

describe('AgentIdentity responsive contract', () => {
  it('keeps both desktop and mobile branches with responsive classes', () => {
    render(<AgentIdentity execution={execution()} now={NOW} />)
    const desktop = screen.getByTestId('agent-identity-desktop')
    expect(desktop).toHaveClass('hidden')
    expect(desktop).toHaveClass('sm:flex')
    const mobile = screen.getByTestId('agent-identity-mobile')
    expect(mobile).toHaveClass('flex')
    expect(mobile).toHaveClass('sm:hidden')
  })

  it('shows the full model name on mobile without single-line truncate', () => {
    render(
      <AgentIdentity
        execution={execution({ modelName: 'Muse Spark (muse-spark)' })}
        now={NOW}
      />
    )
    const mobile = screen.getByTestId('agent-identity-mobile')
    const name = within(mobile).getByTestId('agent-model-name')
    expect(name).toHaveTextContent('Muse Spark (muse-spark)')
    expect(name).toHaveClass('line-clamp-2')
    expect(name.className.split(/\s+/)).not.toContain('truncate')
    expect(name).toHaveAttribute('title', 'Muse Spark (muse-spark)')
  })

  it('keeps harness name and icon visible on mobile', () => {
    render(<AgentIdentity execution={execution()} now={NOW} />)
    const mobile = screen.getByTestId('agent-identity-mobile')
    expect(within(mobile).getByTestId('agent-harness')).toHaveTextContent(
      'Muse Code'
    )
    const harnessRow = within(mobile).getByTestId('agent-harness').parentElement
    expect(harnessRow?.querySelector('[aria-hidden]')).not.toBeNull()
  })

  it('shows reasoning only when reported, runtime value first', () => {
    const { rerender } = render(
      <AgentIdentity execution={execution()} now={NOW} />
    )
    const mobile = () => screen.getByTestId('agent-identity-mobile')
    expect(
      within(mobile()).queryByTestId('agent-reasoning')
    ).not.toBeInTheDocument()

    rerender(
      <AgentIdentity
        execution={execution({ reasoningEffort: 'high' })}
        now={NOW}
      />
    )
    expect(within(mobile()).getByTestId('agent-reasoning')).toHaveTextContent(
      'High'
    )

    rerender(
      <AgentIdentity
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
    expect(within(mobile()).getByTestId('agent-reasoning')).toHaveTextContent(
      'Max'
    )
  })

  it('keeps role visible and labels the primary orchestrator', () => {
    const { rerender } = render(
      <AgentIdentity execution={execution()} now={NOW} />
    )
    const mobile = () => screen.getByTestId('agent-identity-mobile')
    expect(within(mobile()).getByTestId('agent-role')).toHaveTextContent(
      'implementer'
    )
    rerender(<AgentIdentity execution={execution()} now={NOW} primary />)
    expect(within(mobile()).getByTestId('agent-role')).toHaveTextContent(
      'Orchestrator'
    )
  })

  it('shows queued state without a live label', () => {
    render(
      <AgentIdentity execution={execution({ status: 'queued' })} now={NOW} />
    )
    const mobile = screen.getByTestId('agent-identity-mobile')
    expect(within(mobile).getByText('Queued')).toBeInTheDocument()
    expect(within(mobile).queryByText('Live')).not.toBeInTheDocument()
  })

  it('keeps the activity age compact and non-wrapping', () => {
    render(<AgentIdentity execution={execution()} now={NOW} />)
    const mobile = screen.getByTestId('agent-identity-mobile')
    const age = within(mobile).getByTestId('agent-activity-age')
    expect(age).toHaveClass('whitespace-nowrap')
    expect(age).toHaveTextContent('30 sec ago')
  })
})

describe('LiveWorkRow agent count', () => {
  it('stacks the agent count below the identity on mobile', () => {
    render(
      <ul>
        <LiveWorkRow item={liveWork()} now={NOW} />
      </ul>
    )
    const count = screen.getByTestId('agent-count')
    expect(count).toHaveTextContent('1 agent executing')
    expect(count.parentElement?.className.split(/\s+/)).toContain('flex-col')
  })
})
