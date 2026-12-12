# Client ID Metadata Documents and resource indicators in 876 identity

Issue: PROJ-785
Repository: 876-workspace/876 (monorepo), branch feature/claude-duet-connector or a new branch after the first release. Edit only there. Do not commit.
Decisions: D03, D04.
After the first release (Phase 9).

Read `AGENTS.md` first, then the identity rules it routes to.

## Objective

Anyone can add the connector by URL alone, and tokens are bound to the connector URL.

## Current code

876 serves OpenID discovery with no `registration_endpoint` and no CIMD support; token audience is the
client ID (`apps/api/src/modules/oauth/oauth.service.ts`).

## Target shape

1. Advertise `client_id_metadata_document_supported: true` in discovery, with `none` auth.
2. At `/oauth/authorize`, fetch and check the client's metadata URL used as the client ID (https only,
   size and time limits, redirect URIs from the document). Claude Code then works through its loopback
   redirect on any port.
3. RFC 8707 resource indicators: when a `resource` is sent, the token's audience is that URL.
4. Replace D03's audience list in the Projects API and MCP token check with the resource check; remove
   the "Claude" pre-registered client step from connecting.

## Constraints

Skip Dynamic Client Registration. Fetching a client document must not reach private networks.

## Verification

- [ ] Claude Duet adds the connector by URL with no client ID typed
- [ ] Claude Code connects through a loopback redirect
- [ ] Access tokens carry the connector URL as audience when Claude sends a resource indicator

## Deliverables

Code and tests on the branch, uncommitted. An Execution Report at `plans/claude-duet-connector/reports/NN-<brief name>.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
