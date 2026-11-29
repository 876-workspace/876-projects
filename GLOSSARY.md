# 876 Projects

Terms used across delivery planning, agent sessions, documentation, and software understanding in 876 Projects.

## Language

**Organization**: The customer tenant that owns projects, members, teams, documentation, and settings in 876 Projects.
_Avoid_: company, workspace, org

**Project**: A tracked product, application, service, or library that groups issues, goals, plans, documentation, and software entities.
_Avoid_: repo, board, tracker

**Goal**: A measurable outcome that groups one or more issues across a project or across projects.
_Avoid_: epic, initiative, milestone

**Issue**: A single unit of product or engineering work with acceptance criteria and a lifecycle status.
_Avoid_: ticket, card, story

**Cycle**: A fixed timebox used to schedule and review a group of issues.
_Avoid_: sprint, iteration

**Plan**: A design and execution record describing current evidence, target changes, binding decisions, and ordered phases for a delivery.
_Avoid_: RFC, spec doc, design ticket

**Phase**: An ordered stage of a plan implemented as one step on a run, named Phase 1, Phase 2, and so on.
_Avoid_: milestone, M1, stage, track

**Run**: A tracked delivery attempt that groups phases, briefs, executions, decisions, and verification checks toward one outcome.
_Avoid_: pipeline, job run, workflow run

**Brief**: One worker assignment inside a run, carrying scope, binding decisions, contracts, verification, and revision history.
_Avoid_: prompt file, sub-ticket, work order

**Execution**: One live or completed agent session working inside a run, with its own lineage, heartbeat, and process status.
_Avoid_: agent run, worker thread, live session

**Execution Report**: The structured written record a worker submits before ending an execution, stating changes, verification evidence, docs impact, and remaining work.
_Avoid_: handoff note, session summary, status comment

**Decision**: A short record of a hard-to-reverse choice stating context, decision, and reason, kept in Git when lasting or on a plan during delivery.
_Avoid_: meeting note, preference, rule

**Software Entity**: A named part of the software on the software map, such as an application, product area, feature, subsystem, service, or data model.
_Avoid_: code file, module page, catalog row

**Statement**: One agreed or observed rule, constraint, or behaviour attached to a software entity, tracking intent, observation, verification, and human review separately.
_Avoid_: requirement doc, policy paragraph, assertion

**Example**: A concrete Given / When / Then scenario illustrating how a statement behaves on realistic values.
_Avoid_: unit test, fixture, sample payload

**Walkthrough**: A step-by-step manual procedure for verifying or demonstrating a software entity with expected visible outcomes.
_Avoid_: QA script, runbook, checklist

**Behaviour Change**: A recorded addition, change, or fix to observed software behaviour awaiting human review when risky or unexpected.
_Avoid_: changelog bullet, commit log, diff summary

**Glossary Term**: A defined word in the shared or project language, including words to avoid and optional context.
_Avoid_: tag, keyword, alias

**Knowledge Source**: A tracked Git file (ADR, glossary, or glossary map) synced one-way into Projects with its repository, path, commit, and content hash.
_Avoid_: doc mirror, file import, sync job

**Guidance**: Published rules, templates, preferences, and harness guides served to agents through context and synced into repositories.
_Avoid_: prompt template, global rule, system prompt

**Release Unit**: A deployable or publishable software artifact tracked for versioning, release notes, and deployments. _(Owner to confirm scope boundary with Project.)_
_Avoid_: build target, package version, deployment tag

**Teamspace**: A documentation navigation space organizing doc sets for an organization or team. _(Owner to confirm whether Teamspace stays separate from Product Area in reader UI.)_
_Avoid_: wiki space, folder, doc root
