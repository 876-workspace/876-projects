import { expect, it, vi } from 'vitest'
import { createProjectsClient } from '../client.js'
import { testCredential } from '../test-credential.js'

it('uses the selected workspace form and preserves the idempotency key and issue receipt', async () => {
  const receipt = {
    object: 'projects.issue-intake-receipt',
    issueId: 'iss_1',
    identifier: 'TRI-15',
  }
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValue(Response.json({ data: receipt, error: null }))
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })
  const input = {
    requestId: '04adf176-68b4-410b-8cee-75234afd29ed',
    title: 'Need help',
    answers: { product: 'Invoice' },
  }
  const result = await client.issueIntake.submit('org 1', 'intake_1', input, {
    actorMembershipId: 'mem_1',
  })
  expect(result.data).toEqual(receipt)
  const [url, init] = fetch.mock.calls[0]!
  expect(url).toBe(
    'http://projects.test/v1/organizations/org%201/issue-intake/intake_1/submit'
  )
  expect(JSON.parse(String(init?.body))).toEqual(input)
  expect(new Headers(init?.headers).get('x-actor-membership-id')).toBe('mem_1')
})
