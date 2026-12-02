import * as React from 'react'

import { cn } from '@/lib/utils'

import type { ToneName } from '@/design-system/primitives/tone'

/** A tone, or `estimate`: the light blue stripe for a projected value. */
type HatchTone = ToneName | 'estimate'

type HatchBarProps = Omit<React.ComponentProps<'div'>, 'children'> & {
  /** Filled share of the track, 0 to 100. */
  value: number
  tone?: HatchTone
  /** Target tick position on the track, 0 to 100. */
  target?: number
  /** Accessible name: say what is measured. */
  label: string
}

const clamp = (n: number) => Math.min(100, Math.max(0, n))

/**
 * A hatched bar on a track, with an optional target tick: the signature stripe,
 * for estimates and unfinished progress only (D06). The track and stripes come
 * from `.ds-meter` and `.ds-hatch`, so both themes follow the tokens.
 */
function HatchBar({
  value,
  tone = 'info',
  target,
  label,
  className,
  ...props
}: HatchBarProps) {
  const fill = clamp(value)

  return (
    <div
      data-console-ds
      data-slot="hatch-bar"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={fill}
      className={cn('ds-meter w-full', className)}
      {...props}
    >
      <div
        className="ds-hatch h-full"
        data-tone={tone}
        style={{ width: `${fill}%` }}
      />
      {target === undefined ? null : (
        <span
          aria-hidden="true"
          className="ds-meter-marker"
          style={{ left: `${clamp(target)}%` }}
        />
      )}
    </div>
  )
}

export { HatchBar, type HatchBarProps, type HatchTone }
