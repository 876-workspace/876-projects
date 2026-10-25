# Projects API access

**Read when:** changing bounded data access in Projects.

**Skip when:** the task does not involve data access.

Next.js feature code uses the host's bounded server clients under
`apps/projects/src/lib/clients/`. Browser components use typed same-origin
resources under `apps/projects/src/lib/client/`. The API owns persistence and
domain decisions; neither pages nor route handlers access databases/providers.

- Reuse the existing named domain client and its caller-specific authority.
  Do not construct clients in pages, features, or handlers or add an ecosystem aggregator.
- Initial server-rendered data goes directly through the bounded server client,
  never through an HTTP loopback to the app's own routes.
- Client-driven reads and mutations use explicit app-owned `/api/<resource>`
  routes. Backend versions, service origins, and credentials stay server-only.
- Route handlers validate session, organization, permissions, and transport;
  domain rules remain in `apps/projects-api` or the external owning service.
- Core Account, Workspace, and Platform clients have different authority.
  Never substitute an operator credential for the user's session.
- Server-resolved actor membership must override or remove caller-supplied
  actor headers; browser claims are not trusted attestation.
- A failed dependency read is not an empty dataset or a missing membership.

For a new capability, add the operation at its owner, expose it through the
typed package client, bind the host domain module, add the explicit route and
browser resource if needed, then verify tenant/permission boundaries and envelopes.

See [product-api-boundary.md](product-api-boundary.md),
[access-tiers.md](access-tiers.md), and [sdk-conventions.md](sdk-conventions.md).
