import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'

vi.mock('server-only', () => ({}))

import { createProjectsClient } from '../client.js'

const sampleVerification = {
  object: 'projects.verification' as const,
  id: 'verchk_1',
  tenantId: 'ten_1',
  runId: 'imprun_1',
  stepId: null,
  briefId: null,
  executionId: 'agex_1',
  name: 'unit tests',
  kind: 'unit-test' as const,
  level: 'worker' as const,
  command: 'pnpm test',
  status: 'passed' as const,
  summary: 'All passed.',
  testCount: 14,
  failureCount: 0,
  durationMs: 320,
  externalUrl: null,
  verifiedAt: 1700000100,
  fingerprint: 'sha256:fp_123',
  machineId: 'mch_1',
  exitCode: 0,
  startedAt: 1700000090,
  finishedAt: 1700000100,
  toolchain: {
    node: 'v22.14.0',
    pnpm: '10.6.0',
    platform: 'linux-x64',
  },
  outputDigest: 'sha256:out_123',
  fresh: true,
  createdAt: 1700000000,
  updatedAt: 1700000100,
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data, error: null }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('resources — delivery verifications', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })

  beforeEach(() => {
    fetch.mockReset()
  })

  it('verifications.list passes fingerprint query only when supplied', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [sampleVerification],
        has_more: false,
        total_count: null,
        url: '/v1/organizations/org_1/delivery/runs/imprun_1/verifications',
      })
    )

    const withFingerprint = await client.delivery.verifications.list(
      'org_1',
      'imprun_1',
      { fingerprint: 'sha256:fp_123' }
    )
    expect(withFingerprint.error).toBeNull()
    expect(withFingerprint.data?.data[0]?.fresh).toBe(true)
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/runs/imprun_1/verifications?fingerprint=sha256%3Afp_123',
      expect.objectContaining({ method: 'GET' })
    )

    const { fresh: _omitted, ...withoutFresh } = sampleVerification
    fetch.mockResolvedValueOnce(
      jsonResponse({
        object: 'list',
        data: [withoutFresh],
        has_more: false,
        total_count: null,
        url: '/v1/organizations/org_1/delivery/runs/imprun_1/verifications',
      })
    )
    const plain = await client.delivery.verifications.list('org_1', 'imprun_1')
    expect(plain.error).toBeNull()
    expect(fetch).toHaveBeenLastCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/runs/imprun_1/verifications',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('decodes an existing release verification subject', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({ ...sampleVerification, subjectType: 'release', subjectId: 'rel_1' })
    )
    const result = await client.delivery.verifications.retrieve('org_1', 'verchk_1')
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({ subjectType: 'release', subjectId: 'rel_1' })
  })

  it('verifications.retrieve passes fingerprint query only when supplied', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse({ ...sampleVerification, fresh: false })
    )

    const retrieved = await client.delivery.verifications.retrieve(
      'org_1',
      'verchk_1',
      { fingerprint: 'sha256:other' }
    )
    expect(retrieved.error).toBeNull()
    expect(retrieved.data?.fresh).toBe(false)
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/verifications/verchk_1?fingerprint=sha256%3Aother',
      expect.objectContaining({ method: 'GET' })
    )

    const { fresh: _omitted, ...withoutFresh } = sampleVerification
    fetch.mockResolvedValueOnce(jsonResponse(withoutFresh))
    await client.delivery.verifications.retrieve('org_1', 'verchk_1')
    expect(fetch).toHaveBeenLastCalledWith(
      'http://projects.test/v1/organizations/org_1/delivery/verifications/verchk_1',
      expect.objectContaining({ method: 'GET' })
    )
  })
})
