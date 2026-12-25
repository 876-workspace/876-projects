import type { ComponentType } from 'react'

import type {
  AuthenticationMethodId,
  AuthenticationProviderId,
  BrowserId,
  ManufacturerId,
  OsId,
} from './device-identity'

import {
  Building2,
  CircleHelp,
  Fingerprint,
  Globe,
  KeyRound,
  Link,
  Mail,
  MessageSquare,
  ShieldCheck,
  Users,
} from '../icons'

export type IdentityIconComponent = ComponentType<{ className?: string }>

/** One entry per id: label, aliases, licence and a lazy loader. */
export interface IdentityIconEntry {
  readonly id: string
  /** Accessible name, e.g. "Samsung Internet". */
  readonly label: string
  /** Other spellings the data may carry, e.g. "samsung browser". Lower case. */
  readonly aliases: readonly string[]
  /**
   * Where the glyph comes from: a Simple Icons path, a Heroicons outline glyph
   * (what `@876/ui/icons` is built on), or a mark already kept in
   * `@876/ui/logos` before this registry existed.
   */
  readonly source: 'simple-icons' | 'flag-icons' | 'heroicons' | '876'
  readonly licence: 'CC0-1.0' | 'MIT' | 'proprietary'
  readonly load: () => Promise<{ default: IdentityIconComponent }>
}

type Meta = Pick<IdentityIconEntry, 'label' | 'aliases'>

/** A Simple Icons logo file in `../logos`. */
function simpleIcon<Id extends string>(
  id: Id,
  meta: Meta,
  load: () => Promise<IdentityIconComponent>
): IdentityIconEntry & { readonly id: Id } {
  return {
    id,
    ...meta,
    source: 'simple-icons',
    licence: 'CC0-1.0',
    load: () => load().then((component) => ({ default: component })),
  }
}

/** A logo `@876/ui/logos` already kept (Chrome, Safari, Apple, Google, Microsoft). */
function existingLogo<Id extends string>(
  id: Id,
  meta: Meta,
  load: () => Promise<IdentityIconComponent>
): IdentityIconEntry & { readonly id: Id } {
  return {
    id,
    ...meta,
    source: '876',
    licence: 'proprietary',
    load: () => load().then((component) => ({ default: component })),
  }
}

/** A generic Heroicons glyph from `@876/ui/icons`. */
function glyph<Id extends string>(
  id: Id,
  meta: Meta,
  component: IdentityIconComponent
): IdentityIconEntry & { readonly id: Id } {
  return {
    id,
    ...meta,
    source: 'heroicons',
    licence: 'MIT',
    load: () => Promise.resolve({ default: component }),
  }
}

const chrome = () => import('../logos/chrome').then((m) => m.Chrome)
const apple = () => import('../logos/apple').then((m) => m.Apple)
const google = () => import('../logos/google').then((m) => m.Google)
const microsoft = () => import('../logos/microsoft').then((m) => m.Microsoft)

const browsers: Readonly<Record<BrowserId, IdentityIconEntry>> = {
  chrome: existingLogo(
    'chrome',
    {
      label: 'Chrome',
      aliases: [
        'chrome mobile',
        'chrome webview',
        'google chrome',
        'chromium',
        'crios',
      ],
    },
    chrome
  ),
  safari: existingLogo(
    'safari',
    { label: 'Safari', aliases: ['mobile safari', 'safari mobile'] },
    () => import('../logos/safari').then((m) => m.Safari)
  ),
  // Simple Icons removed the Edge mark at Microsoft's request: generic glyph.
  edge: glyph(
    'edge',
    {
      label: 'Microsoft Edge',
      aliases: ['microsoft edge', 'edge mobile', 'edg', 'edga', 'edgios'],
    },
    Globe
  ),
  firefox: simpleIcon(
    'firefox',
    {
      label: 'Firefox',
      aliases: ['firefox mobile', 'mozilla firefox', 'firefox focus', 'fxios'],
    },
    () => import('../logos/firefox').then((m) => m.Firefox)
  ),
  opera: simpleIcon(
    'opera',
    {
      label: 'Opera',
      aliases: ['opera mobile', 'opera mini', 'opera touch', 'opera gx'],
    },
    () => import('../logos/opera').then((m) => m.Opera)
  ),
  // Not in Simple Icons: generic glyph.
  'samsung-internet': glyph(
    'samsung-internet',
    {
      label: 'Samsung Internet',
      aliases: [
        'samsung browser',
        'samsungbrowser',
        'samsung internet for android',
      ],
    },
    Globe
  ),
  brave: simpleIcon(
    'brave',
    { label: 'Brave', aliases: ['brave browser'] },
    () => import('../logos/brave').then((m) => m.Brave)
  ),
  duckduckgo: simpleIcon(
    'duckduckgo',
    { label: 'DuckDuckGo', aliases: ['duckduckgo browser', 'ddg'] },
    () => import('../logos/duckduckgo').then((m) => m.DuckDuckGo)
  ),
  vivaldi: simpleIcon('vivaldi', { label: 'Vivaldi', aliases: [] }, () =>
    import('../logos/vivaldi').then((m) => m.Vivaldi)
  ),
  instagram: simpleIcon(
    'instagram',
    { label: 'Instagram', aliases: ['instagram app'] },
    () => import('../logos/instagram').then((m) => m.Instagram)
  ),
  facebook: simpleIcon(
    'facebook',
    { label: 'Facebook', aliases: ['facebook app', 'fban', 'fbav'] },
    () => import('../logos/facebook').then((m) => m.Facebook)
  ),
  tiktok: simpleIcon(
    'tiktok',
    { label: 'TikTok', aliases: ['musical_ly', 'musically'] },
    () => import('../logos/tiktok').then((m) => m.TikTok)
  ),
  whatsapp: simpleIcon('whatsapp', { label: 'WhatsApp', aliases: [] }, () =>
    import('../logos/whatsapp').then((m) => m.WhatsApp)
  ),
  other: glyph('other', { label: 'Other browser', aliases: [] }, Globe),
}

