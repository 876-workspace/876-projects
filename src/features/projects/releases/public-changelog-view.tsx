import type { PublicChangelog } from '@876/projects/contracts'
import { PageTitle } from '@/design-system/layout/page'
import { formatDate } from '@/features/projects/format-date'

export function PublicChangelogView({
  changelog,
}: {
  changelog: PublicChangelog
}) {
  const org = encodeURIComponent(changelog.organizationSlug)
  const unit = encodeURIComponent(changelog.unitKey)
  const feedBase = `/public/changelog/${org}/${unit}`

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-8 pb-16 sm:px-6">
      <header className="border-line mb-8 flex flex-col gap-3 border-b pb-5">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <PageTitle>{`${changelog.projectName} changelog`}</PageTitle>
          <nav className="flex items-center gap-3 text-sm">
            <a
              href={`${feedBase}.rss`}
              className="text-muted hover:text-ink underline-offset-4 hover:underline"
            >
              RSS
            </a>
            <a
              href={`${feedBase}.atom`}
              className="text-muted hover:text-ink underline-offset-4 hover:underline"
            >
              Atom
            </a>
            <a
              href={`${feedBase}.json`}
              className="text-muted hover:text-ink underline-offset-4 hover:underline"
            >
              JSON
            </a>
          </nav>
        </div>
      </header>

      {/* TODO(guidance): Public changelog empty state copy when zero releases are published. */}
      {changelog.items.length > 0 ? (
        <ol className="flex flex-col gap-10">
          {changelog.items.map((entry) => (
            <li
              key={entry.version}
              id={entry.version}
              className="border-line flex flex-col gap-3 border-b pb-8 last:border-b-0"
            >
              <h2 className="text-ink text-lg font-semibold tracking-tight">
                {`${entry.version} · ${formatDate(entry.date)}`}
              </h2>
              {entry.headline ? (
                <p className="text-ink text-base font-medium">
                  {entry.headline}
                </p>
              ) : null}
              {entry.body ? (
                <div className="text-muted whitespace-pre-wrap text-sm leading-relaxed">
                  {entry.body}
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </main>
  )
}
