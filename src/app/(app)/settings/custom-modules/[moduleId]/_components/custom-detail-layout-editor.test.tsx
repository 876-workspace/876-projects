/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CustomModule, CustomModuleField } from '@876/projects/contracts'
import { CustomDetailLayoutEditor } from './custom-detail-layout-editor.js'

const mock = vi.hoisted(() => ({ request: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mock.refresh }),
}))
vi.mock('@/lib/client/request', () => ({ request: mock.request }))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})
const module = { id: 'mod', version: 3 } as CustomModule
const fields = [
  { id: 'owner-field', key: 'owner', label: 'Owner', fieldType: 'text' },
] as CustomModuleField[]

describe('Custom record layout editor', () => {
  it('previews pinned properties and sends the reviewed placement with the edit version', async () => {
    mock.request.mockResolvedValue({
      data: {
        ...module,
        version: 4,
        detailLayout: { pinned: ['owner'], hidden: [], groups: [] },
      },
      error: null,
    })
    render(<CustomDetailLayoutEditor module={module} fields={fields} />)
    fireEvent.change(screen.getByLabelText('Owner'), {
      target: { value: 'pinned' },
    })
    expect(
      screen.getByRole('region', { name: 'Pinned properties' })
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save detail layout' }))
    expect(await screen.findByText('Record detail layout saved.')).toBeTruthy()
    expect(JSON.parse(mock.request.mock.calls[0][1].body)).toEqual({
      expectedVersion: 3,
      detailLayout: { pinned: ['owner'], hidden: [], groups: [] },
    })
    expect(mock.refresh).toHaveBeenCalledOnce()
  })
  it('does not claim success or refresh if another editor saved first', async () => {
    mock.request.mockResolvedValue({
      data: null,
      error: { message: 'The module changed.' },
    })
    render(<CustomDetailLayoutEditor module={module} fields={fields} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save detail layout' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(mock.refresh).not.toHaveBeenCalled()
  })
})
