/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { IssueRefRow, RailSection, stateDotClass } from './issue-rail'

describe('RailSection', () => {
  it('keeps closed content hidden and toggles each section independently', () => {
    render(
      <>
        <RailSection title="Work" summary="1 of 2 done">
          <button>Child issue</button>
        </RailSection>
        <RailSection title="Schedule" summary="Not scheduled">
          <button>Edit schedule</button>
        </RailSection>
      </>
    )
    const work = screen.getByRole('button', { name: /Work.*1 of 2 done/ })
    const schedule = screen.getByRole('button', {
      name: /Schedule.*Not scheduled/,
    })
    expect(work).toHaveAttribute('aria-expanded', 'false')
    expect(
      screen.queryByRole('button', { name: 'Child issue' })
    ).not.toBeInTheDocument()
    fireEvent.click(work)
    expect(
      screen.getByRole('button', { name: 'Child issue' })
    ).toBeInTheDocument()
    expect(schedule).toHaveAttribute('aria-expanded', 'false')
  })

  it('opens by default when requested', () => {
    render(
      <RailSection title="Relationships" defaultOpen>
        <span>Linked item</span>
      </RailSection>
    )
    expect(
      screen.getByRole('button', { name: 'Relationships' })
    ).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Linked item')).toBeInTheDocument()
  })
})

describe('IssueRefRow', () => {
  it('keeps the issue state available as text to assistive technology', () => {
    render(
      <IssueRefRow
        identifier="PROJ-2"
        title="Ship the fix"
        href="/issues/PROJ-2"
        stateCategory="in-progress"
        stateName="In progress"
      />
    )
    expect(screen.getByLabelText('In progress')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'PROJ-2' })).toHaveAttribute(
      'href',
      '/issues/PROJ-2'
    )
    expect(screen.getByRole('link', { name: 'Ship the fix' })).toHaveAttribute(
      'title',
      'Ship the fix'
    )
  })

  it('uses the waiting color override and neutral unknown fallback', () => {
    expect(stateDotClass('completed', true)).toBe('bg-warning')
    expect(stateDotClass('unknown')).toBe('bg-muted-foreground/60')
  })
})
