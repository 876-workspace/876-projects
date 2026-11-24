876 Projects — The next evolution

I think the most valuable direction is to make 876 Projects the engineering knowledge and execution system for the entire 876 ecosystem, rather than simply a project manager that agents report to.

It should answer five questions:

* What are we building? Projects, features, issues, specifications and plans.
* Why did we build it this way? Architectural decisions, trade-offs, rejected alternatives and design principles.
* How does it actually work? Progressive documentation, software architecture, API references, SDK references and business rules.
* What happened during implementation? Agent runs, assignments, checkpoints, reports, verification and unresolved problems.
* What needs attention next? Open issues, documentation gaps, inconsistent implementations, interrupted work and architectural debt.

The important distinction is that Projects should organize, preserve and explain engineering work without forcing everyone into a particular coding harness or orchestration workflow.

Three important findings from the initial review

First, Stripe really does have an open-source documentation authoring system. It’s called Markdoc. Stripe developed it to support rich, interactive documentation with custom React components, tabs, diagrams, collapsible sections and validation. That gives us a concrete architectural reference rather than having to imitate its interface from screenshots. Stripe Dot Dev Blog +1

Second, Matt Pocock’s skills are a strong fit for 876 Projects. His public skills repository⁠￼ includes architecture analysis, domain modeling, ADRs, specifications, issue decomposition, implementation, code review, research, handoffs and retrospectives. Many of those practices can become native capabilities of Projects instead of remaining disconnected Markdown workflows. GitHub +1

Third, we need to reconcile an existing architectural rule before introducing repository-based documentation. Your current monorepo instructions explicitly say that documentation lives in 876 Projects, not in repository documentation folders. I would preserve Projects as the authoritative record while introducing an optional, synchronized repository representation for selected engineering artifacts. That avoids creating competing sources of truth.

1. What is already built — and what actually needs improving

The current standalone repository, 876 Projects Community⁠￼, has significantly more infrastructure than a new implementation would need.

Area	Verified foundation	What I would improve
Progressive Docs	Docs pages, sections, revisions, publication records, generated sources	Content quality, coverage, freshness and discovery
Documentation UI	Reader shell, navigation, API explorer, code panels, continuous reading	Consistency, Stripe-like information architecture and usability
Rich documentation	Existing Markdoc renderer and custom component groups	Complete the component contracts and validation
Decisions	Decision records, revisions, references and supersession	Better explanations, discoverability and repository sync
Briefs	Run-linked briefs, phase associations, lineage	One canonical brief per phase with continuation context
Execution	Runs, attempts, reports, verification and agent tracking	Reliable handoffs and simpler orchestration
Teams	Teams, memberships, project collaborators and project-team relationships	Finish provisioning, invitations and access enforcement

These are findings from code and schema inspection, not confirmation that every feature works correctly in the deployed application.

In particular, the existing Docs implementation already contains components such as docs-reference.tsx, docs-continuous-reader.tsx, docs-api-explorer.tsx, and docs-code-panel.tsx. Its Markdoc renderer also has specialized component groups for APIs, code, diagrams, guides and errors.

The underlying architecture is ahead of the user experience in several areas. I would prioritize making those pieces work together reliably before adding another large set of models and abstractions.

2. One brief per phase — without losing continuation history

I agree with your preference for one primary brief. Superseding briefs should not be the normal mechanism for handing a partially completed task to another agent.

The cleanest design is:

PLAN PHASE

Phase 3 — Implement SDK reference generation

One canonical phase brief

Objective, scope, instructions, acceptance criteria

Phase updates

Progress, blockers, clarifications, decisions

Execution history

Agent attempts, reports, verification, changes

Continuation context

A generated, concise view for the next agent

We may not need a new database table

I found an existing PhaseNote model with a phase identifier, note kind, Markdown body, author and optional linked issue. That is an excellent starting point.

Rather than adding a new brief every time something changes, use phase notes with kinds such as progress, blocker, clarification, scope-change, and continuation.

The next agent receives:

* The canonical brief and its issued revision.
* Accepted decisions and relevant changes to scope.
* The latest continuation note and unresolved blockers.
* The previous execution’s result and verification status.
* Links to earlier reports if deeper history is needed.

For example, an agent that stops after completing three out of five tasks produces a continuation note describing what actually changed, what remains, what was tested and where it stopped.

The next agent works from the same brief, not a second brief that paraphrases the first.

A correction to the original requirements can edit the canonical brief. However, once a brief is issued, its earlier revisions must remain accessible. Each execution should retain the revision it received so that later changes cannot rewrite what that agent was instructed to do.

There’s one structural complication: the existing Brief model requires a runId even when the brief is attached to a persistent PlanPhase. I would audit that ownership model and move toward phase-owned briefs with run attempts referencing them, without breaking historical records.

This would give you a much more useful system:

Plan → Phase → Canonical Brief → Multiple Execution Attempts, with append-only notes and reports alongside it.

3. Turn Progressive Docs into an actual documentation engine

This is the part I would invest in most heavily.

The goal shouldn’t be simply to increase the number of documents. It should be to create a system where the documentation progressively reflects the actual software, is easy to navigate, and remains useful to both humans and AI agents.

What the Invoice experience should look like

Imagine opening 876 Projects, selecting Invoice and clicking Documentation.

876 Invoice

Documentation

Internal

Search documentation, methods, endpoints…

Guides

Getting started, workflows and examples

SDK Reference

Resources, methods, types and responses

API Reference

Endpoints, parameters and errors

Internals

Architecture, data models and business rules

Browse by area

Customers

Invoices

Quotes

Sales orders

Payments received

Items & inventory

Proposed product-level documentation hub, not a screenshot of the current application.

Notice that this is not organizing all content according to where the files happen to live.

A developer should be able to find the Customer resource without knowing which package, folder or service implements it.

A Stripe-style resource reference

Invoice / SDK Reference / Node.js

Customers

TypeScript

Manage customer records and their associated billing information.

Methods

sdk.customers.create()

sdk.customers.retrieve()

sdk.customers.list()

sdk.customers.update()

sdk.customers.delete()

sdk.customers.search()

The customer object

id

string

Unique customer identifier

name

string

Customer display name

email

string | null

Email address

createdAt

string

Creation timestamp

Example usage

TypeScript — Illustrative API

Copy

const customer = await sdk.customers.retrieve('cus_example123'); console.log(customer.name);

Conceptual resource page. Method names and response properties must be verified against the actual 876 Invoice SDK before publication.

This should become a reusable reference format across the ecosystem, not custom Invoice UI.

The same reference engine should understand the resources and public contracts of Core, Console, Work, Projects and the other applications.

Documentation must be enabled by default

I would establish an organization-level default that automatically enables documentation for every new project.

But enabled does not mean fabricating documentation.

When a project is created, Projects should establish its documentation configuration and discover the appropriate documentation categories. It can then show coverage and missing sections in its maintenance interface without generating empty public-facing articles.

There is also a specific implementation gap worth addressing: the current Docs hub code displays project blocks only when readable documentation pages exist. That can make an enabled but undocumented project effectively disappear from the organization-wide Docs view.

A project should remain discoverable even if its documentation has not yet been written.

How the engine should generate and maintain content

No, I don’t think you’re wasting your time. I actually think you’re encountering one of the most consequential problems in AI-assisted software engineering today. However, I do think there are aspects of 876 Projects that you could overengineer without necessarily solving the problem you’re experiencing.

The sentence that stood out most to me was this:

I have an invoicing application that’s not necessarily ready. But it does have a lot of functionality. But I don’t know how any of it works though.

That is a much bigger problem than missing documentation. And it is something that better AI models alone will not necessarily solve.

You’re trying to build an entire software company with the engineering capacity of multiple AI agents but the cognitive capacity of one human. The agents can collectively produce more software than you can reasonably absorb, understand and verify.

Your bottleneck is increasingly comprehension, not implementation.

1. What you’re describing actually has a name

There is a growing discussion in software engineering around three different forms of debt.

In 2026, software engineering researcher Margaret-Anne Storey published From Technical Debt to Cognitive and Intent Debt, which describes precisely this distinction. Thoughtworks also explicitly addressed codebase cognitive debt in its April 2026 Technology Radar. doi.org +1

Technical debt

Problems accumulated within the software itself.

Example: duplicated logic, poorly organized types, inefficient queries and inconsistent architecture.

Cognitive debt

The growing difference between what your software does and what you understand about it.

Example: Invoice supports dozens of workflows, but you cannot confidently explain how they behave or interact.

Intent debt

Important requirements, constraints and reasoning that were never explicitly captured.

Example: agents implement currency settings without a clearly established rule that each organization’s settings must be isolated.

AI makes it possible to accumulate all three simultaneously.

Conceptual illustration of how autonomous development can outpace human understanding.

