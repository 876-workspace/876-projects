import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listGlossaryTerms: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    knowledge: {
      glossaryTerms: {
        list: mocks.listGlossaryTerms,
      },
    },
  },
}))

import { loadAllGlossaryTerms } from './load-glossary-terms'

describe('loadAllGlossaryTerms (S11)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('paginates cursor pages past 50 terms and deduplicates by id', async () => {
    const page1 = Array.from({ length: 50 }, (_, i) => ({
      id: `glos_${i + 1}`,
      term: `Term ${i + 1}`,
      definition: `Def ${i + 1}`,
      context: '',
      avoid: [],
      projectId: 'prj_inv',
      status: 'agreed',
      source: 'git',
      sourcePath: null,
      sourceState: null,
    }))
    const page2 = [
      {
        id: 'glos_50',
        term: 'Term 50 duplicate',
        definition: 'Dup',
        context: '',
        avoid: [],
        projectId: 'prj_inv',
        status: 'agreed',
        source: 'git',
        sourcePath: null,
        sourceState: null,
      },
      {
        id: 'glos_51',
        term: 'Term 51',
        definition: 'Def 51',
        context: '',
        avoid: [],
        projectId: 'prj_inv',
        status: 'agreed',
        source: 'git',
        sourcePath: null,
        sourceState: null,
      },
    ]

    mocks.listGlossaryTerms
      .mockResolvedValueOnce({
        data: { data: page1, has_more: true },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { data: page2, has_more: false },
        error: null,
      })

    const result = await loadAllGlossaryTerms('org_1', { project: 'prj_inv' })
    expect(result).toHaveLength(51)
    expect(result[50]?.id).toBe('glos_51')
    expect(mocks.listGlossaryTerms).toHaveBeenNthCalledWith(1, 'org_1', {
      project: 'prj_inv',
      limit: 50,
    })
    expect(mocks.listGlossaryTerms).toHaveBeenNthCalledWith(2, 'org_1', {
      project: 'prj_inv',
      limit: 50,
      after: 'glos_50',
    })
  })
})
