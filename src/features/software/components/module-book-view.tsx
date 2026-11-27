import Link from 'next/link'
import type { SoftwareModuleBook } from '@876/projects/contracts'
import {
  MODULE_TAB_LABELS,
  availableTabs,
  coverageWords,
  parseTab,
} from '../module-words'
import {
  FlowsTab,
  HistoryTab,
  OverviewTab,
  RulesTab,
  SettingsTab,
  TechnicalTab,
} from './module-tabs'

/** A module's page: header, tabs that exist, and the chosen tab. Empty tabs do not render. */
export function ModuleBookView({
  book,
  projectId,
  tab,
  canAct,
}: {
  book: SoftwareModuleBook
  projectId: string
  tab: string | undefined
  canAct: boolean
}) {
  const tabs = availableTabs(book)
  const current = parseTab(tab, tabs)
  const base = `/projects/${encodeURIComponent(projectId)}/software/${encodeURIComponent(book.entity.key)}`
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        {book.parent ? (
          <Link
            href={`/projects/${encodeURIComponent(projectId)}/software/${encodeURIComponent(book.parent.key)}`}
            className="text-fg-muted text-small underline underline-offset-4"
          >
            Part of {book.parent.name}
          </Link>
        ) : null}
        <p className="text-fg-muted text-small">
          {coverageWords(book.understanding.coverage).join(' · ')}
        </p>
        {book.missingSource ? (
          <p role="status" className="text-warn text-small">
            This module is no longer found in the code. What people wrote is
            kept.
          </p>
        ) : null}
      </div>
      <nav aria-label="Module sections">
        <ul className="border-line flex gap-1 overflow-x-auto border-b">
          {tabs.map((name) => (
            <li key={name}>
              <Link
                href={name === 'overview' ? base : `${base}?tab=${name}`}
                aria-current={name === current ? 'page' : undefined}
                className={[
                  'focus-visible:outline-info text-small inline-block px-3 py-2 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-[-2px]',
                  name === current
                    ? 'border-fg border-b-2 font-semibold'
                    : 'text-fg-muted hover:text-fg',
                ].join(' ')}
              >
                {MODULE_TAB_LABELS[name]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div>
        {current === 'overview' ? (
          <OverviewTab book={book} projectId={projectId} />
        ) : null}
        {current === 'rules' ? (
          <RulesTab book={book} projectId={projectId} canAct={canAct} />
        ) : null}
        {current === 'flows' ? <FlowsTab book={book} /> : null}
        {current === 'settings' ? <SettingsTab book={book} projectId={projectId} /> : null}
        {current === 'technical' ? (
          <TechnicalTab book={book} projectId={projectId} />
        ) : null}
        {current === 'history' ? <HistoryTab book={book} /> : null}
      </div>
    </div>
  )
}