Google’s DORA research has also identified a tension between AI-driven increases in development throughput and the additional burden of verifying that work. Faster individual code production can increase the cognitive load on reviewers. State of AI-assisted Software Development 2025 +1

In your case, you are effectively the only human reviewer.

That is why I think the problem you’re trying to solve with 876 Projects is extremely relevant. But we need to be careful that Projects doesn’t simply generate more information than you can consume.

2. What I think 876 Projects is really becoming

Previously, we described Projects as an AI orchestration and project management layer. I think that description is becoming insufficient.

What you’re actually trying to build is a combination of several engineering disciplines.

Discipline	What it helps you understand
Domain modeling	What business concepts exist and how they relate
Software architecture	How the application is constructed
Requirements engineering	What the application is supposed to do
Knowledge management	Why decisions were made
Software cataloging	What modules, features and services exist
Quality engineering	Whether the software behaves correctly
Change management	What has changed and what it affects
Release management	Whether the software is ready for customers

Documentation is simply one representation of that knowledge.

I would describe this additional direction for 876 Projects as Engineering Intelligence — a system that helps humans understand, govern and maintain software developed with AI.

I wouldn’t necessarily rename the product or introduce another large module just yet. But this should inform how you design its existing capabilities.

3. Why modules are so important to your vision

I now understand why you’ve repeatedly emphasized modules, features, subsystems and their relationships.

You don’t simply want to open Invoice and see 150 outstanding issues.

You want to understand what makes Invoice an invoicing application in the first place.

Imagine opening the Invoice project and seeing something like this:

876 Invoice

Software catalog

Customers

Customer profiles

Contacts

Customer statements

Transaction history

Sales

Invoices

Quotes

Sales receipts

Sales orders

Payments

Payments received

Payment allocation

Refunds

Online payments

Items

Products and services

Price lists

Inventory

Variants

Documents

PDF generation

Document numbering

Templates

Email delivery

Settings

Currency

Taxes

Numbering preferences

Payment terms

Reminders

Reporting

Sales reports

Receivables

Customer balances

Illustrative Invoice software catalog. This is a proposed structure, not a verified inventory of implemented functionality.

Each module and feature should become a meaningful record in Projects, not just a category for grouping issues.

When you open a module, you should be able to understand its responsibilities, functionality, dependencies, configuration, business rules, implementation status and unresolved problems.

A module should have its own knowledge page

For example, imagine opening the Invoices module.

Invoices

876 Invoice / Sales

OverviewRulesFlowsTechnical

Purpose

Manage requests for payment issued by a business to its customers.

Capabilities to inventory

Create and edit invoices

Issue and send invoices

Record payments

Generate PDF documents

Manage outstanding balances

Configure invoice preferences

Dependencies

CustomersItemsBillingDocumentsCommunicationsCore identity

Interactive concept for a module knowledge page inside 876 Projects.

This is how you bridge the gap between understanding the application as a business owner and understanding it as a software developer.

You can start at a high level and progressively drill into the actual code.

And importantly, 876 Projects already has Software Entities infrastructure. I would extend that rather than introduce a competing software catalog.

4. Your currency bug is an excellent example

You mentioned that one organization changing its currency caused the currency to change for other organizations.

An agent might approach that as a fairly straightforward bug:

* Locate the currency settings.
* Correct the persistence or retrieval logic.
* Add a regression test.
* Merge the PR.
* Close the issue.

That fixes the immediate problem, assuming the implementation is correct.

But what did you actually learn about Invoice?

Do you know where the currency preference is stored? Does Billing own it? Does Invoice own it? Is it an organization-wide preference or an application preference? Does changing it affect existing invoices? What happens when an invoice is created in a foreign currency?

Those are questions that fixing the original bug might not answer.

Software invariants

I would introduce the explicit concept of invariants within the existing Business Rules capability of Progressive Docs.

An invariant is a condition that must remain true regardless of what changes in the software.

For your ecosystem, proposed invariants might include:

Invariant	What it protects
Organization data is isolated	Multi-tenancy
Historical invoice currencies remain stable	Financial integrity
Monetary calculations preserve defined precision	Accounting accuracy
Unauthorized members cannot retrieve restricted records	Security
Payment allocation cannot create an invalid balance	Financial correctness
Document numbering follows the organization’s policy	Record integrity
Retried requests cannot create duplicate financial transactions	Idempotency

These should not just be documentation entries. The critical ones should be linked to automated tests that enforce them.

Organization currency isolation

Illustrative traceability record

BUSINESS RULE

An organization’s currency preferences must not modify another organization’s preferences.

REGRESSION TEST

Update currency for Organization A and verify Organization B remains unchanged.

IMPLEMENTATION EVIDENCE

Owning service, settings resource, test file, related issue and fixing PR.

Now that bug isn’t simply fixed. The knowledge gained from discovering it becomes part of the system.

Future agents working on currency settings can retrieve that business rule and its rationale.

This is much more valuable than producing another execution report that says all tests passed.

5. What I would copy directly from Matt Pocock

I went through his actual domain-modeling skill and its ADR and glossary format files.

Interestingly, his approach is considerably simpler than some of the documentation workflows you’ve already built.

He emphasizes establishing a shared vocabulary, challenging ambiguous requirements, checking whether the code agrees with the intended behavior and capturing important decisions during the conversation itself. raw.githubusercontent.com +1

His ADR writing style

I read his actual ADR format⁠￼.

His standard ADR is essentially a short decision title followed by a brief paragraph containing the context, decision and reasoning.

Additional sections are optional.

He only recommends creating an ADR when the decision is costly to reverse, would be difficult to understand without an explanation, and involved meaningful competing choices.

I would adopt that philosophy almost exactly.

Example: an ecosystem ADR written in that style

ADR 0001 · Illustrative proposed decision

Core owns organization identity

Individual 876 applications need to identify users and organizations without maintaining competing identity records. We will keep canonical identity and organization membership in Core, with product services referencing opaque identifiers through their SDKs. This allows applications to be independently deployed without duplicating authentication and membership management.

Another example:

ADR 0002 · Illustrative proposed decision

Invoices retain their issued currency

Organization currency preferences can change after an invoice has been issued. We will preserve each issued invoice’s currency independently of the current organization preference so that changing a business’s default currency cannot reinterpret historical financial records.

These are small, readable and meaningful.

You could understand twenty decisions written like this much more easily than twenty multi-page reports containing mandatory headings and boilerplate.

I would retain the existing structured Decision model within Projects, but make most of its fields optional in the authoring experience.

An important decision does not need to be a long decision.

6. Yes, absolutely introduce a glossary

Matt’s glossary format⁠￼ is particularly relevant to 876 because your ecosystem consists of overlapping business domains.

He uses concise definitions, canonical terminology and terminology to avoid. His current repository convention uses GLOSSARY.md, with a GLOSSARY-MAP.md for repositories containing multiple contexts.

This aligns with a longstanding concept in Domain-Driven Design called Ubiquitous Language.

Essentially, the human discussing the software, the documentation, the AI agent and the codebase should speak the same business language.

An example Invoice glossary

876 Invoice — Glossary

Proposed definitions for discussion and validation against the actual domain.

Customer

A person or business to whom an organization provides goods or services.

Avoid conflating with: User, account, client

Invoice

A financial document requesting payment from a customer for goods or services.

Avoid conflating with: Receipt, quote

Quote

A proposed commercial offer specifying goods, services and their prices.

Avoid conflating with: Invoice, bill

Payment received

A record of money received from a customer.

Avoid conflating with: Invoice settlement, sales receipt

Payment allocation

The assignment of received funds against an outstanding financial obligation.

Avoid conflating with: Payment, transaction

Organization currency

The default currency used by an organization for applicable financial operations.

Avoid conflating with: System currency, user currency

Sales receipt

A document recording a sale for which payment has been received.

Avoid conflating with: Invoice, payment allocation

The importance becomes apparent when you ask an agent to implement something involving an account.

Which account?

A customer account? An organization account? An account in the chart of accounts? An AI subscription account?

These distinctions become particularly important as you separate repositories and introduce shared packages.

How I would structure the glossary

I would have three levels:

* Ecosystem glossary: shared terminology across all 876 applications.
* Project glossary: terminology specific to Invoice, Projects, Billing and other applications.
* Domain glossary: specialized terminology for areas such as accounting, identity and project execution.

Project glossaries should inherit relevant shared terminology rather than duplicate it.

And I would follow Matt’s instruction that a glossary is not a specification or implementation guide. It should define concepts clearly, then link to other records when deeper explanation is necessary.

7. I would reconsider the repository versus cloud decision

Previously, I recommended Projects as the canonical location with optional repository projections.

Given what you’ve explained now, I would adjust that recommendation.

There is real value in keeping architectural knowledge inside the repositories, particularly as you’re preparing to split the monorepo and work across cloud compute environments.

An agent should not need to make fifteen MCP calls just to understand the repository it has opened.

Recommended hybrid architecture

Git repository

