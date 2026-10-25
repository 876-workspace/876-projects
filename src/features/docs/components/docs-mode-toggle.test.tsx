import { fireEvent, render, screen, cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DocsModeToggle } from './docs-mode-toggle.js'

const mocks = vi.hoisted(() => ({ replace: vi.fn() }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/projects/p/docs',
  useRouter: () => mocks,
}))
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})
afterEach(cleanup)
describe('Docs density preference', () => {
  it('hides Maintain from a reader without permission', () => {
    render(
      <DocsModeToggle base="/projects/p/docs" userId="u" canMaintain={false} />
    )
    expect(screen.queryByRole('link', { name: 'Maintain' })).toBeNull()
  })
  it('stores the choice under the acting user and project', () => {
    render(<DocsModeToggle base="/projects/p/docs" userId="u" canMaintain />)
    fireEvent.click(screen.getByRole('link', { name: 'Maintain' }))
    expect(localStorage.getItem('projects:docs-mode:u:/projects/p/docs')).toBe(
      'maintain'
    )
    fireEvent.click(screen.getByRole('link', { name: 'Read' }))
    expect(localStorage.getItem('projects:docs-mode:u:/projects/p/docs')).toBe(
      'reader'
    )
  })
  it('restores Maintain only for an authorized user', () => {
    localStorage.setItem('projects:docs-mode:u:/projects/p/docs', 'maintain')
    render(<DocsModeToggle base="/projects/p/docs" userId="u" canMaintain />)
    expect(mocks.replace).toHaveBeenCalledWith('/projects/p/docs/maintain')
  })
})
