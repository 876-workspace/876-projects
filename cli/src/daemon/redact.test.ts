import { describe, expect, it } from 'vitest'

import { redactSecrets } from './redact.js'

describe('redactSecrets', () => {
  it('redacts known secrets and token patterns', () => {
    const text = redactSecrets(
      'auth Bearer abcdefghijklmnop and PROJECTS_DELEGATION_TOKEN=s3cretvalue1 raw s3cretvalue1',
      ['s3cretvalue1']
    )
    expect(text).not.toContain('s3cretvalue1')
    expect(text).not.toContain('abcdefghijklmnop')
  })
})

it('removes unlabeled provider tokens, authorization headers, cookie values, and PEM data', () => {
  const secrets = [
    'sk-ant-fakePreviewSecret0123456789',
    'github_pat_exampleOnlyToken123456',
    'eyJhbGciOiJIUzI1NiJ9.payloadExample1.signatureExample12',
    'YXNzaWduZWRfZml4dHVyZQ==',
    'cookieExampleValue',
    'secondCookieValue',
    'mock-private-key-body',
  ]
  const rendered = redactSecrets(
    [
      secrets[0],
      secrets[1],
      secrets[2],
      `Authorization: Basic ${secrets[3]}`,
      `Cookie: first=${secrets[4]}; second=${secrets[5]}`,
      '-----BEGIN OPENSSH PRIVATE KEY-----',
      secrets[6],
      '-----END OPENSSH PRIVATE KEY-----',
    ].join('\n')
  )
  for (const secret of secrets) expect(rendered).not.toContain(secret)
  expect(rendered).toContain('Basic [redacted]')
})
