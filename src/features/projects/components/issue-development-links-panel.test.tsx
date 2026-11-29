import { render, screen } from '@testing-library/react'
import type { DevelopmentLink } from '@876/projects/contracts'
import { describe, expect, it, vi } from 'vitest'
import {
  IssueDevelopmentLinksPanel,
  groupDevelopmentLinks,
  tierLabel,
} from './issue-development-links-panel'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

function link(
  id: string,
  kind: DevelopmentLink['kind'],
  updatedAt: number,
  state: DevelopmentLink['state'] = null,
  tier: DevelopmentLink['tier'] = null,
  metadata: Record<string, unknown> | null = null
): DevelopmentLink {
  return {
    object: 'development-link',
    id,
    tenantId: 'tenant_1',
    workItemId: 'iss_1',
    kind,
    url: `https://github.com/876/repo/${id}`,
    label: id,
    externalId: id,
    state,
    runId: null,
    executionId: null,
    repositoryId: null,
    codePullRequestId: null,
    tier,
    referenceSource: null,
    metadata,
    createdAt: updatedAt,
    updatedAt,
  }
}

describe('IssueDevelopmentLinksPanel', () => {
  it('groups kinds and orders links newest first within each kind', () => {
    const groups = groupDevelopmentLinks([
      link('older', 'branch', 1),
      link('pr', 'pull-request', 2),
      link('newer', 'branch', 3),
    ])
    expect(
      groups.map((group) => [group.title, group.links.map((item) => item.id)])
    ).toEqual([
      ['Branches', ['newer', 'older']],
      ['Pull requests', ['pr']],
    ])
  })

  it('shows stored PR and deployment states with provider links', () => {
    render(
      <IssueDevelopmentLinksPanel
        links={[
          {
            ...link('pr', 'pull-request', 2, 'open'),
            metadata: { draft: true, checkSummary: '2 checks passed' },
          },
          link('release', 'deploy', 3, 'failed'),
        ]}
      />
    )
    expect(screen.getByText('Draft · 2 checks passed')).toBeInTheDocument()
    expect(screen.getByText('Failed')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /pr/i })).toHaveAttribute(
      'href',
      'https://github.com/876/repo/pr'
    )
  })

  it('translates link tiers to plain words', () => {
    expect(tierLabel('closing')).toBe('Closes issue')
    expect(tierLabel('non-closing')).toBe('Relates to issue')
    expect(tierLabel('relation')).toBe('Mentioned in comment')
    expect(tierLabel('skip')).toBe('Ignored')
    expect(tierLabel(null)).toBeNull()
  })

  it('renders branch actions, plain words tier labels and unlink note', () => {
    render(
      <IssueDevelopmentLinksPanel
        issueRef="PROJ-121"
        branchName="proj-121-branch"
        links={[
          link('b1', 'branch', 1, null, null, { targetBranch: 'main' }),
          link('c1', 'commit', 2, null, 'closing'),
        ]}
      />
    )

    expect(screen.getByRole('button', { name: 'Copy branch' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create branch' })).toBeInTheDocument()
    expect(
      screen.getByText(/Unlink sticks: manually unlinked items will not be re-linked on sync/i)
    ).toBeInTheDocument()
    expect(screen.getByText('Closes issue')).toBeInTheDocument()
    expect(screen.getByText('Target: main')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unlink b1' })).toBeInTheDocument()
  })
})
