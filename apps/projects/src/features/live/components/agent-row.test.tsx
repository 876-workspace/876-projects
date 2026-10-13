import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { ActiveExecutionSummary } from '@876/projects/contracts'
import { liveWork } from '../live-fixtures'
import { HarnessChip, ReasoningChip, resolveReasoning } from './agent-row'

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
