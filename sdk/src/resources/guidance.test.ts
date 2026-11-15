import { describe, expect, it, vi } from 'vitest'
import { createProjectsClient } from '../client.js'
import { testCredential } from '../test-credential.js'

const sampleArtifact = {
  object: 'projects.guidance',
  id: 'gdnc_1',
  slug: 'rules/typescript',
  name: 'TypeScript',
  description: 'TS rules',
  kind: 'rule',
  ownerType: 'organization',
  ownerId: 'org_1',
  scopeType: 'organization',
  scopeId: 'org_1',
  organizationId: 'org_1',
  scopeKey: 'organization:org_1',
  locked: false,
  sourceMode: 'projects',
  protected: false,
  status: 'draft',
  managedBy: 'console',
  stableRevisionId: null,
  canaryRevisionId: null,
  createdAt: 100,
  updatedAt: 100,
} as const

const sampleRevision = {
  object: 'projects.guidance-revision',
  id: 'rev_1',
  guidanceId: 'gdnc_1',
  revision: 1,
  bodyMarkdown: '# TS',
  card: { summary: 'TS rules', rules: [] },
  applicability: {
    workIntents: [],
    roles: [],
    executionPatterns: [],
    harnesses: [],
    modelDevelopers: [],
    modelFamilies: [],
    models: [],
    projects: ['prj_1'],
    repositories: [],
    recoveryOnly: false,
    paths: [],
    tools: [],
    errorCodes: [],
  },
  enforcement: 'recommended',
  checksum: `sha256:${'a'.repeat(64)}`,
  source: 'console',
  changeSummary: 'Promoted',
  createdByUserId: 'usr_1',
  createdAt: 100,
} as const

describe('guidance SDK 14a helpers', () => {
  it('promote posts to /v1/organizations/:org/guidance/:id/promote', async () => {
    const mockFetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: { artifact: sampleArtifact, revision: sampleRevision },
          error: null,
        }),
        { status: 201, headers: { 'content-type': 'application/json' } }
      )
    )

    const client = createProjectsClient({
      baseUrl: 'http://projects.test',
      credential: testCredential().credential,
      fetch: mockFetch,
    })

    const result = await client.guidance.promote('org 1', 'gdnc/1')
    expect(result.error).toBeNull()
    expect(result.data?.artifact.slug).toBe('rules/typescript')
    expect(mockFetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org%201/guidance/gdnc%2F1/promote',
      expect.objectContaining({
        method: 'POST',
      })
    )
  })

  it('assignProjects and assignRepositories patch /applicability with the right fields', async () => {
    const mockFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: { drift: false, revision: sampleRevision },
            error: null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              drift: false,
              revision: {
                ...sampleRevision,
                revision: 2,
                applicability: {
                  ...sampleRevision.applicability,
                  repositories: ['repo_1'],
                },
              },
            },
            error: null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      )

    const client = createProjectsClient({
      baseUrl: 'http://projects.test',
      credential: testCredential().credential,
      fetch: mockFetch,
    })

    const projRes = await client.guidance.assignProjects('org_1', 'gdnc_1', [
      'prj_1',
      'prj_2',
    ])
    expect(projRes.error).toBeNull()
    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      'http://projects.test/v1/organizations/org_1/guidance/gdnc_1/applicability',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ projects: ['prj_1', 'prj_2'] }),
      })
    )

    const repoRes = await client.guidance.assignRepositories(
      'org_1',
      'gdnc_1',
      ['repo_1']
    )
    expect(repoRes.error).toBeNull()
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      'http://projects.test/v1/organizations/org_1/guidance/gdnc_1/applicability',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ repositories: ['repo_1'] }),
      })
    )
  })
})
