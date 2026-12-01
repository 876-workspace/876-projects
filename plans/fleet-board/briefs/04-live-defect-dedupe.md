# Brief 04: claim-or-create for live defects, path checks at edit time, uncommitted work as claims

Plan: `plans/fleet-board/plan.md`, section "Issue claims". Read the live-defects bullet and both safety nets. This builds on Brief 03 (claims, `ISSUE_CLAIMED`, `SCOPE_CONFLICT`); read `plans/fleet-board/reports/03-issue-claims-report.md` and the code it names first.

Work only in `/root/wt/plan-fleet-board`. Don't edit `mcp/src/config.ts`, `mcp/src/format.ts`, `mcp/src/gateway/context.ts`, `mcp/src/index.ts` or `cli/src/integration/*`. Another orchestrator owns them until its branch merges. If hook installation needs those files, build everything else and list the exact wiring in the report.

## Build
1. **Fingerprint.** One shared function in the SDK, used by the CLI and MCP:
   - Input: repository, component (package or top folder of the failing path), error code or exception class, and the failing command or test id.
   - Normalization strips ids, UUIDs, timestamps, PIDs, ports, line and column numbers, temporary paths and hex hashes. Output is a short stable hash plus the normalized parts, so a person can read why two failures matched.
   - Table tests over real failure strings.
2. **`issue.claim_or_create`**, as an action on the existing `issue` resource, not a new MCP tool:
   - Input: project, fingerprint, title, path scope, one-line evidence, optional `join`.
   - In one transaction:
     - an open Issue with that fingerprint exists → claim it (Brief 03 rules), or return `ISSUE_CLAIMED` with Issue and holder;
     - none exists → create the Issue with the fingerprint, move it to the started state and claim it.
   - Enforce with a unique index on (tenant, project, fingerprint) for open Issues (a partial index, or a fingerprint table keyed that way). Closing an Issue frees its fingerprint for a recurrence.
   - Losing callers' evidence is appended as one Issue comment, deduplicated by fingerprint and caller.
   - Issues can carry several fingerprints (merge on review).
   - Concurrency test: 10 parallel calls with one fingerprint create exactly one Issue and one claim; 9 get `ISSUE_CLAIMED`.
3. **CLI.** `eight76 claim --fingerprint-from <command|test id|error text> --title … --scope …` prints one line: claimed, or held by whom. `eight76 wait --issue <key>` blocks until `claim.released` or the Issue is done; it uses the existing wait/watcher path, not a polling loop.
4. **Uncommitted work as claims.** The daemon reports each managed checkout's branch and changed paths (paths only, no content).
   - Report on change and at most every 60 s, through the existing machine-monitor sync.
   - Attribute to the session whose process tree has that checkout as cwd, or else `unattributed`.
   - Path checks and the claims list treat these as claims of kind `uncommitted`.
5. **Local path index and edit check.**
   - The daemon keeps live claims' scopes and other checkouts' uncommitted paths in memory, refreshed by events and the existing heartbeat response.
   - Expose a local check (daemon socket) answering in under 50 ms: `allow`, `extend` (unclaimed path, added to the caller's claim) or `block` with one line (Issue, holder, machine, age, and the choice to join, wait or narrow).
   - Build the `PreToolUse` hook command (`eight76 hook path-check`) that calls it. The edit tools are Claude Edit/Write/MultiEdit, Codex apply_patch, and the agy equivalents where they exist.
   - The hook fails open after 1 s and when the daemon is down.
   - Install wiring goes in the report if it needs the reserved files.

## Across machines and team members (required)
Read the plan bullet "Across machines and team members". In short:
- **The server is the authority.** The daemon index is a cache fed by server deltas (heartbeat response and claim events) for every project the user can see.
- **`extend` for an unclaimed path is a synchronous server call**, made once per session per path. The local check only answers repeat edits and known blocks.
- **Paths are repository-relative**, and the repository is the registered 876 Repository or the normalized remote URL. Fingerprints strip absolute paths, home directories, separators and harness wording.
- **Same branch blocks; a different branch warns.**
- **Teammates see only:** Issue, holder name, repository, branch, paths, age, and "private machine" when the machine is private. Uncommitted-work claims are shared only for organization-registered repositories.
- **An offline machine's uncommitted claims** show "last seen" and only warn after 24 h. Early release is limited to the work's owner or a project admin, and is recorded on the Issue.

Tests:
- two sessions on two simulated machines extending the same path at once (exactly one wins);
- two users in one organization, where the second sees the claim but not account or machine details;
- a user outside the project sees nothing;
- one failure string with Linux and macOS paths gives one fingerprint;
- a different branch warns and the same branch blocks;
- the offline 24 h downgrade.

## Efficiency
No model turns and no polling. No API call per edit: the check is local. No new MCP tools. A block message is one line.

## Tests
- Fingerprint normalization.
- The claim-or-create race (concurrent, as above), evidence append, and fingerprint freed on close.
- Path index allow, extend and block.
- Uncommitted-path attribution.
- The hook failing open on a slow or missing daemon.

## Checks
- One heavy command at a time through `eight76 heavy`.
- Scoped vitest with `--maxWorkers=1`.
- API and CLI typecheck.
- `prisma validate`.

Never run the full suite or a migration.

## Constraints
- No commits, pushes, deploys, applied migrations or MCP writes.
- Never delete, skip or loosen a test. No compatibility shims.

## Report
Write `plans/fleet-board/reports/04-live-defect-dedupe-report.md`. Include:
- what you built (file:line);
- the migration file;
- each check with its real command and result;
- the exact hook-install wiring left for after the other branch merges.
