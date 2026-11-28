// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import type { Comment, IssueEvent } from '@876/projects/contracts'
import { describe, expect, it, vi } from 'vitest'
import { IssueComments } from './issue-comments.js'

const comment: Comment = {
  object: 'projects.comment', id: 'c1', tenantId: 't1', issueId: 'i1',
  authorUserId: 'u1', body: 'A comment', createdAt: 200, updatedAt: 200,
}
const event: IssueEvent = {
  object: 'projects.issue-event', id: 'e1', issueId: 'i1', actorType: 'agent',
  actorId: 'agex_1', actorUserId: null, type: 'created', fromValue: null,
  toValue: null, createdAt: 100,
}

describe('issue timeline', () => {
  it('renders events before comments, shows agent brand logos, and places the composer last', () => {
    const { container } = render(
      <IssueComments
        events={[
          event,
          {
            ...event,
            id: 'e2',
            actorType: 'user',
            actorId: 'u2',
            actorUserId: 'u2',
            type: 'priority-changed',
            toValue: 'high',
            createdAt: 150,
          },
        ]}
        comments={[comment]}
        agentLabels={{ agex_1: 'Codex' }}
        userLabels={{ u1: 'Rae', u2: 'Ada' }}
        onCreateComment={vi.fn()}
      />
    )
    const section = screen.getByRole('region', { name: 'Timeline' })
    expect(section.textContent).toContain('Agent · Codex')
    expect(section.textContent).toContain('Ada changed priority to high')
    expect(section.textContent?.indexOf('created this issue')).toBeLessThan(section.textContent?.indexOf('A comment') ?? 0)
    expect(section.textContent?.indexOf('A comment')).toBeLessThan(section.textContent?.indexOf('Add a comment') ?? 0)
    expect(screen.getByText('Rae')).toBeInTheDocument()

    const logos = container.querySelectorAll('[data-slot="activity-agent-logo"]')
    expect(logos).toHaveLength(1)
    expect(logos[0]?.querySelector('img')).not.toBeNull()
  })

  it('uses loaded agentActors attribution for the logo and label', () => {
    const { container } = render(
      <IssueComments
        events={[event]}
        comments={[]}
        agentActors={{
          agex_1: {
            label: 'Claude Sonnet · Claude Code',
            iconKey: 'harnesses/claude-code',
            iconName: 'Claude Code',
          },
        }}
        onCreateComment={vi.fn()}
      />
    )
    expect(screen.getByRole('region', { name: 'Timeline' }).textContent).toContain(
      'Agent · Claude Sonnet · Claude Code'
    )
    const logoImg = container.querySelector(
      '[data-slot="activity-agent-logo"] img'
    )
    expect(logoImg).not.toBeNull()
  })
})
