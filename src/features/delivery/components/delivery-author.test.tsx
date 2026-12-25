/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Execution } from '@876/projects/contracts'
import { DeliveryAuthor } from './delivery-author.js'

function execution(): Execution {
  return {
    modelKey: null,
    rawModelIdentifier: 'Test Model',
    modelProviderKey: null,
    harnessKey: null,
    routeKey: null,
    role: 'implementer',
  } as Execution
}

describe('DeliveryAuthor', () => {
  it('shows AI attribution together with the accountable user', async () => {
    render(
      <DeliveryAuthor
        execution={execution()}
        executionId="agex_1"
        userId="usr_1"
        userLabels={{ usr_1: 'Ada' }}
      />
    )
    expect(screen.queryByText('Test Model')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /via/ }))
    expect(await screen.findByText('Test Model')).toBeInTheDocument()
    expect(screen.getByText('Ada')).toBeInTheDocument()
  })
})