Portable, revision-controlled engineering context

AGENTS.md

GLOSSARY.md

GLOSSARY-MAP.md

docs/adr/

plans/

Revision-aware synchronization

876 Projects

Cross-repository knowledge and execution management

Decision registry

Glossary catalog

Software entities

Progressive documentation

Plans, issues and execution history

Cross-project dependencies

I would assign ownership based on the type of information.

Information	Authoritative location
Repository-specific ADRs	Git, synchronized into Projects
Repository domain glossary	Git, synchronized into Projects
Cross-ecosystem decisions	Projects, projected into relevant repositories
Agent instructions	Repository with shared guidance from Projects
Issues, goals and execution history	Projects
Published progressive documentation	Projects
API and SDK contracts	Source repository
Reports and implementation artifacts	Projects with optional Git copies

That prevents the cloud application from becoming a mandatory dependency for every local engineering task.

When you eventually extract Invoice into its own repository, it takes its architectural memory with it.

When you open Projects, however, you can still discover all decisions and terminology across the ecosystem.

I would keep synchronization relatively simple initially: stable identifiers, content hashes, Git commit references, revision tracking and explicit conflict detection. No silent overwriting of divergent records.

8. Progressive Documentation needs to serve you, not just the agents

I think this is where we may have gotten slightly carried away.

We have been focusing heavily on documentation coverage, SDK references, MCP guidance, document publishing and similar infrastructure.

All of that is useful.

But are you actually reading 300 generated SDK method pages?

Probably not.

You need an experience where you can progressively learn your own application.

I would introduce four levels of reading within the existing documentation experience.

01

Product understanding

What does this feature do? Why does a business need it?

Example: What is a credit note?

02

Behavioral understanding

What are its rules, states, settings and exceptional scenarios?

Example: When can an invoice be credited?

03

Architectural understanding

Which services, packages, models and dependencies implement it?

Example: How do Invoice and Billing interact?

04

Code understanding

Which specific functions, methods, routes and tests implement the behavior?

Example: How is the outstanding balance recalculated?

This approach is substantially more useful to someone learning software engineering than jumping directly into a TypeScript method signature.

It also helps prevent a false sense of understanding. You can trace the written explanation back to actual implementation and tests.

9. Introduce a human-understanding workflow

Every day, you have agents running, implementing things, closing issues and merging PRs.

I don’t think you need to read every single PR.

However, I do think you need a daily engineering review that is organized around software changes rather than agent activity.

For example, instead of:

12 issues completed, six pull requests merged, 42 files changed, all checks passed.

You should receive something like this:

Engineering review

Illustrative

876 Invoice · Changes requiring owner awareness

Organization settings isolation

A cross-organization currency defect was discovered. The correction needs verification against multiple organizations.

Areas affected: Settings, Core, Invoice

PDF document numbering

Changes to numbering and document presentation require checking consistency between stored financial records and rendered documents.

Areas affected: Documents, Invoice

Line item calculations

Review the intended calculation rules for quantities, discounts, taxes and totals against the implemented behavior.

Areas affected: Sales, Billing

Questions worth understanding

Who owns currency preferences? When are document numbers assigned? Which service is responsible for calculating invoice totals?

Example based on the issues you described, not a verified summary of today’s merged PRs.

I attempted to retrieve the November 22–23 merged PRs through your GitHub connection, but the available results did not expose those recent merges. I can’t reliably summarize them or their current status.

Nevertheless, this is the kind of daily digest Projects should be producing from your actual linked issues, commits, decisions and reports.

Most importantly, you should be able to distinguish between:

* What the agents changed.
* What you have personally reviewed.
* What requires your attention.
* What remains unexplained or uncertain.

I would not make every minor change require your approval. That defeats the productivity advantage of AI.

But changes affecting financial correctness, security, architectural boundaries and customer-facing behavior deserve substantially more scrutiny.

10. What actually makes Invoice ready for v1?

This is another area where I would change your approach.

Closing 100 issues does not necessarily make Invoice ready for release.

Having extensive documentation does not make Invoice ready for release either.

You need explicit release readiness criteria.

Release area	Required evidence
Financial correctness	Verified totals, taxes, discounts, payments and balances
Multi-tenancy	Automated cross-organization isolation tests
Authentication	Verified login, registration and organization access
Permissions	Unauthorized access and privilege escalation tests
Settings	Defined behavior, defaults, ownership and persistence
Documents	Verified PDF generation, numbering and delivery
Data integrity	Database constraints, transactions and failure recovery
Business workflows	End-to-end tests for essential customer workflows
Operational readiness	Logging, monitoring, backups and restoration procedures
Product understanding	Reviewed behavior, critical rules and known limitations

Projects should help you track evidence against those criteria.

But you must resist the temptation to measure readiness by lines of code, closed issues, test counts or documentation volume alone.

For a financial application, I would also strongly recommend having an experienced software engineer independently review the security and tenancy architecture, and someone with accounting expertise review the critical financial workflows before real customers depend on it.

AI can help prepare those reviews, but it should not be the only source of assurance.

11. Where I think you could genuinely be wasting time

I would categorize the current 876 Projects direction like this.

Investment	My assessment
Glossaries and domain modeling	Very high value
Architectural decisions	Very high value
Module and feature cataloging	Very high value
Business rules and invariants	Very high value
Source-linked progressive documentation	Very high value
Release readiness and verification	Very high value
Context sharing across repositories	High value
Brief continuation and handoffs	High value
Daily engineering change reviews	High value
Elaborate orchestration protocols	Diminishing returns
Tracking every minor agent action	Often unnecessary
Multiple redundant planning artifacts	Low value
Perfect Stripe-style visual fidelity	Defer until content quality is established
Commercializing Projects immediately	Premature
Building every ecosystem application simultaneously	Excessive risk for one person

I would particularly avoid spending weeks developing infrastructure that tells you how productive your agents are, while not spending enough time understanding what those agents are actually producing.

There is a difference between observing AI activity and understanding its output.

12. What I would do next

I would call this next initiative:

Software understanding and knowledge continuity

It would primarily extend existing capabilities instead of introducing an entirely new application architecture.

Phase	Objective
1	Reconcile existing Projects issues and audit current documentation coverage
2	Adopt Matt Pocock’s concise ADR format and repository-based glossary conventions
3	Synchronize ADRs and glossary records between repositories and Projects
4	Build a complete, source-verified software catalog for Invoice
5	Document business rules, settings, workflows and invariants
6	Link critical rules to implementation and verification evidence
7	Introduce human-readable engineering change reviews
8	Establish and evaluate Invoice v1 release readiness

Documentation defaults

I would also establish the following as a formal ecosystem rule:

Documentation is enabled by default for every 876 project, including all existing projects.

That means new projects inherit the organization documentation policy, while existing projects receive any missing configuration through an idempotent backfill.

The backfill should not manufacture documentation or overwrite existing content.

I cannot apply that change to your running Projects instance from this conversation, so it remains an implementation requirement rather than a completed configuration change.

13. About your future as a software developer

There is something else worth considering because you’ve previously expressed wanting to become a developer who genuinely understands the craft, rather than someone who simply prompts AI.

876 Projects could help you achieve that goal, but only if you actively use it to learn.

When your agents finish working on Invoice’s payment allocation functionality, spend some time understanding payment allocation. Read the relevant decision, explore the data model, follow the service logic and examine its tests.

Ask the agent to explain why the code is structured that way, then try to explain it yourself. Make a small modification manually occasionally. Learn how to trace an error from the frontend through the API to the database.

You don’t have to memorize the entire codebase. Even experienced engineers don’t do that.

But you should develop sufficiently strong mental models to understand the important boundaries, recognize incorrect behavior, evaluate architectural decisions and know where to investigate when something breaks.

That skill will remain valuable regardless of how capable AI becomes.

My overall assessment

I would keep building 876 Projects. I would also substantially narrow what you’re trying to achieve with it right now.

Don’t try to build the world’s most sophisticated AI project management and orchestration platform.

Build the platform that allows you, as one developer, to maintain meaningful ownership of an entire software ecosystem.

Matt Pocock’s approach is useful because it is not fundamentally about getting AI to write more code. It is about giving AI the context to write the right code while preserving the reasoning behind that code.

Your opportunity with 876 Projects is to take that philosophy beyond a single repository.

The objective should no longer be maximizing how much software your agents can produce. It should be maximizing how much reliable software you can produce, understand, maintain and confidently put into the hands of customers.

Those are very different goals. And the second one is considerably more valuable.

876 Projects — Software Intelligence & Knowledge Continuity

High-level implementation plan

The objective of this initiative is to evolve 876 Projects into a system that captures the complete development, evolution, architecture, behavior and engineering knowledge of the 876 ecosystem.

It should allow you to understand your applications at any point in their lifecycle, regardless of how many agents worked on them, which repositories contain their implementation, or which development environments were used.

