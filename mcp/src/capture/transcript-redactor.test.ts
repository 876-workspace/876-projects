import { describe, expect, it } from 'vitest'

import { collectRuntimeSecrets, redactTranscript } from './transcript-redactor.js'

function redact(value: string, secrets: string[] = []) {
  return Buffer.from(redactTranscript(Buffer.from(value), secrets)).toString(
    'utf8'
  )
}

describe('transcript redaction', () => {
  it('redacts authorization headers and cookies', () => {
    const result = redact(
      'Authorization: Bearer abcdefghijklmnopqrstuvwxyz\nCookie: session=secretcookievalue; HttpOnly'
    )
    expect(result).not.toContain('abcdefghijklmnopqrstuvwxyz')
    expect(result).not.toContain('secretcookievalue')
    expect(result).toContain('[REDACTED_SECRET]')
  })

  it('redacts JWTs and private key blocks', () => {
    const jwt =
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature12345678'
    const key =
      '-----BEGIN PRIVATE KEY-----\nprivate-key-material\n-----END PRIVATE KEY-----'
    const result = redact(`${jwt}\n${key}`)
    expect(result).not.toContain(jwt)
    expect(result).not.toContain('private-key-material')
  })

  it('redacts OpenAI, Anthropic, GitHub, AWS, and database credentials', () => {
    const secrets = [
      'sk-123456789012345678901234567890',
      'sk-ant-123456789012345678901234567890',
      'ghp_123456789012345678901234567890',
      'AKIA1234567890ABCDEF',
    ]
    const result = redact(
      `${secrets.join(' ')} postgres://dbuser:database-password@db.example.test:5432/app`
    )
    for (const secret of secrets) expect(result).not.toContain(secret)
    expect(result).not.toContain('database-password')
    expect(result).toContain('db.example.test')
  })

  it('redacts structured sensitive fields and exact runtime environment values', () => {
    const runtimeSecret = 'runtime-secret-value-876'
    const collected = collectRuntimeSecrets({ API_TOKEN: runtimeSecret })
    const result = redact(
      JSON.stringify({
        api_key: 'structured-secret-value',
        output: runtimeSecret,
      }),
      collected
    )
    expect(result).not.toContain('structured-secret-value')
    expect(result).not.toContain(runtimeSecret)
  })

  it('ignores short environment values and does not over-redact normal source', () => {
    expect(collectRuntimeSecrets({ API_TOKEN: 'tiny' })).toEqual([])
    const source = 'const requestId = "550e8400-e29b-41d4-a716-446655440000";'
    expect(redact(source)).toBe(source)
  })
})
