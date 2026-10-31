import { render, screen } from '@testing-library/react'
import type { DevelopmentLink } from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'
import { IssueDevelopmentLinksPanel, groupDevelopmentLinks } from './issue-development-links-panel'

function link(id: string, kind: DevelopmentLink['kind'], updatedAt: number, state: DevelopmentLink['state'] = null): DevelopmentLink {
  return {
    object: 'development-link', id, tenantId: 'tenant_1', workItemId: 'iss_1',
    kind, url: `https://github.com/876/repo/${id}`, label: id, externalId: id,
    state, runId: null, executionId: null, repositoryId: null, codePullRequestId: null, tier: null, referenceSource: null, metadata: null,
    createdAt: updatedAt, updatedAt,
  }
}

describe('IssueDevelopmentLinksPanel', () => {
  it('groups kinds and orders links newest first within each kind', () => {
    const groups = groupDevelopmentLinks([
      link('older', 'branch', 1), link('pr', 'pull-request', 2), link('newer', 'branch', 3),
    ])
    expect(groups.map((group) => [group.title, group.links.map((item) => item.id)])).toEqual([
      ['Branches', ['newer', 'older']], ['Pull requests', ['pr']],
    ])
  })

  it('shows stored PR and deployment states with provider links', () => {
    render(<IssueDevelopmentLinksPanel links={[
      { ...link('pr', 'pull-request', 2, 'open'), metadata: { draft: true, checkSummary: '2 checks passed' } },
      link('release', 'deploy', 3, 'failed'),
    ]} />)
    expect(screen.getByText('Draft · 2 checks passed')).toBeInTheDocument()
    expect(screen.getByText('Failed')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /pr/i })).toHaveAttribute('href', 'https://github.com/876/repo/pr')
  })
})
