// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ArtifactFrame } from './artifact-frame.js'

function post(data: unknown, source: Window | null) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, source }))
  })
}

const FRAME = {
  src: 'https://app.example/artifact/aif_testinstance',
  title: 'Quarterly viz',
  fallbackText: 'Static fallback text.',
}

describe('ArtifactFrame', () => {
  it('renders a scripts-only sandboxed iframe with an accessible label', () => {
    render(<ArtifactFrame {...FRAME} available instanceId="aif_testinstance" />)
    const iframe = screen.getByTitle('Quarterly viz') as HTMLIFrameElement
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts')
    expect(iframe.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(iframe.style.width).toBe('100%')
    expect(
      screen.getByRole('figure', { name: 'Artifact: Quarterly viz' })
    ).toBeInTheDocument()
    expect(screen.getByText('Static fallback text.')).toBeInTheDocument()
    expect(
      screen.getByText('Static fallback', { selector: 'summary' })
    ).toBeInTheDocument()
  })

  it('renders no iframe when the pin is unavailable', () => {
    const { container } = render(<ArtifactFrame {...FRAME} available={false} />)
    expect(container.querySelector('iframe')).toBeNull()
    expect(screen.getByText('Static fallback text.')).toBeInTheDocument()
    expect(screen.getByText(/unavailable/)).toBeInTheDocument()
  })

  it('applies bound resizes and clamps abuse', async () => {
    render(<ArtifactFrame {...FRAME} available instanceId="aif_testinstance" />)
    const iframe = screen.getByTitle('Quarterly viz') as HTMLIFrameElement
    const source = iframe.contentWindow as Window
    post({ type: 'artifact:ready', instanceId: 'aif_testinstance' }, source)
    post(
      {
        type: 'artifact:resize',
        instanceId: 'aif_testinstance',
        height: 300,
      },
      source
    )
    expect(iframe.style.height).toBe('300px')
    post(
      {
        type: 'artifact:resize',
        instanceId: 'aif_testinstance',
        height: 99999,
      },
      source
    )
    expect(iframe.style.height).toBe('300px')
  })

  it('requires an explicit click to download exports', async () => {
    const user = userEvent.setup()
    const click = vi.fn()
    const createElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const element = createElement(tag)
      if (tag === 'a') element.click = click as unknown as typeof element.click
      return element
    }) as typeof document.createElement)
    try {
      render(<ArtifactFrame {...FRAME} available instanceId="aif_export01" />)
      const iframe = screen.getByTitle('Quarterly viz') as HTMLIFrameElement
      const source = iframe.contentWindow as Window
      post({ type: 'artifact:ready', instanceId: 'aif_export01' }, source)
      post(
        {
          type: 'artifact:export-data',
          instanceId: 'aif_export01',
          mediaType: 'text/csv',
          fileName: 'data.csv',
          text: 'a,b',
        },
        source
      )
      expect(click).not.toHaveBeenCalled()
      await user.click(
        await screen.findByRole('button', { name: 'Download data.csv' })
      )
      expect(click).toHaveBeenCalledTimes(1)
    } finally {
      ;(
        document.createElement as unknown as { mockRestore: () => void }
      ).mockRestore()
    }
  })

  it('stops on demand and after repeated violations, with reload recovery', async () => {
    const user = userEvent.setup()
    const onViolation = vi.fn()
    const { container } = render(
      <ArtifactFrame
        {...FRAME}
        available
        instanceId="aif_stopit01"
        onViolation={onViolation}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Stop artifact' }))
    expect(container.querySelector('iframe')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Reload artifact' }))
    screen.getByTitle('Quarterly viz') as HTMLIFrameElement
    for (let i = 0; i < 5; i++) {
      post(
        { type: 'artifact:resize', instanceId: 'aif_stopit01', height: 1 },
        {} as Window
      )
    }
    expect(onViolation).toHaveBeenCalledWith('unbound-message')
    expect(container.querySelector('iframe')).toBeNull()
    expect(screen.getByText(/stopped after repeated/)).toBeInTheDocument()
  })
})
