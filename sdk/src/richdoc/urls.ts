import { z } from 'zod'

/**
 * Protocols accepted on ordinary RichDoc links (link marks, bookmarks).
 * Embedded media is stricter; see RICHDOC_MEDIA_PROTOCOLS.
 */
export const RICHDOC_LINK_PROTOCOLS = [
  'https:',
  'http:',
  'mailto:',
  'tel:',
] as const
export type RichDocLinkProtocol = (typeof RICHDOC_LINK_PROTOCOLS)[number]

/**
 * Embedded media (images, attachments, artifact previews) must be absolute
 * https URLs so rendered documents never mix active content sources.
 */
export const RICHDOC_MEDIA_PROTOCOLS = ['https:'] as const
export type RichDocMediaProtocol = (typeof RICHDOC_MEDIA_PROTOCOLS)[number]

export const RICHDOC_MAX_URL_LENGTH = 2048

export type RichDocUrlKind = 'link' | 'media'

// Whitespace, ASCII controls, DEL, C1 controls, NBSP and characters the
// WHATWG parser tolerates but authors must percent-encode.
const UNSAFE_URL_CHARS = /[\u0000-\u0020\u007f-\u00a0<>"\\]/

export function isAllowedRichDocUrl(
  value: unknown,
  kind: RichDocUrlKind
): boolean {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.length > RICHDOC_MAX_URL_LENGTH)
    return false
  if (UNSAFE_URL_CHARS.test(trimmed)) return false
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return false
  }
  const protocols: readonly string[] =
    kind === 'media' ? RICHDOC_MEDIA_PROTOCOLS : RICHDOC_LINK_PROTOCOLS
  return protocols.includes(parsed.protocol)
}

function richDocUrlSchema(kind: RichDocUrlKind) {
  return z
    .string()
    .trim()
    .min(1)
    .max(RICHDOC_MAX_URL_LENGTH)
    .superRefine((value, ctx) => {
      if (!isAllowedRichDocUrl(value, kind)) {
        ctx.addIssue({
          code: 'custom',
          message:
            kind === 'media'
              ? 'Media URLs must be absolute https URLs.'
              : 'URLs must be absolute http, https, mailto or tel URLs.',
          params: { code: 'richdoc/unsafe-url' },
        })
      }
    })
}

export const richDocLinkUrlSchema = richDocUrlSchema('link')
export const richDocMediaUrlSchema = richDocUrlSchema('media')
