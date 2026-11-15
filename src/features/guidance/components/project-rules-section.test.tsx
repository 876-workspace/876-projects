import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ProjectRulesSection } from './project-rules-section'
import type { ProjectRulesData } from '../types'

const mockRefresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}))

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ProjectRulesSection', () => {
  it('renders empty state when no rules apply to the Project', () => {
    const empty: ProjectRulesData = {
      rules: [],
      repositoryTotals: [],
      warningLines: 400,
      error: null,
    }

    render(<ProjectRulesSection initialData={empty} canEdit />)
    expect(screen.getByText('No rules or skills apply yet')).toBeInTheDocument()
  })

  it('lists sources, token sizes, per-repository totals, and promote action for mirrored files', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: { artifact: { id: 'g_new' } } }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      })
    )

    const data: ProjectRulesData = {
      rules: [
        {
          id: 'g_org',
          slug: 'org-rules',
          title: 'Org architecture',
          kind: 'rule',
          source: 'organization',
          sourceDetail: null,
          revisionNumber: 2,
          stats: { lines: 120, bytes: 3200, tokensEstimate: 800 },
          large: false,
          canPromote: false,
          repositoryIds: [],
        },
        {
          id: 'g_team',
          slug: 'team-skill',
          title: 'API release skill',
          kind: 'skill',
          source: 'team',
          sourceDetail: 'Platform',
          revisionNumber: 1,
          stats: { lines: 450, bytes: 14000, tokensEstimate: 3500 },
          large: true,
          canPromote: false,
          repositoryIds: ['repo_1'],
        },
        {
          id: 'g_mirrored',
          slug: 'mirrored-agents',
          title: 'AGENTS.md',
          kind: 'rule',
          source: 'mirrored',
          sourceDetail: null,
          revisionNumber: 1,
          stats: { lines: 60, bytes: 1600, tokensEstimate: 400 },
          large: false,
          canPromote: true,
          repositoryIds: ['repo_1'],
        },
      ],
      repositoryTotals: [
        {
          repositoryId: 'repo_1',
          repositoryName: '876-projects',
          ruleCount: 3,
          tokensEstimate: 4700,
          lines: 630,
          large: true,
        },
      ],
      warningLines: 400,
      error: null,
    }

    render(<ProjectRulesSection initialData={data} canEdit />)

    expect(screen.getByText('Organization shared')).toBeInTheDocument()
    expect(screen.getByText('Team (Platform)')).toBeInTheDocument()
    expect(screen.getByText('Mirrored archive')).toBeInTheDocument()
    expect(screen.getByText('~800 tokens')).toBeInTheDocument()
    expect(screen.getByText('~4700 tokens')).toBeInTheDocument()
    expect(screen.getAllByText('Large: agents load this often')).toHaveLength(2)

    fireEvent.click(
      screen.getByRole('button', { name: 'Promote to shared rule' })
    )
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/guidance/g_mirrored/promote',
        expect.objectContaining({ method: 'POST' })
      )
    })
    expect(
      await screen.findByText('Promoted "AGENTS.md" to a shared rule draft.')
    ).toBeInTheDocument()
  })
})
