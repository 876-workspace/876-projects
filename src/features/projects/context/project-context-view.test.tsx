/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProjectContextView } from './project-context-view.js'
import type { SerializedEntity } from '@876/projects'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

const MOCK_ENTITY: SerializedEntity = {
  object: 'projects.software-entity',
  id: 'swent_1',
  projectId: 'prj_1',
  key: 'auth-service',
  name: 'Auth Service',
  aliases: [],
  kind: 'service',
  profile: 'generic',
  summary: 'Handles authentication and token issuance',
  lifecycle: 'active',
  docDepth: 'stub',
  reviewState: 'accepted',
  origin: 'manual',
  evidenceSource: 'human',
  confidence: 'high',
  verificationState: 'confirmed',
  parentEntityId: null,
  docPageId: null,
  attributes: null,
  clientVisible: false,
  revision: 1,
  archivedAt: null,
  createdAt: 1700000000,
  updatedAt: 1700000000,
}

const DETAIL = {
  entity: MOCK_ENTITY,
  relations: [
    {
      id: 'rel_1',
      fromEntityId: 'swent_1',
      toEntityId: 'swent_2',
      type: 'calls',
      note: null,
      relatedEntity: { id: 'swent_2', key: 'user-db', name: 'User Database' },
      createdAt: 1700000000,
    },
  ],
  links: [
    {
      id: 'lnk_1',
      subjectType: 'issue',
      subjectId: 'iss_1',
      relation: 'implements',
      verificationState: 'inferred',
      title: 'ISS-123 Rotate keys',
      createdAt: 1700000000,
    },
    {
      id: 'lnk_2',
      subjectType: 'run',
      subjectId: 'run_1',
      relation: 'touched',
      verificationState: 'confirmed',
      title: 'Run #4 Rotate keys',
      createdAt: 1700000000,
    },
  ],
  docs: [{ id: 'doc_1', key: 'auth/overview', title: 'Auth overview' }],
  bindings: [],
}

describe('ProjectContextView', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('renders entities without fetching detail until expanded', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ data: DETAIL }),
    }))
    vi.stubGlobal('fetch', fetchMock)
    render(
      <ProjectContextView
        projectId="prj_1"
        entities={[{ entity: MOCK_ENTITY, pinId: 'pin_1' }]}
        sources={[{ id: 'src_1', key: 'github/repo', name: 'Primary Repo' }]}
        canEdit={true}
      />
    )
    expect(screen.getByText('Auth Service')).toBeInTheDocument()
    expect(screen.getByText('Primary Pinned Entities')).toBeInTheDocument()
    expect(screen.getByText('Primary Repo')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /show relations/i }))
    expect(await screen.findByText('User Database')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('shows link titles, hrefs, docs and per-link verification state', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ data: DETAIL }) }))
    )
    render(
      <ProjectContextView
        projectId="prj_1"
        entities={[{ entity: MOCK_ENTITY, pinId: null }]}
        sources={[]}
        canEdit={false}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /show relations/i }))
    const issue = await screen.findByRole('link', {
      name: 'ISS-123 Rotate keys',
    })
    expect(issue).toHaveAttribute('href', '/issues/iss_1')
    expect(screen.queryByText('iss_1')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Auth overview' })).toHaveAttribute(
      'href',
      '/projects/prj_1/docs/auth/overview'
    )
    // Entity badge says Confirmed; the inferred link must say Inferred.
    expect(screen.getAllByText('Inferred')).toHaveLength(1)
    expect(screen.getAllByText('Confirmed').length).toBeGreaterThanOrEqual(2)
  })

  it('pins and unpins through the resource-pin routes', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ data: {} }),
    }))
    vi.stubGlobal('fetch', fetchMock)
    const { rerender } = render(
      <ProjectContextView
        projectId="prj_1"
        entities={[{ entity: MOCK_ENTITY, pinId: null }]}
        sources={[]}
        canEdit={true}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Pin Auth Service' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ]
    expect(url).toBe('/api/projects/prj_1/resource-pins')
    expect(JSON.parse(String(init.body))).toMatchObject({
      kind: 'internal',
      targetType: 'software-entity',
      targetId: 'swent_1',
    })
    rerender(
      <ProjectContextView
        projectId="prj_1"
        entities={[{ entity: MOCK_ENTITY, pinId: 'pin_9' }]}
        sources={[]}
        canEdit={true}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Unpin Auth Service' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    const [removeUrl, removeInit] = fetchMock.mock.calls[1] as unknown as [
      string,
      RequestInit,
    ]
    expect(removeUrl).toBe('/api/projects/prj_1/resource-pins/pin_9')
    expect(removeInit.method).toBe('DELETE')
  })

  it('shows inferred state for unverified entities', () => {
    const inferred = {
      ...MOCK_ENTITY,
      id: 'swent_2',
      verificationState: 'inferred' as const,
    }
    render(
      <ProjectContextView
        projectId="prj_1"
        entities={[{ entity: inferred, pinId: null }]}
        sources={[]}
        canEdit={false}
      />
    )
    expect(screen.getByText('Inferred')).toBeInTheDocument()
  })
})
