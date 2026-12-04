/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type {
  Execution,
  IssueDeliveryProjection,
  Run,
} from '@876/projects/contracts'
import { afterEach, describe, expect, it } from 'vitest'

import { IssueDeliveryStrip } from './issue-delivery-strip.js'

const run = (status: Run['status'], result: Run['result'] = null) =>
  ({ id: `${status}-${result}`, status, result }) as Run
const execution = (status: Execution['status']) =>
  ({ id: status, status }) as Execution
const projection = (
  evidence: Partial<IssueDeliveryProjection['evidence']> = {}
) =>
  ({
    evidence: {
      openPullRequests: [],
      mergedPullRequests: [],
      verificationPassed: 0,
      verificationFailed: 0,
      ...evidence,
    },
  }) as unknown as IssueDeliveryProjection

const tile = (name: string) => screen.getByRole('region', { name })

afterEach(cleanup)

describe('IssueDeliveryStrip', () => {
  it('counts canceled apart from failed and links pull requests', () => {
    render(
      <IssueDeliveryStrip
        runs={[
          run('implementing'),
          run('completed', 'completed'),
          run('canceled', 'canceled'),
        ]}
        executions={[execution('running'), execution('canceled')]}
        executionRunCount={3}
        projection={projection({
          verificationPassed: 2,
          openPullRequests: ['https://example.test/acme/app/pull/7'],
        })}
      />
    )

    expect(tile('Runs')).toHaveTextContent('Failed0')
    expect(tile('Runs')).toHaveTextContent('Canceled1')
    expect(tile('Executions')).toHaveTextContent('Failed0')
    expect(tile('Executions')).toHaveTextContent('Canceled1')
    expect(tile('Verification checks')).toHaveTextContent('Passed2')
    expect(screen.getByRole('link', { name: /#7/ })).toHaveAttribute(
      'href',
      'https://example.test/acme/app/pull/7'
    )
  })

  it('collapses all-zero groups', () => {
    render(
      <IssueDeliveryStrip
        runs={[]}
        executions={[]}
        executionRunCount={0}
        projection={projection()}
      />
    )

    expect(screen.getByText('No Runs yet')).toBeInTheDocument()
    expect(screen.getByText('No executions yet')).toBeInTheDocument()
    expect(screen.getByText('No passed or failed checks')).toBeInTheDocument()
    expect(
      screen.getByText('No open or merged pull requests')
    ).toBeInTheDocument()
  })

  it('says numbers could not be loaded instead of showing zero', () => {
    render(
      <IssueDeliveryStrip
        runs={[]}
        executions={null}
        executionRunCount={0}
        projection={null}
      />
    )

    for (const name of ['Executions', 'Verification checks', 'Pull requests'])
      expect(tile(name)).toHaveTextContent('Could not be loaded')
  })
})
