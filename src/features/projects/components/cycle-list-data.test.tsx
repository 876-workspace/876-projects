import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  listProjects: vi.fn(),
  listCycles: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: mocks.context,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: { list: mocks.listProjects },
    cycles: { list: mocks.listCycles },
  },
}))

import { CycleListData } from './cycle-list-data.js'

const CYCLE = {
  id: 'cyc_1',
  projectId: 'prj_1',
  name: 'Sprint 14',
  status: 'completed' as const,
  startsAt: '2026-11-01',
  endsAt: '2026-11-14',
  progress: { completed: 8, total: 10 },
}

describe('CycleListData', () => {
  beforeEach(() => {
    mocks.context.mockResolvedValue({ orgId: 'org_1' })
    mocks.listProjects.mockResolvedValue({
      data: { data: [{ id: 'prj_1', name: 'Console' }] },
      error: null,
    })
    mocks.listCycles.mockResolvedValue({
      data: { data: [CYCLE] },
      error: null,
    })
  })

  it('uses the defined DataTable phone-row classes', async () => {
    const markup = renderToStaticMarkup(await CycleListData({}))

    expect(markup).toContain('class="ds-mrow"')
    expect(markup).toContain('class="ds-mrow-lead"')
    expect(markup).toContain('ds-mrow-meta')
    expect(markup).toContain('class="ds-mrow-trailing"')
    expect(markup).toContain('ds-mrow-chevron')
    expect(markup).toContain('Sprint 14')
    expect(markup).toContain('8/10')
    expect(markup).toContain('Completed')
    for (const undefinedClass of [
      'ds-mrow-main',
      'ds-mrow-title',
      'ds-mrow-sub',
      'ds-mrow-tail',
      'ds-mrow-chev ',
      'ds-mrow-chev"',
    ]) {
      expect(markup).not.toContain(undefinedClass)
    }
  })
})
