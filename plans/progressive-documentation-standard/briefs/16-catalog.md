# Phase 16: Products and doc sets (index)

Docs opens like Stripe's documentation: a hub of products, each with the same doc sets, and a reference that reads like Stripe's API reference.

## Decisions that apply

- **D27**: products are the Application, Service or Package entities under a Project's anchor Application; a page's doc set comes from its kind through `DOCS_SETS`; the Docs hub, Project Docs tab, product page, doc set page and page layout are as D27 describes.
- **D28**: a reference doc set is a menu of resources, object first, then create, retrieve, update, list, delete; generated sections appear as one menu item per operation; the API computes the menu and order; the Projects API reference is generated from the integration OpenAPI document.
- **D25**: callable reference pages have description and types in the centre and code on the right.
- **D31**: Coverage gains `Product` and `Doc set` columns once the catalog exists.
- **D32**: pages hidden from readers are not counted or listed.

## Child briefs

| Brief | What | Worker |
| ----- | ---- | ------ |
| `16a-catalog-read.md` | `DOCS_SETS`; products, placement and doc set menus computed in the API; catalog routes and SDK methods; reserved page keys; the integration OpenAPI file | Gemini Flash High |
| `16b-docs-hub-and-product-pages.md` | The `/docs` hub and sidebar entry, Project Docs tab, product and doc set pages, page layout with tabs and the doc set menu, Coverage columns | Gemini Flash High |
| `16c-reference-sets.md` | Reference doc sets laid out like Stripe's: resource menu, two-column callable and object pages, generated operations with anchors | Gemini Flash High |

Order: 16a, then 16b, then 16c. 16b and 16c both edit `src/features/docs/`; one writer at a time.

Every child brief that adds or changes a route reads the matching guide in `node_modules/next/dist/docs/` first, and `.agents/rules/frontend/index.md` (only the rows that match its work).

## Done when

The Docs hub lists Projects Community with its products and a Reference row; "API reference · Projects API" opens a menu of resources with object, create, retrieve, update, list, delete in that order and each operation in two columns; a product page shows only the doc sets that have pages; a page opened directly shows its product's tabs and its doc set's menu with the page selected.
