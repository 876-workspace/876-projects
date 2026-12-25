import { fallbackInitials, resolveBrandIcon } from '@876/projects/shared/ai-branding/resolver'
import {
  CLOUD_AGENT_ICON_KEY,
  resolveAiIdentity,
  resolveModelLogoKey,
} from '@876/projects/shared/ai-branding/identity'
import { Cloud } from '@/components/ui/icons'

const sizeClasses = {
  14: 'size-3.5',
  16: 'size-4',
  20: 'size-5',
  24: 'size-6',
} as const

export function AiBrandIcon({
  iconKey,
  name,
  className,
  size = 16,
}: {
  iconKey: string | undefined | null
  name: string
  className?: string
  size?: keyof typeof sizeClasses
}) {
  const asset = iconKey ? resolveBrandIcon(iconKey) : null
  const dimension = sizeClasses[size]
  if (iconKey === CLOUD_AGENT_ICON_KEY)
    return (
      <Cloud
        aria-hidden
        data-testid="cloud-agent-mark"
        className={`${dimension} shrink-0 ${className ?? ''}`.trim()}
      />
    )
  if (asset) {
    const classes = [
      `${dimension} shrink-0 object-contain`,
      asset.monochrome ? 'grayscale dark:invert' : '',
      className ?? '',
    ]
      .filter((part) => part.length > 0)
      .join(' ')
    return (
      // eslint-disable-next-line @next/next/no-img-element -- static bundled SVGs; this package stays framework-agnostic by design
      <img
        src={asset.url}
        alt=""
        aria-hidden
        width={size}
        height={size}
        className={classes}
      />
    )
  }

  const classes = [
    `bg-filled text-fg-muted inline-flex ${dimension} shrink-0 items-center justify-center rounded font-semibold`,
    size >= 20 ? 'text-[0.625rem]' : 'text-[0.5rem]',
    className ?? '',
  ]
    .filter((part) => part.length > 0)
    .join(' ')
  return (
    <span aria-hidden className={classes}>
      {fallbackInitials(name)}
    </span>
  )
}

export function HarnessMark({
  harness,
  className,
}: {
  harness?: string | null
  className?: string
}) {
  const { harness: identity } = resolveAiIdentity({ harness })
  return (
    <AiBrandIcon
      iconKey={identity.iconKey}
      name={identity.name}
      className={className}
    />
  )
}

export function ModelMark({
  model,
  className,
}: {
  model?: string | null
  className?: string
}) {
  const iconKey = resolveModelLogoKey({ model })
  if (!iconKey) return null
  const { model: identity } = resolveAiIdentity({ model })
  return (
    <AiBrandIcon
      iconKey={iconKey}
      name={identity.name}
      className={className}
    />
  )
}

export function AiExecutionIdentity({
  harness,
  model,
  role,
  className,
}: {
  harness?: string | null
  model?: string | null
  role?: string | null
  className?: string
}) {
  const identity = resolveAiIdentity({ harness, model, role })
  return (
    <div
      className={`flex min-w-0 items-center gap-2 text-xs ${className ?? ''}`}
      aria-label={`${identity.harness.name}, ${identity.model.name}${role ? `, ${role}` : ''}`}
    >
      <HarnessMark harness={harness} />
      <span
        className="max-w-[40%] shrink-0 truncate font-medium"
        title={identity.harness.name}
      >
        {identity.harness.name}
      </span>
      <ModelMark model={model} />
      <span className="min-w-0 truncate" title={identity.model.name}>
        {identity.model.name}
      </span>
      {role ? <span className="text-fg-muted shrink-0">{role}</span> : null}
    </div>
  )
}