const operatingSystems: Readonly<Record<OsId, IdentityIconEntry>> = {
  // Simple Icons removed the Windows mark; the Microsoft mark stands in.
  windows: existingLogo(
    'windows',
    {
      label: 'Windows',
      aliases: ['windows nt', 'microsoft windows', 'win32', 'win64'],
    },
    microsoft
  ),
  macos: existingLogo(
    'macos',
    {
      label: 'macOS',
      aliases: ['mac os x', 'mac os', 'os x', 'macintosh', 'mac'],
    },
    apple
  ),
  ios: existingLogo('ios', { label: 'iOS', aliases: ['iphone os'] }, apple),
  ipados: existingLogo(
    'ipados',
    { label: 'iPadOS', aliases: ['ipad os'] },
    apple
  ),
  android: simpleIcon('android', { label: 'Android', aliases: [] }, () =>
    import('../logos/android').then((m) => m.Android)
  ),
  linux: simpleIcon(
    'linux',
    { label: 'Linux', aliases: ['gnu/linux', 'ubuntu', 'debian', 'fedora'] },
    () => import('../logos/linux').then((m) => m.Linux)
  ),
  chromeos: existingLogo(
    'chromeos',
    { label: 'ChromeOS', aliases: ['chrome os', 'cros', 'chromium os'] },
    chrome
  ),
  other: glyph(
    'other',
    { label: 'Other operating system', aliases: [] },
    CircleHelp
  ),
}

/** Every maker's display name, with or without a logo; monograms use it. */
export const MANUFACTURER_LABELS: Readonly<Record<ManufacturerId, string>> = {
  apple: 'Apple',
  samsung: 'Samsung',
  google: 'Google',
  motorola: 'Motorola',
  xiaomi: 'Xiaomi',
  huawei: 'Huawei',
  honor: 'Honor',
  oneplus: 'OnePlus',
  oppo: 'OPPO',
  vivo: 'vivo',
  realme: 'realme',
  tecno: 'TECNO',
  infinix: 'Infinix',
  itel: 'itel',
  nokia: 'Nokia',
  zte: 'ZTE',
  lg: 'LG',
  sony: 'Sony',
  other: 'Other maker',
}

function maker(
  id: ManufacturerId,
  aliases: readonly string[],
  load: () => Promise<IdentityIconComponent>
): IdentityIconEntry {
  return simpleIcon(id, { label: MANUFACTURER_LABELS[id], aliases }, load)
}

/** Makers with a logo. realme, TECNO, Infinix, itel and ZTE get a monogram. */
const manufacturers: Readonly<
  Partial<Record<ManufacturerId, IdentityIconEntry>>
