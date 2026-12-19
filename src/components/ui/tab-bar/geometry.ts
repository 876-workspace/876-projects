/**
 * Layout of the icon tab bar, as plain numbers so the bar
 * can set every tab's width and the indicator's place directly, and blend
 * two layouts while a swipe is in progress.
 *
 * The active tab shows its icon and label and takes the width they need;
 * the inactive tabs share what is left equally. The active tab never takes
 * so much that an inactive one falls below `minInactive`; its label
 * truncates instead.
 */
export type TabBarMetrics = {
  /** Inner width of the row. */
  rowWidth: number
  /** Natural width of each tab's label text. */
  labelWidths: readonly number[]
  /** Icon size. */
  icon: number
  /** Inline padding on each side of a tab's content. */
  pad: number
  /** Gap between the icon and the label. */
  gap: number
  /** Smallest width an inactive tab shrinks to. */
  minInactive: number
  /** Least room for the active label before the row scrolls instead. */
  minLabel?: number
}

export type TabBarLayout = {
  /** Each tab's width. */
  widths: number[]
  /** Each tab's left edge. */
  offsets: number[]
  /** How far each tab's label is shown, 0 (icon only) to 1. */
  reveal: number[]
  /** Width each tab's label may take while shown. */
  labelRoom: number[]
  /** The indicator, under the active tab's content. */
  indicator: { left: number; width: number }
  /** Total width of the tabs; more than the row when it overflows. */
  contentWidth: number
  /** Whether the tabs are wider than the row, so the row scrolls. */
  overflow: boolean
}

export function layoutTabBar(
  metrics: TabBarMetrics,
  active: number
): TabBarLayout {
  const { rowWidth, labelWidths, icon, pad, gap, minInactive } = metrics
  const minLabel = metrics.minLabel ?? 48
  const count = labelWidths.length
  if (count === 0)
    return {
      widths: [],
      offsets: [],
      reveal: [],
      labelRoom: [],
      indicator: { left: 0, width: 0 },
      contentWidth: 0,
      overflow: false,
    }

  const index = clampIndex(active, count)
  const chrome = icon + gap + pad * 2
  const natural = chrome + (labelWidths[index] ?? 0)
  const most = count === 1 ? rowWidth : rowWidth - (count - 1) * minInactive
  const share = rowWidth / count
  const overflow = count > 1 && most - chrome < minLabel
  const activeWidth = overflow
    ? natural
    : Math.max(Math.min(natural, most), Math.min(share, most))
  const inactiveWidth = overflow
    ? minInactive
    : count === 1
      ? 0
      : (rowWidth - activeWidth) / (count - 1)

  const widths = labelWidths.map((_, i) =>
    i === index ? activeWidth : inactiveWidth
  )
  const offsets = offsetsOf(widths)
  const labelRoom = labelWidths.map((width, i) =>
    i === index ? Math.max(0, Math.min(width, activeWidth - chrome)) : width
  )
  const reveal = labelWidths.map((_, i) => (i === index ? 1 : 0))
  const content = icon + gap + labelRoom[index]!
  const contentWidth = activeWidth + inactiveWidth * (count - 1)
  return {
    widths,
    offsets,
    reveal,
    labelRoom,
    indicator: {
      left: offsets[index]! + (activeWidth - content) / 2,
      width: content,
    },
    contentWidth,
    overflow,
  }
}

/**
 * The bar part-way between two tabs: `position` is a fractional tab index
 * (2.25 is a quarter of the way from tab 2 to tab 3), as a swipe reports it.
 */
export function layoutTabBarAt(
  metrics: TabBarMetrics,
  position: number
): TabBarLayout {
  const count = metrics.labelWidths.length
  const clamped = Math.min(Math.max(position, 0), Math.max(count - 1, 0))
  const from = Math.floor(clamped)
  const progress = clamped - from
  const start = layoutTabBar(metrics, from)
  if (progress === 0) return start
  const end = layoutTabBar(metrics, from + 1)
  return blend(start, end, progress)
}

function blend(a: TabBarLayout, b: TabBarLayout, t: number): TabBarLayout {
  const mix = (x: number, y: number) => x + (y - x) * t
  const list = (xs: number[], ys: number[]) => xs.map((x, i) => mix(x, ys[i]!))
  const widths = list(a.widths, b.widths)
  return {
    widths,
    offsets: offsetsOf(widths),
    reveal: list(a.reveal, b.reveal),
    labelRoom: list(a.labelRoom, b.labelRoom),
    indicator: {
      left: mix(a.indicator.left, b.indicator.left),
      width: mix(a.indicator.width, b.indicator.width),
    },
    contentWidth: mix(a.contentWidth, b.contentWidth),
    overflow: a.overflow || b.overflow,
  }
}

function offsetsOf(widths: readonly number[]) {
  const offsets: number[] = []
  let left = 0
  for (const width of widths) {
    offsets.push(left)
    left += width
  }
  return offsets
}

function clampIndex(index: number, count: number) {
  return Math.min(Math.max(Math.round(index), 0), count - 1)
}

/**
 * Where a released swipe lands: the neighbour when the drag passed
 * `threshold` of the width or was flung faster than `flick` px/ms in the
 * same direction, else back where it started. `dx` is positive to the
 * right, which moves toward the previous tab.
 */
export function settleSwipe({
  index,
  count,
  dx,
  velocity,
  width,
  threshold = 0.35,
  flick = 0.3,
}: {
  index: number
  count: number
  dx: number
  velocity: number
  width: number
  threshold?: number
  flick?: number
}): number {
  let step = 0
  if (Math.abs(velocity) >= flick && Math.sign(velocity) === Math.sign(dx))
    step = velocity < 0 ? 1 : -1
  else if (width > 0 && Math.abs(dx) >= width * threshold)
    step = dx < 0 ? 1 : -1
  return Math.min(Math.max(index + step, 0), count - 1)
}

/** Resistance past either end: the panel moves less the further it is pulled. */
export function rubberBand(distance: number, dimension: number) {
  if (dimension <= 0) return 0
  const magnitude = Math.abs(distance)
  const resisted = (1 - 1 / ((magnitude * 0.55) / dimension + 1)) * dimension
  return Math.sign(distance) * resisted
}
