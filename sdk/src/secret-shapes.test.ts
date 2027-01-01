import { describe, expect, it } from 'vitest'
import { hasSecretShape, redactSecretShapes } from './secret-shapes.js'

// Made up, and built from parts so that no scanner takes them for real keys.
const body = (length: number) =>
  'a1B2c3D4e5F6g7H8j9K0'.repeat(10).slice(0, length)
const upper = (length: number) => body(length).toUpperCase()
const jwt = ['eyJ' + body(20), body(40), body(43)].join('.')
const KEYS: Array<[string, string]> = [
  ['OpenAI project', ['sk', 'proj', body(60)].join('-')],
  ['OpenAI service account', ['sk', 'svcacct', body(60)].join('-')],
  ['Anthropic', ['sk', 'ant', 'api03', body(80)].join('-')],
  ['xAI', ['xai', body(80)].join('-')],
  ['Google API', 'AI' + 'za' + body(35)],
  ['Google auth', 'AQ' + '.Ab' + body(50)],
  ['Google OAuth secret', ['GOCSPX', body(28)].join('-')],
  ['Google access', 'ya' + '29.' + body(60)],
  ['AWS', 'AK' + 'IA' + upper(16)],
  ['AWS temporary', 'AS' + 'IA' + upper(16)],
  ['AWS session', 'IQo' + 'Jb3JpZ2lu' + body(150)],
  ['GitHub', ['ghp', body(36)].join('_')],
  ['GitHub installation', ['ghs', '123456', jwt].join('_')],
  ['GitHub fine-grained', ['github', 'pat', body(40)].join('_')],
  ['Slack bot', ['xoxb', '12345678901', body(24)].join('-')],
  ['Slack app', ['xapp', '1', 'A0B1', body(40)].join('-')],
  ['Slack rotating', ['xoxe.xoxp', '1', body(60)].join('-')],
  ['npm', ['npm', body(36)].join('_')],
  ['Stripe', ['sk', 'live', body(24)].join('_')],
  ['Stripe restricted', ['rk', 'test', body(24)].join('_')],
  ['Stripe webhook', ['whsec', body(32)].join('_')],
  ['Supabase', ['sb', 'secret', body(31)].join('_')],
  ['Supabase personal', ['sbp', 'a1b2c3d4'.repeat(5)].join('_')],
  ['876 service', ['876', 'sk', body(40)].join('_')],
  ['876 worker', ['pjdt', body(43)].join('_')],
  ['876 handoff', ['pjho', body(43)].join('_')],
  ['876 machine', ['machine', body(43)].join('_')],
  ['JWT', jwt],
]

describe('redactSecretShapes', () => {
  // Regression: PROJ-1553, keys of several providers stayed in reports.
  it.each(KEYS)('removes a key of %s wherever it stands', (_, key) => {
    for (const [text, expected] of [
      [key, '[redacted]'],
      [
        `The call used ${key}, then failed.`,
        'The call used [redacted], then failed.',
      ],
      [
        JSON.stringify({ log: `first\n${key}\nlast` }),
        '{"log":"first\\n[redacted]\\nlast"}',
      ],
      [
        `https://x.test/cb?key=${key}&page=2`,
        'https://x.test/cb?key=[redacted]&page=2',
      ],
    ] as const)
      expect(redactSecretShapes(text)).toBe(expected)
  })

  it.each([
    ['used', ['sk', 'proj', body(60)].join('-')],
    ['x', ['sk', 'ant', 'api03', body(80)].join('-')],
    ['key_of', ['sk', 'svcacct', body(60)].join('-')],
    ['old', ['sk', body(48)].join('-')],
    ['my', ['xai', body(80)].join('-')],
  ])('removes a key behind "%s" and a hyphen or underscore', (word, key) => {
    for (const join of ['-', '_'])
      expect(redactSecretShapes(`log ${word}${join}${key}, end`)).toBe(
        `log ${word}${join}[redacted], end`
      )
  })

  it.each([
    [
      'postgres://app:pa:ss@word@db.test:5432/x',
      'postgres://[redacted]@db.test:5432/x',
    ],
    ['mysql://app:pa/ss?w@db.test/x', 'mysql://[redacted]@db.test/x'],
    ['redis://:hunter2@cache.test', 'redis://[redacted]@cache.test'],
    [
      `git clone https://${body(40)}@git.test/a.git`,
      'git clone https://[redacted]@git.test/a.git',
    ],
    ['DB_PASSWORD="two words 1" next', 'DB_PASSWORD="[redacted]" next'],
    [
      String.raw`{\"api_key\":\"abcd1234\",\"n\":1}`,
      String.raw`{\"api_key\":\"[redacted]\",\"n\":1}`,
    ],
    [
      `AWS_SECRET_ACCESS_KEY=${body(20)}/${body(19)}`,
      'AWS_SECRET_ACCESS_KEY=[redacted]',
    ],
    ['password: hunter2,x and more', 'password: [redacted] and more'],
    ['Authorization: Token abcdef', 'Authorization: Token [redacted]'],
    ['Cookie: a=1; b="2"\nAccept: */*', 'Cookie: [redacted]\nAccept: */*'],
    ['{"cookie":"a=1; b=2","ok":true}', '{"cookie":"[redacted]","ok":true}'],
  ])('removes what a name or an address marks: %s', (text, expected) => {
    expect(redactSecretShapes(text)).toBe(expected)
    expect(redactSecretShapes(expected)).toBe(expected)
  })

  it('removes a private key that was cut off, and nothing behind its name alone', () => {
    const begin = ['-----BEGIN RSA', 'PRIVATE KEY-----'].join(' ')
    expect(
      redactSecretShapes(`x ${begin}\n${body(64)}\n${body(64)}\n${body(9)}`)
    ).toBe('x [redacted private key]')
    expect(redactSecretShapes(`A file with ${begin} is refused.\nDone.`)).toBe(
      'A file with [redacted private key] is refused.\nDone.'
    )
  })

  it.each([
    'Merged 2953b028d76ed0c4f6c0093366fecc2fe97fef88 for PROJ-1553.',
    'token: cli/src/daemon/redact.ts:22, secret: ./sdk/src/a.ts',
    'See https://github.com/876-workspace/876-projects/pull/703?w=1#L2 and git@github.com:a/b.git',
    'ssh://git@github.com/a/b.git at http://localhost:3000/@scope',
    'Tokens: 1,234,567. inputTokens=120000 "min_tokens":4096}',
    'The token: renewed before it ends. Basic authentication, bearer tokens.',
    'const token = await readToken(); token: string; password: process.env.X',
    'credentialId: cred_123, API_KEY=<YOUR_API_KEY> TOKEN=$TOKEN',
    'xai-grok-4-fast-reasoning on task-list-of-the-whole-project',
    'risk-assessment-of-the-release-2027, docs-sk-translations-2026-12-31',
    'multi-task-project-planning in locale-sk-internationalization and my-sk-antivirus',
  ])('leaves ordinary text as it is: %s', (text) => {
    expect(redactSecretShapes(text)).toBe(text)
    expect(hasSecretShape(text)).toBe(false)
  })

  it('stays fast on long text without spaces', () => {
    const started = performance.now()
    for (const piece of [
      'a.',
      'token',
      'http://a:',
      'Cookie:',
      'A1_-',
      '-----BEGIN PRIVATE KEY-----',
    ])
      redactSecretShapes(piece.repeat(Math.ceil(200_000 / piece.length)))
    expect(performance.now() - started).toBeLessThan(5_000)
  })
})
