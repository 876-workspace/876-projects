import { describe, expect, it } from 'vitest'
import type {
  WikiPage as RootPage,
  WikiRevision as RootRevision,
} from './index'
import {
  wikiPageSchema,
  wikiRevisionSchema,
  type WikiPage,
  type WikiRevision,
  implementationTaskSyncLinkSchema,
} from './contracts'

describe('serialized Wiki output compatibility across package entrypoints', () => {
  it('normalizes the legacy sync provider name to the harness key', () => {
    const legacy = {
      object: 'projects.implementation-task-sync-link',
      id: 'link',
      tenantId: 'tenant',
      taskId: 'task',
      harnessSessionId: 'session',
      provider: 'codex-cli',
      externalListId: null,
      externalTaskId: 'native',
      lastExternalRevision: null,
      lastSyncedAt: 1,
      metadata: null,
    }
    expect(implementationTaskSyncLinkSchema.parse(legacy)).toMatchObject({
      harnessKey: 'codex-cli',
      provider: 'codex-cli',
    })
    expect(
      implementationTaskSyncLinkSchema.parse({
        ...legacy,
        provider: undefined,
        harnessKey: 'codex-cli',
      }).provider
    ).toBe('codex-cli')
  })
  it('normalizes additive missing fields while keeping output nullable and required', () => {
    const page: RootPage = wikiPageSchema.parse({
      object: 'projects.wiki-page',
      id: 'p',
      tenantId: 't',
      projectId: 'project',
      slug: 'plan',
      title: 'Plan',
      body: 'Body',
      parentPageId: null,
      issueId: null,
      implementationRunId: null,
      kind: null,
      revisionCount: 1,
      createdAt: 1,
      updatedAt: 1,
    })
    const contractPage: WikiPage = page
    const rootPage: RootPage = contractPage
    expect(rootPage).toMatchObject({
      implementationPlanStatus: null,
      implementationPlanSourceRef: null,
      implementationPlanSummary: null,
    })
    const revision: RootRevision = wikiRevisionSchema.parse({
      object: 'projects.wiki-revision',
      id: 'r',
      pageId: 'p',
      title: 'Plan',
      body: 'Body',
      authorUserId: null,
      createdAt: 1,
    })
    const contractRevision: WikiRevision = revision
    const rootRevision: RootRevision = contractRevision
    expect(rootRevision.authorExecutionId).toBeNull()
    expect(Object.values(page)).not.toContain(undefined)
    expect(Object.values(revision)).not.toContain(undefined)
  })
})
