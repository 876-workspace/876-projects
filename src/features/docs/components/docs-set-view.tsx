import Link from 'next/link'
import type { DocsCatalog, DocsSetMenu } from '@876/projects/contracts'

import {
  docsMenuItemHref,
  docsMenuLabel,
  findCatalogProduct,
  productTabs,
  projectTabs,
} from '../docs-catalog.js'
import { DocsReaderHeader } from './docs-reader-header.js'
import { DocsSetMenuNav } from './docs-set-menu.js'
import { DocsShell } from './docs-shell.js'

/**
 * A doc set page in reader mode (D03): one header line with the set switcher,
 * the set's left menu and a landing list of its groups with each page's label
 * and summary. No Project description and no tab row. Serves a product's set
 * and, when the menu has no product, the Project's own.
 */
export function DocsSetView({
  catalog,
  menu,
  base,
  canMaintain,
}: {
  catalog: DocsCatalog
  menu: DocsSetMenu
  base: string
  /** Viewer has `docs.maintain`: the header shows Maintain (D04). */
  canMaintain: boolean
}) {
  const product = menu.product
    ? findCatalogProduct(catalog, menu.product.key)
    : undefined
  const sets = product
    ? productTabs(base, product)
    : menu.product
      ? productTabs(base, { key: menu.product.key, sets: [] })
      : projectTabs(base, catalog.projectSets)
  return (
    <>
      <DocsReaderHeader
        base={base}
        projectName={catalog.project.name}
        product={menu.product}
        current={menu.set}
        sets={sets}
        canMaintain={canMaintain}
      />
      <DocsShell
        nav={<DocsSetMenuNav menu={menu} base={base} sets={sets} />}
        reference={menu.set.reference}
      >
        <h1 className="text-fg text-heading font-semibold tracking-tight">
          {menu.set.label}
        </h1>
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
                        {docsMenuLabel(item)}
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
