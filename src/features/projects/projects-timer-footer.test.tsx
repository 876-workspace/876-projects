import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ProjectsTimerFooter } from './projects-timer-footer.js'

describe('ProjectsTimerFooter', () => {
  it('offers to start the timer when idle', async () => {
    const onStart = vi.fn()
    render(
      <ProjectsTimerFooter
        startedAt={null}
        onStart={onStart}
        onStop={() => {}}
        onDiscard={() => {}}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: /start timer/i }))

    expect(onStart).toHaveBeenCalledTimes(1)
  })

  it('keeps the project context visible while running', () => {
    render(
      <ProjectsTimerFooter
        startedAt={1788400000}
        contextLabel="Website rebuild"
        onStart={() => {}}
        onStop={() => {}}
        onDiscard={() => {}}
      />
    )

    expect(screen.getByText('Website rebuild')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Discard' })).toBeInTheDocument()
  })

  it('stops and discards through the host callbacks', async () => {
    const onStop = vi.fn()
    const onDiscard = vi.fn()
    render(
      <ProjectsTimerFooter
        startedAt={1788400000}
        onStart={() => {}}
        onStop={onStop}
        onDiscard={onDiscard}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(onStop).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(onDiscard).toHaveBeenCalledTimes(1)
  })
})
