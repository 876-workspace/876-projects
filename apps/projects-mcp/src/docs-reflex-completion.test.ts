import { beforeEach, expect, it, vi } from 'vitest'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { prepareCompletionReferences } from './docs-reflex-collectors'

const mocks = vi.hoisted(() => ({
  observe: vi.fn(),
  collect: vi.fn(),
  retrieve: vi.fn(),
  pending: vi.fn(),
}))
vi.mock('./project-source-observation', () => ({
  observeLocalProjectSource: mocks.observe,
}))
vi.mock('./docs-collectors', () => ({ collectDocsSnapshot: mocks.collect }))
const source = { key: 'workspace', vcs: { revision: 'head' } }
const reference = {
  sourceId: 'source',
  sourcePath: 'openapi.json',
  collectorKey: 'openapi',
}
const client = {
  delivery: { runs: { retrieve: mocks.retrieve } },
  docs: { pendingObservation: mocks.pending },
} as unknown as ProjectsOperatorClient
beforeEach(() => {
  vi.resetAllMocks()
  mocks.observe.mockResolvedValue({ observation: source, committed: true })
  mocks.retrieve.mockResolvedValue({
    data: { projectId: 'project' },
    error: null,
  })
  mocks.pending.mockResolvedValue({
    data: { source, references: [reference], dirty: true },
    error: null,
  })
  mocks.collect.mockResolvedValue({
    ...reference,
    fingerprint: 'fresh',
    observedRevision: 'head',
  })
})
it('recollects only known reference entries before accepting the final commit', async () => {
  const result = await prepareCompletionReferences(client, 'org', 'run')
  expect(mocks.collect).toHaveBeenCalledOnce()
  expect(mocks.collect).toHaveBeenCalledWith(
    expect.objectContaining({ path: 'openapi.json', revision: 'head' })
  )
  expect(result.docs.references).toEqual([
    expect.objectContaining({ fingerprint: 'fresh' }),
  ])
  expect(result.docs.acceptedLocalCommit).toBe('head')
  expect(result.docs.referenceFailures).toEqual([])
})
it('does no collection for a Run with no reference impact', async () => {
  mocks.pending.mockResolvedValue({
    data: { source: null, references: [], dirty: false },
    error: null,
  })
  const result = await prepareCompletionReferences(client, 'org', 'run')
  expect(mocks.collect).not.toHaveBeenCalled()
  expect(result.docs.references).toEqual([])
  expect(result.docs.changes).toEqual([])
})
it('preserves completion but blocks an earlier snapshot when the collector fails', async () => {
  mocks.collect.mockRejectedValue(new Error('Unavailable'))
  const result = await prepareCompletionReferences(client, 'org', 'run')
  expect(result.docs.referenceFailures).toEqual(['source:openapi:openapi.json'])
  expect(result.warnings).toHaveLength(1)
})
it('does not accept a revision which changed during collection', async () => {
  mocks.observe.mockResolvedValueOnce({ observation: source, committed: true })
  mocks.observe.mockResolvedValueOnce({
    observation: { ...source, vcs: { revision: 'next' } },
    committed: true,
  })
  const result = await prepareCompletionReferences(client, 'org', 'run')
  expect(result.docs.referenceFailures).toEqual(['*'])
  expect(result.docs.acceptedLocalCommit).toBeUndefined()
})
it('never reads reference paths from another workspace', async () => {
  mocks.pending.mockResolvedValue({
    data: { source: { key: 'other' }, references: [reference] },
    error: null,
  })
  const result = await prepareCompletionReferences(client, 'org', 'run')
  expect(mocks.collect).not.toHaveBeenCalled()
  expect(result.docs.referenceFailures).toEqual(['source:openapi:openapi.json'])
})
it('retains the owning service when rechecking an error registry', async () => {
  mocks.pending.mockResolvedValue({
    data: {
      source,
      references: [
        {
          ...reference,
          collectorKey: '876-error-registry',
          sourcePath: 'errors.ts',
          owner: 'Billing',
        },
      ],
    },
    error: null,
  })
  await prepareCompletionReferences(client, 'org', 'run')
  expect(mocks.collect).toHaveBeenCalledWith(
    expect.objectContaining({ owner: 'Billing', removed: true })
  )
})
