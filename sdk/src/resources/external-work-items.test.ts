import { describe, expect, it, vi } from 'vitest'
import { formalIssueDocumentSchema } from '../formal-issue.js'
import { testCredential } from '../test-credential.js'
vi.mock('server-only', () => ({}))
import { createProjectsClient } from '../client.js'
const document = formalIssueDocumentSchema.parse({
  type: 'feature',
  title: 'Add exports',
  summary: 'Export invoices.',
})
const link = {
  object: 'external-work-item-link',
  id: 'extwi_1',
  tenantId: 'tenant1',
  workItemId: 'iss1',
  provider: 'github',
  kind: 'issue',
  repositoryId: 'repo1',
  repository: 'org/repo',
  externalId: '900',
  externalNumber: 42,
  externalNodeId: 'node1',
  url: 'https://github.com/org/repo/issues/42',
  titleSnapshot: document.title,
  externalType: 'Feature',
  externalState: 'closed',
  publicationToken: null,
  renderedBodyHash: null,
  formalDocument: document,
  origin: 'linked-existing',
  availability: 'available',
  externalUpdatedAt: 1,
  lastSyncedAt: 1,
  createdAt: 1,
  updatedAt: 1,
}
function setup(data: unknown) {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
    new Response(JSON.stringify({ data, error: null }), {
      headers: { 'content-type': 'application/json' },
    })
  )
  const client = createProjectsClient({
    baseUrl: 'https://projects.test',
    credential: testCredential().credential,
    fetch,
  })
  return { client, fetch }
}
describe('external work item typed transport', () => {
  it('encodes org, work item and relationship segments and preserves independent state', async () => {
    const { client, fetch } = setup(link)
    const result = await client.externalWorkItems.refresh(
      'org/1',
      'PROJ/1',
      'extwi/1',
      'actor1'
    )
    expect(result.data?.externalState).toBe('closed')
    expect(fetch.mock.calls[0][0]).toBe(
      'https://projects.test/v1/organizations/org%2F1/issues/PROJ%2F1/github/extwi%2F1/refresh'
    )
    expect(JSON.parse(fetch.mock.calls[0][1]?.body as string)).toEqual({
      actorUserId: 'actor1',
    })
  })
  it('sends reviewed formal document without internal description to publish', async () => {
    const { client, fetch } = setup({ link, warnings: [], recovered: true })
    expect(
      (
        await client.externalWorkItems.publish('org1', 'PROJ-1', {
          document,
          repositoryId: 'repo1',
        })
      ).data?.recovered
    ).toBe(true)
    expect(JSON.parse(fetch.mock.calls[0][1]?.body as string)).toEqual({
      document,
      repositoryId: 'repo1',
    })
  })
  it('sends the optional GitHub filter through the existing issue list contract', async () => {
    const { client, fetch } = setup({
      object: 'list',
      data: [],
      has_more: false,
      total_count: 0,
      url: '/issues',
    })
    await client.issues.list('org1', { github: 'closed' })
    expect(fetch.mock.calls[0][0]).toContain('?github=closed')
  })
})
