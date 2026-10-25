import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DocsApiExplorer } from './docs-api-explorer.js'

const received = vi.hoisted(() => vi.fn())
vi.mock('next/dynamic', () => ({
  default: () => (props: Record<string, unknown>) => {
    received(props)
    return <div>Explorer reference</div>
  },
}))
afterEach(cleanup)

it('uses the canonical document for download and forbids execution, remote fetching and credential persistence', () => {
  const document = {
    openapi: '3.1.0',
    info: { title: 'Billing API', version: '1' },
    paths: {},
  }
  render(<DocsApiExplorer document={document} />)
  const options = received.mock.lastCall![0] as {
    spec: unknown
    supportedSubmitMethods: string[]
    requestInterceptor: () => never
  }
  expect(options).toMatchObject({
    spec: document,
    supportedSubmitMethods: [],
    tryItOutEnabled: false,
    persistAuthorization: false,
    withCredentials: false,
    queryConfigEnabled: false,
  })
  expect(() => options.requestInterceptor()).toThrow(
    'Network requests are disabled'
  )
  const href = screen
    .getByRole('link', { name: 'Download OpenAPI' })
    .getAttribute('href')!
  expect(JSON.parse(decodeURIComponent(href.split(',')[1]!))).toEqual(document)
})
