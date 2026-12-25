/**
 * Canonical identity ids for devices and sign-ins (plan §5.3, D08). Core
 * derives them next to the display names it stores; `@876/ui` icons are keyed
 * by the same ids. Ids are lowercase kebab and stable; apps never parse user
 * agents to get them.
 */

/** What the caller says it is (from the user agent). A claim: it grants nothing. */
export type ClientKind =
  | 'browser'
  /** Installed web app. */
  | 'pwa'
  /** Instagram, Facebook, TikTok, WhatsApp, Android WebView. */
  | 'in-app-browser'
  /** Future 876 native apps. */
  | 'native-app'
  | 'cli'
  | 'agent'
  | 'sdk'
  | 'service'
  | 'unknown'

export type BrowserId =
  | 'chrome'
  | 'safari'
  | 'edge'
  | 'firefox'
  | 'opera'
  | 'samsung-internet'
  | 'brave'
  | 'duckduckgo'
  | 'vivaldi'
  | 'instagram'
  | 'facebook'
  | 'tiktok'
  | 'whatsapp'
  | 'other'

export type OsId =
  | 'windows'
  | 'macos'
  | 'ios'
  | 'ipados'
  | 'android'
  | 'linux'
  | 'chromeos'
  | 'other'

export type ManufacturerId =
  | 'apple'
  | 'samsung'
  | 'google'
  | 'motorola'
  | 'xiaomi'
  | 'huawei'
  | 'honor'
  | 'oneplus'
  | 'oppo'
  | 'vivo'
  | 'realme'
  | 'tecno'
  | 'infinix'
  | 'itel'
  | 'nokia'
  | 'zte'
  | 'lg'
  | 'sony'
  | 'other'

/** Who vouched for the person: an identity provider or an SSO connection. */
export type AuthenticationProviderId =
  'google' | 'apple' | 'microsoft' | 'github' | 'sso' | 'other'

/** How the person proved who they are. A Google sign-in is method `social`. */
export type AuthenticationMethodId =
  | 'password'
  | 'passkey'
  | 'email-code'
  | 'sms-code'
  | 'magic-link'
  | 'authenticator'
  | 'sso'
  | 'social'
  | 'other'

export type SplitAuthMethod = {
  readonly provider: AuthenticationProviderId | null
  readonly method: AuthenticationMethodId | null
}

const SPLIT_AUTH_METHODS: Readonly<Record<string, SplitAuthMethod>> = {
  google: { provider: 'google', method: 'social' },
  apple: { provider: 'apple', method: 'social' },
  microsoft: { provider: 'microsoft', method: 'social' },
  github: { provider: 'github', method: 'social' },
  sso: { provider: 'sso', method: 'sso' },
  password: { provider: null, method: 'password' },
  passkey: { provider: null, method: 'passkey' },
  'email-code': { provider: null, method: 'email-code' },
  // The sign-in policy check records the catalog spelling.
  email_code: { provider: null, method: 'email-code' },
  mfa: { provider: null, method: 'authenticator' },
  // Operator impersonation is neither a provider nor a credential the person
  // presented.
  impersonation: { provider: null, method: 'other' },
  other: { provider: null, method: 'other' },
}

/**
 * Splits a stored `auth_method` into who vouched for the person and how they
 * proved it. Null in, nulls out; an unknown value is method `other`.
 */
export function splitAuthMethod(authMethod: string | null): SplitAuthMethod {
  if (authMethod === null || authMethod === '')
    return { provider: null, method: null }
  return Object.hasOwn(SPLIT_AUTH_METHODS, authMethod)
    ? SPLIT_AUTH_METHODS[authMethod]!
    : { provider: null, method: 'other' }
}
