/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Execution } from '@876/projects/contracts'
import { BriefAttempts } from './brief-review'

afterEach(cleanup)

const exec = (id: string, createdAt: number) =>
  ({ id, status: 'completed', createdAt }) as Execution

describe('BriefAttempts', () => {

  it('does not claim "not reviewed" when reviews could not load', () => {
    render(<BriefAttempts executions={[exec('exec_1', 1)]} reviews={null} />)
    expect(screen.queryByText('not reviewed')).toBeNull()
    expect(screen.getByText('Review unavailable')).toBeVisible()
  })
})
