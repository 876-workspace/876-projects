import claudeTemplate from '../templates/guard/claude-code/settings.json'
import codexTemplate from '../templates/guard/codex/hooks.json'
import museTemplate from '../templates/guard/muse-code/hooks.json'
import type { GuardHarness } from './adapters/types'

export type GuardHookTemplate = {
  hooks: Record<
    string,
    Array<{
      matcher?: string
      hooks: Array<{
        type: string
        command: string
        timeout?: number
        onFailure?: string
      }>
    }>
  >
}

/**
 * Bundled guard hook templates (compiled into the package so installers
 * never depend on template files being deployed next to the binary).
 */
export const GUARD_HOOK_TEMPLATES: Record<GuardHarness, GuardHookTemplate> = {
  'claude-code': claudeTemplate as GuardHookTemplate,
  codex: codexTemplate as GuardHookTemplate,
  'muse-code': museTemplate as GuardHookTemplate,
}

export function guardHookTemplate(harness: GuardHarness): GuardHookTemplate {
  return GUARD_HOOK_TEMPLATES[harness]
}