This goes beyond project management, documentation and AI orchestration. It brings together elements of software architecture management, domain-driven design, software cataloging, requirements engineering, knowledge management, engineering governance and release management.

The guiding principle should be:

As the software grows, the knowledge and understanding of that software must grow alongside it.

1. Product direction and scope

Edition strategy

Area	Decision
876 Projects Cloud	Active development and primary destination for new capabilities
876 Projects Community	Pause independent feature development
Standalone repository	Adopt the new ADR, glossary, engineering and repository conventions
876 monorepo	Adopt the same repository conventions and integrate Cloud capabilities
876 Invoice	Primary application for validating the entire initiative
Other 876 applications	Incremental adoption after Invoice
External commercialization	Not a current priority
AI harnesses	Remain independent; Projects continues to provide context and engineering records

There is an important architectural consideration: because much of Projects Cloud is built on Community’s shared implementation, some improvements may necessarily touch shared code in the standalone repository.

Cloud-first development should therefore mean Cloud-first availability and product delivery, not unnecessarily duplicating Community’s existing implementations.

Use the existing hosted extension boundaries wherever possible. Changes to shared foundations should be explicitly justified, tested, and consumed by Cloud without requiring a separate Community feature release.

What Projects should ultimately capture

876 Ecosystem

Engineering knowledge across all applications

Software architecture

Systems, modules, boundaries and dependencies

Documentation

Guides, references, internals and operations

Domain knowledge

Glossaries, business concepts and rules

Decisions

Rationale, alternatives and trade-offs

Development history

Changes, implementations and releases

Quality & verification

Tests, invariants, defects and evidence

Configuration

Settings, permissions and feature availability

Software evolution

Growth, maturity, risks and technical debt

Human and AI understanding

One connected body of engineering knowledge

Part I — Software modeling and understanding

2. Enhance the Software Entities engine

The encouraging finding from my latest repository inspection is that you already have much of the underlying infrastructure required for this.

The existing Software Entities schema⁠￼ includes:

Existing resource	Responsibility
SoftwareEntity	Represents an identifiable part of the software
SoftwareEntityRelation	Relationships between software entities
SoftwareEntityLink	Links entities to other engineering records
SoftwareBinding	Connects entities to source files and code symbols
SoftwareBindingLink	Tracks evidence, verification and source freshness
RepositoryChange	Captures observed repository changes
RepositoryChangedPath	Identifies affected source paths

The foundation already supports hierarchy, confidence, verification, lifecycle, source references and contract fingerprints.

Do not replace it. Turn it into the central software knowledge model.

2.1 Establish a formal software taxonomy

One of the things you’ve been missing is a consistent vocabulary for describing the structure of software itself.

Entity type	Definition	Example
Ecosystem	Collection of related software products	876
Application	Independently identifiable software product	Invoice
System	Major cooperating technical area	Authentication
Subsystem	Specialized part of a system	Session management
Module	Cohesive area of product functionality	Sales
Feature	Specific user-facing or system capability	Recurring invoices
Capability	Something the software can perform	Generate invoice PDF
Workflow	Coordinated sequence of behavior	Issue and send invoice
Resource	Managed domain object	Customer
Service	Technical boundary providing functionality	Billing API
Package	Reusable or independently distributed code	@876/invoice
Integration	Connection to another system	Amber Pay
Component	Reusable implementation or UI element	Invoice line item editor
Business rule	Constraint governing expected behavior	Organization isolation
Worker	Background execution component	Invoice reminder job
Data model	Persisted or structured domain representation	Invoice record

This should be a semantic taxonomy, not a rigid hierarchy that forces every application into the same shape.

A workflow can involve several modules. A package can serve multiple applications. A business rule can affect multiple resources.

2.2 Create a connected software graph

Illustrative relationship graph. Actual dependencies must be verified against the source code.

Support explicit relationships such as:

* Contains, implements and owns.
* Depends on, consumes and exposes.
* Reads from and writes to.
* Configures and authorizes.
* Triggers and handles.
* Verifies and documents.
* Supersedes and replaces.

These relationships should be queryable through the API, SDK, MCP and user interface.

This enables questions such as:

* What features depend on Billing?
* What would be affected if we extracted Invoice into another repository?
* Which workflows depend on this organization setting?
* Which modules consume this SDK method?
* Which business rules protect this resource?
* Which features have no verified implementation evidence?

This is one of the most valuable directions for Projects because it connects information that otherwise exists separately across repositories, documentation, issues and agent reports.

3. Introduce comprehensive software entity profiles

Every significant module, feature, system or subsystem should have a dedicated detail page.

It should not merely have a title, description and list of related issues.

876 Invoice / Sales

Invoices

Feature · Illustrative software profile

OverviewBehaviorArchitectureSettingsQualityHistory

Purpose

Enables organizations to create and manage requests for payment from customers.

Capabilities to verify

Draft and issue invoices

Manage line items

Calculate taxes and totals

Send documents

Record and allocate payments

Track outstanding balances

This profile should aggregate existing records rather than store redundant copies of the documentation, issues, tests and decisions.

Different entity types should have different profiles. An SDK package doesn’t need customer-facing settings, and a business rule doesn’t need its own deployment configuration.

4. Capture expected behavior separately from actual behavior

This is a major capability I would add to the initiative.

Currently, when an agent examines the software and documents it, it might inadvertently document a bug as if it were intentional behavior.

For example, if currency preferences are incorrectly shared between organizations, an agent inspecting the implementation might conclude that currency is globally configured.

That is why Projects must distinguish between four kinds of knowledge.

Knowledge type	Meaning
Intended	What the software is supposed to do
Observed	What the implementation currently does
Verified	What has been demonstrated through tests or reproducible evidence
Reviewed	What an authorized human has examined and accepted

An agent should never silently reconcile a contradiction by changing the intended behavior to match defective code.

Instead, Projects should capture the discrepancy and link or create an issue.

INTENDED BEHAVIOR

Currency preferences are organization-scoped.

OBSERVED BEHAVIOR

Changing one organization’s currency affects another organization.

Behavioral discrepancy

Illustrative

Link the affected setting, business rule, regression test and defect.

This is a fundamental difference between a documentation system and a software understanding system.

5. Business rules, invariants and requirements

Expand the existing Business Rules and acceptance criteria infrastructure to capture permanent software expectations.

Each important rule should have a stable identity, concise definition, scope, rationale, affected entities, exceptions, source references and verification evidence.

Examples for Invoice include:

Domain	Rules to establish and verify
Multi-tenancy	Organizations cannot alter or retrieve one another’s financial records
Currency	Historical documents preserve their applicable currency
Calculations	Totals, discounts and taxes follow defined precision and rounding policies
Document numbering	Document identifiers follow the owning organization’s configuration
Payments	Allocation rules prevent invalid outstanding balances
Permissions	Restricted operations require appropriate authorization
Lifecycle	Invalid invoice state transitions are rejected
Deletion	Financial records follow established deletion and retention rules

These are proposed rules to review, not claims that every rule is already implemented.

Support a traceability chain from requirement to implementation:

Business requirement

What must be true

Business rule

How that requirement constrains behavior

Software entity

Where the behavior belongs

Source binding

Where it is implemented

Verification evidence

How correctness was demonstrated

Release readiness

Whether the evidence supports release

This would also make it possible to reuse important knowledge from defects instead of forgetting the reason a regression test was introduced.

Part II — Engineering knowledge and repository context

6. Adopt Matt Pocock’s domain modeling approach

I would introduce an official 876 domain modeling workflow, inspired directly by Matt Pocock’s domain-modeling skill⁠￼.

The goal is not to copy his orchestration or computational approach. It is to adopt the practices that improve clarity and reduce repeated reasoning.

6.1 Repository conventions

Both the 876 monorepo and standalone Projects repository should adopt these conventions.

876 monorepo

AGENTS.md

GLOSSARY-MAP.md

GLOSSARY.md

docs/

adr/

0001-example.md

apps/

invoice/

GLOSSARY.md

packages/

billing/

GLOSSARY.md

plans/

Standalone Projects

AGENTS.md

GLOSSARY.md

GLOSSARY-MAP.md

docs/

adr/

0001-example.md

apps/

api/

sdk/

mcp/

cli/

plans/

Proposed repository conventions. Additional context glossaries should be created only where distinct domains genuinely exist.

This requires formally amending the existing rule that prohibits documentation folders in both repositories.

The new rule should distinguish between:

* Repository-local engineering context, which is permitted and encouraged.
* Product documentation and published reference documentation, which continue to live in 876 Projects.
* Temporary implementation records, which follow the existing plans/ lifecycle.

Permanent ADRs and glossaries must survive the cleanup of temporary implementation folders.

6.2 Adopt the concise ADR format

Matt’s ADR format⁠￼ is deliberately minimal. His default is a descriptive title and one to three sentences establishing the context, decision and rationale.

I would adopt that writing convention directly.

For example:

