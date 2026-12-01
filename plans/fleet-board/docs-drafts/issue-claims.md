---
target: Delivery / Issue claims
status: draft, unpublished
---

# Issue claims

A claim says "this session is working on this Issue, in these files". It stops two agents doing the same work.

## Claiming

Starting a session on an Issue, attaching to a Brief, or delegating creates a claim and moves the Issue to a started status (`In progress` is created if the workflow has none). Exactly one of two concurrent claims wins. A second claim from a different Run fails with a 409:

- `ISSUE_CLAIMED`: names the holder, harness, machine and age. Use `--join` on `eight76 run` or `eight76 delegate` to work alongside it.
- `SCOPE_CONFLICT`: another claim on the same repository and branch has overlapping paths. A claim with no scope overlaps nothing. A worker never conflicts with its own parents.

A claim ends when the session ends. If a claim has had no heartbeat for 15 minutes and its session is over, it lapses. The Issue returns to its previous status only if nobody else holds it and it is still in the status the claim set.

List claims with `claimed=true` or `false` on the Issue list, or `GET /v1/organizations/:org/delivery/issue-claims?projectId=`. The Issue page shows "Claimed by …", and board cards carry the same line.

## Claim or create

For a defect, use:

```
eight76 claim --fingerprint-from <file or text> --title "<title>" --scope <path>
```

876 fingerprints the failure with absolute paths, home directories and path separators removed, so the same failure on any machine gives one fingerprint. If an open Issue has it, you claim that one. If not, 876 creates the Issue and claims it, under one lock, so ten parallel calls create one Issue. Output is one line:

- `created and claimed PROJ-9 (df1:…)`: exit 0.
- `held PROJ-9 by <holder>; wait with: eight76 wait --issue PROJ-9, or join with --join`: exit 1.

A refused caller leaves a single `Also seen` comment on the Issue, once per session. Closing the Issue frees the fingerprint. `eight76 wait --issue PROJ-9` waits in the daemon and wakes when the claim is released. It does not poll.

## The edit-time path check

Before an agent edits a file, a hook asks whether anyone else holds that path. It covers Claude Edit, Write, MultiEdit and NotebookEdit, Codex `apply_patch`, and the agy write and replace tools.

| Result | What happens |
| --- | --- |
| Free | The path is added to your claim, and the edit goes ahead. |
| Held by someone else on the same branch | The edit is blocked (exit code 2, one line naming the holder). |
| Held on a different branch, or by a claim offline for 24 hours | A warning only. |
| Server unreachable, or the daemon is slow | The edit is allowed. The hook never blocks work because 876 is down. |

The daemon keeps a local copy of the index and refreshes it only when the heartbeat reports a change. It makes one server call per session for each new path. Paths are relative to the repository, and a repository is identified by its normalized remote (`host/owner/repo`, lower case, no scheme, port or `.git`).

## Uncommitted work counts

Each machine reports the changed paths of its managed checkouts (`git status`, paths only, never file contents) to the server, for repositories registered in your organization. Each checkout is attributed to the session whose process runs in it, or shown as unattributed. These act as claims. The owner or a project admin can release one early. The checkout is identified by a hash, so its local path never leaves the machine.

## What teammates see

Another member with access to the Project sees the Issue, the holder's name, the repository, branch, paths and age. For a private machine they see "private machine", not its name. They never see the holder's account, quota or processes.

> Draft note: the `eight76 hook path-check` entries are not yet installed by `eight76 integration` (hook-config wiring is open in the Brief 04 report). Confirm before publishing.
