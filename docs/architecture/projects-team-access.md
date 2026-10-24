# Team work authorization decision

Date: 2026-10-23. Status: resolver implemented; content enforcement pending.

Human resource access requires active Core Membership, active Projects application
assignment and resource authorization. Team membership never replaces application
entitlement. Agents require explicit Team grants; installing-user visibility is
not an agent grant. Organization administrators receive no implicit Private Team
content permission.

The shared `@876/projects/teams` resolver defines discovery, read, join, management,
Issue read/edit/move/assignment and Project metadata checks. Unknown member types
receive no implicit Open Team access. Guests need explicit access and a Team
that permits guests, cannot self-join and cannot own Teams. Nonmember contribute
permits creation; it does not grant unrestricted editing of existing Issues.

Project collaboration grants Project metadata access. Each Team association and
each item of Team-owned work must be authorized independently before aggregation,
pagination or counting. An Issue grant never exposes its Team, Project or sibling
Issues. Grant expiration and revocation are evaluated before context generation.

Team listing applies its visibility predicate in the database before pagination.
The rest of the product is still on its legacy policy. The pure audit-mode helper
preserves current behavior while reporting differences; it must be adopted by
each content surface before enforcement. An unrecognized hierarchy restriction
fails closed. Hierarchy ownership resolution is not enabled in this release.

AI guidance merges by specificity. Agent security policy intersects allowed
capabilities and accumulates denies, so narrower scopes cannot restore a denied
capability. The resolver helpers do not by themselves authorize an existing AI
retrieval or automation path.

Private Team activation requires an end-to-end sentinel test across HTTP, MCP,
search, AI retrieval, activity, notifications, reports, webhooks, exports, Docs
backlinks and Live View. The current test covers the shared mixed-visibility
projection only; it is not evidence of privacy enforcement on those interfaces.
Docs remains Project-bound. A future Teamspace must never increase page access;
the authoritative access source will remain `project_teams`.