docs/adr/0001-organization-scoped-configuration.md

Product configuration belongs to its organization

Product settings can vary between organizations sharing the same deployed application. We will scope configuration to the organization and owning product rather than use mutable global defaults, preventing one organization’s preferences from affecting another.

An ADR may optionally contain considered alternatives, consequences and status where those details add meaningful context.

Avoid requiring every decision to contain a long list of mandatory sections.

6.3 Differentiate ADRs from ordinary decisions

Not every decision deserves a permanent ADR.

Decision category	Example	Storage
Architectural	Core owns canonical identity	Git ADR + Projects
Domain	Issued invoices retain their currency	Git ADR when significant + Projects
Implementation	Reuse an existing validation helper	Projects, when worth recording
Product	Defer CRM functionality until after Invoice v1	Projects
Operational	Move a background job to a dedicated host	ADR if enduring and architecturally significant
Temporary	Assign a particular model to a phase	Execution records

Keep the existing Decision and DecisionRevision models. Improve how they are authored, classified and rendered instead of creating a second decisions system.

6.4 Glossaries

Adopt Matt’s glossary format⁠￼.

Each term should define the concept concisely, identify potentially confusing alternatives and establish its domain.

For example:

# 876 Projects
## Language
**Brief**:
The instructions defining the intended work for a
particular implementation phase.
_Avoid_: Task, execution, report
**Run**:
A coordinated instance of implementation activity
associated with authorized work.
_Avoid_: Session, plan
**Execution**:
An individual attempt by an agent or worker to
perform assigned work.
_Avoid_: Run, brief

The Projects UI should provide a proper glossary reader, with search, domain filters, linked entities, aliases and references to relevant documentation.

A glossary term should also be usable as an inline reference inside documentation and decisions.

When reading about a Payment Allocation in an Invoice article, you should be able to hover or tap the term and see its definition without navigating away.

7. Repository knowledge synchronization

The hybrid model needs an explicit ownership policy.

Knowledge	Canonical source	Secondary representation
Repository-specific ADRs	Git	Projects decision registry
Repository glossary	Git	Projects glossary
Ecosystem-wide decisions	Projects	Relevant repository projections
Product documentation	Projects	Optional read-only exports
SDK/API contracts	Source code	Generated Projects references
Issues and execution records	Projects	Optional local implementation artifacts
Software catalog	Projects	Source bindings and discovery manifests
Tests	Source code	Projects verification evidence

Synchronization architecture

876 monorepo

ADRs and glossaries

Projects standalone

ADRs and glossaries

Knowledge synchronization

Parsing · Identity · Content hashes · Conflict detection

876 Projects Cloud

Decisions registry

Glossary catalog

Source evidence

Software graph

Search index

Revision history

Start with deterministic Git-to-Projects synchronization for repository-owned artifacts.

Editing a Git-owned ADR in Projects can initially produce a proposed repository change rather than silently modifying both sources.

Use stable identities, repository identifiers, commit hashes, paths and content hashes. Detect renames and content conflicts without creating duplicate records.

This is especially important when Invoice and other applications are extracted from the monorepo.

A repository migration should change source bindings, not erase the history of a software entity, decision or glossary term.

Part III — Progressive Documentation engine

8. Complete and expand Progressive Documentation

I examined the current documentation templates⁠￼.

There are already 27 documentation unit kinds and 12 documentation sets. These include SDK references, API references, configurations, workflows, business rules, integrations, metrics, components, errors and runbooks.

The architecture already recognizes TypeDoc, OpenAPI, schema, CLI and MCP tool registry generators.

This means a significant portion of the design we have been discussing already exists conceptually or structurally.

The next implementation should concentrate on making these capabilities complete, populated, accurate and consistently usable.

8.1 Documentation enabled by default

Implement a Cloud-wide documentation policy.

Every existing project must receive documentation configuration where missing. Every newly created project must receive appropriate defaults automatically.

Documentation should remain enabled even when no documents have been published.

Project administrators may control publication, audience and visibility, but documentation should not silently disappear because of incomplete provisioning.

The backfill must be idempotent, preserve existing configurations and avoid overwriting published content.

8.2 Documentation information architecture

I would standardize the documentation home across the ecosystem around six major areas.

876 Invoice

Documentation

Product & guides

Introduction

Getting started

Product guides

Tutorials

Knowledge base

Modules

Concepts

Business rules

Glossary

Developer reference

SDK reference

API reference

Events

Errors

Internals

Architecture

Data models

Services

Decisions

Operations

Deployment

Runbooks

Troubleshooting

Recovery

Evolution

Changelog

Compatibility

Migrations

Release notes

Proposed organization of the existing documentation sets and additional views.

These sections should be adaptive. A UI component library should have component documentation; an SDK-only project should expose SDK references; a backend worker may primarily need architecture, configuration and operational documentation.

Do not show irrelevant or empty categories as though they contain meaningful content.

9. Complete documentation taxonomy

Beyond what we have previously discussed, I would support the following documentation categories.

Category	Documentation types
Product	Overviews, feature explanations, use cases
Learning	Quickstarts, tutorials, concepts, examples
Business	Domain models, workflows, rules, invariants
Configuration	Module settings, defaults, preferences, feature flags
Reference	APIs, SDKs, CLIs, MCP tools, events, errors
Architecture	System diagrams, services, boundaries, dependencies
Data	Models, relationships, ownership, retention
Security	Permissions, authentication, threat models, data classification
Quality	Verification strategies, test scenarios, known limitations
Operations	Runbooks, incident recovery, deployment, observability
Decisions	ADRs, architectural trade-offs, rejected alternatives
Evolution	Release notes, compatibility, migration guides, deprecations
User interface	Screens, forms, components, navigation and interactions

Not all of these need new database resource types. Many can be implemented through existing Docs units, metadata, Software Entities and relationships.

For example, threat models can be structured architecture documents, while important security invariants can remain Business Rule entities.

The goal is comprehensive knowledge without unnecessary schema expansion.

10. Complete Stripe-quality SDK references

I want to emphasize that I am not recommending reduced SDK documentation. If you intend to read every method, that is exactly what the platform should enable.

Every public SDK resource and every supported public SDK method should be documented.

For Invoice, Core, Console, Work, Billing, Projects and other packages, the documentation should be generated from actual exported contracts, enhanced with meaningful explanations and maintained as those contracts evolve.

10.1 Standard SDK reference layout

876 Invoice · SDK Reference

Node.js

GET STARTED

Introduction

Authentication

Errors

RESOURCES

Customers

The customer object

Create a customer

Retrieve a customer

Update a customer

List customers

Delete a customer

Invoices

Quotes

Items

Create a customer

Creates a customer in the organization associated with the SDK client.

sdk.customers.create()

Parameters

name

string

Customer display name.

email

string

Customer email address.

Returns

The newly created customer object.

Example · TypeScript

const customer = await sdk.customers.create({ name: ‘Example Business’, email: ‘billing@example.com’ });

Conceptual Stripe-inspired reference. The signature and parameters are illustrative until validated against the real Invoice SDK.

10.2 Required method documentation

Every public method must have the relevant portions of this contract:

Documentation field	Requirement
Method name	Exact public SDK name
Description	What it does and when to use it
Signature	Derived from actual exported types
Parameters	Types, descriptions, required status and constraints
Nested objects	Expandable property structures
Return value	Actual return type and behavior
Errors	Relevant documented failure conditions
Permissions	Authorization requirements
Side effects	Applicable financial, notification or data changes
Example	Valid usage against the documented SDK version
Related operations	Corresponding REST endpoint and related methods
Availability	Package, language and release applicability
Source	Repository and verified symbol reference

Additional metadata should support pagination, filtering, idempotency, retries, rate limits and lifecycle restrictions where applicable.

10.3 Language support

Design the reference model to support multiple language SDKs without requiring that you build those SDKs now.

Initially, TypeScript/JavaScript will likely be the primary language. Python, Go, Java and other languages should become available only when actual supported SDKs exist.

Do not generate artificial language tabs containing hypothetical implementations.

10.4 Object and type documentation

An SDK reference should contain a browsable object reference, not simply methods.

The customer object

Illustrative expandable object reference

id

string

Unique customer identifier.

name

string

Customer display name.

email

string | null

Primary email address.

billingAddress

object | null

The billing address associated with the customer.

Hide child properties

line1

string

line2

string | null

city

string

country

string

createdAt

string

Creation timestamp.

The generated documentation must correctly handle nullable fields, optional fields, arrays, nested objects, unions, enumerations, discriminated unions and reusable types.

That is the level of completeness I would target.

11. API references and additional technical references

The existing Markdoc and OpenAPI infrastructure should be extended to provide consistent reference documentation across all interface types.

