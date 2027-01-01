import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest'
import type { KnowledgeSyncInput, KnowledgeSyncResult } from '@876/projects'

import type { DelegationApi } from './daemon/delegations.js'
import type { HostEnvironment } from './env.js'
import {
  collectDefaultBranchKnowledgeFiles,
  commandKnowledgeSync,
} from './knowledge-sync.js'

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

// Git, here and in the code under test, reads no settings of the machine: an
// address rewrite there changes what the tests read back.
beforeEach(() => {
  vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null')
  vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1')
  vi.stubEnv('GIT_CONFIG_COUNT', undefined)
})

function git(args: string[], cwd: string): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  })
}

function initRepoWithMain(): string {
  const dir = makeTempDir('knowledge-sync-')
  git(['init', '-b', 'main'], dir)
  git(['remote', 'add', 'origin', 'git@github.com:876/sample-repo.git'], dir)
  fs.mkdirSync(path.join(dir, '.agents', 'adr'), { recursive: true })
  fs.writeFileSync(
    path.join(dir, '.agents', 'adr', '0001-ledger-entries.md'),
    `# Ledger entries are immutable\n\nEvery posted ledger entry is append-only so financial reports stay auditable.\n\n## Considered options\n\n- Update entries in place — destroys audit history.\n`,
    'utf8'
  )
  fs.writeFileSync(
    path.join(dir, 'GLOSSARY.md'),
    `# Billing\n\nTerms used across invoicing and customer payments.\n\n## Language\n\n**Invoice**: A request for payment issued to a customer.\n_Avoid_: bill, statement\n`,
    'utf8'
  )
  git(['add', '.'], dir)
  git(['commit', '-m', 'Initial knowledge files'], dir)
  return dir
}

function fakeEnv(homeDir: string): HostEnvironment {
  return {
    homeDir,
    platform: 'linux',
    pathDirs: [],
    pathSeparator: ':',
  }
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('eight76 knowledge sync', () => {
  it('reads only default-branch knowledge files and ignores uncommitted working-tree edits', () => {
    const repo = initRepoWithMain()

    // Modify working tree and add an untracked ADR on a feature branch.
    git(['checkout', '-b', 'feature/draft'], repo)
    fs.writeFileSync(
      path.join(repo, 'GLOSSARY.md'),
      `# Glossary\n\n### DraftTerm\nShould never be synced from dirty tree.\n`,
      'utf8'
    )
    fs.writeFileSync(
      path.join(repo, '.agents', 'adr', '0002-draft.md'),
      `# Draft ADR\n\nNot merged to main yet.\n`,
      'utf8'
    )

    const collected = collectDefaultBranchKnowledgeFiles(repo)
    expect(collected.defaultBranch).toBe('main')
    expect(collected.repository).toBe('git@github.com:876/sample-repo.git')
    expect(collected.commit).toMatch(/^[0-9a-f]{40}$/)
    expect(collected.parseErrors).toEqual([])
    expect(collected.files.map((f) => f.path)).toEqual([
      '.agents/adr/0001-ledger-entries.md',
      'GLOSSARY.md',
    ])
    expect(collected.files[1]?.content).toContain('Invoice')
    expect(collected.files[1]?.content).not.toContain('DraftTerm')
  })

  it('sends file content, commit, hashes, and split-from options to the API', async () => {
    const repo = initRepoWithMain()
    const syncSpy = vi.fn(
      async (
        _orgId: string,
        _input: KnowledgeSyncInput
      ): Promise<{ data: KnowledgeSyncResult; error: null }> => ({
        data: {
          object: 'projects.knowledge-sync-result',
          repositoryId: 'repo_new',
          commit: 'abc1234',
          summary: {
            created: 0,
            updated: 0,
            renamed: 0,
            movedRepository: 2,
            markedMissing: 0,
            unchanged: 0,
            errors: 0,
          },
          items: [],
          sources: [],
          errors: [],
        },
        error: null,
      })
    )
    const api = {
      organizationId: 'org_1',
      projects: {
        knowledge: {
          knowledgeSources: {
            sync: syncSpy,
          },
        },
      },
    } as unknown as DelegationApi
    const lines: string[] = []

    const code = await commandKnowledgeSync(
      [
        '--repo',
        repo,
        '--project',
        'INV',
        '--split-from',
        'git@github.com:876/monorepo.git',
        '--strip-prefix',
        'apps/invoice/',
      ],
      {
        env: fakeEnv(makeTempDir('home-')),
        out: { log: (m) => lines.push(m) },
        api,
      }
    )

    expect(code).toBe(0)
    expect(syncSpy).toHaveBeenCalledOnce()
    const [orgId, payload] = syncSpy.mock.calls[0]!
    expect(orgId).toBe('org_1')
    expect(payload.repository).toBe('git@github.com:876/sample-repo.git')
    expect(payload.defaultBranch).toBe('main')
    expect(payload.project).toBe('INV')
    expect(payload.splitFrom).toEqual({
      repository: 'git@github.com:876/monorepo.git',
      stripPrefix: 'apps/invoice/',
    })
    expect(payload.files).toHaveLength(2)
    expect(payload.files[0]).toMatchObject({
      path: '.agents/adr/0001-ledger-entries.md',
      kind: 'adr',
    })
    expect(payload.files[0]?.contentHash).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(payload.complete).toBe(true)
    expect(payload.files[0]?.content).toContain('Ledger entries are immutable')
    expect(payload.files[0]).not.toHaveProperty('parsed')
    expect(lines.join('\n')).toContain('2 moved')
  })

  it('reports file path, line number, and reason on unparseable files and exits non-zero', async () => {
    const repo = initRepoWithMain()
    fs.writeFileSync(
      path.join(repo, '.agents', 'adr', '0002-bad.md'),
      `---\nstatus: invented-status\n---\n\n# Bad status ADR\n\nBody text.\n`,
      'utf8'
    )
    git(['add', '.agents/adr/0002-bad.md'], repo)
    git(['commit', '-m', 'Add bad ADR'], repo)

    const lines: string[] = []
    const code = await commandKnowledgeSync(['--repo', repo, '--dry-run'], {
      env: fakeEnv(makeTempDir('home-')),
      out: { log: (m) => lines.push(m) },
      api: null,
    })

    expect(code).toBe(1)
    const output = lines.join('\n')
    expect(output).toContain('.agents/adr/0002-bad.md:2:')
    expect(output).toContain('invented-status')
  })
})
