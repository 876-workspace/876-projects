import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../request.js', () => ({ request: vi.fn() }))
vi.mock('../credential-headers.js', () => ({
  credentialHeaders: vi.fn(async () => ({
    data: { 'x-876-service-token': 'token' },
    error: null,
  })),
}))
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import {
  planArtifactDetailSchema,
  planArtifactListSchema,
  planArtifactResolveSchema,
  planArtifactSchema,
  planArtifactUploadSessionSchema,
  planArtifactVersionSchema,
} from '../plan-artifacts.js'
import { createPlanArtifactsResource } from './plan-artifacts.js'

const resource = createPlanArtifactsResource(
  buildRuntime({
    baseUrl: 'https://api.example',
    credential: testCredential().credential,
  })
)
const mock = vi.mocked(request)

const ARTIFACT = {
  object: 'projects.plan-artifact',
  id: 'art_abcdefgh',
  organizationId: 'org_1',
  projectId: 'prj_1',
  title: 'Viz',
  description: '',
  status: 'active',
  currentVersion: 1,
  versionCount: 1,
  authorUserId: 'usr_1',
  authorExecutionId: null,
  createdAt: 1787767200,
  updatedAt: 1787767200,
}

beforeEach(() => mock.mockReset())

describe('Plan artifact transport', () => {
  it('creates artifacts under the project scope', async () => {
    await resource.create('org 1', 'prj/1', { title: 'Viz' })
    expect(mock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org%201/projects/prj%2F1/plan-artifacts',
        body: { title: 'Viz' },
        signal: undefined,
      },
      planArtifactSchema
    )
  })

  it('lists with bounded cursors and retrieves details with versions', async () => {
    await resource.list('org_1', 'prj_1', {
      limit: 5,
      starting_after: 'art_0',
    })
    expect(mock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/plan-artifacts?limit=5&starting_after=art_0',
        signal: undefined,
      },
      planArtifactListSchema
    )
    await resource.retrieve('org_1', 'prj_1', 'art/1')
    expect(mock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/plan-artifacts/art%2F1',
        signal: undefined,
      },
      planArtifactDetailSchema
    )
  })

  it('opens uploads with the actor header and publishes versions', async () => {
    await resource.openUpload(
      'org_1',
      'prj_1',
      'art_1',
      { contentType: 'text/html', sizeBytes: 100, fileName: 'v.html' },
      'usr_1'
    )
    expect(mock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org_1/projects/prj_1/plan-artifacts/art_1/uploads',
        body: { contentType: 'text/html', sizeBytes: 100, fileName: 'v.html' },
        headers: { 'x-876-actor-user-id': 'usr_1' },
        signal: undefined,
      },
      planArtifactUploadSessionSchema
    )
    await resource.publishVersion('org_1', 'prj_1', 'art_1', {
      uploadSessionId: 'upl_1',
      fallbackText: 'fallback',
      searchableSummary: 'summary',
      expectedVersion: 1,
    })
    expect(mock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org_1/projects/prj_1/plan-artifacts/art_1/versions',
        body: {
          uploadSessionId: 'upl_1',
          fallbackText: 'fallback',
          searchableSummary: 'summary',
          expectedVersion: 1,
        },
        signal: undefined,
      },
      planArtifactVersionSchema
    )
  })

  it('resolves pins, revokes, and deletes', async () => {
    await resource.resolve('org_1', 'prj_1', 'art_1', 2)
    expect(mock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/plan-artifacts/art_1/versions/2',
        signal: undefined,
      },
      planArtifactResolveSchema
    )
    await resource.revoke('org_1', 'prj_1', 'art_1')
    expect(mock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org_1/projects/prj_1/plan-artifacts/art_1/revoke',
        signal: undefined,
      },
      planArtifactSchema
    )
    await resource.destroy('org_1', 'prj_1', 'art_1')
    expect(mock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'DELETE',
        path: '/v1/organizations/org_1/projects/prj_1/plan-artifacts/art_1',
        signal: undefined,
      },
      planArtifactSchema
    )
  })

  it('reads content bytes with the delivered policy', async () => {
    const bytes = new TextEncoder().encode('<p>hi</p>')
    const fetch = vi.fn(async () => ({
      ok: true,
      headers: new Headers({
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src 'none'",
      }),
      arrayBuffer: async () => bytes.buffer as ArrayBuffer,
    }))
    const withFetch = createPlanArtifactsResource(
      buildRuntime({
        baseUrl: 'https://api.example',
        credential: testCredential().credential,
        fetch: fetch as never,
      })
    )
    const result = await withFetch.readContent(
      'org_1',
      'prj_1',
      'art_1',
      2,
      'usr_1'
    )
    expect(result.error).toBeNull()
    expect(result.data?.contentSecurityPolicy).toBe("default-src 'none'")
    expect(new TextDecoder().decode(result.data?.bytes)).toBe('<p>hi</p>')
    expect(fetch).toHaveBeenCalledWith(
      'https://api.example/v1/organizations/org_1/projects/prj_1/plan-artifacts/art_1/versions/2/content',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          'x-876-actor-user-id': 'usr_1',
          'x-876-service-token': 'token',
        }),
      })
    )
  })

  it('maps content errors to client envelopes without bytes', async () => {
    const fetch = vi.fn(async () => ({
      ok: false,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        data: null,
        error: { code: 'projects/artifact-revoked', message: 'revoked' },
      }),
    }))
    const withFetch = createPlanArtifactsResource(
      buildRuntime({
        baseUrl: 'https://api.example',
        credential: testCredential().credential,
        fetch: fetch as never,
      })
    )
    const result = await withFetch.readContent('org_1', 'prj_1', 'art_1', 1)
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/artifact-revoked' })
  })

  it('round-trips the artifact envelope', () => {
    expect(planArtifactSchema.parse(ARTIFACT).id).toBe('art_abcdefgh')
  })
})
