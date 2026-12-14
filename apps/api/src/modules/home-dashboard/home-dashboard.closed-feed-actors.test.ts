import { describe, expect, it } from 'vitest'
import { resolveClosingModel } from './home-dashboard.closed-feed-actors.js'

const catalog = [
  { key: 'gpt-6-luna', name: 'GPT 6 Luna', aliases: [] },
  { key: 'gpt-6.2-sol', name: 'GPT 6.2 Sol', aliases: ['codex-sol'] },
]
const reported = {
  modelKey: 'gpt-6-luna',
  canonicalModelKey: 'gpt-6-luna',
  rawModelIdentifier: 'gpt-6-luna',
}

describe('closed Issue model attribution', () => {
  it('prefers the recorded Sol launch even when the later observation claims Luna', () => {
    expect(
      resolveClosingModel({ ...reported, launchModelKey: 'codex-sol' }, catalog)
    ).toEqual({ key: 'gpt-6.2-sol', name: 'GPT 6.2 Sol' })
  })

  it('still shows the runtime model when unmanaged work has no launch identity', () => {
    expect(
      resolveClosingModel({ ...reported, launchModelKey: null }, catalog)
    ).toEqual({ key: 'gpt-6-luna', name: 'GPT 6 Luna' })
  })
})
