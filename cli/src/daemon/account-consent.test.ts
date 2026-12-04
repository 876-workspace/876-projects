import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  readProviderAccountMetadata,
  syncAccountsToApi,
  writeAccountsConfig,
} from './accounts.js'
import { readAccountState } from './account-state.js'

describe('account names consent and Codex reference', () => {
  let home: string
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), '876-consent-'))
    await mkdir(join(home, '.claude'), { recursive: true })
    await writeFile(
      join(home, '.claude', '.claude.json'),
      JSON.stringify({
        oauthAccount: {
          emailAddress: 'reader@example.com',
          subscriptionType: 'Max',
        },
      })
    )
    await writeAccountsConfig(home, {
      accounts: {
        claude: {
          accountKey: 'claude',
          label: 'Claude',
          providerKey: 'anthropic',
          kind: 'subscription',
          providerAccountId: 'synth-claude',
        },
      },
      instances: {
        c1: {
          id: 'c1',
          harness: 'claude',
          accountKey: 'claude',
          configDir: '~/.claude',
          confidence: 'high',
        },
      },
    })
  })
  afterEach(async () => {
    await rm(home, { recursive: true, force: true })
  })

  const sync = async (flags: {
    readSignInFiles?: boolean
    showAccountNames?: boolean
  }) => {
    const upsertAccount = vi.fn(async (input) => ({ ...input }) as never)
    await syncAccountsToApi({
      homeDir: home,
      machineId: 'm1',
      salt: 'salt',
      upsertAccount,
      upsertInstance: vi.fn(async () => ({}) as never),
      ...flags,
    })
    return upsertAccount.mock.calls[0]![0] as Record<string, unknown>
  }

  it('sends no name while the name setting is off', async () => {
    const sent = await sync({ readSignInFiles: true, showAccountNames: false })
    expect(sent).not.toHaveProperty('displayName')
    expect(sent.planLabel).toBe('Max')
  })

  it('sends no name or plan when sign-in files may not be read', async () => {
    const sent = await sync({ readSignInFiles: false, showAccountNames: true })
    expect(sent).not.toHaveProperty('displayName')
    expect(sent).not.toHaveProperty('planLabel')
  })

  it('sends a masked name when both settings are on', async () => {
    const sent = await sync({ readSignInFiles: true, showAccountNames: true })
    expect(sent.displayName).toBe('re…@example.com')
    expect((await readAccountState(home)).namesSent).toBe(true)
  })

  it('clears names once after the setting turns off', async () => {
    await sync({ readSignInFiles: true, showAccountNames: true })
    const cleared = await sync({
      readSignInFiles: true,
      showAccountNames: false,
    })
    expect(cleared.displayName).toBeNull()
    expect((await readAccountState(home)).namesSent).toBe(false)
    const after = await sync({ readSignInFiles: true, showAccountNames: false })
    expect(after).not.toHaveProperty('displayName')
  })

  it('creates one Codex reference per directory and reads no file there', async () => {
    await mkdir(join(home, '.codex'), { recursive: true })
    // Unreadable on purpose: reading it would throw or change the result.
    await writeFile(join(home, '.codex', 'auth.json'), '{not json')
    const input = { harness: 'codex', configDir: '~/.codex', homeDir: home }
    const first = await readProviderAccountMetadata(input)
    const second = await readProviderAccountMetadata(input)
    expect(first).toMatchObject({ confidence: 'high' })
    expect(first.providerAccountId).toMatch(/^codexref_[0-9a-f]{16}$/)
    expect(first.hashIdentity).toBe(first.providerAccountId)
    expect(second).toEqual(first)
    expect(await readFile(join(home, '.codex', 'auth.json'), 'utf8')).toBe(
      '{not json'
    )
    const other = await readProviderAccountMetadata({
      ...input,
      configDir: '~/.codex2',
    })
    expect(other.providerAccountId).not.toBe(first.providerAccountId)
  })
})
