import claudeTemplate from '../templates/guard/claude-code/settings.json'
import codexTemplate from '../templates/guard/codex/hooks.json'
import museTemplate from '../templates/guard/muse-code/hooks.json'
import geminiTemplate from '../templates/guard/gemini-cli/settings.json'
import cursorTemplate from '../templates/guard/cursor/hooks.json'
import copilotTemplate from '../templates/guard/copilot-cli/hooks.json'
import type { GuardHarness } from './adapters/types'

/**
 * Bundled template: raw file JSON (byte-identical to templates/). Hook
 * entry shapes differ per harness (grouped matcher groups vs flat native
 * entries), so consumers dispatch on templateHookShape and validate.
 */
export type GuardHookTemplate = {
  version?: number
  hooks: Record<string, unknown[]>
}

/**
 * Bundled guard hook templates (compiled into the package so installers
 * never depend on template files being deployed next to the binary).
 */
export const GUARD_HOOK_TEMPLATES: Record<GuardHarness, GuardHookTemplate> = {
  'claude-code': claudeTemplate as GuardHookTemplate,
  codex: codexTemplate as GuardHookTemplate,
  'muse-code': museTemplate as GuardHookTemplate,
  'gemini-cli': geminiTemplate as GuardHookTemplate,
  cursor: cursorTemplate as GuardHookTemplate,
  'copilot-cli': copilotTemplate as GuardHookTemplate,
}

export function guardHookTemplate(harness: GuardHarness): GuardHookTemplate {
  return GUARD_HOOK_TEMPLATES[harness]
}

/** Config-file entry shape per harness (first-party hook references). */
export function templateHookShape(harness: GuardHarness): 'grouped' | 'flat' {
  switch (harness) {
    case 'claude-code':
    case 'codex':
    case 'muse-code':
    case 'gemini-cli':
      return 'grouped'
    case 'cursor':
    case 'copilot-cli':
      return 'flat'
  }
}
