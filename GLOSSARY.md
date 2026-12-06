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

**Run**: A tracked delivery attempt that groups phases, briefs, executions, decisions, and verification checks toward one outcome. It moves from proposed through planning, ready, implementing and verifying to completed, canceled or failed, and shows blocked while it cannot continue.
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

**Orchestrator**: The agent that plans a run, launches workers, reviews their diffs, and owns commits, merges and closing the records. It verifies the work; nobody checks it later.
_Avoid_: manager, lead agent, supervisor

**Worker**: An agent launched by an orchestrator to carry out one brief and report back. It edits files and reports, and never commits.
_Avoid_: bot, minion, child agent

**Delegation**: Handing a brief or task to a worker through `eight76 delegate`, `eight76 run` or the delegate workflow, so it shows under its parent with a heartbeat. A harness started directly has no parent and no heartbeat.
_Avoid_: spawning, forking, direct launch

**Eight76**: The command line tool and local daemon through which agents launch workers, sync plans, guidance and glossaries, and reach 876 Projects.
_Avoid_: agent CLI, projects CLI

**Fleet**: Every machine, account and worker an organization uses to run agents, shown together on the Fleet page. It tells an orchestrator whether there is room to launch.
_Avoid_: cluster, farm, worker pool

**Machine**: A computer enrolled in the fleet that runs the daemon and hosts workers. It has a role, an owner, a visibility (private or organization), a memory reading and a heartbeat.
_Avoid_: server, host, node

**Daemon**: The background process on each machine that reports its state, supervises workers, runs queued heavy commands and carries out the cleanups the server asks for.
_Avoid_: agent service, background job

**Worker Slot**: One of a machine's fixed places for a running worker. A launch waits when every slot is taken.
_Avoid_: seat, thread, lane

**Fleet Board**: The organization-wide list of who is running and queued on each machine, with the Issue each worker is on. Orchestrators read it before every launch so they share the fleet instead of overloading it.
_Avoid_: scoreboard, dashboard

**Queue**: Where launch requests wait until a machine has room. A request starts when it passes every admission check.
_Avoid_: backlog, job queue

**Admission Order**: The order in which the queue checks work gates (Issue claims, scope overlap, dependencies, locks and account sign-in), checks worker slots, and admits the oldest eligible launch. Fair share warns when an orchestrator already has a launch waiting.
_Avoid_: priority, scheduling policy

**Hold Reason**: The code saying why a queued launch waits or was warned, such as FAIR_SHARE, DEPENDENCY_PENDING, MACHINE_AT_CAPACITY, ISSUE_CLAIMED or SCOPE_CONFLICT. FAIR_SHARE is a warning that does not hold the launch.
_Avoid_: error, failure code

**Claim**: An agent session's hold on an Issue while it works, so other orchestrators see the Issue is taken. It is released when the session ends, or when the session is gone and its heartbeat has lapsed for 15 minutes.
_Avoid_: assignment, lock

**Operation Lock**: A named lock with a fencing token that stops two agents from running the same exclusive operation, such as a deploy, at once.
_Avoid_: mutex, file lock

**Heavy Command**: A typecheck, test run or build sent through the daemon's queue so machines are not overloaded, and so identical runs share one result.
_Avoid_: big job, background build

**Heartbeat**: The regular signal from a session or machine that proves it is still alive. The server's activity record, not telemetry, decides whether a session is live or finished.
_Avoid_: ping, keep-alive

**Harness**: The program that runs an AI model as an agent and decides which models, controls and tools it offers, such as Claude Code, Codex or OpenCode.
_Avoid_: client, runner, wrapper

**AI Model**: One specific trained model, identified by a canonical key, with its developer, family, context window and lifecycle. Executions record the model they ran on.
_Avoid_: LLM, engine, bot

**Model Family**: A group of related models from one developer, such as successive releases of one line.
_Avoid_: series, brand

**Model Developer**: The organization that trained a model, kept apart from the provider that serves it.
_Avoid_: vendor, maker

