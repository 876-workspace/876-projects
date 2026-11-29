import { describe, expect, it } from 'vitest'

import {
  ARTIFACT_BRIDGE_MAX_MESSAGE_BYTES,
  PLAN_ARTIFACT_MAX_SOURCE_BYTES,
  artifactBridgeMessageSchema,
  artifactExportDataSchema,
  artifactResizeSchema,
  buildArtifactContentSecurityPolicy,
  buildArtifactSandbox,
  planArtifactCreateSchema,
  planArtifactResolveSchema,
  planArtifactUploadOpenSchema,
  planArtifactVersionCreateSchema,
  planArtifactVersionSchema,
} from './plan-artifacts.js'

describe('plan artifact contracts', () => {
  it('accepts a version with a sha256 hash inside byte bounds', () => {
    const parsed = planArtifactVersionSchema.parse({
      object: 'projects.plan-artifact-version',
      artifactId: 'art_abcdefgh',
      version: 2,
      contentHash: 'a'.repeat(64),
      byteSize: 1024,
      fileId: 'file_123',
      fallbackText: 'Static fallback',
      searchableSummary: 'Summary for search',
      authorUserId: 'usr_1',
      authorExecutionId: null,
      createdAt: 1700000000,
    })
    expect(parsed.version).toBe(2)
  })

  it('rejects non-sha256 hashes and oversized sources', () => {
    expect(() =>
      planArtifactVersionSchema.parse({
        object: 'projects.plan-artifact-version',
        artifactId: 'art_abcdefgh',
        version: 1,
        contentHash: 'not-a-hash',
        byteSize: 10,
        fileId: 'file_123',
        fallbackText: 'fallback',
        searchableSummary: 'summary',
        authorUserId: null,
        authorExecutionId: 'exe_1',
        createdAt: 1,
      })
    ).toThrow()
    expect(
      planArtifactVersionSchema.safeParse({
        object: 'projects.plan-artifact-version',
        artifactId: 'art_abcdefgh',
        version: 1,
        contentHash: 'b'.repeat(64),
        byteSize: PLAN_ARTIFACT_MAX_SOURCE_BYTES + 1,
        fileId: 'file_123',
        fallbackText: 'fallback',
        searchableSummary: 'summary',
        authorUserId: null,
        authorExecutionId: 'exe_1',
        createdAt: 1,
      }).success
    ).toBe(false)
  })

  it('accepts user and execution co-attribution on create and version calls', () => {
    expect(planArtifactCreateSchema.safeParse({ title: 'T' }).success).toBe(
      true
    )
    expect(
      planArtifactCreateSchema.safeParse({
        title: 'T',
        authorUserId: 'usr_1',
        authorExecutionId: 'exe_1',
      }).success
    ).toBe(true)
    expect(
      planArtifactVersionCreateSchema.safeParse({
        uploadSessionId: 'upl_1',
        fallbackText: 'fallback',
        searchableSummary: 'summary',
        authorUserId: 'usr_1',
        authorExecutionId: 'exe_1',
      }).success
    ).toBe(true)
  })

  it('opens uploads only for text/html inside the source bound', () => {
    expect(
      planArtifactUploadOpenSchema.safeParse({
        contentType: 'text/html',
        sizeBytes: PLAN_ARTIFACT_MAX_SOURCE_BYTES,
        fileName: 'viz.html',
      }).success
    ).toBe(true)
    expect(
      planArtifactUploadOpenSchema.safeParse({
        contentType: 'application/javascript',
        sizeBytes: 10,
        fileName: 'evil.js',
      }).success
    ).toBe(false)
    expect(
      planArtifactUploadOpenSchema.safeParse({
        contentType: 'text/html',
        sizeBytes: 0,
        fileName: 'empty.html',
      }).success
    ).toBe(false)
  })

  it('pins the sandbox to scripts only', () => {
    expect(buildArtifactSandbox()).toBe('allow-scripts')
  })

  it('denies network, frames, workers, and objects by default', () => {
    const csp = buildArtifactContentSecurityPolicy({})
    for (const directive of [
      "default-src 'none'",
      'sandbox allow-scripts',
      "connect-src 'none'",
      "frame-src 'none'",
      "child-src 'none'",
      "worker-src 'none'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
    ])
      expect(csp).toContain(directive)
    expect(csp).toContain("script-src 'unsafe-inline'")
    expect(csp).toContain("style-src 'unsafe-inline'")
    expect(csp).not.toContain('http://')
    expect(csp).not.toContain('https://')
  })

  it('emits the configured frame ancestors verbatim', () => {
    expect(
      buildArtifactContentSecurityPolicy({
        frameAncestors: "'self' https://app.876.example",
      })
    ).toContain("frame-ancestors 'self' https://app.876.example")
  })

  it('accepts the four bridge messages and rejects unknown types', () => {
    expect(
      artifactBridgeMessageSchema.safeParse({
        type: 'artifact:ready',
        instanceId: 'aif_instance1',
      }).success
    ).toBe(true)
    expect(
      artifactBridgeMessageSchema.safeParse({
        type: 'host:set-theme',
        instanceId: 'aif_instance1',
        theme: 'dark',
      }).success
    ).toBe(true)
    expect(
      artifactBridgeMessageSchema.safeParse({
        type: 'projects.api-call',
        instanceId: 'aif_instance1',
      }).success
    ).toBe(false)
    expect(
      artifactBridgeMessageSchema.safeParse({
        type: 'artifact:resize',
        instanceId: 'not-an-instance',
        height: 100,
      }).success
    ).toBe(false)
  })

  it('bounds resize height and export payload size', () => {
    expect(
      artifactResizeSchema.safeParse({
        type: 'artifact:resize',
        instanceId: 'aif_instance1',
        height: 5000,
      }).success
    ).toBe(false)
    expect(
      artifactExportDataSchema.safeParse({
        type: 'artifact:export-data',
        instanceId: 'aif_instance1',
        mediaType: 'text/csv',
        fileName: 'data.csv',
        text: 'x'.repeat(ARTIFACT_BRIDGE_MAX_MESSAGE_BYTES + 1),
      }).success
    ).toBe(false)
  })

  it('keeps unavailable pins addressable with their fallback', () => {
    const parsed = planArtifactResolveSchema.parse({
      object: 'projects.plan-artifact-resolution',
      artifactId: 'art_abcdefgh',
      version: 3,
      status: 'revoked',
      available: false,
      title: 'Old viz',
      description: '',
      fallbackText: 'Stored fallback survives revocation.',
      contentHash: null,
    })
    expect(parsed.available).toBe(false)
    expect(parsed.fallbackText).toContain('revocation')
  })
})
