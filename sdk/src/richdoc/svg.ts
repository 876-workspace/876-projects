/**
 * SVG validation for HTML exports (E1). Exports never generate SVG:
 * Mermaid diagrams render as source code and images stay in `<img>`
 * context. The only SVG channel is an embedded SVG image, and even there
 * active content is refused before embedding. Returns human-readable
 * rejection reasons; an empty array means the SVG is inert.
 */

const UNSAFE_SVG_PATTERNS: ReadonlyArray<{
  pattern: RegExp
  reason: string
}> = [
  { pattern: /<script[\s>]/i, reason: 'svg script element' },
  { pattern: /<foreignobject[\s>]/i, reason: 'svg foreignObject element' },
  { pattern: /<handler[\s>]/i, reason: 'svg handler element' },
  { pattern: /<listener[\s>]/i, reason: 'svg listener element' },
  { pattern: /on\w+\s*=/i, reason: 'svg event handler attribute' },
  { pattern: /javascript\s*:/i, reason: 'svg javascript: URL' },
  { pattern: /data\s*:\s*text\/html/i, reason: 'svg html data URL' },
  { pattern: /<\?[^?]*\?>/, reason: 'svg processing instruction' },
  { pattern: /<!entity/i, reason: 'svg entity declaration' },
]

export const EXPORT_SVG_MAX_BYTES = 256 * 1024

export function findUnsafeExportSvg(svg: string): string[] {
  if (svg.length > EXPORT_SVG_MAX_BYTES)
    return ['svg exceeds the embed size budget']
  const reasons: string[] = []
  for (const { pattern, reason } of UNSAFE_SVG_PATTERNS) {
    if (pattern.test(svg)) reasons.push(reason)
  }
  return reasons
}