Interface	Source	Reader presentation
HTTP API	OpenAPI	Endpoints, parameters, payloads and responses
SDK	TypeDoc and exported contracts	Resources, methods, objects and types
CLI	Command registry	Commands, arguments, flags and examples
MCP	Tool registry and schemas	Tools, inputs, outputs, errors and permissions
Events	Event registry	Producers, consumers and payloads
Webhooks	Webhook contracts	Events, signing, delivery and retry behavior
Database	Prisma schema	Models, relationships and constraints
UI library	Component definitions	Props, variants, usage and previews
Configuration	Typed settings definitions	Scope, defaults and accepted values

Retain Markdoc as the controlled authoring format for rich documentation.

The existing renderer already includes 28 allowlisted tags. Audit and expand those components for nested attributes, method signatures, language tabs, diagrams, response examples, expandable structures and source references.

Use the existing shadcn-based design system and shared documentation components.

The goal is Stripe’s level of clarity and interaction, not maintaining a separate imitation of every Stripe component.

12. Documentation generation and freshness

Documentation should be maintained as part of software development rather than treated exclusively as the final phase of a large implementation.

Repository change

Observe changed paths and public contracts

Impact analysis

Find affected software entities, rules and documents

Deterministic extraction

Update signatures, schemas, fields and interfaces

Targeted authoring

Update explanations and examples that require reasoning

Validation

Check source references, examples and component contracts

Review and publish

Preserve revisions, provenance and applicable release

Separate extracted facts from authored explanations.

A changed method signature should update structured reference data without requiring an AI agent to rewrite the entire method article.

A change to financial behavior may require reasoning, updated business rules, documentation and owner review.

Suggested document freshness states:

State	Meaning
Current	Evidence matches the tracked source revision
Needs review	Relevant source changed
Incomplete	Required documentation is missing
Unverified	Content exists without sufficient evidence
Superseded	Replaced by another document or contract
Historical	Applies to an older release

The existing source-binding and fingerprint infrastructure should drive this wherever possible.

Part IV — Capturing what we have been overlooking

13. Module settings and configuration intelligence

You mentioned that Invoice’s module settings have barely been explored. I think settings deserve much more attention because they can substantially change how an application behaves.

Every significant setting should be discoverable within the software catalog.

Its profile should capture:

Property	Example
Name	Default currency
Owning product	Invoice or Billing — verify actual ownership
Scope	Organization
Type	Currency code
Default	Defined provisioning value
Allowed values	Supported currencies
Persistence	Owning service and model
Precedence	Organization, application or system default
Effective value	Resolved configuration for a specific context
Permission	Who may read or modify it
Dependencies	Features affected by changes
Side effects	Whether existing records are affected
Verification	Tests proving expected behavior

Differentiate a setting’s definition from its actual value.

Projects should capture the configuration architecture, not indiscriminately copy customer configuration, credentials or production secrets into the knowledge system.

A useful future capability would be a configuration dependency view showing which features change when a particular setting is modified.

14. Software lifecycle and state machines

This is another area that should become much more explicit.

Financial documents, payments, subscriptions, organizations, invitations and background jobs all have lifecycles.

Those lifecycles should be understandable independently of the code.

For example:

Invoice lifecycle

Illustrative state machine. Actual invoice states, transition restrictions and exceptional paths must be verified.

For each lifecycle, document what initiates a transition, permissions, preconditions, side effects, prohibited transitions, events and recovery behavior.

This should be connected to the existing Markdoc state machine and sequence components.

A lifecycle that is documented but contradicted by the actual implementation should become a detectable discrepancy.

15. End-to-end workflow modeling

Modules describe what the software contains. Workflows describe how the pieces cooperate.

This distinction is essential for an ecosystem.

Consider issuing an invoice.

Organization member

Creates and submits an invoice

Invoice application

Validates input and initiates the operation

Owning financial service

Applies business rules and persists the record

Documents service

Produces the document representation

Communications service

Delivers the invoice to its recipient

Payment workflow

Records and allocates subsequent payments

Conceptual cross-service workflow, to be replaced by the verified implementation.

Each workflow should capture success paths, failure paths, authorization, data movement, dependencies, transactional boundaries, retries, background work and observable outcomes.

This will become particularly useful once the ecosystem is split into independently deployed repositories.

16. Data ownership and lineage

You need to know more than which database table contains a record.

You need to understand:

* Which application or service owns the record.
* Which systems can create, read or modify it.
* Whether another system maintains a projection or cached representation.
* How it moves through the ecosystem.
* What happens when its owning service is unavailable.
* Whether it contains confidential or restricted information.
* Which retention and deletion policies apply.

For example, a customer record could be displayed in Invoice, used in Billing, referenced in Projects and associated with Communications.

That does not mean each application should own an independent canonical customer record.

Introduce a data ownership view linked to Software Entities, database models, integrations, ADRs and source bindings.

This should become a primary architectural reference when extracting repositories or refactoring shared packages.

17. Failure modes and operational knowledge

Software documentation frequently focuses on successful behavior. Production systems spend a substantial amount of their complexity handling failure.

Capture the failure modes of important workflows.

Failure scenario	Knowledge to capture
Payment provider times out	Retry policy and duplicate prevention
PDF generation fails	Recovery and document status
Email delivery fails	Delivery tracking and retry behavior
Database unavailable	Expected failure response and recovery
Core unavailable	Authentication and service degradation
Background worker interrupted	Resume, retry and idempotency behavior
Partial provisioning	Cleanup and reconciliation
SDK incompatibility	Compatibility and error handling

Link operational failures to runbooks and known issues.

This would allow you to understand not just how Invoice works under ideal conditions, but how it behaves when something goes wrong.

18. Security and permissions intelligence

Extend the existing permissions documentation and Software Entities model to capture the security boundaries of the application.

For each module, resource or operation, expose its authorization requirements, data classification, tenant boundary and privileged actions.

Introduce documented security reviews for critical areas such as authentication, organization provisioning, payment processing, financial record access, public API access and administrator-only deletion.

The security view should link relevant invariants and negative tests.

For example, a test proving that Organization A can retrieve its invoice is not sufficient. There must also be evidence that Organization A cannot retrieve Organization B’s invoice.

This should become a release requirement for financial and identity-sensitive functionality.

Part V — Capturing the evolution of software

19. Software development history

One of the more interesting capabilities you could introduce is an actual history of how each software entity evolved.

Git tells you how files changed. Projects should tell you how the software changed.

Invoice — Evolution

Illustrative entity timeline

* Initial implementation
    Invoice creation and basic lifecycle established.
* Expanded financial behavior
    Line items, discounts and calculation rules introduced.
* Document delivery
    PDF generation and delivery integration added.
* Organization isolation review
    Currency and tenant-scoped preferences reviewed.
* Release readiness
    Critical workflows, behavior and evidence assessed.

Each meaningful change should link to the related commits, PRs, issues, plans, decisions, documentation revisions and releases.

Do not generate a new timeline entry for every minor file modification.

Capture changes at the appropriate software entity level.

20. Software snapshots and historical understanding

This is a feature I would strongly consider because you are planning independently versioned applications and SDKs.

Projects should be able to answer questions such as:

* What functionality existed in Invoice 1.0?
* What business rules changed between two releases?
* Which SDK methods were introduced or removed?
* When did the application begin relying on another service?
* Which settings changed their defaults?
* Which documents describe the currently deployed version?

The existing release schema⁠￼ already contains Release Units, Releases, Change Entries and Deployments.

Build on that infrastructure to associate software knowledge with meaningful source and release revisions.

Do not store the entire codebase for every snapshot.

Store relevant manifests, content hashes, structured contract differences, references and document revisions. Reuse Git for full source history.

21. Architectural drift detection

This is a particularly important capability in an AI-developed ecosystem.

Agents may implement functionality correctly in isolation while gradually violating the architecture.

Examples of drift include a new local identity table despite centralized identity ownership, duplicated financial calculation logic, inconsistent SDK interfaces, types being declared outside their designated locations, or a product directly accessing another product’s database.

Projects should connect architectural decisions and rules to verification mechanisms.

Where a rule can be checked deterministically, prefer linting, dependency checks, schema checks or contract validation over repeated AI reviews.

Where reasoning is required, create a targeted architectural review.

Architecture review

Example review categories

Service ownership

Cross-service access and data boundaries

SDK conventions

Method naming, contracts and exported types

Repository structure

Type centralization and package organization

Domain terminology

Consistency with accepted glossary terms

Financial integrity

Canonical calculations and persistence ownership

Repeated architectural violations should enrich existing issues rather than continuously create duplicates.

22. Change impact analysis

Before an agent modifies an important resource, Projects should be able to assemble a bounded view of what could be affected.

For example, changing a customer schema may affect:

Illustrative impact graph.

This should leverage source bindings, dependency graphs, interface fingerprints and linked business rules.

Show the difference between confirmed dependencies and possible impact inferred from incomplete evidence.

The benefit is better planning and more targeted testing, especially as shared packages become independently versioned.

23. Software maturity and completeness

