// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import Scenarios from './scenarios.js'
import Steps from './steps.js'
import Tradeoffs from './tradeoffs.js'
import Sequence from './sequence.js'
import DataSchema from './data-schema.js'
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
it('renders tradeoffs, messages and schema fields', () => {
  const view = render(
    <Tradeoffs data={exhibitCatalog['decision.tradeoffs'].examples[0]} />
  )
  expect(screen.getByText('strong')).toBeInTheDocument()
  view.unmount()
  render(<Sequence data={exhibitCatalog['diagram.sequence'].examples[0]} />)
  expect(screen.getByRole('list')).toHaveTextContent('Client → Server: Request')
  cleanup()
  render(<DataSchema data={exhibitCatalog['data.schema'].examples[0]} />)
  expect(screen.getByText('id (key)')).toBeInTheDocument()
})
