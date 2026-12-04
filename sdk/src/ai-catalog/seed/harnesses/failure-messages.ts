import type { LaunchHarnessId } from './launch-profiles.js'

export type HarnessFailureKind = 'quota' | 'rate-limit' | 'auth'

export type HarnessFailureMessage = {
  kind: HarnessFailureKind
  /** RegExp source, matched case-insensitively. */
  pattern: string
  /** Real messages, trimmed of personal data. */
  examples: string[]
}

/** Numeric codes only count next to HTTP or error wording, never bare. */
const httpCode = (code: number, phrase: string) =>
  String.raw`(?:\b(?:http(?:/[\d.]+)?|status(?: code)?|error(?: code)?)\W{0,3}${code}\b|\b${code}\s+${phrase})`

/** Wording that more than one harness prints. */
export const GENERIC_FAILURE_MESSAGES: HarnessFailureMessage[] = [
  {
    kind: 'quota',
    pattern: String.raw`usage limit`,
    examples: [
      "You've hit your usage limit. Upgrade to Pro or try again at 9:41 PM.",
      'Claude AI usage limit reached. Resets in 2h30m',
      'AI.Error: Free usage limit reached. Free models work in OpenCode',
    ],
  },
  {
    kind: 'quota',
    pattern: String.raw`quota (?:reached|exceeded|exhausted)`,
    examples: [
      'Individual quota reached for this model.',
      'Error: RESOURCE_EXHAUSTED: quota exceeded for model',
    ],
  },
  {
    kind: 'quota',
    pattern: String.raw`reached (?:today's|your|the) (?:daily )?limit`,
    examples: [
      "Error: You've reached today's limit on Ling 3.1 Flash 1019. Resets in 15m (Sun 12:00 AM).",
    ],
  },
  {
    kind: 'quota',
    pattern: String.raw`reached your [\w'’ -]{1,40}? limit`,
    examples: ['You have reached your weekly message limit.'],
  },
  {
    kind: 'quota',
    pattern: String.raw`requires more credits|insufficient credits`,
    examples: [
      'AI.Error: This request requires more credits, or fewer max_tokens. You requested up to 131072 tokens, but can only afford 79846.',
      'Insufficient credits to run this request.',
    ],
  },
  {
    kind: 'quota',
    pattern: String.raw`hit (?:the |a |your )?(?:rate |session |weekly |monthly |[\w'’ -]{1,40}? )?limit`,
    examples: ['You have hit your usage limit.', 'You hit your session limit'],
  },
  {
    kind: 'quota',
    pattern: String.raw`session limit reached|weekly limit reached|limit reached`,
    examples: ['Weekly limit reached. Resets Monday.', 'Session limit reached'],
  },
  {
    kind: 'quota',
    pattern: String.raw`out of (?:credits|tokens)`,
    examples: ['You are out of credits.', 'Out of tokens for this billing period'],
  },
  {
    kind: 'rate-limit',
    pattern: String.raw`rate[- ]limit(?:ed| exceeded| reached)`,
    examples: ['Request was rate-limited, retry later', 'rate limit exceeded'],
  },
  {
    kind: 'rate-limit',
    pattern: String.raw`too many requests|${httpCode(429, 'too many requests')}`,
    examples: [
      'stream error: HTTP 429 Too Many Requests, retrying 1/5',
      'Too many requests',
    ],
  },
  {
    kind: 'auth',
    pattern: String.raw`unauthori[sz]ed|unauthenticated|${httpCode(401, 'unauthori[sz]ed')}`,
    examples: [
      'unexpected status 401 Unauthorized',
      'Error: 401 Unauthorized',
      'request is unauthenticated',
    ],
  },
  {
    kind: 'auth',
    pattern: String.raw`not logged in|log ?in required|please (?:log|sign) ?in|sign in required`,
    examples: [
      'Not logged in. Please run codex login.',
      'Please log in to continue',
      'Sign in required',
    ],
  },
  {
    kind: 'auth',
    pattern: String.raw`invalid api key|oauth token has expired|token (?:expired|invalid)|refresh token`,
    examples: [
      'Invalid API key',
      'OAuth token has expired. Please obtain a new token.',
      'refresh token was already used',
    ],
  },
  {
    kind: 'auth',
    pattern: String.raw`authentication[_ ](?:failed|required|error)`,
    examples: ['authentication_error: invalid credentials', 'Authentication required'],
  },
]

/** Wording one harness prints, added to the generic list for that harness. */
export const HARNESS_FAILURE_MESSAGES: Partial<
  Record<LaunchHarnessId, HarnessFailureMessage[]>
> = {
  codex: [
    {
      kind: 'quota',
      pattern: String.raw`usage_limit_reached`,
      examples: [
        '{"type":"error","error":{"type":"usage_limit_reached","message":"The usage limit has been reached"}}',
      ],
    },
    {
      kind: 'auth',
      pattern: String.raw`please (?:run )?(?:codex )?\/?login`,
      examples: ['Not logged in. Please run codex login.'],
    },
  ],
  agy: [
    {
      kind: 'quota',
      pattern: String.raw`resource[_ ]exhausted`,
      examples: [
        'AGY_ERROR: {"short_error":"RESOURCE_EXHAUSTED (code 429): Individual quota reached."}',
        'Error: resource exhausted',
      ],
    },
  ],
  'command-code': [
    {
      kind: 'auth',
      pattern: String.raw`please run "?cmd login"? first`,
      examples: ['Error: Authentication failed. Please run "cmd login" first.'],
    },
  ],
}

export type FailureMessageMatcher = {
  /** Compiled patterns with their kind. */
  patterns: ReadonlyArray<{ kind: HarnessFailureKind; regex: RegExp }>
  /** One case-insensitive RegExp matching any pattern of the given kinds. */
  matching: (kinds: readonly HarnessFailureKind[]) => RegExp
}

const NEVER = /(?!)/

function compile(list: HarnessFailureMessage[]): FailureMessageMatcher {
  const patterns = list.map(({ kind, pattern }) => ({
    kind,
    regex: new RegExp(pattern, 'i'),
  }))
  return {
    patterns,
    matching(kinds) {
      const sources = list
        .filter((entry) => kinds.includes(entry.kind))
        .map((entry) => `(?:${entry.pattern})`)
      return sources.length ? new RegExp(sources.join('|'), 'i') : NEVER
    },
  }
}

/**
 * Patterns for one harness plus the generic ones. Without a known harness id,
 * every harness's patterns are included.
 */
export function failureMessageMatcher(harness?: string): FailureMessageMatcher {
  const own =
    harness && Object.hasOwn(HARNESS_FAILURE_MESSAGES, harness)
      ? (HARNESS_FAILURE_MESSAGES[harness as LaunchHarnessId] ?? [])
      : harness
        ? []
        : Object.values(HARNESS_FAILURE_MESSAGES).flat()
  return compile([...GENERIC_FAILURE_MESSAGES, ...own])
}
