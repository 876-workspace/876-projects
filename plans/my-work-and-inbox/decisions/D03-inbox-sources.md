# Inbox sources stay separate records behind one list

## Context

Five lists already hold things that need a person: notifications, captures, the decision inbox, team triage and customer requests. The merged draft proposed one merged feed. Claude's review warned that one cursor over two sources gives duplicate and missing rows (O6).

## Decision

- The Inbox view reads three sources, each with its own record and paging:
  - **Notifications**: the main list, paged.
  - **Decisions waiting on me**: a pinned group at the top, shown only when there are any.
  - **Captures to triage**: one row, "N captures to triage", that opens the capture list in place. Shown only when N > 0.
- Team triage and customer requests stay where they are. When one becomes assigned to me, a notification with reason `triage` or `request` points to it.
- Filters on the phone: Needs action, Mentions, Assigned and following, Agents, Captures. Inside, the `reason` field is a richer list (D05, Phase 3).

## Consequences

No new feed table. Each source keeps its own lifecycle. The merged draft's twelve categories survive as `reason` values.
