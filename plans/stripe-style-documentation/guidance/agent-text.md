# Agent-facing text for Stripe-style documentation

The owner reviews and owns this wording. Text inside `text` fences is installed verbatim, at the place named above each block. Everything outside the fences explains it. Workers install it and never reword it (agent-delegation D18). If a fence does not fit its target (a length budget, a schema), the worker stops and reports. It does not shorten the text.

Targets:

- the guide `projects/progressive-docs` (seeded from `sdk/src/guidance/`; the code map gives the exact file);
- the guide `projects/process`;
- `compactDocsTemplate()` output;
- `docs_write` and `docs_check` result lines;
- the check messages in `docs.content-contracts.ts`.

---

## 1. Titles and menu labels (guide `projects/progressive-docs`, new section after "What counts as a feature")

```text
## Titles and menu labels

Write titles the way Stripe does. A reader scans the menu to find a task or a thing, never a file.

- Guides start with a verb, in sentence case: "Send invoice reminders", "Connect your Google account", "Add your logo to invoices".
- A page that explains how something behaves is "How <things> work" or a plain noun: "How invoice reminders work", "Execution rules".
- An API or SDK object is "The <Name> object": "The Invoice object".
- An API operation is "<Verb> a/an <noun>": "Create an invoice", "Retrieve an invoice", "List all invoices", "Send an invoice", "Void an invoice".
- An SDK method is "<Verb> <what>": "Create a client", "Update the customer's email address". Put the code name on the page, not in the title.
- Never put these in a title: an HTTP method (GET, POST), a path (/v1/…), a file or folder name, a code identifier, a word in capitals, or the words endpoint, route, router, controller, handler, service, evaluator, BFF, module or helper.
- Keep titles under 65 characters. If the title is longer than four words, also set sidebarLabel: 1 to 4 words, at most 35 characters ("API quickstart" for "Create and send your first invoice").
- One page per operation. If a page would cover several operations, write one page for each.

Examples:
  Wrong: "GET /api/delivery/fleet"              Right: "Retrieve fleet status"
  Wrong: "Execution rule evaluator"             Right: "How execution rules work"
  Wrong: "Sign-in methods and OIDC endpoints"   Right: "List sign-in methods", "Start an OIDC sign-in"
  Wrong: "Invoice reminder service"             Right: "Send invoice reminders" (guide), "How invoice reminders work" (rule)
```

## 2. Writing for readers (guide `projects/progressive-docs`, new section after §1)

```text
## Writing for readers

The reader may not read code. Write so they understand what the software does without opening it.

- Start every page with one sentence that says what it does or what the reader will do. Put it in summary. Do not repeat it in the body.
- Explain a term the first time you use it, in plain words.
- Say what happens, then why, then how. How it is built goes last, in the How it's built fields.
- Use present tense and "you". Describe the software as it is now, never what changed or which task changed it.
- Use real-looking values in examples: an invoice for JMD 25,000 due 1 March, not "amount: number".
- File paths, function names, schema code and permission keys go only in How it's built fields (sources, enforcedAt, thrownBy, formula, permission keys). Never put them in title, summary, purpose, rule or steps.
- Say which countries a rule applies to when it does not apply everywhere (regions).
- Never write a secret, token, password, real customer value or identifier. Use <YOUR_API_KEY> and example.com.
- If the code does something nobody decided, describe what it does and add an open question. Do not invent a reason.
```

## 3. Page shapes (installed per kind: returned by `compactDocsTemplate(kind, depth)` above the field list)

Each block is the skeleton the writer fills. `compactDocsTemplate` appends the kind's good and bad example (§4) and the checklist (§5).

### 3.1 `business-rule`

```text
Shape of a business-rule page:
# <What the rule is about, in sentence case>            e.g. "Overdue invoice reminders"
summary: <one sentence: what the rule does>
## Rule
<1–2 sentences, at most 45 words, plain English.>
## When it applies
- Triggered by: <action, event or schedule>
- Applies to: <which records or accounts>
- Not applied to: <exclusions>
## Worked example
<one setup sentence with real names, dates and amounts>, then a table: Date or step | What happens | Amount or status
## Cases and outcomes
Table: Condition | Outcome | Notes. One row for every branch the code takes.
## What the user sees
- Customer: <email, page or message they see>
- Your team: <status, badge or log in the app>
## What can go wrong
Table: Situation | What the system does | How to fix it
How it's built (fields, not prose): formula, inputs, enforcedAt, sources. Open questions go in openQuestions.
```

