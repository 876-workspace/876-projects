/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Run } from '@876/projects/contracts'
import { RunSummary } from './run-summary.js'

function run(overrides?: Partial<Run>): Run {
  return {
    number: 3,
    title: 'Implement attribution',
    status: 'implementing',
    strategy: 'direct',
    startedAt: 1700000000,
    completedAt: null,
    baseBranch: 'main',
    workingBranch: 'feature/attribution',
    createdByUserId: 'usr_1',
    ...overrides,
  } as Run
}

function summary(runValue: Run, ownerLabel?: string | null) {
  return (
    <RunSummary
      run={runValue}
      issue={{ identifier: 'PROJ-607', title: 'Semantics' }}
      executions={[]}
      checks={[]}
      criteria={[]}
      reportCount={0}
      reportsHaveMore={false}
      now={1700000600}
      ownerLabel={ownerLabel}
    />
  )
}

describe('RunSummary', () => {
  it('shows the run owner by label', () => {
    render(summary(run(), 'Raheem'))
    expect(screen.getByText('Owner')).toBeInTheDocument()
    expect(screen.getByText('Raheem')).toBeInTheDocument()
  })

  it('never shows the owner id: unresolved reads as a former member', () => {
    const { rerender } = render(summary(run()))
    expect(screen.getByText('Former member')).toBeInTheDocument()
    expect(screen.queryByText('usr_1')).not.toBeInTheDocument()
    rerender(summary(run({ createdByUserId: null })))
    expect(screen.getByText('Not recorded')).toBeInTheDocument()
  })

  it('keeps run lifecycle state on the run header', () => {
    render(summary(run()))
    expect(
      screen.getByText('PROJ-607 · Implement attribution · attempt 3')
    ).toBeInTheDocument()
    expect(screen.getByText('implementing')).toBeInTheDocument()
  })
})
