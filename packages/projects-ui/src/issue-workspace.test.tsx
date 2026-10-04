import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  IssueWorkspace,
  IssueWorkspaceMasthead,
  IssueWorkspaceBody,
  IssueWorkspaceMain,
  IssueWorkspaceInspector,
  IssueWorkspaceDetailsButton,
  IssueSectionNav,
} from './issue-workspace'

function viewport(matches: boolean) {
  vi.stubGlobal('matchMedia', () => ({
    matches,
    addEventListener() {},
    removeEventListener() {},
  }))
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
function workspace() {
  return (
    <IssueWorkspace>
      <IssueWorkspaceMasthead>
        <h1>Issue title</h1>
        <IssueWorkspaceDetailsButton />
        <IssueSectionNav />
      </IssueWorkspaceMasthead>
      <IssueWorkspaceBody>
        <IssueWorkspaceMain>Description</IssueWorkspaceMain>
        <IssueWorkspaceInspector>Assignee Ana</IssueWorkspaceInspector>
      </IssueWorkspaceBody>
    </IssueWorkspace>
  )
}
describe('Issue workspace', () => {
  it('keeps desktop content and inspector in distinct keyboard reachable regions', () => {
    viewport(true)
    render(workspace())
    expect(
      screen.getByRole('region', { name: 'Issue content' })
    ).toHaveAttribute('tabindex', '0')
    expect(
      screen.getByRole('complementary', { name: 'Issue details' })
    ).toHaveAttribute('tabindex', '0')
    expect(screen.getAllByText('Assignee Ana')).toHaveLength(1)
  })
  it('opens the same inspector contents in a Sheet on smaller screens', () => {
    viewport(false)
    render(workspace())
    expect(screen.queryByText('Assignee Ana')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Details' }))
    expect(
      screen.getByRole('dialog', { name: 'Issue details' })
    ).toBeInTheDocument()
    expect(screen.getAllByText('Assignee Ana')).toHaveLength(1)
  })
  it('exposes section anchors and omits inaccessible Delivery navigation', () => {
    render(<IssueSectionNav delivery={false} />)
    expect(
      screen.getByRole('navigation', { name: 'Issue sections' })
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'href',
      '#overview'
    )
    expect(
      screen.queryByRole('link', { name: 'Delivery' })
    ).not.toBeInTheDocument()
  })
})
