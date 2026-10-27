import { expect, it, vi } from 'vitest'
import { apiVersion } from './api-version.js'

it('reports the API commit and identifies deployments without version metadata', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ data: { commit: 'abc123' } }))
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ data: { status: 'ok' } }))
    )
  await expect(apiVersion('https://projects.test/', fetch)).resolves.toBe(
    'abc123'
  )
  expect(fetch).toHaveBeenCalledWith(
    'https://projects.test/health',
    expect.any(Object)
  )
  await expect(apiVersion('https://projects.test', fetch)).resolves.toContain(
    'does not report a commit'
  )
})
