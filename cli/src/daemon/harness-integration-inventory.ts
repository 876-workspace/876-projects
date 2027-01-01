import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { parse, type ParseError } from 'jsonc-parser'
import type { HookHarness } from '../integration/hook-normalize.js'
import {
  hasMcpEntry,
  missingHooks,
  SETUP_TARGETS,
  type SetupHarnessId,
} from '../integration/setup.js'
import type { InstalledTool } from './installed-tools.js'

const MAX_CONFIG_BYTES = 256 * 1024
const inventoryTargets: Readonly<Partial<Record<string, SetupHarnessId>>> = {
  'claude-code': 'claude-code',
  'codex-cli': 'codex',
  antigravity: 'agy',
  'gemini-cli': 'gemini',
  opencode: 'opencode',
  cursor: 'cursor',
}

async function readConfig(path: string): Promise<string | null> {
  try {
    const file = await open(
      path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
    )
    try {
      const info = await file.stat()
      if (!info.isFile() || info.size > MAX_CONFIG_BYTES)
        throw new Error('unreadable config')
      const buffer = Buffer.alloc(info.size + 1)
      const { bytesRead } = await file.read(buffer, 0, buffer.length, 0)
      if (bytesRead !== info.size)
        throw new Error('config changed during inspection')
      const text = buffer.toString('utf8', 0, bytesRead)
      if (path.endsWith('.json') || path.endsWith('.jsonc')) {
        const errors: ParseError[] = []
        parse(text, errors, { allowTrailingComma: true })
        if (errors.length) throw new Error('invalid config')
      }
      return text
    } finally {
      await file.close()
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

async function integrationState(
  path: string | undefined,
  present: (text: string | null) => boolean
): Promise<'configured' | 'not-configured' | 'unknown'> {
  if (!path) return 'unknown'
  try {
    return present(await readConfig(path)) ? 'configured' : 'not-configured'
  } catch {
    return 'unknown'
  }
}

/** Reports setup markers only, never launches MCP or transmits configuration contents. */
export async function withHarnessIntegrationInventory(
  homeDir: string,
  tools: InstalledTool[]
): Promise<InstalledTool[]> {
  return Promise.all(
    tools.map(async (tool) => {
      const id = inventoryTargets[tool.harnessKey]
      const target = SETUP_TARGETS.find((candidate) => candidate.id === id)
      const [mcpState, hooksState] =
        id && target
          ? await Promise.all([
              integrationState(target.mcpFile?.(homeDir), (text) =>
                hasMcpEntry(id, text)
              ),
              integrationState(
                target.hooksFile?.(homeDir),
                (text) => missingHooks(id as HookHarness, text).length === 0
              ),
            ])
          : (['unknown', 'unknown'] as const)
      return {
        ...tool,
        mcpState,
        hooksState,
        checkResult: tool.version ? 'version-detected' : 'version-unavailable',
      }
    })
  )
}
