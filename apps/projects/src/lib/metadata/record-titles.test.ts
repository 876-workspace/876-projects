import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: async () => ({ orgId: 'org_1' }),
}))
const retrieve = vi.fn()
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: { retrieve: (...args: unknown[]) => retrieve(...args) },
    issues: { retrieve: (...args: unknown[]) => retrieve(...args) },
    cycles: { retrieve: (...args: unknown[]) => retrieve(...args) },
    milestones: { retrieve: (...args: unknown[]) => retrieve(...args) },
  },
}))

const { issueMetadata, projectMetadata, recordTitle } =
  await import('./record-titles')

describe('record titles', () => {
  it('reads most-specific-first', () => {
    expect(recordTitle('Triage')).toBe('Triage')
    expect(recordTitle('Triage', 'Activity')).toBe('Triage · Activity')
  })

  it('names the project, never the route parameter', async () => {
    retrieve.mockResolvedValueOnce({ data: { name: 'Triage' }, error: null })
    const metadata = await projectMetadata(
      Promise.resolve({ projectId: 'prj_01HZX' }),
      'Activity'
    )
    expect(metadata.title).toBe('Triage · Activity')
  })

  it('uses identifier and title for issues', async () => {
    retrieve.mockResolvedValueOnce({
      data: { identifier: 'TRI-12', title: 'Fix login' },
      error: null,
    })
    const metadata = await issueMetadata(
      Promise.resolve({ issueRef: 'tri-12' })
    )
    expect(metadata.title).toBe('TRI-12 Fix login')
  })

  it('falls back to the noun when the lookup fails', async () => {
    retrieve.mockRejectedValueOnce(new Error('offline'))
    const metadata = await projectMetadata(
      Promise.resolve({ projectId: 'prj_missing' })
    )
    expect(metadata.title).toBe('Project')
  })
})