**Provider**: The company or service that serves a model's API or sells an AI plan, whether a model developer or a gateway.
_Avoid_: vendor, backend

**Route**: The path a harness uses to reach a model, either straight to its provider or through a gateway.
_Avoid_: endpoint, proxy

**Harness Model**: One model as one harness exposes it, with that harness's raw identifier and its own controls. The same model can offer different controls in different harnesses.
_Avoid_: model variant, duplicate model

**Model Alias**: Another name that resolves to one model. It can apply everywhere, to one harness, or to one organization's private deployment.
_Avoid_: nickname, shortcut

**AI Catalog**: The shared registry of developers, models, providers, routes, harnesses and AI plans that executions are tied to, kept current from outside sources.
_Avoid_: model list, config file

**Model Observation**: A model identifier seen during execution that the catalog does not recognize yet. It stays reportable and apart from the catalog until someone resolves it.
_Avoid_: unknown model, bad model

**Reasoning Level**: How much thinking a model is asked to spend before it answers, on the scale none, minimal, low, medium, high, xhigh and max. Each harness reports its own control, which Projects resolves to this scale, and offers only the levels it supports for that model.
_Avoid_: thinking mode, intelligence, temperature

**Access Mode**: How much a worker may do on its machine. Delegated workers launch with full access so tracking never blocks the work.
_Avoid_: permission level, sandbox setting

**Launch Profile**: A named harness install and account that a launch can target. The request supplies the model and reasoning level.
_Avoid_: preset, model alias

**Account**: A logical provider login shared across machines and harness installs. Its kind is subscription, API or install, and it is private or shared with the organization.
_Avoid_: user, credential

**Account Instance**: A machine's local credential and configuration bound to one Account.
_Avoid_: install, account copy

**AI Plan**: A provider's plan or tier held as data, so a rename or new tier needs no code change.
_Avoid_: package, pricing page

**Subscription**: What an account actually pays for an AI plan, with every change kept as history.
_Avoid_: license, billing plan

**Quota**: How much an account may still use in a quota window, read as the percent left. An account at zero is exhausted until the window resets.
_Avoid_: balance, credit

**Quota Bucket**: A group of models that share one quota on an account, such as Claude, Codex or Gemini.
_Avoid_: pool, tier

**Quota Window**: A repeating usage period of a bucket, five-hour or weekly, that resets on its own clock.
_Avoid_: billing cycle, cycle

**Keep-Alive**: An owner setting, off by default, that sends a cheap ping so an account's five-hour quota window is always running.
_Avoid_: heartbeat, wake-up job

**Live View**: The Agents page, which shows every agent session in the organization as it runs, with its stage, current task, heartbeat and how it ended. It lists only agents that registered a session.
_Avoid_: dashboard, activity feed, monitor

**Agent Session**: One agent's working period, stored as an Execution and shown in the live view.
_Avoid_: chat, thread

**Presence**: An agent's registered session, which makes it appear in the live view from its start to its end. An agent without one shows as missing or lost.
_Avoid_: online status, login

**Stage**: Where an agent says it is in its work: planning, implementing, verifying, reviewing, blocked or waiting.
_Avoid_: status, phase

**End Reason**: The fixed category for why a worker stopped, such as usage-limit, crashed, oom, canceled, lost or completed. Raw harness text stays in the end details.
_Avoid_: error message, exit code

**Runtime Observer**: A reader of a harness's own session events that reports its health and the events it recognized to the runtime record.
_Avoid_: logger, tracer

**Run Task**: A unit of plan progress on a run, tracked apart from which execution did the work.
_Avoid_: todo, checklist item

**Verification**: A recorded check of a claim about the work, made at worker, orchestrator or product level, that is pending, verified or failed.
_Avoid_: test, QA step

**Finalize**: The step after a merge that closes the run's records, stops its workers and removes its worktrees and temporary files.
_Avoid_: wrap-up, cleanup
