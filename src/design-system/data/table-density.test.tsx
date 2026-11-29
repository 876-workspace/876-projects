/** @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  parseTableDensity,
  useTableDensity,
  type TableDensity,
} from './table-density.js'

function DensityProbe({
  storageKey,
  initial,
  label = 'density',
}: {
  storageKey: string
  initial?: TableDensity
  label?: string
}) {
  const [density, setDensity] = useTableDensity(storageKey, initial)
  return (
    <div>
      <span data-testid={label}>{density}</span>
      <button
        type="button"
        onClick={() =>
          setDensity(density === 'compact' ? 'comfortable' : 'compact')
        }
      >
        Toggle {label}
      </button>
    </div>
  )
}

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.restoreAllMocks()
})

describe('parseTableDensity', () => {
  it('accepts compact and defaults all other values to comfortable', () => {
    expect(parseTableDensity('compact')).toBe('compact')
    expect(parseTableDensity('comfortable')).toBe('comfortable')
    expect(parseTableDensity(null)).toBe('comfortable')
    expect(parseTableDensity(undefined)).toBe('comfortable')
    expect(parseTableDensity('dense')).toBe('comfortable')
  })
})

describe('useTableDensity', () => {
  it('hydrates from initial without mismatch when compact is stored, then applies stored value', () => {
    window.localStorage.setItem('projects:table-density:issues', 'compact')

    const serverHtml = renderToString(<DensityProbe storageKey="issues" />)
    expect(serverHtml).toContain('>comfortable<')

    const container = document.createElement('div')
    container.innerHTML = serverHtml
    document.body.appendChild(container)

    const onRecoverableError = vi.fn()
    const roots: ReturnType<typeof hydrateRoot>[] = []
    try {
      act(() => {
        roots.push(
          hydrateRoot(container, <DensityProbe storageKey="issues" />, {
            onRecoverableError,
          })
        )
      })

      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(
        container.querySelector('[data-testid="density"]')?.textContent
      ).toBe('compact')
    } finally {
      for (const mounted of roots) {
        act(() => {
          mounted.unmount()
        })
      }
      container.remove()
    }
  })

  it('persists updates to localStorage and syncs consumers sharing a key', () => {
    render(
      <>
        <DensityProbe storageKey="shared" label="first" />
        <DensityProbe storageKey="shared" label="second" />
      </>
    )

    expect(screen.getByTestId('first').textContent).toBe('comfortable')
    expect(screen.getByTestId('second').textContent).toBe('comfortable')

    fireEvent.click(screen.getByRole('button', { name: 'Toggle first' }))

    expect(window.localStorage.getItem('projects:table-density:shared')).toBe(
      'compact'
    )
    expect(screen.getByTestId('first').textContent).toBe('compact')
    expect(screen.getByTestId('second').textContent).toBe('compact')
  })

  it('keeps working in memory when localStorage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    render(<DensityProbe storageKey="private-mode" />)
    expect(screen.getByTestId('density').textContent).toBe('comfortable')

    fireEvent.click(screen.getByRole('button', { name: 'Toggle density' }))
    expect(screen.getByTestId('density').textContent).toBe('compact')
  })
})
