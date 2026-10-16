# Projects delivery and Live reliability review — 2026-10-16

## Scope and status

This records the Muse outage supplied by the user, the failures encountered
during the subsequent Codex review, and the corrective work. It includes agent
mistakes as well as product defects. The original user-maintained
`876-projects-mcp-issues.md` was preserved.

PR #857 contains the separate session and reliability fixes. PR #856 contains
the reviewed Issue delivery projection. Both are merged. PR #858 contains the
merged follow-up Live checklist disclosure. Deployment evidence and remaining
limits are listed below; a successful test does not certify every harness.

## Muse failures and their resolution

| Gap                                                             | Cause and effect                                                                                                                                                   | Resolution and evidence                                                                                                                                                                                                                         |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run creation and preparation returned bare `projects/not-found` | The hosted API lacked session authorization routes required by the newer MCP. Authorization failed before Run creation, so no Execution or Live lease could exist. | Muse deployed and promoted the API. This review added a doctor authorization-route capability probe and safe method/path diagnostics with a deployment recovery instruction. The deployed route now answers with specific domain errors.        |
| A sleeping wrapper kept finished work looking active            | A wrapper could borrow an existing interactive Execution and renew its lease without observing the actual native lifecycle.                                        | Wrappers may now lease only an Execution they register themselves. The original holder was identified by exact environment IDs and stopped. Muse's Execution was closed with a handoff reason; its missing final report was preserved as a gap. |
| Muse appeared stuck at 6/7 after opening the PR                 | The final Task covered landing the PR; neither a PR opening nor a lease proves completion. The execution lifecycle and checklist were not reconciled at handoff.   | The PR was reviewed and merged; the original final Task was reconciled using its existing Task and Run IDs. No replacement Execution was created to erase the gap.                                                                              |
| Dependency display identifiers failed                           | Link operations used raw database IDs despite the advertised ID-or-identifier contract.                                                                            | Reused the canonical tenant-scoped issue resolver. Focused link tests pass.                                                                                                                                                                     |
| The brief omitted an assigned milestone                         | The brief projection failed to supply milestone display data. An optional parent check could also produce a false missing-parent warning.                          | Supplied milestone name to the shared formatter and corrected the optional-parent check.                                                                                                                                                        |
| Run transitions and milestone detachment were confusing         | The lifecycle requires planning and ready before implementing. A string `"null"` is not JSON null.                                                                 | Tool descriptions document the legal lifecycle and nullable milestone behavior. Invalid values remain rejected.                                                                                                                                 |
| Muse reported framed native lifecycle as unsupported            | The supplied incident log described a limitation that no longer matched the inspected adapter.                                                                     | Existing framed Muse lifecycle parsing was retained and exercised; idle/finalize tests verify that native lifecycle ends presence. This is not a claim that all Muse versions were tested.                                                      |
| Formatting gates were skipped in the original pass              | Muse's incident record says the initial pass ran tests and TypeScript but missed formatting/lint.                                                                  | Reviewed changes were formatted and linted. Two MCP unused-import warnings were confirmed pre-existing.                                                                                                                                         |

## Gaps introduced or exposed during my Codex review

1. **I began substantive investigation before tracking was healthy.** The
   injected MCP used an older shared process without the native session in its
   environment. Registration alone did not establish Live presence. I should
   have stated the degraded state immediately and retained the existing
   assignment. Recovery used the trusted bootstrap checks and a temporary MCP
   client launched with this actual native session; no fictional heartbeat or
   borrowed sleeper was used.
2. **I let manual progress lag behind the work.** The user correctly observed
   1/3 while more work had been completed. This harness exposes no native todo
   tool, so a native chat checklist could not be created and the automatic
   mirror could not supply one. Projects Tasks were the disclosed fallback,
   but I did not reconcile them promptly enough. Stable Task IDs were restored
   and updated at meaningful transitions. Live now discloses checklist source,
   recorded update time, degraded synchronization, and activity newer than an
   unchanged active checklist. It does not infer completion from activity.
3. **I initially treated transport identity as potentially usable native
   identity.** Shared app-server transports are not individual native sessions.
   The fix binds each request from SDK `mcpReq._meta.threadId`, then legitimate
   native environment identity. Transport session IDs no longer masquerade as
   native sessions. Concurrent request isolation and authorization are tested.
4. **I needed a recovery bridge for the current connection.** The existing
   injected MCP process cannot be hot-replaced by editing repository source.
   The temporary client used the actual native session and host; it was not a
   substitute session. Future connections use the rebuilt canonical launch.
5. **I found stale provider metadata after merge.** The original development
   link still said PR #856 was open. My first reconciliation omitted its
   existing external ID and created a duplicate link. I then updated the
   original stable external ID, then removed only my accidental duplicate
   after checking its exact identity. The original Muse record and its history
   remain. A production read confirms one merged PR and 7/7 completed Tasks.
   Provider state needs reliable ingestion beyond this reconciliation.
6. **I made avoidable tool input mistakes.** An initial fallback task sync used
   `id` instead of `externalTaskId`; validation rejected it before mutation.
   An initial direct Task attempt update omitted its required Run ID; it too
   was rejected. Corrected requests preserve existing identity. These are
   process mistakes, not successful writes or infrastructure outages. A
   cleanup helper also initially treated a paginated list as an array; it
   failed before deletion and was corrected. Documentation reconciliation
   initially claimed `updated` without canonical authored Wiki evidence; that
   assertion was rejected. A new reconciliation records that evidence pending
   while accurately noting the repository documentation updates.
