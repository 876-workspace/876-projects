/**
 * Agent-facing wording for the docs tools. Served verbatim; change the
 * wording here, not at the registration sites.
 */
export const DOCS_TOOL_TEXT = {
  docsGaps: {
    description:
      "List the documentation that is missing for one Software Entity and what is under it, or for a whole Project, at the organization's depth. For each page: its kind, its state (missing, stub, stale or incomplete), the fields still required, the compact template and the source paths it is bound to. Also returns totals by state. Read-only. Use it to plan a documentation Run and to report coverage.",
    projectId: 'Project ID or key.',
    entity: 'Entity ID or key. Omit for the whole Project.',
    limit: 'Page size, up to 50.',
    startingAfter: 'Pagination cursor from a previous page.',
  },
  docsCollectReference: {
    statistics:
      "statistics: metrics and analytics reports from a registry export. Pass the JSON the repository's export script prints: { metrics: [...], reports: [...] }.",
    typedoc:
      "typedoc: an SDK's public surface, read from the package source with the TypeScript compiler. Pass the package directory or its package.json. Creates sdk-resource and sdk-method pages with signatures, parameters and types filled.",
    schema:
      'schema: data models. Pass a Prisma schema file. Creates data-model pages with fields, relations and indexes filled.',
    mcpTools:
      "mcp-tools: an MCP server's tools. Pass the JSON the server's tools:export script prints. Creates the MCP tools reference with each tool's description and input.",
  },
  docsCheck: {
    description:
      'Call with every path you changed before projects_session end. Returns, per path, the owning Software entity, the pages that cover it, their published and pending revision IDs, and the docs requirements the change creates (contract, behaviour or informational), each with a compact template. Also records no-impact reasons. A path with no page counts as impact.',
    paths:
      'Workspace-relative paths you changed. Only content hashes leave the host.',
    noImpact:
      'Optional. Resolve behaviour or informational requirements that need no page change: { path, reason }. The reason says what changed and why the affected page stays accurate. Rejected for contract requirements and for generic reasons.',
    run: 'Optional Run ID; defaults to the current session’s Run. Requirements are recorded on the Run so a successor can finish them.',
  },
  docsWrite: {
    description:
      'Write up to eight documentation pages (units) per call, anchored to their source paths. Fill every template field from the docs.check workflow; structured fields become the tables and diagrams readers see. Pages are published immediately unless docs approval is on; then someone who maintains Docs must approve them in Maintain. Agents cannot approve. Approval does not verify a page against merged code. Documentation workers need a documentation Brief with source paths in scopePaths; for a task launch use --type documenter and --scope <path>. Idempotent per batch.',
    directory:
      'Absolute path of your checkout; source paths are read from its repository. Defaults to the folder the MCP server runs in, which may be behind.',
    commit:
      'Read the sources from this commit (with git show) instead of the working files.',
  },
  docsArchive: {
    description:
      'Archive up to 100 Docs pages in bulk (reversible). Archived pages are hidden from readers.',
    pageIds: 'Up to 100 Docs page IDs to archive.',
  },
  docsRestore: {
    description:
      'Restore up to 100 previously archived Docs pages in bulk so they appear to readers again.',
    pageIds: 'Up to 100 archived Docs page IDs to restore.',
  },
  docsDelete: {
    description:
      'Permanently delete up to 100 Docs pages and their revisions in bulk. Destructive; cannot be undone and requires confirm: true.',
    pageIds: 'Up to 100 Docs page IDs to permanently delete.',
    confirm:
      'Must be true to permanently delete the pages and their revisions.',
  },
  docsInit: {
    modules:
      'Product modules the application declares in a catalog: parts an organization can switch on or buy. Each becomes a Product Area. Pass key, label and, when the catalog has one, description. Omit when the application declares none.',
    description:
      'Run once per repository when the docs.check workflow reports no profile or an empty Software map. Reads manifests and names only (packages, routes, schema models), registers each application and package on the Software map with its root path, and creates stub overview pages to fill in progressively. Writes no prose and reads no source bodies.',
    dryRun:
      'Return what would be registered without writing. Use it first when the repository holds several products.',
  },
} as const
