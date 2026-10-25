import { z } from 'zod'

import { hexColorSchema } from '../document-templates/schema.js'

/**
 * Organization branding for the finance surfaces (Invoice, Billing, Couriers
 * and their customer portals), modelled on Zoho's Settings → Branding: one
 * accent color and an appearance choice that every finance app and every
 * customer-facing document inherits. The logo stays on the Core organization.
 */
export const BRAND_APPEARANCES = ['system', 'light', 'dark'] as const
export const SIDEBAR_TONES = ['light', 'dark'] as const

export type BrandAppearance = (typeof BRAND_APPEARANCES)[number]
export type SidebarTone = (typeof SIDEBAR_TONES)[number]

/**
 * Preset accents. Green is deliberately absent: the accent is destined to fill
 * primary buttons once app theming lands, and green is reserved for status.
 */
export const BRAND_ACCENT_PRESETS = [
  { key: 'blue', label: 'Blue', color: '#2563eb' },
  { key: 'indigo', label: 'Indigo', color: '#4f46e5' },
  { key: 'violet', label: 'Violet', color: '#7c3aed' },
  { key: 'rose', label: 'Rose', color: '#e11d48' },
  { key: 'orange', label: 'Orange', color: '#ea580c' },
  { key: 'amber', label: 'Amber', color: '#d97706' },
  { key: 'teal', label: 'Teal', color: '#0d9488' },
  { key: 'slate', label: 'Slate', color: '#475569' },
] as const

export const DEFAULT_BRANDING = {
  accentColor: '#2563eb',
  appearance: 'system',
  sidebarTone: 'light',
  showPoweredBy: false,
} as const satisfies Branding

export const brandingSchema = z.strictObject({
  accentColor: hexColorSchema,
  /** The organization's default color mode; a member's own choice wins. */
  appearance: z.enum(BRAND_APPEARANCES),
  /** Zoho's Dark Pane / Light Pane: the tone of the app sidebar. */
  sidebarTone: z.enum(SIDEBAR_TONES),
  /** A small "Powered by 876" mark on PDFs, document emails and shared pages. */
  showPoweredBy: z.boolean(),
})

export type Branding = z.infer<typeof brandingSchema>

export const brandingUpdateSchema = brandingSchema.partial()

export type BrandingUpdate = z.infer<typeof brandingUpdateSchema>

/** Resolves a stored row, degrading each malformed field to its default. */
export function resolveBranding(stored: unknown): Branding {
  if (typeof stored !== 'object' || stored === null) return DEFAULT_BRANDING

  const record = stored as Record<string, unknown>
  const shape = brandingSchema.shape

  const accent = shape.accentColor.safeParse(record.accentColor)
  const appearance = shape.appearance.safeParse(record.appearance)
  const sidebarTone = shape.sidebarTone.safeParse(record.sidebarTone)
  const showPoweredBy = shape.showPoweredBy.safeParse(record.showPoweredBy)

  return {
    accentColor: accent.success ? accent.data : DEFAULT_BRANDING.accentColor,
    appearance: appearance.success
      ? appearance.data
      : DEFAULT_BRANDING.appearance,
    sidebarTone: sidebarTone.success
      ? sidebarTone.data
      : DEFAULT_BRANDING.sidebarTone,
    showPoweredBy: showPoweredBy.success
      ? showPoweredBy.data
      : DEFAULT_BRANDING.showPoweredBy,
  }
}

function channel(hex: string, offset: number): number {
  return Number.parseInt(hex.slice(offset, offset + 2), 16) / 255
}

/** WCAG 2.x relative luminance of a `#rrggbb` color. */
export function relativeLuminance(hex: string): number {
  const linear = (value: number) =>
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4

  return (
    0.2126 * linear(channel(hex, 1)) +
    0.7152 * linear(channel(hex, 3)) +
    0.0722 * linear(channel(hex, 5))
  )
}

/** WCAG contrast ratio between two `#rrggbb` colors, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const first = relativeLuminance(a)
  const second = relativeLuminance(b)

  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

const FOREGROUND_LIGHT = '#ffffff'
const FOREGROUND_DARK = '#111827'

/** Text color readable on the accent: whichever of white or near-black contrasts more. */
export function accentForeground(accentColor: string): string {
  return contrastRatio(accentColor, FOREGROUND_LIGHT) >=
    contrastRatio(accentColor, FOREGROUND_DARK)
    ? FOREGROUND_LIGHT
    : FOREGROUND_DARK
}

