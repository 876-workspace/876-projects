/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { PresenceExecution, PresenceTodo } from './types'
import { LiveTodos } from './live-todos'

describe('LiveTodos', () => {
  it('shows unfinished work as pending when its execution ends', () => {
    const todos = [{ id: 't_1', title: 'Prepare records', status: 'in-progress', rank: 0 }] as PresenceTodo[]
    const owner = { state: 'live' } as PresenceExecution
    const view = render(<LiveTodos owner={owner} todos={todos} />)
    expect(within(screen.getByRole('region', { name: 'Todos' })).getByRole('listitem'))
      .toHaveAttribute('data-status', 'in-progress')
    view.rerender(<LiveTodos owner={{ ...owner, state: 'ended' }} todos={todos} />)
    expect(screen.getByText('Stopped before all steps were finished.')).toBeVisible()
    expect(within(screen.getByRole('region', { name: 'Todos' })).getByRole('listitem'))
      .toHaveAttribute('data-status', 'pending')
    expect(todos[0]?.status).toBe('in-progress')
  })
})
