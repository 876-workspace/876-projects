import { describe, expect, it } from 'vitest'
import {
  hasDurableDocsImpact,
  localDocsPublicationBoundary,
  resolveDocsPublicationBoundary,
  docsPublicationLabel,
} from './docs-reflex'
import {
  docsCheckpointInputSchema,
  docsPublishInputSchema,
  projectSourceObservationSchema,
} from './types/docs-progressive'

describe('Documentation Reflex policy', () => {
  it('selects provider, clean commit, completed Run, then workspace evidence', () => {
    const source = {
      key: 'source',
      rootPath: null,
      vcs: { provider: null, branch: 'main', revision: 'a'.repeat(40) },
      worktree: { clean: true, scope: null },
      trust: 'client-observed' as const,
      observedAt: 1,
    }
    expect(
      resolveDocsPublicationBoundary({
        source,
        completedRun: true,
        providerMergeRevision: 'merge',
      }).boundary
    ).toBe('provider-merge')
    expect(
      resolveDocsPublicationBoundary({ source, completedRun: true }).boundary
    ).toBe('local-commit')
    expect(
      resolveDocsPublicationBoundary({
        source: { ...source, worktree: { clean: false, scope: null } },
        completedRun: true,
      }).boundary
    ).toBe('run-completion')
    expect(resolveDocsPublicationBoundary({}).boundary).toBe(
      'workspace-observation'
    )
  })
  it('labels only explicit historical evidence and leaves legacy state unknown', () => {
    expect(docsPublicationLabel({ boundary: null, revision: 'legacy' })).toBe(
      'Unknown verification state'
    )
    expect(
      docsPublicationLabel({ boundary: 'run-completion', revision: null })
    ).toBe('Unknown verification state')
    expect(
      docsPublicationLabel({
        boundary: 'workspace-observation',
        revision: null,
        evidence: { boundary: 'workspace-observation', sourceKey: 'source' },
      })
    ).toBe('Observed in workspace · Not committed')
    expect(
      docsPublicationLabel({
        boundary: 'run-completion',
        revision: null,
        evidence: { boundary: 'run-completion', runId: 'run' },
      })
    ).toBe('Completed Run · Not committed')
    expect(
      docsPublicationLabel({
        boundary: 'local-commit',
        revision: 'abcdefghi',
        evidence: {
          boundary: 'local-commit',
          sourceKey: 'source',
          vcs: { provider: null, branch: null, revision: 'abcdefghi' },
          worktree: { clean: true, scope: null },
        },
      })
    ).toBe('Verified at abcdefg')
    expect(
      docsPublicationLabel({
        boundary: 'provider-merge',
        revision: 'abcdefghi',
        evidence: {
          boundary: 'provider-merge',
          providerMergeRevision: 'abcdefghi',
        },
      })
    ).toBe('Verified after merge abcdefg')
  })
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
      boundary: 'workspace-observation',
      revision: null,
    })
    expect(localDocsPublicationBoundary('abc', false)).toEqual({
      boundary: 'workspace-observation',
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
