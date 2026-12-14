import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

test('installed eight76 opens a prebuilt CLI without Node on the SSH PATH', () => {
  const dir = mkdtempSync(join(tmpdir(), 'eight76-ssh-'))
  try {
    const checkout = join(dir, 'checkout with spaces')
    const scripts = join(checkout, 'scripts', 'agent-tools')
    const entry = join(checkout, 'cli', 'dist')
    const launchers = join(dir, 'installed')
    const minimal = join(dir, 'minimal-bin')
    mkdirSync(scripts, { recursive: true })
    mkdirSync(entry, { recursive: true })
    mkdirSync(minimal, { recursive: true })
    for (const name of ['eight76', '876-projects-mcp', 'install.sh'])
      cpSync(new URL(name, import.meta.url), join(scripts, name))
    const bash = execFileSync('/bin/sh', ['-c', 'command -v bash'], { encoding: 'utf8' }).trim()
    symlinkSync(bash, join(minimal, 'bash'))
    writeFileSync(join(entry, 'cli.js'), "console.log(process.argv.slice(2).join(' '))\n")
    execFileSync(bash, [join(scripts, 'install.sh')], {
      env: { ...process.env, BIN_DIR: launchers, HOME: dir },
    })
    const output = execFileSync(join(launchers, 'eight76'), ['doctor', '--json'], {
      env: { HOME: dir, PATH: minimal },
      cwd: dir, encoding: 'utf8',
    })
    assert.equal(output.trim(), 'doctor --json')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('repo wrapper honors the configured fnm directory when no shell Node is present', () => {
  const dir = mkdtempSync(join(tmpdir(), 'eight76-fnm-'))
  try {
    const entry = join(dir, 'cli', 'dist')
    const fnm = join(dir, 'custom fnm', 'aliases', 'default', 'bin')
    const minimal = join(dir, 'bin')
    mkdirSync(entry, { recursive: true })
    mkdirSync(fnm, { recursive: true })
    mkdirSync(minimal, { recursive: true })
    const bash = execFileSync('/bin/sh', ['-c', 'command -v bash'], { encoding: 'utf8' }).trim()
    for (const [name, path] of [['bash', bash], ['dirname', '/usr/bin/dirname']])
      symlinkSync(path, join(minimal, name))
    symlinkSync(process.execPath, join(fnm, 'node'))
    writeFileSync(join(entry, 'cli.js'), "console.log('fnm recovered')\n")
    const output = execFileSync(bash, [new URL('eight76', import.meta.url).pathname, 'doctor'], {
      env: { PROJECTS_REPO_DIR: dir, FNM_DIR: join(dir, 'custom fnm'), HOME: dir, PATH: minimal },
      cwd: dir, encoding: 'utf8',
    })
    assert.equal(output.trim(), 'fnm recovered')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
