import {
  createElement,
  lazy,
  Suspense,
  type ComponentType,
  type JSX,
  type LazyExoticComponent,
  type ReactNode,
} from 'react'

import type {
  AuthenticationMethodId,
  AuthenticationProviderId,
  BrowserId,
  ClientKind,
  ManufacturerId,
  OsId,
} from './device-identity'

import {
  AppWindow,
  Bot,
  CircleHelp,
  Code,
  Globe,
  Monitor,
  Server,
  Smartphone,
  Sparkles,
  Tablet,
  Terminal,
} from '../icons'
import { cn } from '../lib/utils'
import {
  identityIconEntry,
  MANUFACTURER_LABELS,
  type IdentityIconComponent,
  type IdentityIconEntry,
} from './registry'

const FRAME = 'inline-flex size-4 shrink-0 items-center justify-center'

const lazyIcons = new WeakMap<
  IdentityIconEntry,
  LazyExoticComponent<IdentityIconComponent>
>()

function lazyIcon(
  entry: IdentityIconEntry
): LazyExoticComponent<IdentityIconComponent> {
  let component = lazyIcons.get(entry)
  if (!component) {
    component = lazy(entry.load)
    lazyIcons.set(entry, component)
  }
  return component
}

/** Accessible wrapper: a labelled image, or hidden when the label is empty. */
function Frame({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return label ? (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(FRAME, className)}
    >
      {children}
    </span>
  ) : (
    <span aria-hidden className={cn(FRAME, className)}>
      {children}
    </span>
  )
}

/** Renders a registry entry lazily, with a same-size placeholder while it loads. */
function EntryIcon({
  entry,
  label,
  className,
}: {
  entry: IdentityIconEntry
  label: string | undefined
  className?: string
}) {
  return (
    <Frame label={label ?? entry.label} className={className}>
      <Suspense fallback={<span aria-hidden className="block size-full" />}>
        {createElement(lazyIcon(entry), { className: 'size-full' })}
      </Suspense>
    </Frame>
  )
}

function GlyphIcon({
  icon: Icon,
  label,
  className,
}: {
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
  label: string
  className?: string
}) {
  return (
    <Frame label={label} className={className}>
      <Icon aria-hidden className="size-full" />
    </Frame>
  )
}

/** First letter of a name, upper-cased, for makers and apps without a mark. */
function Monogram({ name, className }: { name: string; className?: string }) {
  const letter = Array.from(name.trim())[0]?.toUpperCase() ?? '?'
  return (
    <span
      role="img"
      aria-label={name}
      title={name}
      className={cn(
        FRAME,
        'bg-muted text-muted-foreground rounded-[3px] text-[0.625rem] leading-none font-semibold',
        className
      )}
    >
      <span aria-hidden>{letter}</span>
    </span>
  )
}

type IdentityIconProps<Id> = {
  id: Id | null
  className?: string
  /** Accessible name; defaults to the entry's label. Pass "" to hide it from assistive tech. */
  label?: string
}

export function BrowserIcon({
  id,
  className,
  label,
}: IdentityIconProps<BrowserId>): JSX.Element {
  const entry = identityIconEntry('browsers', id)
  return entry ? (
    <EntryIcon entry={entry} label={label} className={className} />
  ) : (
    <GlyphIcon
      icon={Globe}
      label={label ?? 'Unknown browser'}
      className={className}
    />
  )
}

export function OperatingSystemIcon({
  id,
  className,
  label,
}: IdentityIconProps<OsId>): JSX.Element {
  const entry = identityIconEntry('operatingSystems', id)
  return entry ? (
    <EntryIcon entry={entry} label={label} className={className} />
  ) : (
    <GlyphIcon
      icon={CircleHelp}
      label={label ?? 'Unknown operating system'}
      className={className}
    />
  )
}

/**
 * The maker's logo, or a monogram of its name when it has none (TECNO,
 * Infinix, itel). Nothing at all when the maker is not known: a generic phone
 * would pretend to be a maker.
 */
