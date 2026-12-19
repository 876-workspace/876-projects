/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import * as React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { createChromeSlot } from './chrome-slot'

afterEach(cleanup)

const slot = createChromeSlot<string>('Test', (a, b) => a === b)

function Declare({ value }: { value: string | null }) {
  const anchor = React.useRef<HTMLSpanElement>(null)
  slot.useDeclare(value, anchor)
  return <span ref={anchor} />
}

function Read() {
  return <output>{slot.useDeclarations().join(',')}</output>
}

describe('createChromeSlot', () => {
  it('orders declarations outermost first by document order, not mount order', () => {
    render(
      <slot.Provider>
        <Declare value="layout" />
        <div>
          <Declare value="page" />
        </div>
        <Read />
      </slot.Provider>
    )
    expect(screen.getByRole('status')).toHaveTextContent('layout,page')
  })

  it('drops a declaration when it unmounts or declares null', () => {
    const view = render(
      <slot.Provider>
        <Declare value="layout" />
        <Declare value="page" />
        <Read />
      </slot.Provider>
    )
    view.rerender(
      <slot.Provider>
        <Declare value="layout" />
        <Declare value={null} />
        <Read />
      </slot.Provider>
    )
    expect(screen.getByRole('status')).toHaveTextContent(/^layout$/)
  })
})
