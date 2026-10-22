import { describe, expect, it } from 'vitest'
import {
  hasDurableDocsImpact,
  localDocsPublicationBoundary,
} from './docs-reflex'
import {
  docsCheckpointInputSchema,
  docsPublishInputSchema,
  projectSourceObservationSchema,
} from './types/docs-progressive'

describe('Documentation Reflex policy', () => {
  const change = {
    intent: 'implementation' as const,
    implemented: true,
    changes: ['business-rule' as const],
    paths: ['billing/late-fee.ts'],
  }
  it('documents actual durable changes and grounded learning', () => {
    expect(hasDurableDocsImpact(change)).toBe(true)
    expect(
      hasDurableDocsImpact({ ...change, intent: 'explanation', changes: [] })
    ).toBe(true)
  })
  it('leaves refactors, tests, speculation and unimplemented decisions alone', () => {
    expect(hasDurableDocsImpact({ ...change, changes: [] })).toBe(false)
    expect(hasDurableDocsImpact({ ...change, intent: 'brainstorm' })).toBe(
      false
    )
    expect(
      hasDurableDocsImpact({
        ...change,
        intent: 'accepted-decision',
        implemented: false,
      })
    ).toBe(false)
    expect(
      hasDurableDocsImpact({ ...change, intent: 'accepted-decision' })
    ).toBe(true)
  })
  it('publishes without Git and uses a commit only when accepted as committed', () => {
    expect(localDocsPublicationBoundary(null, false)).toEqual({
      boundary: 'run-completion',
      revision: null,
    })
    expect(localDocsPublicationBoundary('abc', false)).toEqual({
      boundary: 'run-completion',
      revision: null,
    })
    expect(localDocsPublicationBoundary('abc', true)).toEqual({
      boundary: 'local-commit',
      revision: 'abc',
    })
    expect(
      docsPublishInputSchema.safeParse({
        boundary: 'local-commit',
        revision: null,
      }).success
    ).toBe(false)
  })
  it('rejects source credentials and fabricated provider trust', () => {
    const source = {
      key: 'workspace',
      kind: 'git',
      rootPath: '',
      packageIdentity: null,
      manifests: [],
      trust: 'client-observed',
      observedAt: 1,
      vcs: {
        provider: 'github',
        branch: 'main',
        revision: 'abc',
        remoteUrl: 'https://user:secret@github.com/owner/repo',
      },
    }
    expect(projectSourceObservationSchema.safeParse(source).success).toBe(false)
    expect(
      projectSourceObservationSchema.safeParse({
        ...source,
        vcs: null,
        trust: 'provider-verified',
      }).success
    ).toBe(false)
    expect(
      docsCheckpointInputSchema.safeParse({
        ...change,
        runId: 'run',
        checkpoint: 'completion',
        topics: ['Late Fees'],
      }).success
    ).toBe(true)
  })
})
