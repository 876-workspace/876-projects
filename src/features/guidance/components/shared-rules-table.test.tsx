import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SharedRulesTable } from './shared-rules-table'
import type { OrganizationSharedRulesData, SharedRuleItem } from '../types'

const mockRefresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}))

const baseRule: SharedRuleItem = {
  id: 'g_1',
  slug: 'typescript-style',
  title: 'TypeScript conventions',
  kind: 'rule',
  scopeType: 'organization',
  scopeId: null,
  sourceMode: 'projects',
  status: 'published',
  revisionNumber: 3,
  projectIds: ['prj_1', 'prj_2'],
  repositoryIds: [],
  stats: { lines: 450, bytes: 12000, tokensEstimate: 3000 },
  large: true,
  repositoryStatuses: [],
}

const mirroredRule: SharedRuleItem = {
  id: 'g_mirror',
  slug: 'legacy-agents',
  title: 'Legacy AGENTS.md',
  kind: 'rule',
  scopeType: 'project',
  scopeId: 'prj_1',
  sourceMode: 'mirrored',
  status: 'published',
  revisionNumber: 1,
  projectIds: ['prj_1'],
  repositoryIds: [],
  stats: { lines: 80, bytes: 2000, tokensEstimate: 500 },
  large: false,
  repositoryStatuses: [],
}

function makeData(
  overrides: Partial<OrganizationSharedRulesData> = {}
): OrganizationSharedRulesData {
  return {
    sharedRules: [],
    mirroredRules: [],
    projects: [
      { id: 'prj_1', name: 'Platform Core', key: 'CORE' },
      { id: 'prj_2', name: 'Projects Web', key: 'WEB' },
    ],
    repositories: [{ id: 'repo_1', name: '876-projects' }],
    warningLines: 400,
    error: null,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('SharedRulesTable', () => {
  it('renders empty state when there are no shared rules', () => {
    render(<SharedRulesTable initialData={makeData()} canEdit />)

    expect(screen.getByText('No shared rules yet')).toBeInTheDocument()
    expect(screen.getByText('Applies to')).toBeInTheDocument()
    expect(screen.getByText('Repositories in sync')).toBeInTheDocument()
  })

  it('renders assigned Projects, size warning, Not checked status, and updates Applies to via picker', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: { drift: true } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    )

    render(
      <SharedRulesTable
        initialData={makeData({ sharedRules: [baseRule] })}
        canEdit
      />
    )

    expect(screen.getByText('TypeScript conventions')).toBeInTheDocument()
    expect(screen.getByText('Rule')).toBeInTheDocument()
    expect(screen.getByText('r3')).toBeInTheDocument()
    expect(screen.getByText('~3000 tokens')).toBeInTheDocument()
    expect(
      screen.getByText('Large: agents load this often')
    ).toBeInTheDocument()
    expect(screen.getByText('Not checked')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '2 Projects' }))
    expect(
      screen.getByText('Applies to — TypeScript conventions')
    ).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText(/Projects Web/i))
    fireEvent.click(screen.getByLabelText('876-projects'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/guidance/g_1/applicability',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({
            projects: ['prj_1'],
            repositories: ['repo_1'],
          }),
        })
      )
    })
    expect(
      screen.getByRole('button', { name: '1 Project, 1 repository' })
    ).toBeInTheDocument()
  })

  it('opens diff modal for edited repositories with sync command and propose-upstream action', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: { revisionNumber: 4 } }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      })
    )

    const driftedRule: SharedRuleItem = {
      ...baseRule,
      repositoryStatuses: [
        {
          repositoryId: 'repo_1',
          repositoryName: '876-projects',
          state: 'edited',
          expectedMarkdown: 'Use pnpm only.',
          observedMarkdown: 'Use pnpm only.\nRun eslint first.',
          revisionNumber: 3,
        },
      ],
    }

    render(
      <SharedRulesTable
        initialData={makeData({ sharedRules: [driftedRule] })}
        canEdit
      />
    )

    fireEvent.click(screen.getByRole('button', { name: '1 edited' }))
    expect(
      screen.getByText('typescript-style in 876-projects')
    ).toBeInTheDocument()
    expect(screen.getByText('Run eslint first.')).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: 'Keep 876 version (sync)' })
    )
    expect(screen.getByText('eight76 guidance sync')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Propose this edit' }))
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/guidance/g_1/propose-upstream',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            repositoryId: 'repo_1',
            repository: '876-projects',
            bodyMarkdown: 'Use pnpm only.\nRun eslint first.',
          }),
        })
      )
    })
    expect(
      screen.getByText(
        'Sent your edit of typescript-style as draft revision 4. A maintainer publishes it in 876 Projects.'
      )
    ).toBeInTheDocument()
  })

  it('promotes mirrored rules and handles slug collision errors', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Slug already exists.' }), {
          status: 409,
          headers: { 'content-type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ data: { artifact: { id: 'g_new' } } }),
          {
            status: 201,
            headers: { 'content-type': 'application/json' },
          }
        )
      )

    render(
      <SharedRulesTable
        initialData={makeData({ mirroredRules: [mirroredRule] })}
        canEdit
      />
    )

    const promoteBtn = screen.getByRole('button', {
      name: 'Promote to shared rule',
    })
    fireEvent.click(promoteBtn)

    expect(
      await screen.findByText('Slug already exists.')
    ).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: 'Promote to shared rule' })
    )

    await waitFor(() => {
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        '/api/guidance/g_mirror/promote',
        expect.objectContaining({ method: 'POST' })
      )
    })
    expect(
      await screen.findByText(
        'Promoted "Legacy AGENTS.md" to a shared rule draft.'
      )
    ).toBeInTheDocument()
  })
})
