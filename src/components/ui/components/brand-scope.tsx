import {
  brandScopeTokens,
  isStatusGreen,
  type Branding,
} from '@876/projects/shared/core/lib/branding/index'

import { OrganizationThemeDefault } from './theme.js'

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

/**
 * Applies an organization's brand to an app frame: the accent to primary
 * buttons, focus rings and the active nav item (see the brand-scope rules in
 * `styles.css`), and the organization's default color mode. Mount it once in
 * the org-scoped layout; the sidebar tone is applied by the shell itself.
 *
 * The accent lands on `:root` through a hoisted stylesheet rather than a
 * wrapper element, so portalled menus and dialogs are branded too.
 */
export function BrandScope({
  branding,
}: {
  branding: Pick<Branding, 'accentColor' | 'appearance'>
}) {
  const accent = HEX_COLOR.test(branding.accentColor)
    ? branding.accentColor.toLowerCase()
    : null

  return (
    <>
      {accent ? (
        <>
          <style href={`876-brand-${accent.slice(1)}`} precedence="default">
            {`:root{${Object.entries(brandScopeTokens({ accentColor: accent }))
              .map(([name, value]) => `${name}:${value}`)
              .join(';')}}`}
          </style>
          <span
            hidden
            data-brand-scope=""
            data-brand-fill={isStatusGreen(accent) ? 'neutral' : 'accent'}
          />
        </>
      ) : null}
      <OrganizationThemeDefault theme={branding.appearance} />
    </>
  )
}
