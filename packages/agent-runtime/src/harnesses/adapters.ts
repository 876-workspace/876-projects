import { join } from 'node:path'

import type { HostEnvironment } from '../env.js'
import type { HarnessAdapter, HarnessDetection } from '../harness.js'
import {
  fileExists,
  findBinary,
  jsonContainsServerName,
  readTextFile,
} from './shared.js'

async function jsonStatus(configPaths: string[]): Promise<{
  state: 'registered' | 'missing' | 'unreadable'
  detail?: string
}> {
  let sawConfig = false
  for (const path of configPaths) {
    if (!(await fileExists(path))) continue
    sawConfig = true
    const text = await readTextFile(path)
    if (text === null) return { state: 'unreadable', detail: path }
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      return { state: 'unreadable', detail: path }
    }
    if (jsonContainsServerName(parsed)) return { state: 'registered' }
  }
  return sawConfig ? { state: 'missing' } : { state: 'missing' }
}

async function textStatus(
  configPaths: string[],
  needles: string[]
): Promise<{
  state: 'registered' | 'missing' | 'unreadable'
  detail?: string
}> {
  for (const path of configPaths) {
    if (!(await fileExists(path))) continue
    const text = await readTextFile(path)
    if (text === null) return { state: 'unreadable', detail: path }
    if (needles.some((needle) => text.includes(needle)))
      return { state: 'registered' }
  }
  return { state: 'missing' }
}

export function claudeConfigPaths(env: HostEnvironment): string[] {
  return [join(env.homeDir, '.claude.json')]
}

export function codexConfigPaths(env: HostEnvironment): string[] {
  return [join(env.homeDir, '.codex', 'config.toml')]
}

export function opencodeConfigPaths(env: HostEnvironment): string[] {
  return [
    join(env.homeDir, '.config', 'opencode', 'opencode.json'),
    join(env.homeDir, '.config', 'opencode', 'opencode.jsonc'),
  ]
}

export function geminiConfigPaths(env: HostEnvironment): string[] {
  return [join(env.homeDir, '.gemini', 'settings.json')]
}

export const claudeAdapter: HarnessAdapter = {
  id: 'claude',
  displayName: 'Claude Code',
  async detect(env: HostEnvironment): Promise<HarnessDetection> {
    const configPaths = claudeConfigPaths(env)
    const evidence: string[] = []
    const binary = await findBinary(env, ['claude'])
    if (binary) evidence.push(binary)
    for (const path of configPaths) {
      if (await fileExists(path)) evidence.push(path)
    }
    const installed = evidence.length > 0
    const status = installed
      ? await jsonStatus(configPaths)
      : { state: 'not-installed' as const, detail: undefined }
    return {
      id: 'claude',
      displayName: 'Claude Code',
      installed,
      evidence,
      configPaths,
      projectsMcp: status.state,
      detail: status.detail,
    }
  },
}

export const codexAdapter: HarnessAdapter = {
  id: 'codex',
  displayName: 'Codex',
  async detect(env: HostEnvironment): Promise<HarnessDetection> {
    const configPaths = codexConfigPaths(env)
    const evidence: string[] = []
    const binary = await findBinary(env, ['codex'])
    if (binary) evidence.push(binary)
    for (const path of configPaths) {
      if (await fileExists(path)) evidence.push(path)
    }
    const installed = evidence.length > 0
    const status = installed
      ? await textStatus(configPaths, ['876-projects', '876_projects'])
      : { state: 'not-installed' as const, detail: undefined }
    return {
      id: 'codex',
      displayName: 'Codex',
      installed,
      evidence,
      configPaths,
      projectsMcp: status.state,
      detail: status.detail,
    }
  },
}

export const opencodeAdapter: HarnessAdapter = {
  id: 'opencode',
  displayName: 'OpenCode',
  async detect(env: HostEnvironment): Promise<HarnessDetection> {
    const configPaths = opencodeConfigPaths(env)
    const evidence: string[] = []
    const binary = await findBinary(env, ['opencode'])
    if (binary) evidence.push(binary)
    for (const path of configPaths) {
      if (await fileExists(path)) evidence.push(path)
    }
    const installed = evidence.length > 0
    const status = installed
      ? await textStatus(configPaths, ['876-projects'])
      : { state: 'not-installed' as const, detail: undefined }
    return {
      id: 'opencode',
      displayName: 'OpenCode',
      installed,
      evidence,
      configPaths,
      projectsMcp: status.state,
      detail: status.detail,
    }
  },
}

export function clineConfigPaths(env: HostEnvironment): string[] {
  if (env.platform === 'darwin')
    return [
      join(
        env.homeDir,
        'Library',
        'Application Support',
        'Code',
        'User',
        'globalStorage',
        'saoudrizwan.claude-dev',
        'settings',
        'cline_mcp_settings.json'
      ),
    ]
  if (env.platform === 'win32')
    return [
      join(
        env.homeDir,
        'AppData',
        'Roaming',
        'Code',
        'User',
        'globalStorage',
        'saoudrizwan.claude-dev',
        'settings',
        'cline_mcp_settings.json'
      ),
    ]
  return [
    join(
      env.homeDir,
      '.config',
      'Code',
      'User',
      'globalStorage',
      'saoudrizwan.claude-dev',
      'settings',
      'cline_mcp_settings.json'
    ),
  ]
}

export const clineAdapter: HarnessAdapter = {
  id: 'cline',
  displayName: 'Cline',
  async detect(env: HostEnvironment): Promise<HarnessDetection> {
    // Cline ships as a VS Code extension without a CLI binary; its MCP
    // settings file is the installation signal.
    const configPaths = clineConfigPaths(env)
    const evidence: string[] = []
    for (const path of configPaths) {
      if (await fileExists(path)) evidence.push(path)
    }
    const installed = evidence.length > 0
    const status = installed
      ? await jsonStatus(configPaths)
      : { state: 'not-installed' as const, detail: undefined }
    return {
      id: 'cline',
      displayName: 'Cline',
      installed,
      evidence,
      configPaths,
      projectsMcp: status.state,
      detail: status.detail,
    }
  },
}

export const geminiAdapter: HarnessAdapter = {
  id: 'gemini',
  displayName: 'Gemini CLI',
  async detect(env: HostEnvironment): Promise<HarnessDetection> {
    const configPaths = geminiConfigPaths(env)
    const evidence: string[] = []
    const binary = await findBinary(env, ['gemini'])
    if (binary) evidence.push(binary)
    for (const path of configPaths) {
      if (await fileExists(path)) evidence.push(path)
    }
    const installed = evidence.length > 0
    const status = installed
      ? await jsonStatus(configPaths)
      : { state: 'not-installed' as const, detail: undefined }
    return {
      id: 'gemini',
      displayName: 'Gemini CLI',
      installed,
      evidence,
      configPaths,
      projectsMcp: status.state,
      detail: status.detail,
    }
  },
}

export const HARNESS_ADAPTERS: readonly HarnessAdapter[] = [
  claudeAdapter,
  codexAdapter,
  opencodeAdapter,
  clineAdapter,
  geminiAdapter,
]
