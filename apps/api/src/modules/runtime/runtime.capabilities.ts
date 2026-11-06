import type { ObserverCapabilities } from '@876/projects/runtime/capabilities'
import { mergeCapabilities } from '@876/projects/runtime/capabilities'
import { isSupportedClaudeVersion } from '@876/projects/runtime/claude-otlp'
import { isSupportedCodexVersion } from '@876/projects/runtime/codex-otlp'
import { isSupportedMuseVersion } from '@876/projects/runtime/muse-native'
import { isSupportedOpencodeVersion } from '@876/projects/runtime/opencode-native'
import { isSupportedClineVersion } from '@876/projects/runtime/cline-native'

// Coverage counts normalized accepted events, never caller-reported source classes.
export function resolveObserverCapabilities(
  harnessKey: string,
  version: string | null,
  declared?: ObserverCapabilities
): ObserverCapabilities {
  const supported =
    (harnessKey === 'claude-code' && isSupportedClaudeVersion(version)) ||
    (harnessKey === 'codex-cli' && isSupportedCodexVersion(version)) ||
    (harnessKey === 'muse-code' && isSupportedMuseVersion(version)) ||
    (harnessKey === 'opencode' && isSupportedOpencodeVersion(version)) ||
    (harnessKey === 'cline' && isSupportedClineVersion(version))
  if (!supported) return []
  const kinds = ['session.started', 'tool.started', 'tool.completed']
  if (harnessKey !== 'cline')
    kinds.push(
      'model.started',
      'model.completed',
      'turn.started',
      'turn.completed'
    )
  if (harnessKey === 'claude-code' || harnessKey === 'codex-cli')
    kinds.push('approval.requested', 'approval.decided')
  const source =
    harnessKey === 'claude-code' || harnessKey === 'codex-cli'
      ? 'otlp'
      : 'native-log'
  const baseline = kinds.map((kind) => ({ kind, expected: true, source }))
  return declared === undefined
    ? baseline
    : mergeCapabilities(baseline, declared)
}