7. **I caught verification mistakes before release.** An SDK protocol option
   used the wrong shape and was corrected during typechecking. A memory-heavy
   parallel check run needed a controlled rerun. The new `LiveTodos` clock prop
   initially missed a browser fixture; the full app typecheck caught it and
   the fixture was fixed. No check configuration was weakened.
8. **I almost deployed from a checkout containing the user's untracked file.**
   That CLI invocation was stopped before upload. The actual production API
   deployment used a clean detached checkout at the merged revision. App
   deployment likewise uses a clean checkout. The user's file was not committed.
9. **I missed the merge-subject convention on PR #858.** Its merge used GitHub's
   default subject instead of a descriptive subject. The published main history
   was preserved; the follow-up documentation merge uses the required format.

## Original PR review corrections

- Completion evidence now requires a successful Run result or merged PR, no
  active Runs/open PRs, no unresolved semantic Tasks or checks, and satisfied
  declared acceptance. Partial, failed, or missing Run results do not imply
  successful completion.
- System Tasks are excluded through the existing semantic Task classifier.
  Blocked state has the correct precedence; workflow ahead of evidence is
  disclosed. Failed and pending required checks remain outstanding.
- Service failures retain their real error rather than becoming not-found.
  The new MCP projection tool has its explicit read permission policy.
- Production has no merged commit-path collector supplying attribution input.
  The original empty array falsely suggested a successful clean scan. The
  contract now returns `attributionStatus: unavailable`; UI and MCP disclose
  that limitation. The pure path matcher is tested with supplied evidence.

## Verification and release evidence

- Separate reliability fix: 157 MCP tests, 76 issue-link tests, and four shared
  request tests passed. API and MCP typechecks passed.
- Delivery projection: 44 focused tests passed across shared logic, API, MCP,
  and UI. An additional 16 MCP permission/authorization tests passed. All four
  affected package typechecks passed; the app used a 6 GB Node heap.
- Checklist disclosure: nine route/component tests passed; app typecheck and
  changed-file lint passed. Auth failures prevent both reads, primary task
  errors retain their status, failed snapshot reads preserve Tasks, and newest
  native snapshot selection is covered.
- GitHub Actions failed before running because of account billing/spending
  restrictions. This was inspected, not treated as passing CI. Merges did not
  use an administrator bypass. Retired Cloudflare checks are not deploy targets.
- API deployment: `dpl_4aoZV86RNDe2h2E6sYCTL7PHM6Ab`, Ready, from merged revision
  `b76c5dbd6fcfdf595b5450383bb4681a9782671f`.
  Both `876-projects-api.vercel.app` and `projects-api.87six.dev` resolve to this
  deployment. The build found no pending database migrations.
- A real typed SDK request against the default production API retrieved
  PROJ-745 with the new attribution status. The authorization readiness probe
  is also exercised against the hosted API.
- Projects app deployment: `dpl_CqjNMJU6biWGNDUwvrjkAF5Hdgd3`, Ready, from merged
  revision `36817097542b67a25b47884295fb2296882bd5f0`.
  Deployment URL: `https://876-projects-eubay9x9s-876-9e82.vercel.app`.
  Both `876-projects.vercel.app` and `projects.87six.dev` resolve to it.
  The Vercel build compiled, passed TypeScript, and generated all 122 pages.
  Existing Sentry instrumentation warnings were reported by the build; they
  were not suppressed or represented as fixed by this work.
- A fresh browser reached the production Projects sign-in page. Authenticated
  production rendering was not verified from that unauthenticated browser.
- The existing record-attachment listing operation returned
  `projects/record-attachment-unavailable`. Attachments are UNREVIEWED evidence;
  an unavailable listing is not proof that none exist. Issue briefs, comments,
  and project Discussion headers were consumed within the review scope.

## Remaining release limits

This work does not justify a promise that the product can never fail again.
The fixes cover specific reproduced failures and make several gaps visible.
The following still need explicit release acceptance:

- An end-to-end compatibility matrix across actual supported harness versions,
  transports, native lifecycle formats, and checklist capabilities. Request
  identity tests are not that certification.
- A native checklist tool/mirror for this Codex host. Projects cannot extract a
  checklist the host does not expose; manual fallback still depends on timely
  agent reconciliation. Presence and task completion are distinct signals.
- Production commit-path attribution collection, review-request signals, and
  evidence-withdrawn signals are not implemented by PR #856. PROJ-745 must not
  be represented as fully satisfied solely because its PR was merged.
- Hosted deployment capability monitoring and automatic provider-state
  reconciliation beyond the doctor check and this session's explicit updates.
- GitHub billing remediation and authenticated production UI verification.
- Historical reports, native identity, and runtime observations missing from
  the original Muse session cannot be reconstructed as if observed live.

## Assignment lineage

PROJ-745 retains Run `imprun_967a20d210f04bcd93b4893e8e6cf2d7` and original
Muse Execution `agex_fe6c14c186ae4eb1bd21f7e2541b5f73`.
PROJ-751 tracks the separate reliability fix in Run
`imprun_62d8d0f65d60409b9d37b72bddddb505` and Codex Execution
`agex_211a40b2c8ee47b28dea29afdd589432`.
These records preserve the recovery history instead of resetting it.