Each module and feature should have a multidimensional maturity profile.

Avoid assigning a single misleading completion percentage to an application.

Invoice — Maturity profile

Illustrative data

Implementation

85%

Business rules

55%

Settings completeness

35%

API documentation

70%

SDK documentation

60%

Verification evidence

48%

Operational readiness

30%

Example only. Actual metrics must use explicit, inspectable inventories and evidence rather than AI-estimated percentages.

The underlying dimensions should remain separate:

Dimension	Question answered
Implementation	Is the functionality present?
Requirements	Is the intended behavior established?
Documentation	Is the functionality accurately explained?
Verification	Is there evidence that it works?
Security	Have critical security boundaries been tested?
Configuration	Are the required settings implemented and understood?
Operations	Can it be deployed, monitored and recovered?
Human review	Has somebody examined its important behavior?

This would help explain why a module can be functionally implemented while remaining unsuitable for production.

24. Technical debt, risks and unknowns

Not every problem is an ordinary issue.

Projects should support clear distinctions between:

Record	Meaning
Defect	Known incorrect behavior
Gap	Missing required functionality
Technical debt	Known engineering compromise
Risk	Potential future problem
Unknown	Important information not yet established
Limitation	Deliberately unsupported behavior
Open decision	Choice that has not been resolved

Reuse issue types, decisions and existing work records where possible.

The category I would particularly emphasize is unknowns.

Sometimes you do not know enough about the application to say whether something is a defect.

Instead of forcing an agent to invent an answer, let it record the uncertainty, affected entities, missing evidence and proposed investigation.

This would make the software knowledge system considerably more trustworthy.

Part VI — AI workflows and human comprehension

25. Simplify briefs and implementation continuity

Adopt one canonical implementation brief per plan phase.

The existing PhaseNote, execution history and reporting capabilities should be reused to represent additional context.

A phase should retain its identity even when a worker stops, a different model takes over or another run resumes the work.

Phase — Complete Invoice currency settings

Implementation brief

Revision 2

Original objective, requirements, scope and acceptance criteria.

Execution history

* First execution
    Partial implementation. Continuation notes recorded.
* Second execution
    Resumes the same brief with previous evidence and remaining work.

Related knowledge

Currency settings · Organization isolation · Accepted decisions · Regression tests

The continuation context should be compact, containing completed work, remaining work, blockers, changed files, critical decisions and test results.

Do not force agents to read every earlier execution report before resuming.

Workers assigned smaller portions of a phase should receive scoped task assignments or brief sections rather than unnecessarily creating additional canonical briefs.

26. Skill-driven engineering workflows

Implement selected Matt Pocock-inspired practices as optional workflows, not as mandatory multi-agent orchestration.

Workflow	Expected output
Domain modeling	Clarified concepts and glossary updates
Architecture exploration	Software entity relationships and findings
Design discussion	Concise ADRs and unresolved decisions
Specification authoring	Explicit intended behavior and requirements
Implementation preparation	Issues, phases and acceptance criteria
Continue implementation	Canonical brief and relevant continuation context
Code review	Findings against requirements and engineering rules
Documentation review	Missing, stale or inaccurate knowledge
Release assessment	Evidence-based readiness findings
Retrospective	Actionable improvements to guidance or workflows

A single agent should be capable of performing these workflows.

Multi-agent execution remains optional, especially given your compute and token budget.

27. Context retrieval and token efficiency

This entire initiative will fail if agents need to retrieve enormous quantities of information before doing simple work.

I would introduce context profiles through the existing projects_context capabilities rather than expose another large collection of MCP tools.

Context profile	Information returned
Orientation	Project overview, glossary and primary architecture
Implementation	Relevant entities, rules, ADRs and current task
Continuation	Brief revision, remaining work and previous evidence
Review	Requirements, affected entities and verification expectations
Documentation	Source contracts, affected pages and authoring guidance
Release	Critical workflows, unresolved risks and verification evidence

Context should be filtered by relevant source paths, software entities, work intent and permission scope.

Return concise summaries and stable references first. Retrieve full documents only when required.

Use deterministic extraction and caching whenever possible.

No model should need to reread the entire Invoice codebase because someone changed a single settings field.

28. Human engineering review

Create a daily or on-demand Engineering Review experience.

This is different from the Fleet, agents or execution dashboard.

Engineering Review

876 Invoice

Illustrative

What changed

Currency preferences, line item behavior and document numbering.

Changes requiring your attention

Organization isolation

Understand how currency preferences are scoped.

Financial calculations

Review the rules governing discounts, taxes and totals.

Document generation

Understand how document numbers are assigned and rendered.

Recommended reading

Currency settings and ownership

Invoice calculation workflow

Document numbering rules

This experience should summarize meaningful software changes, changed behavior, important architectural decisions, discovered risks and documentation worth reading.

Introduce an explicit reviewed state for important knowledge.

Reading a page should not automatically certify that you understand the entire module. Review status should be deliberate and distinguish human review from automated verification.

Over time, this could become a personal learning and engineering review system that helps you develop your own technical understanding alongside the applications.

Part VII — Organizations, access and ecosystem management

29. Organization provisioning and teams

Complete the previously discussed hosted organization provisioning capabilities.

Keep 876 Core responsible for identity and organization membership. Projects Cloud should own project-specific access, team assignments and authorization to its resources.

Support organization invitations, team-based project grants, direct project collaborators, private projects, organization-visible projects and restricted external access.

Permission checks must extend to the new knowledge system, including ADRs, glossaries, source bindings, dependency graphs, search results, documentation exports and MCP context retrieval.

A person authorized to work on Invoice should not automatically see private customer engagements or restricted Projects Cloud architecture.

Pay particular attention to cross-project relationships: a dependency graph must not reveal restricted projects simply because an accessible project depends on them.

30. Reconcile the 876 Projects project structure

Retain the Community and Cloud ownership boundaries but clarify their relationship.

876 Projects

Product initiative / portfolio

Community

Feature development paused

Shared foundation and standalone source

Cloud

Active development

Hosted product and new capabilities

Audit existing issues, goals, documentation, plans and repository assignments before migrating the umbrella project into an initiative or portfolio.

Avoid deleting existing records until their references and history are reconciled.

31. Recommended application navigation

I would avoid adding a top-level navigation item for every new concept.

Instead, organize the project experience around the existing major capabilities.

876

876 Projects

Efesto Technologies

WORKSPACE

Home

Inbox

Projects

Issues

Goals

ENGINEERING

Software

Documentation

Decisions

Glossary

Reviews

Releases

EXECUTION

Plans

Runs

Agents

Fleet

Conceptual navigation grouping. Audit the current navigation before making structural changes.

Business rules, settings, architecture, workflows, dependencies and maturity should primarily live within the relevant Software Entity and Docs experiences.

They do not all need independent top-level modules.

Part VIII — Technical architecture and implementation approach

32. Proposed architecture

Knowledge sources

Git repositories

Source contracts

Human & AI records

Collection and reconciliation

Collectors · Sync · Source bindings · Change detection

Existing Projects domain services

Software Entities

Progressive Docs

Decisions

Plans & phases

Issues & goals

Releases & verification

Cloud enhancements

Glossary synchronization

Knowledge reconciliation

Impact analysis

Engineering review

Maturity assessment

Cross-project intelligence

Web / Mobile

SDK / API

MCP / CLI

32.1 Database approach

Do not introduce a second software graph, documentation database or decision registry.

Capability	Approach
Software hierarchy	Extend existing SoftwareEntity
Dependencies	Extend existing SoftwareEntityRelation
Source references	Reuse SoftwareBinding and its links
Documentation	Existing Docs pages, revisions and publications
Decisions	Existing Decisions and DecisionRevisions
Brief continuation	Existing PlanPhase, PhaseNote and execution records
Verification	Extend existing verification and acceptance evidence
Release history	Existing Releases and Release Units
Glossaries	Introduce minimal dedicated term/context records if existing models are unsuitable
Synchronization	Add lightweight source identity and reconciliation metadata
Maturity	Derive from existing records; persist historical assessments only where useful
Engineering reviews	Compose from existing records and retain meaningful review outcomes

Prisma and PostgreSQL are sufficient for this architecture initially.

I would not introduce a separate graph database, vector database or specialized analytics engine simply because the information forms a graph. Evaluate those technologies only when measured query or search limitations justify them.

32.2 Engineering constraints

Preserve existing 876 conventions: pnpm, centralized types, typed SDK boundaries, Express services, shared UI components and Core-owned identity.

New Cloud functionality must respect the existing hosted extension mechanisms.

Prefer deterministic jobs over model-driven processing. Use bounded background queues, idempotent operations, incremental synchronization and explicit recovery behavior.

Avoid adding large quantities of individual MCP tools. Use existing multipurpose context and documentation operations with well-defined parameters and discoverable capabilities.

Do not upload or persist entire repositories or agent transcripts merely to construct the knowledge graph.

