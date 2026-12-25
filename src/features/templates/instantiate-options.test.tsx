// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { InstantiateOptions } from './instantiate-options.js'

function flagCheckbox(label: string): HTMLElement {
  return screen.getByRole('checkbox', { name: label })
}

describe('InstantiateOptions', () => {
  afterEach(cleanup)

  it('honours defaultValues that exclude a part of the template', () => {
    render(<InstantiateOptions defaultValues={{ includeBudgets: false }} />)

    expect(flagCheckbox('Budgets')).not.toBeChecked()
    expect(flagCheckbox('Work items')).toBeChecked()
    expect(flagCheckbox('Dependencies')).toBeChecked()
  })

  it('submits every flag through form data as a string', () => {
    const { container } = render(
      <form>
        <InstantiateOptions defaultValues={{ includeDependencies: false }} />
      </form>
    )

    const form = container.querySelector('form')
    if (!form) throw new Error('Expected a form')

    const data = new FormData(form)

    expect(data.get('includeWorkItems')).toBe('true')
    expect(data.get('includeDependencies')).toBe('false')
    expect(data.get('includeBudgets')).toBe('true')
  })
})
