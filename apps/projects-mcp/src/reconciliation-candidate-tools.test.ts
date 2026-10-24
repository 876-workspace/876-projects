import { expect, it, vi } from 'vitest'
import { registerReconciliationCandidateTools } from './reconciliation-candidate-tools'

it.each([true, false])('returns bounded git metadata only for the owning project: %s', async owned => {
  let handler: (input: unknown) => Promise<any> = async () => null
  const client = {
    projects: { retrieve: vi.fn(async () => ({ data: { id: 'project' }, error: null })) },
    issues: { retrieve: vi.fn(async () => ({ data: { id: 'issue', projectId: owned ? 'project' : 'other', identifier: 'WEB-1', title: 'Work', milestone: null }, error: null })) },
    delivery: { runs: { list: vi.fn(async () => ({ data: { data: [{ id: 'run', number: 1, status: 'implementing', workingBranch: 'feature' }] }, error: null })) } },
    developmentLinks: { list: vi.fn(async () => ({ data: { data: [{ kind: 'commit', url: 'https://git.test/commit' }] }, error: null })) },
  }
  registerReconciliationCandidateTools({ registerTool: (_name: unknown, _schema: unknown, callback: typeof handler) => { handler = callback } } as never, client as never, { organizationId: 'org' } as never)
  const result = await handler({ project: 'WEB', issue: 'WEB-1', limit: 2 })
  const candidates = result.structuredContent.candidates
  expect(candidates).toHaveLength(owned ? 1 : 0)
  if (owned) {
    expect(candidates[0].matchingEvidence).toEqual([{ kind: 'branch', value: 'feature' }, { kind: 'commit', value: 'https://git.test/commit' }])
    expect(candidates[0]).not.toHaveProperty('presence')
  } else expect(client.delivery.runs.list).not.toHaveBeenCalled()
})
