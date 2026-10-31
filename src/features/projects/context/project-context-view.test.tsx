/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProjectContextView } from './project-context-view.js'
import type { SerializedEntity } from '@876/projects/types/software'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

const MOCK_ENTITY: SerializedEntity = {
  object: 'projects.software-entity',
  id: 'swent_1',
  tenantId: 'tnt_1',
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
  createdByUserId: 'usr_1',
  createdByExecutionId: null,
  archivedAt: null,
  createdAt: 1700000000,
  updatedAt: 1700000000,
}

describe('ProjectContextView', () => {
  afterEach(cleanup)

  it('renders software entities, verification states, and relations', () => {
    render(
      <ProjectContextView
        projectId="prj_1"
        entities={[
          {
            entity: MOCK_ENTITY,
            isPinned: true,
            detail: {
              entity: MOCK_ENTITY,
              relations: [
                {
                  id: 'rel_1',
                  fromEntityId: 'swent_1',
                  toEntityId: 'swent_2',
                  type: 'calls',
                  note: null,
                  relatedEntity: {
                    id: 'swent_2',
                    key: 'user-db',
                    name: 'User Database',
                  } as any,
                  createdAt: 1700000000,
                },
              ],
              links: [
                {
                  id: 'lnk_1',
                  tenantId: 'tnt_1',
                  entityId: 'swent_1',
                  subjectType: 'issue',
                  subjectId: 'ISS-123',
                  relation: 'implements',
                  docsStatus: null,
                  docsReason: null,
                  createdByUserId: 'usr_1',
                  createdByExecutionId: null,
                  createdAt: 1700000000,
                },
              ],
              bindings: [],
            },
          },
        ]}
        sources={[
          { id: 'src_1', key: 'github/repo', name: 'Primary Repo' },
        ]}
        canEdit={true}
      />
    )

    expect(screen.getByText('Auth Service')).toBeInTheDocument()
    expect(screen.getByText('auth-service')).toBeInTheDocument()
    expect(screen.getAllByText('Confirmed').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Primary Pinned Entities')).toBeInTheDocument()
    expect(screen.getByText('User Database')).toBeInTheDocument()
    expect(screen.getByText('ISS-123')).toBeInTheDocument()
    expect(screen.getByText('Primary Repo')).toBeInTheDocument()
  })

  it('shows inferred state for unverified entities', () => {
    const inferred = { ...MOCK_ENTITY, id: 'swent_2', verificationState: 'inferred' as const }
    render(
      <ProjectContextView
        projectId="prj_1"
        entities={[{ entity: inferred, isPinned: false }]}
        sources={[]}
        canEdit={false}
      />
    )

    expect(screen.getByText('Inferred')).toBeInTheDocument()
  })
})
