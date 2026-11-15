import Link from 'next/link'
import type { DocsCatalog, DocsSetMenu } from '@876/projects/contracts'

import {
  docsBreadcrumb,
  docsMenuItemHref,
  findCatalogProduct,
  productTabs,
  projectTabs,
} from '../docs-catalog.js'
import { DocsBreadcrumb } from './docs-breadcrumb.js'
import { DocsProductTabs } from './docs-product-tabs.js'
import { DocsSetMenuNav } from './docs-set-menu.js'
import { DocsSearchForm, DocsShell } from './docs-shell.js'

/**
 * A doc set page: breadcrumb, the tab bar with this set active, the set's left
 * menu and a landing list of its groups with each page's title and summary.
 * Serves a product's set and, when the menu has no product, the Project's own.
 */
export function DocsSetView({
  catalog,
  menu,
  base,
}: {
  catalog: DocsCatalog
  menu: DocsSetMenu
  base: string
}) {
  const product = menu.product
    ? findCatalogProduct(catalog, menu.product.key)
    : undefined
  const tabs = product
    ? productTabs(base, product)
    : menu.product
      ? productTabs(base, { key: menu.product.key, sets: [] })
      : projectTabs(base, catalog.projectSets)
  const owner = menu.product?.name ?? catalog.project.name
  const summary = product?.summary ?? catalog.project.description
  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <DocsBreadcrumb
          crumbs={docsBreadcrumb({
            base,
            projectName: catalog.project.name,
            product: menu.product,
            set: menu.set,
          })}
          currentLast
        />
        <DocsSearchForm base={base} query="" />
      </div>
      <header>
        <h1 className="text-fg text-[22px] font-semibold tracking-tight">
          {owner}
        </h1>
        {summary ? (
          <p className="text-fg-muted text-body mt-1 max-w-[68ch]">{summary}</p>
        ) : null}
      </header>
      <DocsProductTabs tabs={tabs} activeKey={menu.set.key} />
      <DocsShell nav={<DocsSetMenuNav menu={menu} base={base} />}>
        <h2 className="text-fg text-heading font-semibold tracking-tight">
          {menu.set.label}
        </h2>
        {menu.groups.length === 0 ? (
          <p className="text-fg-muted text-small mt-3">No pages yet.</p>
        ) : (
          <div className="mt-4 flex flex-col gap-8">
            {menu.groups.map((group) => (
              <section key={group.key} aria-labelledby={`group-${group.key}`}>
                <h3
                  id={`group-${group.key}`}
                  className="text-fg text-body font-semibold"
                >
                  {group.title}
                </h3>
                <ul className="mt-2 flex flex-col gap-3">
                  {group.items.map((item) => (
                    <li
                      key={`${item.pageId}:${item.anchor ?? ''}`}
                      data-depth={item.depth}
                      style={
                        item.depth > 0
                          ? { paddingLeft: `${item.depth * 1}rem` }
                          : undefined
                      }
                    >
                      <Link
                        href={docsMenuItemHref(base, item)}
                        className="text-body focus-visible:outline-info rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2"
                      >
                        {item.title}
                      </Link>
                      {item.summary ? (
                        <p className="text-fg-muted text-small mt-0.5 line-clamp-2">
                          {item.summary}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </DocsShell>
    </>
  )
}
