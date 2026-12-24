/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { DockHost } from './dock-host'

afterEach(cleanup)

describe('DockHost', () => {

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