/**
 * The CSS custom properties a surface sets to apply an organization's brand.
 * This is the theming contract: components read `var(--brand-*)`, never an
 * organization's stored value, so a stored brand can change without a
 * component knowing where it came from.
 */
export const BRAND_TOKEN_NAMES = [
  '--brand-accent',
  '--brand-accent-foreground',
  '--brand-accent-subtle',
] as const

export type BrandTokenName = (typeof BRAND_TOKEN_NAMES)[number]

export function brandTokens(
  branding: Branding
): Record<BrandTokenName, string> {
  return {
    '--brand-accent': branding.accentColor,
    '--brand-accent-foreground': accentForeground(branding.accentColor),
    '--brand-accent-subtle': `color-mix(in oklab, ${branding.accentColor} 12%, transparent)`,
  }
}

/**
 * The properties an app frame sets to apply an organization's brand to its
 * chrome. They are inputs, not the tokens themselves: `@876/ui` derives
 * `--brand-accent*` from them inside a brand scope and inside `.dark`, so a
 * dark subtree (a Dark Pane sidebar) keeps the organization's accent.
 */
export function brandScopeTokens(
  branding: Pick<Branding, 'accentColor'>
): Record<'--org-brand-accent' | '--org-brand-accent-foreground', string> {
  return {
    '--org-brand-accent': branding.accentColor,
    '--org-brand-accent-foreground': accentForeground(branding.accentColor),
  }
}

function hsl(hex: string): {
  hue: number
  saturation: number
  lightness: number
} {
  const r = channel(hex, 1)
  const g = channel(hex, 3)
  const b = channel(hex, 5)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const lightness = (max + min) / 2
  const delta = max - min
  if (delta === 0) return { hue: 0, saturation: 0, lightness }

  const saturation = delta / (1 - Math.abs(2 * lightness - 1))
  const sector =
    max === r
      ? ((g - b) / delta) % 6
      : max === g
        ? (b - r) / delta + 2
        : (r - g) / delta + 4

  return { hue: (sector * 60 + 360) % 360, saturation, lightness }
}

/**
 * Whether a color reads as green. Green is reserved for status on the
 * platform, so a green organization accent tints navigation but never fills a
 * primary button (`.claude/rules/app-theming.md`).
 */
export function isStatusGreen(hex: string): boolean {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return false
  const { hue, saturation, lightness } = hsl(hex.toLowerCase())

  return (
    hue >= 75 &&
    hue <= 170 &&
    saturation >= 0.25 &&
    lightness > 0.12 &&
    lightness < 0.9
  )
}

/** The platform mark an organization may opt in to; plain text, never a link. */
export const POWERED_BY_876_LABEL = 'Powered by 876'

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function safeImageUrl(url: string | null): string | null {
  if (!url) return null
  try {
    return new URL(url).protocol === 'https:' ? url : null
  } catch {
    return null
  }
}

/**
 * Wraps an organization's email body in its brand: logo or name header over
 * an accent rule, and the optional Powered-by footer. Pure and string-based so
 * the server that sends and the composer that previews render one layout.
 * `bodyHtml` is the organization's own rendered template and is embedded as
 * is; every value this function adds is escaped.
 */
export function brandedEmailHtml(input: {
  bodyHtml: string
  branding: Branding
  organizationName: string
  logoUrl: string | null
}): string {
  const accent = hexColorSchema.safeParse(input.branding.accentColor).success
    ? input.branding.accentColor
    : DEFAULT_BRANDING.accentColor
  const name = escapeHtml(input.organizationName)
  const logo = safeImageUrl(input.logoUrl)
  const header = logo
    ? `<img src="${escapeHtml(logo)}" alt="${name}" height="48" style="display:block;max-height:48px;width:auto;border:0" />`
    : `<span style="font-size:18px;font-weight:600;color:#111827">${name}</span>`
  const footer = input.branding.showPoweredBy
    ? `<tr><td style="padding:16px 24px 0;text-align:center;font-size:12px;color:#6b7280">${POWERED_BY_876_LABEL}</td></tr>`
    : ''

  return [
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-family:Arial,Helvetica,sans-serif">',
    `<tr><td style="padding:24px 24px 16px;border-bottom:3px solid ${accent}">${header}</td></tr>`,
    `<tr><td style="padding:24px;font-size:14px;line-height:1.6;color:#111827">${input.bodyHtml}</td></tr>`,
    footer,
    '</table>',
  ].join('')
}