> = {
  apple: existingLogo('apple', { label: 'Apple', aliases: [] }, apple),
  google: existingLogo(
    'google',
    { label: 'Google', aliases: ['pixel'] },
    google
  ),
  samsung: maker('samsung', ['samsung electronics'], () =>
    import('../logos/samsung').then((m) => m.Samsung)
  ),
  motorola: maker('motorola', ['moto', 'motorola mobility'], () =>
    import('../logos/motorola').then((m) => m.Motorola)
  ),
  xiaomi: maker('xiaomi', ['redmi', 'poco', 'mi'], () =>
    import('../logos/xiaomi').then((m) => m.Xiaomi)
  ),
  huawei: maker('huawei', [], () =>
    import('../logos/huawei').then((m) => m.Huawei)
  ),
  honor: maker('honor', [], () =>
    import('../logos/honor').then((m) => m.Honor)
  ),
  oneplus: maker('oneplus', ['one plus'], () =>
    import('../logos/oneplus').then((m) => m.OnePlus)
  ),
  oppo: maker('oppo', [], () => import('../logos/oppo').then((m) => m.Oppo)),
  vivo: maker('vivo', [], () => import('../logos/vivo').then((m) => m.Vivo)),
  nokia: maker('nokia', ['hmd global', 'hmd'], () =>
    import('../logos/nokia').then((m) => m.Nokia)
  ),
  sony: maker('sony', ['sony mobile', 'sony ericsson'], () =>
    import('../logos/sony').then((m) => m.Sony)
  ),
  lg: maker('lg', ['lg electronics', 'lge'], () =>
    import('../logos/lg').then((m) => m.Lg)
  ),
}

const authenticationProviders: Readonly<
  Record<AuthenticationProviderId, IdentityIconEntry>
> = {
  google: existingLogo('google', { label: 'Google', aliases: [] }, google),
  apple: existingLogo('apple', { label: 'Apple', aliases: [] }, apple),
  microsoft: existingLogo(
    'microsoft',
    { label: 'Microsoft', aliases: [] },
    microsoft
  ),
  github: simpleIcon('github', { label: 'GitHub', aliases: [] }, () =>
    import('../logos/github').then((m) => m.GitHub)
  ),
  sso: glyph(
    'sso',
    { label: 'SSO connection', aliases: ['saml', 'oidc'] },
    Building2
  ),
  other: glyph('other', { label: 'Other provider', aliases: [] }, CircleHelp),
}

const authenticationMethods: Readonly<
  Record<AuthenticationMethodId, IdentityIconEntry>
> = {
  password: glyph('password', { label: 'Password', aliases: [] }, KeyRound),
  passkey: glyph(
    'passkey',
    { label: 'Passkey', aliases: ['webauthn'] },
    Fingerprint
  ),
  'email-code': glyph(
    'email-code',
    { label: 'Email code', aliases: ['email_code', 'magic-otp'] },
    Mail
  ),
  'sms-code': glyph(
    'sms-code',
    { label: 'SMS code', aliases: ['sms_code', 'sms'] },
    MessageSquare
  ),
  'magic-link': glyph(
    'magic-link',
    { label: 'Magic link', aliases: ['magic_link'] },
    Link
  ),
  authenticator: glyph(
    'authenticator',
    { label: 'Authenticator app', aliases: ['mfa', 'totp'] },
    ShieldCheck
  ),
  sso: glyph('sso', { label: 'Single sign-on', aliases: [] }, Building2),
  social: glyph(
    'social',
    { label: 'Social sign-in', aliases: ['oauth'] },
    Users
  ),
  other: glyph('other', { label: 'Other method', aliases: [] }, CircleHelp),
}

export const IDENTITY_ICONS: {
  readonly browsers: Readonly<Record<BrowserId, IdentityIconEntry>>
  readonly operatingSystems: Readonly<Record<OsId, IdentityIconEntry>>
  readonly manufacturers: Readonly<
    Partial<Record<ManufacturerId, IdentityIconEntry>>
  >
  readonly authenticationProviders: Readonly<
    Record<AuthenticationProviderId, IdentityIconEntry>
  >
  readonly authenticationMethods: Readonly<
    Record<AuthenticationMethodId, IdentityIconEntry>
  >
} = {
  browsers,
  operatingSystems,
  manufacturers,
  authenticationProviders,
  authenticationMethods,
}

export type IdentityIconGroup = keyof typeof IDENTITY_ICONS

/** The entry for an id, or undefined for null, unknown or inherited keys. */
export function identityIconEntry(
  group: IdentityIconGroup,
  id: string | null | undefined
): IdentityIconEntry | undefined {
  const entries = IDENTITY_ICONS[group] as Readonly<
    Record<string, IdentityIconEntry>
  >
  return id && Object.hasOwn(entries, id) ? entries[id] : undefined
}

/**
 * The canonical id for a spelling the data may carry: the id itself, its label
 * or an alias, in any case. Null when nothing matches.
 */
export function resolveIdentityId(
  group: IdentityIconGroup,
  value: string | null | undefined
): string | null {
  const needle = value?.trim().toLowerCase()
  if (!needle) return null
  for (const entry of Object.values(
    IDENTITY_ICONS[group] as Readonly<Record<string, IdentityIconEntry>>
  )) {
    if (
      entry.id === needle ||
      entry.label.toLowerCase() === needle ||
      entry.aliases.includes(needle)
    )
      return entry.id
  }
  return null
}
