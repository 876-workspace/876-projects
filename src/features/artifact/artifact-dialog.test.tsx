// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ArtifactDialog } from './artifact-dialog.js'

const ARTIFACTS = [
  {
    object: 'projects.plan-artifact',
    id: 'art_first0001',
    organizationId: 'org_1',
    projectId: 'prj_1',
    title: 'First viz',
    description: 'First description',
    status: 'active',
    currentVersion: 2,
    versionCount: 2,
    authorUserId: 'usr_1',
    authorExecutionId: null,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    object: 'projects.plan-artifact',
    id: 'art_second002',
    organizationId: 'org_1',
    projectId: 'prj_1',
    title: 'Second viz',
    description: '',
    status: 'active',
    currentVersion: 1,
    versionCount: 1,
    authorUserId: 'usr_1',
    authorExecutionId: null,
    createdAt: 1,
    updatedAt: 1,
  },
] as const

describe('ArtifactDialog', () => {
  it('lists artifacts and inserts the verified pin', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    const source = {
      listArtifacts: vi.fn(async () => [...ARTIFACTS]),
      resolveArtifact: vi.fn(async () => ({ available: true })),
    }
    render(
      <ArtifactDialog
        source={source as never}
        onApply={onApply}
        onClose={() => {}}
      />
    )
    await screen.findByRole('option', { name: 'First viz (v2)' })
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Artifact' }),
      'art_second002'
    )
    expect(screen.getByLabelText('Version')).toHaveValue('1')
    expect(screen.getByLabelText('Title')).toHaveValue('Second viz')
    await user.click(screen.getByRole('button', { name: 'Insert' }))
    expect(source.resolveArtifact).toHaveBeenCalledWith('art_second002', 1)
    expect(onApply).toHaveBeenCalledWith({
      artifactId: 'art_second002',
      version: 1,
      title: 'Second viz',
      description: '',
    })
  })

  it('blocks unavailable versions with an inline error', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    render(
      <ArtifactDialog
        source={{
          listArtifacts: async () => [...ARTIFACTS],
          resolveArtifact: async () => ({ available: false }),
        }}
        onApply={onApply}
        onClose={() => {}}
      />
    )
    await screen.findByRole('option', { name: 'First viz (v2)' })
    await user.click(screen.getByRole('button', { name: 'Insert' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('unavailable')
    expect(onApply).not.toHaveBeenCalled()
  })

  it('accepts a manual pin without a host source', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    render(<ArtifactDialog onApply={onApply} onClose={() => {}} />)
    await user.type(screen.getByLabelText('Artifact ID'), 'art_manual001')
    await user.type(screen.getByLabelText('Version'), '3')
    await user.type(screen.getByLabelText('Title'), 'Manual viz')
    await user.click(screen.getByRole('button', { name: 'Insert' }))
    expect(onApply).toHaveBeenCalledWith({
      artifactId: 'art_manual001',
      version: 3,
      title: 'Manual viz',
      description: '',
    })
  })

  it('validates version numbers and titles', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    render(<ArtifactDialog onApply={onApply} onClose={() => {}} />)
    await user.type(screen.getByLabelText('Artifact ID'), 'art_manual001')
    await user.type(screen.getByLabelText('Version'), '0')
    await user.click(screen.getByRole('button', { name: 'Insert' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('version')
    expect(onApply).not.toHaveBeenCalled()
  })

  it('rejects partial version input instead of parsing a prefix', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    render(<ArtifactDialog onApply={onApply} onClose={() => {}} />)
    await user.type(screen.getByLabelText('Artifact ID'), 'art_manual001')
    await user.type(screen.getByLabelText('Version'), '2abc')
    await user.type(screen.getByLabelText('Title'), 'Manual viz')
    await user.click(screen.getByRole('button', { name: 'Insert' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('version')
    expect(onApply).not.toHaveBeenCalled()
  })

  it('retries artifact listing after a transport failure', async () => {
    const user = userEvent.setup()
    const listArtifacts = vi
      .fn<() => Promise<typeof ARTIFACTS>>()
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValue([...ARTIFACTS])
    render(
      <ArtifactDialog
        source={
          {
            listArtifacts,
            resolveArtifact: async () => ({ available: true }),
          } as never
        }
        onApply={() => {}}
        onClose={() => {}}
      />
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('Network down')
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByRole('option', { name: 'First viz (v2)' })
    expect(listArtifacts).toHaveBeenCalledTimes(2)
  })

  it('reports verification failures as retryable instead of throwing', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    const resolveArtifact = vi
      .fn<() => Promise<{ available: boolean }>>()
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValue({ available: true })
    render(
      <ArtifactDialog
        source={{ listArtifacts: async () => [...ARTIFACTS], resolveArtifact }}
        onApply={onApply}
        onClose={() => {}}
      />
    )
    await screen.findByRole('option', { name: 'First viz (v2)' })
    await user.click(screen.getByRole('button', { name: 'Insert' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'could not be verified'
    )
    expect(onApply).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Insert' }))
    await waitFor(() =>
      expect(onApply).toHaveBeenCalledWith({
        artifactId: 'art_first0001',
        version: 2,
        title: 'First viz',
        description: 'First description',
      })
    )
  })

  it('uploads through the host flow and selects the new pin', async () => {
    const user = userEvent.setup()
    const onApply = vi.fn()
    const created = {
      ...ARTIFACTS[0]!,
      id: 'art_uploaded1',
      title: 'Uploaded viz',
      description: 'Fresh upload',
      currentVersion: 1,
      versionCount: 1,
    }
    let uploaded = false
    const uploadArtifact = vi.fn(async () => {
      uploaded = true
      return { artifactId: 'art_uploaded1', version: 1 }
    })
    render(
      <ArtifactDialog
        source={
          {
            listArtifacts: async () =>
              uploaded ? [...ARTIFACTS, created] : [...ARTIFACTS],
            resolveArtifact: async () => ({ available: true }),
            uploadArtifact,
          } as never
        }
        onApply={onApply}
        onClose={() => {}}
      />
    )
    await screen.findByRole('option', { name: 'First viz (v2)' })
    await user.click(
      screen.getByRole('button', { name: 'Upload new artifact' })
    )
    const file = new File(['<p>viz</p>'], 'viz.html', { type: 'text/html' })
    await user.upload(screen.getByLabelText('HTML file'), file)
    await user.type(screen.getByLabelText('New artifact title'), 'Uploaded viz')
    await user.type(
      screen.getByLabelText('Static fallback'),
      'Static fallback text'
    )
    await user.type(screen.getByLabelText('Searchable summary'), 'Summary')
    await user.click(screen.getByRole('button', { name: 'Upload and select' }))
    await waitFor(() =>
      expect(uploadArtifact).toHaveBeenCalledWith({
        file,
        title: 'Uploaded viz',
        description: '',
        fallbackText: 'Static fallback text',
        searchableSummary: 'Summary',
      })
    )
    await screen.findByRole('option', { name: 'Uploaded viz (v1)' })
    expect(
      (screen.getByRole('combobox', { name: 'Artifact' }) as HTMLSelectElement)
        .value
    ).toBe('art_uploaded1')
    expect(screen.getByLabelText('Version')).toHaveValue('1')
    await user.click(screen.getByRole('button', { name: 'Insert' }))
    await waitFor(() =>
      expect(onApply).toHaveBeenCalledWith({
        artifactId: 'art_uploaded1',
        version: 1,
        title: 'Uploaded viz',
        description: 'Fresh upload',
      })
    )
  })

  it('surfaces upload failures inline without closing the form', async () => {
    const user = userEvent.setup()
    render(
      <ArtifactDialog
        source={
          {
            listArtifacts: async () => [...ARTIFACTS],
            resolveArtifact: async () => ({ available: true }),
            uploadArtifact: async () => {
              throw new Error('Signed URL expired')
            },
          } as never
        }
        onApply={() => {}}
        onClose={() => {}}
      />
    )
    await screen.findByRole('option', { name: 'First viz (v2)' })
    await user.click(
      screen.getByRole('button', { name: 'Upload new artifact' })
    )
    const file = new File(['<p>viz</p>'], 'viz.html', { type: 'text/html' })
    await user.upload(screen.getByLabelText('HTML file'), file)
    await user.type(screen.getByLabelText('New artifact title'), 'Uploaded viz')
    await user.type(
      screen.getByLabelText('Static fallback'),
      'Static fallback text'
    )
    await user.type(screen.getByLabelText('Searchable summary'), 'Summary')
    await user.click(screen.getByRole('button', { name: 'Upload and select' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Signed URL expired'
    )
    expect(screen.getByLabelText('HTML file')).toBeInTheDocument()
  })
})
