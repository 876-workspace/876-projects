/** A thin meter of the share used; colour only says how close it is to full. */
export function UsedMeter({
  usedPercent,
  tone,
  label,
}: {
  usedPercent: number
  tone: 'neutral' | 'warning' | 'negative'
  label: string
}) {
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={usedPercent}
      data-tone={tone}
      className="ds-meter h-1.5 min-w-0 flex-1"
    >
      <div
        className="h-full rounded-(--console-radius-pill) bg-(--tone)"
        style={{ width: `${Math.min(100, usedPercent)}%` }}
      />
    </div>
  )
}
