/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { DockHost } from './dock-host'

afterEach(cleanup)

describe('DockHost', () => {
  it('shows the rail in the right column on expanded', () => {
    window.innerWidth = 1280
    render(
      <DockHost rail={<aside>Widgets</aside>}>
        <main>Page</main>
      </DockHost>
    )
    const host = document.querySelector('[data-slot="dock-host"]')
    expect(host).toHaveAttribute('data-panels', '0')
    expect(host).toContainElement(screen.getByText('Widgets'))
  })

  it('renders no host column below expanded', () => {
    window.innerWidth = 390
    render(
      <DockHost rail={<aside>Widgets</aside>}>
        <main>Page</main>
      </DockHost>
    )
    expect(document.querySelector('[data-slot="dock-host"]')).toBeNull()
  })
})
