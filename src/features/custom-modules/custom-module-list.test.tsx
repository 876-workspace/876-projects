// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { CustomModuleList } from './custom-module-list.js'
import type { CustomModule } from './types.js'

function makeModule(overrides?: Partial<CustomModule>): CustomModule {
  return {
    object: 'projects.custom-module',
    id: 'mod_1',
    key: 'risks',
    scope: 'project',
    projectId: 'proj_1',
    singularName: 'Risk',
    pluralName: 'Risks',
    icon: 'alert',
    version: 1,
    fieldCount: 3,
    recordCount: 7,
    updatedAt: Date.UTC(2026, 2, 4) / 1000,
    ...overrides,
  }
}

describe('CustomModuleList', () => {
  afterEach(cleanup)

  it('encodes the module id in the href', () => {
    render(
      <CustomModuleList
        modules={[makeModule({ id: 'mod/one two' })]}
        hrefBase="/modules"
      />
    )

    expect(
      within(screen.getByRole('table')).getByRole('link', { name: 'Risks' })
    ).toHaveAttribute('href', '/modules/mod%2Fone%20two')
  })

  it('trims a trailing slash on hrefBase', () => {
    render(<CustomModuleList modules={[makeModule()]} hrefBase="/modules/" />)

    expect(
      within(screen.getByRole('table')).getByRole('link', { name: 'Risks' })
    ).toHaveAttribute('href', '/modules/mod_1')
  })

  it('renders the updated date', () => {
    render(<CustomModuleList modules={[makeModule()]} hrefBase="/modules" />)

    expect(
      within(screen.getByRole('table')).getByText('Mar 4, 2026')
    ).toBeInTheDocument()
  })
})
