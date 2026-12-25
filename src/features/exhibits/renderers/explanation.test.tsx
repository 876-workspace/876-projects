// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import Scenarios from './scenarios.js'
import Steps from './steps.js'
import { exhibitCatalog } from '@876/projects/exhibits'

afterEach(cleanup)
it('changes scenario outcomes and steps through authored content', () => {
  const view = render(
    <Scenarios data={exhibitCatalog['model.scenarios'].examples[0]} />
  )
  expect(screen.getByText(/Effort: Low/)).toBeInTheDocument()
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'large' } })
  expect(screen.getByText(/Effort: High/)).toBeInTheDocument()
  view.unmount()
  render(<Steps data={exhibitCatalog['explainer.steps'].examples[0]} />)
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByText('Step 2 of 2')).toBeInTheDocument()
})