Part IX — Implementation roadmap

I would divide this initiative into four larger milestones, with seventeen individually deliverable phases.

Importantly, these phases should not all be executed concurrently. Each milestone should provide usable functionality and evidence that the initiative is improving your productivity.

Milestone 1 — Engineering knowledge foundation

Establish the conventions and repair the foundations before expanding the product.

Phase	Implementation scope	Completion criteria
1 — Audit existing capabilities	Review all native open Projects issues, previous implementations, existing schema, Docs collectors and research	Verified capability inventory and prioritized backlog
2 — Establish repository conventions	Adopt ADRs, glossaries, domain maps and updated agent guidance in both repositories	Both repositories follow consistent knowledge conventions
3 — Enable documentation universally	Default configuration, existing-project backfill, visibility and initialization reliability	Every Cloud project has functional Docs configuration
4 — Improve decisions and knowledge sync	Concise ADR writing, Git import, revision tracking, glossary registry and conflict detection	Repository knowledge is readable locally and in Projects
5 — Simplify briefs and continuation	Canonical phase briefs, version-aware execution context, notes and retry history	Interrupted phases can resume without redundant briefs

Milestone acceptance

You should be able to open either repository and immediately understand its terminology and significant architectural choices. You should also be able to find that same knowledge inside Projects without maintaining two independent versions.

Milestone 2 — Software understanding

Build a trustworthy representation of the applications themselves.

Phase	Implementation scope	Completion criteria
6 — Software taxonomy and graph	Extend entity kinds, profiles, relationships and repository bindings	Software can be modeled across repositories and services
7 — Entity detail experience	Overview, capabilities, settings, architecture, rules, quality and history	Every important entity has a meaningful detail view
8 — Invoice software inventory	Discover actual modules, features, systems, resources and dependencies	Source-verified Invoice catalog with explicit unknowns
9 — Behavioral knowledge	Workflows, state machines, business rules, invariants and configuration	Important Invoice behavior is understandable and traceable
10 — Verification and risk	Link tests, defects, security boundaries and evidence	Critical requirements have inspectable verification status

Milestone acceptance

You should be able to explore Invoice and explain its major product areas, their dependencies, important financial behavior, configuration and known limitations.

The software inventory should differentiate implemented, planned, incomplete and unsupported functionality.

Milestone 3 — Documentation and evolution

Establish a comprehensive, progressively maintained engineering reference.

Phase	Implementation scope	Completion criteria
11 — Documentation reader	Refine existing Markdoc components, layouts, navigation and document discovery	Consistent, readable documentation across project types
12 — SDK and API reference	Structured extraction, full resource/object/method references and validated examples	Complete public Invoice SDK and API reference
13 — Documentation reconciliation	Source fingerprints, change detection, stale content and targeted updates	Relevant repository changes produce accurate documentation requirements
14 — Software evolution	Release-aware snapshots, entity history, impact analysis and architecture drift	Changes are understandable at the software level, not just file level

Milestone acceptance

You should be able to read the complete Invoice SDK as you would read Stripe’s reference, inspect API operations and explore the internals of any important module.

Changes to contracts or behaviors should be reflected in the documentation without unnecessary regeneration.

Milestone 4 — Engineering governance and collaboration

Turn the accumulated knowledge into better engineering decisions and release confidence.

Phase	Implementation scope	Completion criteria
15 — Engineering workflows and review	Domain modeling, targeted context, retrospectives, owner reviews and daily change summaries	Useful human-readable engineering review without excessive token usage
16 — Organizations and access	Provisioning, teams, project access, visibility and Cloud/Community ownership reconciliation	Authorized collaboration with verified resource isolation
17 — Release readiness and hardening	Maturity assessment, operational knowledge, security verification and end-to-end testing	Evidence-based Invoice release assessment and stable Cloud capabilities

Milestone acceptance

Projects should help you determine whether an application is ready for release and explain why it is or is not ready.

It should support human review without turning every change into a mandatory approval process.

33. Implementation priorities

Immediate

Native issue triage, Docs defaults, ADRs, glossaries and context reliability

High priority

Software catalog, behavior, settings and canonical briefs

High priority

Complete SDK and API references

Next

Verification, evolution, release readiness and owner review

Controlled expansion

Advanced collaboration, automated impact analysis and cross-project intelligence

Deferred

Community feature releases, commercial expansion and unnecessary infrastructure

Relative implementation priority, not estimated completion or effort.

34. Existing issue reconciliation

Before beginning implementation, the orchestrator must retrieve the native 876 Projects issue inventory, including the recent issues reported by your agents.

The previous review identified potential initialization failures, documentation batch compatibility problems, source-context resolution issues, stale guidance warnings, incomplete software discovery and hosted Teams access gaps.

These should be verified against the current implementation and existing records.

Every open issue should be classified as relevant to this initiative, an independent defect, duplicate, already resolved, or intentionally deferred.

Do not assume that older issues remain valid simply because their status is open.

I would also include a review of existing research on Stripe documentation, earlier Progressive Docs plans, Software Entities implementation, and the Community/Cloud split before authorizing architectural changes.

I still do not have direct access to the native Projects issue database in this conversation, so this reconciliation remains a required first-phase activity.

Part X — Development safeguards

35. Control engineering cost

Because you’re funding and managing this yourself, the implementation should explicitly minimize unnecessary AI computation.

Expensive approach	Preferred approach
Repeated full-repository AI audits	Initial inventory followed by incremental change analysis
AI-generated SDK signatures	TypeScript metadata and contract extraction
Rewrite entire documentation sets	Update affected structured units and explanations
Multiple superseding briefs	Canonical brief and compact continuation
Agents rediscovering architecture	Repository ADRs and glossary
Every rule checked through AI	Deterministic linting and verification where possible
Independent worker for every task	Single-agent delivery where sufficient
Full source storage in Projects	Source bindings, fingerprints and references
Large MCP context payloads	Scoped context profiles
Separate Community development	Cloud-first delivery with justified shared changes

These safeguards should be included in the implementation’s engineering requirements, not left to individual agents to interpret.

36. Definition of success

This initiative should ultimately be judged by practical outcomes.

You should be able to open any major 876 application and answer:

* What does this application do, and what does it deliberately not do?
* What modules and features exist?
* What are its systems, services, packages and dependencies?
* How do its workflows and settings behave?
* Where is its data stored, and who owns it?
* What are its important architectural decisions and business rules?
* How does every public SDK method and API endpoint work?
* What has changed recently?
* What remains incomplete, defective, risky or unknown?
* What evidence demonstrates that it is ready for production?

The agent should be able to answer these questions using the same underlying records that you read.

The answers should be grounded in code, accepted requirements, decisions, tests and releases — not generated from speculation.

37. What I would keep explicitly out of scope

To prevent this initiative from becoming another never-ending platform expansion, I would defer:

* Building a separate AI coding harness or orchestration runtime.
* Rewriting the existing documentation engine.
* Building a dedicated graph database.
* Developing additional language SDKs simply to populate reference tabs.
* Requiring AI to document every private helper and insignificant function.
* Creating elaborate approval workflows for ordinary changes.
* Perfecting external commercial onboarding before internal use is reliable.
* Independent Community feature development.
* Resuming development on every parked ecosystem application.

There is a difference between comprehensive engineering knowledge and indiscriminate information collection.

We should capture what matters to understanding, maintaining and safely evolving the software.

38. Long-term vision for 876 Projects

There are several established software engineering ideas that this initiative brings together.

Established discipline	Application within Projects
Domain-Driven Design	Glossaries, domains and business concepts
Architectural Decision Records	Persistent engineering rationale
Software catalogs	Modules, systems, ownership and dependencies
Requirements traceability	Requirements connected to implementation and tests
Living documentation	Continuously maintained source-linked knowledge
Architecture fitness functions	Automated checks against architectural constraints
Knowledge graphs	Connected software and engineering records
Release engineering	Versioned behavior and deployment evidence
Engineering intelligence	Meaningful changes, risks and maturity

Individually, none of these are entirely new concepts. What makes them particularly relevant to AI-assisted development is the need to keep them synchronized while software is evolving at a much faster rate.

The continuous engineering lifecycle

Knowledge accumulates through every stage instead of being reconstructed after implementation.

I particularly like the idea that five years from now, if Invoice has grown into a mature financial application, you should still be able to trace its evolution back to its original domain model, early architectural decisions, first SDK contracts and initial business rules.

You should be able to understand why a particular part of the application works the way it does, even if the original AI model that implemented it no longer exists.

That is the kind of continuity I would want 876 Projects to provide.

And it is also why I would recommend implementing this initiative for Cloud first, using Invoice as the proving ground, rather than immediately trying to create a general-purpose commercial engineering platform.

Build the system that allows you to remain the knowledgeable owner of your software, even as AI increasingly performs the implementation.

That should become one of the defining principles of 876 Projects.
