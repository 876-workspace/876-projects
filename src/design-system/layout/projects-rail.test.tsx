/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ProjectsIssueRefRow, ProjectsRailSection } from './projects-rail.js'

afterEach(cleanup)

describe('ProjectsRailSection', () => {
  it('toggles open state from the heading button', () => {
    render(
      <ProjectsRailSection title="Work" summary="2 of 3 done">
        <p>Panel body</p>
      </ProjectsRailSection>
    )

    const toggle = screen.getByRole('button', { name: /Work/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('2 of 3 done')).toBeInTheDocument()

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Panel body')).toBeVisible()
  })

  it('starts open when defaultOpen is set', () => {
    render(
      <ProjectsRailSection title="Work" defaultOpen>
        <p>Panel body</p>
      </ProjectsRailSection>
    )

    expect(screen.getByRole('button', { name: /Work/ })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
  })
})

describe('ProjectsIssueRefRow', () => {
  it('renders the state dot, identifier, and title links', () => {
    render(
      <ProjectsIssueRefRow
        identifier="PROJ-12"
        title="Fix the redirect"
        href="/issues/PROJ-12"
        stateCategory="in-progress"
        stateName="In Progress"
      />
    )

    expect(screen.getByRole('img', { name: 'In Progress' })).toBeInTheDocument()
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(2)
    expect(links[0]).toHaveAttribute('href', '/issues/PROJ-12')
    expect(screen.getByText('Fix the redirect')).toBeInTheDocument()
  })

  it('fires onRemove from the remove button', () => {
    const onRemove = vi.fn()
    render(
      <ProjectsIssueRefRow
        identifier="PROJ-12"
        title="Fix the redirect"
        href="/issues/PROJ-12"
        stateCategory="todo"
        onRemove={onRemove}
      />
    )

    fireEvent.click(
      screen.getByRole('button', { name: 'Remove relationship to PROJ-12' })
    )
    expect(onRemove).toHaveBeenCalledTimes(1)
  })
})
