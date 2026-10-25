import Link from 'next/link'

/**
 * View switch: one filled track with the selected segment raised white
 * (Commercial / Residential in the reference). Options navigate (links),
 * so this stays a server component.
 */
export function ProjectsSegmentedControl<T extends string>({
  options,
  value,
  ariaLabel,
}: {
  options: ReadonlyArray<{ value: T; label: string; href: string }>
  value: T
  ariaLabel: string
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="projects-segmented">
      {options.map((option) => (
        <Link
          key={option.value}
          href={option.href}
          aria-current={option.value === value ? 'true' : undefined}
          className="projects-segment focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
        >
          {option.label}
        </Link>
      ))}
    </div>
  )
}