### 3.2 `workflow`

```text
Shape of a workflow page (Stripe's "How Invoicing works"):
# How <things> work
summary: <one sentence>
<two short paragraphs: what it is and the ways people use it>
## Lifecycle
1. <first state, in plain words>  2. <next>  …
## Statuses
Table: Status | What it means | What you can do
## Changes that are not allowed
Which moves between statuses are refused, and what cannot be edited after a status (for example: a paid invoice cannot go back to draft).
## Badges in the app
Labels the app shows that are worked out from a status rather than stored, such as "Overdue", and when each appears.
## <One section per status or stage>
What happens, what moves it on, which event or message it sends.
## Example
<a short story with real values>
## See also
```

### 3.3 `how-to`

```text
Shape of a guide:
# <Verb> <what>
summary: <one sentence: what the reader will have done>
## Before you begin          (only if something is needed first)
## Steps
1. <step>. When it can be done both in the app and with the API, give both: "In 876 <App>" and "With the API".
## What happens next
## When something goes wrong
Table: Problem | Why it happens | What to do
## Test it
How to try it without affecting real customers.
## See also
```

### 3.4 `integration`

```text
Shape of an integration page (connecting a third party such as Google):
# Connect <provider>      or      # <Provider> integration
summary: <one sentence: what connecting lets you do>
## What connecting does
## Limits
Sizes, counts, rates and expiry times, stated before anything else.
## Connect <provider>
Steps.
## Permissions we ask for
Table: Permission | Why we need it
## What we store
What is stored, where, how it is protected, who can read it, how long it is kept (dataHandling). Never values.
## Disconnect
What stops working and what keeps working after disconnecting.
## When the connection breaks
Table: Situation (expired, revoked, password changed, provider down, rate limited) | Is the outcome certain | What the system does | What the user sees | What to do
"Is the outcome certain" says whether the system knows the action failed, or must check before trying again.
## See also
```

### 3.5 `message` (new)

```text
Shape of a message page (one email, SMS or notification the product sends):
# <Message name>                         e.g. "Invoice reminder email"
summary: <one sentence: what it tells the recipient>
## When it is sent
## Who receives it
## Channel
Email, SMS, push or in-app, and the sending service (link its page).
## Contents
Subject and body outline, and a table of template variables: Variable | What it contains.
## Attachments
## Turn it on or off
The setting, its default, who can change it.
## Delivery statuses
Each status from sent to delivered, bounced or failed, what it means, and which ones the system cannot see.
## When delivery fails
Table: Situation (bounce, invalid number, provider error, opted out) | What the system does | What the user sees
## Sending twice
How a retry avoids sending the same message twice.
## Example
```

### 3.8 `permissions`

```text
Shape of a permissions page:
# <Area> roles and permissions
summary: <one sentence: who can do what in this area>
## What each role can do
Grid: one row per action, one column per role, a tick or a cross in each cell.
## Rules that always hold
For example: "An organization always has at least one owner."
## Which records each role reaches
How it's built (fields): where each permission is checked (enforcedAt), permission keys.
```

### 3.6 `endpoint`

```text
Shape of an API operation page:
# <Verb> a/an <noun>                     e.g. "Send an invoice"
summary: <one sentence: what the call does and when to use it>
auth: <one plain sentence: who can call it>, e.g. "Requires an API key with permission to send invoices."
params: every parameter with name, in (path, query, header, body), type, required, default, and one sentence of at least four words that says what it does. Nested parameters are nested. Each allowed value gets its own meaning.
responses: each status with its body; one example response copied from a real response or the contract.
errors: each error the call returns, with when it happens.
sideEffects: what else happens: events emitted, messages sent, records changed.
audience: public if callers outside this app use it; internal if only this app's own pages call it.
Never paste validation code (z.object, schemas) into prose. Describe each field instead.
```

### 3.7 `data-model` (object)

```text
Shape of an object page:
# The <Name> object
summary: <one sentence: what this object represents>
Attributes: name, type, nullable, and one to three sentences each. Say when the value changes and when it stops changing. Give each allowed value of a status or enum its own one-line meaning.
Example: one full object with realistic values.
```

## 4. Good and bad examples (appended by `compactDocsTemplate` for the kind)

