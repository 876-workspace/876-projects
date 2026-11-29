import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/client/plan-artifacts', () => ({
  planArtifactsClient: {
    list: vi.fn(),
    resolve: vi.fn(),
    create: vi.fn(),
    publishFile: vi.fn(),
  },
}))

import { planArtifactsClient } from '@/lib/client/plan-artifacts'

import { createArtifactSource } from './artifact-source.js'

const client = vi.mocked(planArtifactsClient, { deep: true })

describe('createArtifactSource', () => {
  it('lists artifacts over the typed client', async () => {
    const rows = [{ id: 'art_first0001' }]
    client.list.mockResolvedValue({
      data: { data: rows },
      error: null,
    } as never)
    const source = createArtifactSource('prj_1')
    await expect(source.listArtifacts()).resolves.toEqual(rows)
    expect(client.list).toHaveBeenCalledWith('prj_1', { limit: 100 })
  })

  it('rejects list failures instead of reporting an empty project', async () => {
    client.list.mockResolvedValue({
      data: null,
      error: { code: 'projects/forbidden', message: 'Denied' },
    } as never)
    const source = createArtifactSource('prj_1')
    await expect(source.listArtifacts()).rejects.toThrow('Denied')
  })

  it('rejects verification failures instead of reporting unavailable', async () => {
    client.resolve.mockResolvedValue({
      data: null,
      error: { code: 'projects/artifact-not-found', message: 'Gone' },
    } as never)
    const source = createArtifactSource('prj_1')
    await expect(source.resolveArtifact('art_x', 1)).rejects.toThrow('Gone')
    client.resolve.mockResolvedValue({
      data: { available: false },
      error: null,
    } as never)
    await expect(source.resolveArtifact('art_x', 1)).resolves.toEqual({
      available: false,
    })
  })

  it('uploads through create plus the signed publish flow', async () => {
    client.create.mockResolvedValue({
      data: { id: 'art_new00001' },
      error: null,
    } as never)
    client.publishFile.mockResolvedValue({
      data: { version: 1 },
      error: null,
    } as never)
    const file = new File(['<p>viz</p>'], 'viz.html', { type: 'text/html' })
    const source = createArtifactSource('prj_1')
    await expect(
      source.uploadArtifact!({
        file,
        title: 'Viz',
        description: 'Desc',
        fallbackText: 'Fallback',
        searchableSummary: 'Summary',
      })
    ).resolves.toEqual({ artifactId: 'art_new00001', version: 1 })
    expect(client.create).toHaveBeenCalledWith('prj_1', {
      title: 'Viz',
      description: 'Desc',
    })
    expect(client.publishFile).toHaveBeenCalledWith({
      projectId: 'prj_1',
      artifactRef: 'art_new00001',
      file,
      fallbackText: 'Fallback',
      searchableSummary: 'Summary',
    })
  })

  it('surfaces create and publish failures to the dialog', async () => {
    client.create.mockResolvedValue({
      data: null,
      error: { code: 'x', message: 'Create failed' },
    } as never)
    const file = new File(['<p>viz</p>'], 'viz.html', { type: 'text/html' })
    const source = createArtifactSource('prj_1')
    await expect(
      source.uploadArtifact!({
        file,
        title: 'Viz',
        description: '',
        fallbackText: 'Fallback',
        searchableSummary: 'Summary',
      })
    ).rejects.toThrow('Create failed')
    expect(client.publishFile).not.toHaveBeenCalled()

    client.create.mockResolvedValue({
      data: { id: 'art_a' },
      error: null,
    } as never)
    client.publishFile.mockResolvedValue({
      data: null,
      error: { code: 'y', message: 'Publish failed' },
    } as never)
    await expect(
      source.uploadArtifact!({
        file,
        title: 'Viz',
        description: '',
        fallbackText: 'Fallback',
        searchableSummary: 'Summary',
      })
    ).rejects.toThrow('Publish failed')
  })
})
