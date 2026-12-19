import { render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'

import { PhoneListSwitch } from './phone-list-switch'

const original = window.innerWidth

function setWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: width,
  })
}

afterEach(() => setWidth(original))

const view = (
  <PhoneListSwitch
    phone={<p>phone rows</p>}
    desktop={<p>desktop table</p>}
    desktopFallback={<p>table skeleton</p>}
  />
)

describe('PhoneListSwitch', () => {
  it('renders both loading states behind CSS before hydration', () => {
    const html = renderToString(view)
    expect(html).toContain('contents md:hidden')
    expect(html).toContain('contents max-md:hidden')
    expect(html).toContain('table skeleton')
    expect(html).not.toContain('phone rows')
    expect(html).not.toContain('desktop table')
  })

  it('mounts only the phone rows below 768px', () => {
    setWidth(390)
    render(view)
    expect(screen.getByText('phone rows')).toBeTruthy()
    expect(screen.queryByText('desktop table')).toBeNull()
  })

  it('mounts only the desktop table from 768px', () => {
    setWidth(1280)
    render(view)
    expect(screen.getByText('desktop table')).toBeTruthy()
    expect(screen.queryByText('phone rows')).toBeNull()
  })
})
