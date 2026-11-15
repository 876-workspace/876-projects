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

  it('fetches repository guidance, proposes upstream edits, and records standards checks', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              organizationId: 'org_1',
              repositoryId: 'repo_1',
              channel: 'canary',
              files: [
                {
                  guidanceId: 'gdnc_1',
                  slug: 'versions',
                  kind: 'rule',
                  scopeType: 'organization',
                  scopeId: 'org_1',
                  channel: 'canary',
                  revisionId: 'gdrv_4',
                  revision: 4,
                  targetPath: '.agents/rules/versions.md',
                  body: '# Versions\nStay on v0.\n',
                  sha256: 'abc123',
                  applicability: sampleRevision.applicability,
                },
              ],
            },
            error: null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              artifact: sampleArtifact,
              revision: { ...sampleRevision, revision: 5 },
            },
            error: null,
          }),
          { status: 201, headers: { 'content-type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              id: 'ver_1',
              repositoryId: 'repo_1',
              result: 'clean',
              status: 'passed',
              findingCount: 0,
              verifiedAt: 1700000000,
            },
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

    const listRes = await client.guidance.forRepository('org_1', {
      repository: 'git@github.com:org/repo.git',
      channel: 'canary',
    })
    expect(listRes.error).toBeNull()
    expect(listRes.data?.files[0]?.targetPath).toBe('.agents/rules/versions.md')
    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      'http://projects.test/v1/organizations/org_1/guidance/for-repository?repository=git%40github.com%3Aorg%2Frepo.git&channel=canary',
      expect.objectContaining({ method: 'GET' })
    )

    const propRes = await client.guidance.proposeUpstream('org_1', 'gdnc_1', {
      body: '# Versions\nUpdated locally.\n',
      repository: 'git@github.com:org/repo.git',
    })
    expect(propRes.error).toBeNull()
    expect(propRes.data?.revision.revision).toBe(5)
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      'http://projects.test/v1/organizations/org_1/guidance/gdnc_1/proposals',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          body: '# Versions\nUpdated locally.\n',
          repository: 'git@github.com:org/repo.git',
        }),
      })
    )

    const checkRes = await client.guidance.recordStandardsCheck(
      'org_1',
      'repo_1',
      {
        result: 'clean',
        findings: [],
        lock: {
          organization: 'org_1',
          generatedAt: '2026-11-15T18:00:00.000Z',
          files: [],
        },
      }
    )
    expect(checkRes.error).toBeNull()
    expect(checkRes.data?.status).toBe('passed')
    expect(mockFetch).toHaveBeenNthCalledWith(
      3,
      'http://projects.test/v1/organizations/org_1/repositories/repo_1/standards-checks',
      expect.objectContaining({ method: 'POST' })
    )
  })
})
