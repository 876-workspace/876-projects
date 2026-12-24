import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RecoverableSection } from './recoverable-section'

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({
  useParams: () => ({}),
  useRouter: () => ({ refresh }),
}))
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('RecoverableSection', () => {
  it('keeps sibling content, hides the thrown message, and asks the router to refetch on retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let fail = true
    function Content() {
      if (fail) throw new Error('private server message')
      return <p>Section ready</p>
    }
    render(
      <>
        <p>Sibling ready</p>
        <RecoverableSection title="Section unavailable">
          <Content />
        </RecoverableSection>
      </>
    )
    expect(screen.getByText('Sibling ready')).toBeVisible()
    expect(screen.getByRole('alert')).toHaveTextContent('Section unavailable')
    expect(screen.queryByText('private server message')).not.toBeInTheDocument()
    fail = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Section ready')).toBeVisible()
  })
})
