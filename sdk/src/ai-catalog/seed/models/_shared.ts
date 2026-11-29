import type { SeedRuntimeOption } from '../types.js'

// Shared descriptor builders for the bootstrap seed. These describe
// provider-native controls; harness-specific exposure belongs in
// harness-models.ts, never here.

export function effortOption(
  rawKey: string,
  options: string[],
  defaultValue?: string | null,
  label?: string | null
): SeedRuntimeOption {
  return {
    semanticKey: 'reasoning.effort',
    rawKey,
    label: label ?? 'Reasoning effort',
    type: 'select',
    options,
    defaultValue: defaultValue ?? null,
  }
}

export function modeOption(
  rawKey: string,
  options: string[],
  defaultValue?: string | null,
  label?: string | null
): SeedRuntimeOption {
  return {
    semanticKey: 'reasoning.mode',
    rawKey,
    label: label ?? 'Reasoning mode',
    type: 'select',
    options,
    defaultValue: defaultValue ?? null,
  }
}

export function thinkingLevelOption(
  options: string[],
  defaultValue?: string | null
): SeedRuntimeOption {
  return {
    semanticKey: 'reasoning.thinking-level',
    rawKey: 'thinking_level',
    label: 'Thinking level',
    type: 'select',
    options,
    defaultValue: defaultValue ?? null,
  }
}

export const TOOL_CAPABILITIES = { tools: true, streaming: true } as const
export const VISION_CAPABILITIES = { vision: true } as const
export const REASONING_CAPABILITIES = { reasoning: true } as const
