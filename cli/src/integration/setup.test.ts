import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { replaceConfigFile } from '../config-file.js'
import type { HostEnvironment } from '../env.js'
import { runIntegrationCommand, type IntegrationIo } from './commands.js'
import { SETUP_TARGETS, setupTarget } from './setup.js'

let home: string
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), '876-setup-'))
})
afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

it('keeps one managed OpenCode plugin and leaves other plugins alone', async () => {
  const older = join(home, '.config/opencode/plugin')
  const current = join(home, '.config/opencode/plugins')
  await mkdir(older, { recursive: true })
  await mkdir(current, { recursive: true })
  await writeFile(join(older, 'eight76.js'), '// Managed by `eight76 setup`. Old.\n')
  await writeFile(join(older, 'npx.js'), "spawn('npx', ['-y', 'x'])\n// npx -y eight76 hook\n")
  await writeFile(join(older, 'mine.js'), 'export const Mine = async () => ({})\n')
  const target = SETUP_TARGETS.find((entry) => entry.id === 'opencode')!

  await setupTarget(target, { homeDir: home } as HostEnvironment, {
    cli: ['eight76'],
    launch: { command: 'eight76-mcp', args: [] },
  })

  expect(await readdir(older)).toEqual(['mine.js'])
  expect(await readdir(current)).toEqual(['eight76.js'])
})

const setup = (id: string) =>
  setupTarget(
    SETUP_TARGETS.find((entry) => entry.id === id)!,
    { homeDir: home } as HostEnvironment,
    { cli: ['eight76'], launch: { command: 'eight76-mcp', args: [] } }
  )

async function claudeSettings(text: string) {
  const path = join(home, '.claude/settings.json')
  await mkdir(join(home, '.claude'), { recursive: true })
  await writeFile(path, text)
  return path
}

// Regression: PROJ-1583, a syntax error cost the settings after it.
it('leaves a file with a missing comma as it is, names the line and sets up the other tools', async () => {
  const broken = '{\n  "model": "opus"\n  "theme": "dark"\n}\n'
  const path = await claudeSettings(broken)
  const lines: string[] = []

  const code = await runIntegrationCommand(
    'setup',
    ['--harness', 'claude-code', '--harness', 'codex'],
    {
      homeDir: home,
      pathDirs: [],
      platform: 'darwin',
      pathSeparator: ':',
    },
    {
      fetch: vi.fn(),
      log: (line: string) => lines.push(line),
      stdinIsTTY: false,
      env: {},
      cwd: home,
    } as unknown as IntegrationIo
  )

  expect(code).toBe(1)
  expect(await readFile(path, 'utf8')).toBe(broken)
  expect(lines).toContain(
    `FAIL claude-code: ${path}:3: syntax error (CommaExpected); the file is unchanged`
  )
  expect(await readFile(join(home, '.codex/config.toml'), 'utf8')).toContain(
    '[mcp_servers."876-projects"]'
  )
})

it('sets up a file with comments, keeps them and changes no byte the second time', async () => {
  const path = await claudeSettings(`{
  // my model
  "model": "opus",
  "hooks": {
    // before each command
    "PreToolUse": [
      { "matcher": "Bash", "hooks": [{ "type": "command", "command": "my-guard" }] }, // mine
    ],
  },
}
`)

  await setup('claude-code')
  const first = await readFile(path, 'utf8')
  for (const kept of ['// my model', '// before each command', '// mine'])
    expect(first).toContain(kept)
  expect(first).toContain('eight76 hook path-check')

  await setup('claude-code')
  expect(await readFile(path, 'utf8')).toBe(first)
})

// Regression: PROJ-1582, the hook of a person went with ours.
it('keeps the command of a person that shares an entry with ours, also after a second run', async () => {
  const lint = { type: 'command', command: 'my-lint' }
  const path = await claudeSettings(
    JSON.stringify({
      hooks: {
        disableAll: false,
        PreToolUse: [
          {
            matcher: 'Bash',
            hooks: [
              { type: 'command', command: 'eight76 hook claude-code PreToolUse' },
              lint,
            ],
          },
        ],
      },
    })
  )

  await setup('claude-code')
  await setup('claude-code')

  const { hooks } = JSON.parse(await readFile(path, 'utf8'))
  expect(hooks.PreToolUse[0]).toEqual({ matcher: 'Bash', hooks: [lint] })
  expect(hooks.disableAll).toBe(false)
})

it('keeps the five versions before the present one, its rights and the link to it', async () => {
  const path = join(home, 'config.json')
  const target = join(home, 'dotfiles.json')
  await writeFile(target, '0', { mode: 0o600 })
  await symlink(target, path)

  for (let version = 1; version <= 7; version++)
    await replaceConfigFile(path, String(version))

  expect(await readFile(target, 'utf8')).toBe('7')
  expect((await lstat(path)).isSymbolicLink()).toBe(true)
  expect((await stat(target)).mode & 0o777).toBe(0o600)
  expect(await readFile(`${path}.876-backup`, 'utf8')).toBe('6')
  expect(await readFile(`${path}.876-backup.5`, 'utf8')).toBe('2')
  expect(await readdir(home)).not.toContain('config.json.876-backup.6')
})