export function ManufacturerIcon({
  id,
  name,
  className,
}: {
  id: ManufacturerId | null
  name?: string | null
  className?: string
}): JSX.Element | null {
  if (!id) return null
  const entry = identityIconEntry('manufacturers', id)
  if (entry)
    return (
      <EntryIcon
        entry={entry}
        label={name ?? undefined}
        className={className}
      />
    )
  const display =
    name?.trim() ||
    (id !== 'other' && Object.hasOwn(MANUFACTURER_LABELS, id)
      ? MANUFACTURER_LABELS[id]
      : null)
  return display ? <Monogram name={display} className={className} /> : null
}

const CLIENT_KIND_ICONS: Readonly<
  Record<Exclude<ClientKind, 'browser'>, IdentityIconComponent>
> = {
  pwa: AppWindow,
  'native-app': Smartphone,
  'in-app-browser': Globe,
  cli: Terminal,
  agent: Sparkles,
  sdk: Code,
  service: Server,
  unknown: CircleHelp,
}

const DEVICE_TYPE_ICONS: Readonly<
  Record<
    'desktop' | 'mobile' | 'tablet' | 'bot' | 'other',
    IdentityIconComponent
  >
> = {
  desktop: Monitor,
  mobile: Smartphone,
  tablet: Tablet,
  bot: Bot,
  other: Monitor,
}

/**
 * The generic glyph for a device: by client kind when the caller is not a
 * plain browser (installed app, CLI, agent, service…), else by device type.
 * Decorative; the device name beside it carries the meaning.
 */
export function DeviceTypeIcon({
  type,
  clientKind,
  className,
}: {
  type: 'desktop' | 'mobile' | 'tablet' | 'bot' | 'other'
  clientKind?: ClientKind | null
  className?: string
}): JSX.Element {
  const Icon =
    clientKind &&
    clientKind !== 'browser' &&
    Object.hasOwn(CLIENT_KIND_ICONS, clientKind)
      ? CLIENT_KIND_ICONS[clientKind as Exclude<ClientKind, 'browser'>]
      : Object.hasOwn(DEVICE_TYPE_ICONS, type)
        ? DEVICE_TYPE_ICONS[type]
        : Monitor
  return <Icon aria-hidden className={className} />
}

/** Who vouched for the person: Google, Apple, Microsoft, GitHub, an SSO connection. */
export function AuthenticationProviderIcon({
  provider,
  className,
  label,
}: {
  provider: AuthenticationProviderId | null
  className?: string
  label?: string
}): JSX.Element {
  const entry = identityIconEntry('authenticationProviders', provider)
  return entry ? (
    <EntryIcon entry={entry} label={label} className={className} />
  ) : (
    <GlyphIcon
      icon={CircleHelp}
      label={label ?? 'Unknown provider'}
      className={className}
    />
  )
}

/** How they proved it: password, passkey, email code, SMS code, magic link, authenticator app, SSO. */
export function AuthenticationMethodIcon({
  method,
  className,
  label,
}: {
  method: AuthenticationMethodId | null
  className?: string
  label?: string
}): JSX.Element {
  const entry = identityIconEntry('authenticationMethods', method)
  return entry ? (
    <EntryIcon entry={entry} label={label} className={className} />
  ) : (
    <GlyphIcon
      icon={CircleHelp}
      label={label ?? 'Unknown method'}
      className={className}
    />
  )
}

/**
 * The 876 app a session or attempt came from. No product marks are bundled in
 * `@876/ui` yet, so an app shows a monogram of its name, and a generic window
 * when even the name is unknown.
 */
export function ClientApplicationIcon({
  appId,
  name,
  className,
}: {
  appId: string | null
  name?: string | null
  className?: string
}): JSX.Element {
  const display = name?.trim()
  if (display) return <Monogram name={display} className={className} />
  return (
    <GlyphIcon
      icon={AppWindow}
      label={appId ? `App ${appId}` : 'Unknown app'}
      className={className}
    />
  )
}