```text
Good business-rule page:
# Overdue invoice reminders
summary: Sends the customer a reminder when an invoice is past its due date and still unpaid.
## Rule
When an open invoice is unpaid three days after its due date, 876 Invoice emails the customer a reminder, then again every seven days, up to three reminders.
## Worked example
Invoice INV-0042 for JMD 25,000 is due 1 March. It is unpaid on 4 March, so the first reminder goes out that morning. The customer pays JMD 10,000 on 6 March; the invoice is still open, so the second reminder goes out on 11 March for the remaining JMD 15,000.

Bad business-rule page (do not write like this):
# Reminder evaluator
## Rule observed in code
reminderService.evaluate() in apps/api/src/reminders/service.ts checks invoice.status === 'open' && dueDate < now() - 3d.
## Where it is enforced
apps/api/src/reminders/service.ts#evaluate
Why it is bad: the title names code, the rule is code, and file paths are in the reader's text. Put the path in enforcedAt.
```

```text
Good endpoint summary and parameter:
# Send an invoice
summary: Emails a finalized invoice to the customer, with its PDF attached.
params: invoice (path, string, required) — The ID of the invoice to send, such as inv_123.

Bad (do not write like this):
# POST /v1/invoices/:id/send
summary: Express handler that calls invoiceService.send(orgId, id) after z.object({ id: z.string() }) validation.
```

```text
Good guide title and first step:
# Send invoice reminders
1. In 876 Invoice, open Settings › Reminders and turn on Send reminders for overdue invoices.

Bad:
# Reminders configuration module
1. Set reminders.enabled in the organization_settings table.
```

## 5. Checklist before `docs_write` (appended by `compactDocsTemplate`, and repeated once in the `docs_check` result)

```text
Before you call docs_write, check each page:
1. The title follows "Titles and menu labels": no method, path, file or code name.
2. summary is one sentence that says what it does.
3. The body uses this kind's headings, in order, and leaves out empty ones.
4. No file path, function name, schema code or permission key outside the How it's built fields.
5. Every parameter, attribute and status value has a type and a sentence that explains it.
6. There is a worked example with realistic values.
7. Rules say which countries they apply to when not all.
8. No secrets, tokens or real customer data.
```

## 6. Planning the pages (guide `projects/process`, section "Documentation"; and the Plan and Brief templates' documentation section)

```text
## Documentation

Decide the pages before the code. In the plan's Documentation section, list each page the work will add or change:

| Page title | Kind | Menu label | Doc set | Group | New or update |

Use "Titles and menu labels" for the title. Put each page in the Project whose code it describes, and link to pages in other Projects instead of copying them. Copy the rows a worker owns into its Brief. The worker writes those pages after its code works, then runs docs_check.

Authentication, permissions, secrets, money, customer emails and messages, and connections to other services: the orchestrator writes or reviews the "How it works", rule and integration pages for these after reading the code.
```

## 7. Where a page lives (guide `projects/progressive-docs`, section "Where a page lives", replacing the D30 text's last paragraph only where it overlaps)

```text
## Where a page lives

A page lives in the Project whose repository holds its code.
- An app, service or library that deploys or publishes on its own has its own Project. An SDK lives in the Project of the service it calls.
- A feature, screen, email, reminder or rule is a page in its owner's Project, never a new Project.
- Sending email and SMS belongs to 876 Communications; generating PDFs to 876 Documents; files and logos to 876 Storage. 876 Invoice's pages link to those pages instead of explaining them again.
- Work that spans several Projects is one Goal with an Issue in each Project.
- Never create a Project. If you find a new app or service that ships on its own, say so in your report.

An API reference lists only what callers outside the app can call. Routes that only the app's own pages call are documented under For maintainers, with audience: internal.
```

## 8. Check messages (`lintDocsUnit`, D09)

Rule ids, conditions and the remaining messages follow report C §3.3. These five are installed verbatim, with `{…}` filled in:

```text
DW-06e  Title "{title}" names an HTTP method or path. Title the page by what it does, for example "Retrieve fleet status", and keep the method and path in the method and path fields.
DW-06   Title "{title}" does not match the shape for a {kind} page. {kindRule} For example: "{example}".
DW-08   {section} contains code or a file reference ("{match}"). Readers may not read code. Describe what it does in words, and put "{match}" in sources, enforcedAt or thrownBy.
DW-11   Heading "{heading}" is not one of this page kind's headings: {allowed}. Move the text under the closest of them.
DW-02   This looks like a secret ("{prefix}…"). Replace it with a placeholder such as <YOUR_API_KEY>. Never write real credentials in documentation.
```

The escalation line after two failed writes of the same unit:

```text
This page failed the documentation checks twice. Fix what you can, keep the page as written, and ask your orchestrator to review it in your report.
```
