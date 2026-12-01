import Link from 'next/link'

/**
 * In-card group heading: medium title with an optional quiet detail and an
 * optional "See all" link. Pairs with ProjectsCard for forms and settings
 * groups. Workspace section titles that sit above a card use
 * ProjectsSectionHeader instead.
 */
export function ProjectsSectionHeading({
  title,
  href,
  detail,
  id,
}: {
  title: string
  href?: string
  detail?: string
  id?: string
}) {
  return (
    <div className="mb-3 flex min-w-0 items-baseline justify-between gap-3">
      <div className="flex min-w-0 items-baseline gap-2">
        <h2
          id={id}
          className="text-fg text-heading leading-6 font-medium tracking-[-0.01em]"
        >
          {title}
        </h2>
        {detail ? (
          <span className="text-fg-muted text-caption truncate">{detail}</span>
        ) : null}
      </div>
      {href ? (
        <Link
          href={href}
          className="text-fg-muted hover:text-fg text-caption shrink-0 font-medium"
        >
          See all
        </Link>
      ) : null}
    </div>
  )
}
