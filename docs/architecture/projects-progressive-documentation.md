# Progressive Docs

`docs_check` reports source-anchor coverage, stale hashes, missing units and compact templates. `docs_write` publishes batches of up to eight source-anchored units with atomic, idempotent publication. Unit pages use DocsPage, DocsSection, DocsRevision and DocsPublicationBatch; project configuration stores the classified profile and repository-write preference.

Reconciliation compares recorded changed paths with persisted units and publication freshness. Documentation units replace the former obligation lifecycle.
