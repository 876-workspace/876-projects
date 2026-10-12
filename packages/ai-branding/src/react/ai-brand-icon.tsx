import { fallbackInitials, resolveBrandIcon } from '../resolver'

export function AiBrandIcon({
  iconKey,
  name,
  className,
}: {
  iconKey: string | undefined | null
  name: string
  className?: string
}) {
  const asset = iconKey ? resolveBrandIcon(iconKey) : null
  if (asset) {
    const classes = [
      'size-4 shrink-0 object-contain',
      asset.monochrome ? 'dark:invert' : '',
      className ?? '',
    ]
      .filter((part) => part.length > 0)
      .join(' ')
    return (
      // eslint-disable-next-line @next/next/no-img-element -- 16px static bundled SVGs; this package stays framework-agnostic by design
      <img
        src={asset.url}
        alt=""
        aria-hidden
        width={16}
        height={16}
        className={classes}
      />
    )
  }

  const classes = [
    'bg-surface-2 text-fg-muted inline-flex size-4 shrink-0 items-center justify-center rounded text-[0.5rem] font-semibold',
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
