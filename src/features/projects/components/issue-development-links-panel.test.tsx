import type { DevelopmentLink } from '@876/projects/contracts'
import { describe, expect, it, vi } from 'vitest'
import { groupDevelopmentLinks } from './issue-development-links-panel'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

function link(
  id: string,
  kind: DevelopmentLink['kind'],
  updatedAt: number,
  state: DevelopmentLink['state'] = null,
  tier: DevelopmentLink['tier'] = null,
  metadata: Record<string, unknown> | null = null
): DevelopmentLink {
  return {
    object: 'development-link',
    id,
    tenantId: 'tenant_1',
    workItemId: 'iss_1',
    kind,
    url: `https://github.com/876/repo/${id}`,
    label: id,
    externalId: id,
    state,
    runId: null,
    executionId: null,
    repositoryId: null,
    codePullRequestId: null,
    tier,
    referenceSource: null,
    metadata,
    createdAt: updatedAt,
    updatedAt,
  }
}

describe('IssueDevelopmentLinksPanel', () => {
  it('groups kinds and orders links newest first within each kind', () => {
    const groups = groupDevelopmentLinks([
      link('older', 'branch', 1),
      link('pr', 'pull-request', 2),
      link('newer', 'branch', 3),
    ])
    expect(
      groups.map((group) => [group.title, group.links.map((item) => item.id)])
    ).toEqual([
      ['Branches', ['newer', 'older']],
      ['Pull requests', ['pr']],
    ])
  })
})
