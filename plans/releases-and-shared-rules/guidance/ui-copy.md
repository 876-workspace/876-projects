# UI copy

## Project → Releases

- Page title: "Releases". Empty state: "Nothing released yet. Releases appear here when a unit is prepared with `eight76 release prepare` or from this page."
- Unit switcher label (more than one unit): "Unit".
- Columns: Version, Status, Channel, Released, In production, Changes.
- Status labels: Draft, Candidate, Released, Withdrawn.
- Button: "Prepare release". Dialog: "Prepare {unit} {proposed}" with "{n} changes since {latest}". Version field placeholder `0.1.0`.
- Pending section title: "Not released yet" — "{n} changes merged since {latest}."

## Release detail

- Sections: Changes, Notes, Contents, Deployments, Activity.
- Contents explainer: "What this build contained. Inside the monorepo a package comes from the same commit; after a split it comes from a published version."
- Notes tabs: Changelog, Internal, Public, Upgrade, Store. Draft badge: "Draft". Approve button: "Approve {view} notes".
- Store counter: "{length} / {limit} characters".
- Generic store text checkbox: "No user-visible changes; use the generic line".

## Unit page

- Header: "{unit} · {latest} · in production {version or 'nothing'}".
- Consumers table title: "Used by". Columns: Project, Unit, Runs, Latest available, Status. Status values: "Current", "{k} behind", "Breaking update available".
- Dependencies table title: "Uses".

## Organization → What's deployed

- Title: "What's deployed". Columns: Unit, Project, Production, Staging, Latest release, Pending changes.

## Organization → Shared rules

- Title: "Shared rules". Intro: "Rules and skills written once and used by the Projects and repositories you choose."
- Columns: Name, Kind, Applies to, Revision, Repositories in sync.
- Applies-to values: "All Projects", "{n} Projects", "{n} repositories".
- Repository status: "In sync", "{n} behind", "{n} edited", "Not checked".
- Action on a mirrored file: "Promote to shared rule".

## Added by the feature review (D19)

- Readiness pill on a candidate: "Ready", "{n} advisories", "{n} blocking". Expanded list uses the check labels in `mcp-tools.md`.
- Release detail action: "Roll back to {version}" (production row, with `deployments.promote`). Dialog: "Redeploy {version}'s build to {environment}. Nothing is rebuilt." Fields: Reason (required), "Also withdraw {current}".
- Smoke badge on a deployment row: "Smoke passed" / "Smoke failed".
- Migrations notice: "This release includes {n} migrations. Run them before the service deploy."
- Hotfix badge: "Hotfix: {n} commits not on main".
- Compare drawer title: "{unit}: {from} → {to}". Sections: Changes, Breaking, Migrations, Packages.
- Impact drawer: "Who this affects". Button: "Create coordinated Goal".
- Freeze banner (What's deployed and Releases): "Deploys frozen until {until}: {reason}".
- Approve dialog: optional "Decision" picker and "Why this risk is acceptable" text.
- Issue and Triage pill: "Waiting for release" / "Shipped in {unit} {version}" / "In staging".
- Docs Why and What changed pill: "Shipped in {unit} {version}" / "Merged, not released".
- What's deployed second tab: "Shipped". Filters: date range, edition. Empty: "Nothing reached production in this period." Export button: "Export".
- Unit page tab: "Changelog" (released versions with their public notes, newest first).
- Contents section: "Copy verify command".
- Shared rules: column "Size" showing "~{n} tokens"; warning "Large: agents load this often". Diff modal title: "{slug} in {repository}"; buttons "Keep 876 version (sync)", "Propose this edit".
- Public changelog page (Phase 19): title "{Project} changelog"; version heading "{version} · {date}"; feed links "RSS", "Atom", "JSON".
- Delivery report (Phase 18) tab: "Delivery". Cards: "Deploys per week", "Lead time to production", "Change failure rate", "Time to restore".
