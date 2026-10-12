/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { AgentExecution } from '@876/projects/contracts'
import { DeliveryAuthor } from './delivery-author'

function execution(): AgentExecution {
  return {
    modelKey: null,
    rawModelIdentifier: 'Test Model',
    modelProviderKey: null,
    harnessKey: null,
    routeKey: null,
    role: 'implementer',
  } as AgentExecution
}

describe('DeliveryAuthor', () => {
  it('shows AI attribution together with the accountable user', () => {
    render(
      <DeliveryAuthor
        execution={execution()}
        executionId="agex_1"
        userId="usr_1"
        userLabels={{ usr_1: 'Ada' }}
      />
    )
    expect(screen.getByText('Test Model')).toBeInTheDocument()
    expect(screen.getByText('Ada')).toBeInTheDocument()
  })

  it('shows AI attribution alone when no user is recorded', () => {
    render(
      <DeliveryAuthor
        execution={execution()}
        executionId="agex_1"
        userId={null}
      />
    )
    expect(screen.getByText('Test Model')).toBeInTheDocument()
    expect(screen.queryByText('Author not recorded')).not.toBeInTheDocument()
  })

  it('shows the user alone for human-authored revisions', () => {
    render(
      <DeliveryAuthor
        execution={null}
        executionId={null}
        userId="usr_1"
        userLabels={{ usr_1: 'Ada' }}
      />
    )
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.queryByText('Author not recorded')).not.toBeInTheDocument()
  })

  it('links an unresolved execution next to the known user', () => {
    render(
      <DeliveryAuthor
        execution={null}
        executionId="agex_1"
        userId="usr_1"
        userLabels={{ usr_1: 'Ada' }}
      />
    )
    expect(
      screen.getByRole('link', { name: 'View author execution' })
    ).toHaveAttribute('href', '/delivery/executions/agex_1')
    expect(screen.getByText('Ada')).toBeInTheDocument()
  })

  it('reports only a fully unattributed revision as not recorded', () => {
    render(<DeliveryAuthor execution={null} executionId={null} userId={null} />)
    expect(screen.getByText('Author not recorded')).toBeInTheDocument()
  })
})
