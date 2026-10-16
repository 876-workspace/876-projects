import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { ActiveExecutionSummary } from '@876/projects/contracts'
import { liveWork } from '../live-fixtures'
import {
  AgentRow,
  HarnessChip,
  ReasoningChip,
  resolveReasoning,
} from './agent-row'

afterEach(cleanup)

function execution(
  overrides: Partial<ActiveExecutionSummary> = {}
): ActiveExecutionSummary {
  return { ...liveWork().activeExecutions[0]!, ...overrides }
}

describe('resolveReasoning', () => {
  it('prefers the runtime option over stored effort values', () => {
    expect(
      resolveReasoning(
        execution({
          reasoningEffort: 'low',
          runtimeConfiguration: {
            model: { modelKey: null, rawIdentifier: null },
            harness: { harnessKey: null, version: null },
            route: { routeKey: null, rawProfile: null },
            options: [
              {
                semanticKey: 'reasoning.effort',
                canonicalValue: 'high',
                effectiveValue: 'medium',
              },
            ],
          } as ActiveExecutionSummary['runtimeConfiguration'],
        })
      )
    ).toEqual({ label: 'High', unsupported: false })
  })

  it('reports missing effort as null and flags unsupported sources', () => {
    expect(resolveReasoning(execution())).toEqual({
      label: null,
      unsupported: false,
    })
    expect(
      resolveReasoning(
        execution({
          runtimeConfiguration: {
            model: { modelKey: null, rawIdentifier: null },
            harness: { harnessKey: null, version: null },
            route: { routeKey: null, rawProfile: null },
            options: [
              {
                semanticKey: 'reasoning.effort',
                source: 'unsupported',
              },
            ],
          } as ActiveExecutionSummary['runtimeConfiguration'],
        })
      )
    ).toEqual({ label: null, unsupported: true })
  })
})

describe('ReasoningChip', () => {
  it('fills one bar for Low and three with a strong tint for Max', () => {
    const { container, rerender } = render(<ReasoningChip effort="Low" />)
    const bars = Array.from(container.querySelectorAll('[aria-hidden] span'))
    expect(
      bars.filter((bar) => bar.className.includes('bg-fg-muted'))
    ).toHaveLength(1)
    expect(container.textContent).toContain('Low')

    rerender(<ReasoningChip effort="Max" />)
    const strong = Array.from(container.querySelectorAll('[aria-hidden] span'))
    expect(
      strong.filter((bar) => bar.className.includes('bg-warn'))
    ).toHaveLength(3)
  })
})

describe('AgentRow', () => {
  it('formats xhigh reasoning as XHigh with a strong chip', () => {
    render(
      <AgentRow
        execution={execution({ rawReasoningEffort: 'xhigh' })}
        now={1000}
      />
    )
    const chip = screen.getByTestId('agent-reasoning')
    expect(chip).toHaveTextContent('XHigh')
    expect(chip.className).toContain('bg-warn-soft')
    expect(
      screen.getByTestId('agent-identity').getAttribute('aria-label')
    ).toContain('XHigh reasoning')
  })

  it('shows the harness name in metadata and keeps the full model exact', () => {
    render(
      <AgentRow
        execution={execution({
          modelKey: null,
          rawModelIdentifier: 'Muse Spark 1.3 Contributor',
          modelName: null,
          harnessKey: 'muse-code',
          harnessName: 'Muse Code',
        })}
        now={1000}
      />
    )
    expect(screen.getByTestId('agent-model-name')).toHaveTextContent(
      'Muse Spark 1.3 Contributor'
    )
    expect(screen.getByTestId('agent-meta')).toHaveTextContent('Muse Code')
    expect(screen.getByTestId('agent-meta')).toHaveTextContent('Implementer')
  })

  it('places the executing count inside the identity group when provided', () => {
    const { rerender } = render(
      <AgentRow execution={execution()} now={1000} executingCount={2} />
    )
    const count = screen.getByTestId('agent-count')
    expect(count).toHaveTextContent('2')
    expect(count).toHaveAttribute('aria-label', '2 executing')
    expect(screen.getByTestId('agent-identity')).toContainElement(count)

    rerender(<AgentRow execution={execution()} now={1000} />)
    expect(screen.queryByTestId('agent-count')).toBeNull()
  })

  it('omits the runtime state when no dimensions are attached', () => {
    render(
      <AgentRow execution={execution({ runtime: undefined })} now={1000} />
    )
    expect(screen.queryByTestId('agent-runtime-state')).toBeNull()
  })

  it('shows repairing with the exact reason code', () => {
    render(
      <AgentRow
        execution={execution({
          runtime: {
            admission: 'repair_required',
            admissionReason: 'observer-not-attached',
            todoSource: 'native',
            enforcement: 'L1',
          },
        })}
        now={1000}
      />
    )
    const state = screen.getByTestId('agent-runtime-state')
    expect(state).toHaveTextContent('Repairing (observer-not-attached)')
    expect(
      screen.getByTestId('agent-identity').getAttribute('aria-label')
    ).toContain('Repairing, observer-not-attached')
  })

  it('shows blocked-external and no-signal truthfully', () => {
    const { rerender } = render(
      <AgentRow
        execution={execution({
          runtime: {
            admission: 'blocked_external',
            admissionReason: 'hook-untrusted',
            todoSource: 'native',
            enforcement: 'L1',
          },
        })}
        now={1000}
      />
    )
    expect(screen.getByTestId('agent-runtime-state')).toHaveTextContent(
      'Needs action (hook-untrusted)'
    )
    rerender(
      <AgentRow
        execution={execution({
          runtime: {
            admission: 'no_signal',
            admissionReason: 'external-runtime-unavailable',
            todoSource: 'unavailable',
            enforcement: 'L1',
          },
        })}
        now={1000}
      />
    )
    expect(screen.getByTestId('agent-runtime-state')).toHaveTextContent(
      'No signal (external-runtime-unavailable)'
    )
  })

  it('shows todo degradation without overriding healthy admission', () => {
    render(
      <AgentRow
        execution={execution({
          runtime: {
            admission: 'admitted',
            admissionReason: null,
            todoSource: 'degraded',
            enforcement: 'L1',
          },
        })}
        now={1000}
      />
    )
    expect(screen.getByTestId('agent-runtime-state')).toHaveTextContent(
      'Todos degraded'
    )
  })
})

describe('HarnessChip', () => {
  it('labels the logo with the harness name and live state', () => {
    render(
      <HarnessChip iconKey="harnesses/codex-cli" name="Codex" state="live" />
    )
    const chip = screen.getByRole('img', { name: 'Codex · Live' })
    expect(chip).toHaveAttribute('title', 'Codex · Live')
    expect(chip.querySelector('img')?.getAttribute('src')).toBe(
      '/harnesses/codex-cli.svg'
    )
  })

  it('uses a quiet dot without pulse when idle', () => {
    const { container } = render(
      <HarnessChip iconKey={null} name="Custom" state="idle" size="sm" />
    )
    const dot = container.querySelector('[aria-hidden="true"].absolute')
    expect(dot?.className).toContain('bg-fg-subtle')
    expect(dot?.className).not.toContain('animate-pulse')
  })
})
