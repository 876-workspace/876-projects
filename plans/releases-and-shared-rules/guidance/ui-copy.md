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
