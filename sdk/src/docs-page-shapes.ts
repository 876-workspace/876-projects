import type { DocsUnitKind } from './docs-templates.js'

// Installed verbatim from the stripe-style-documentation guidance in 876 Projects
// §3 (page shapes), §4 (good and bad examples) and §5 (checklist). The owner
// owns this wording (agent-delegation D18): change it there first, never here.

/** The skeleton a writer fills for a kind (§3), when the kind has one. */
export const DOCS_PAGE_SHAPES: Partial<Record<DocsUnitKind, string>> = {
  'business-rule': `Shape of a business-rule page:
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
How it's built (fields, not prose): formula, inputs, enforcedAt, sources. Open questions go in openQuestions.`,
  workflow: `Shape of a workflow page (Stripe's "How Invoicing works"):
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
## See also`,
  'how-to': `Shape of a guide:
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
## See also`,
  integration: `Shape of an integration page (connecting a third party such as Google):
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
## See also`,
  message: `Shape of a message page (one email, SMS or notification the product sends):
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
## Example`,
  permissions: `Shape of a permissions page:
# <Area> roles and permissions
summary: <one sentence: who can do what in this area>
## What each role can do
Grid: one row per action, one column per role, a tick or a cross in each cell.
## Rules that always hold
For example: "An organization always has at least one owner."
## Which records each role reaches
How it's built (fields): where each permission is checked (enforcedAt), permission keys.`,
  endpoint: `Shape of an API operation page:
# <Verb> a/an <noun>                     e.g. "Send an invoice"
summary: <one sentence: what the call does and when to use it>
auth: <one plain sentence: who can call it>, e.g. "Requires an API key with permission to send invoices."
params: every parameter with name, in (path, query, header, body), type, required, default, and one sentence of at least four words that says what it does. Nested parameters are nested. Each allowed value gets its own meaning.
responses: each status with its body; one example response copied from a real response or the contract.
errors: each error the call returns, with when it happens.
sideEffects: what else happens: events emitted, messages sent, records changed.
idempotency: whether a retry with the same Idempotency-Key repeats the effect, or that the call is safe to retry, or leave it out when the API has no idempotency.
audience: public if callers outside this app use it; internal if only this app's own pages call it.
Never paste validation code (z.object, schemas) into prose. Describe each field instead.`,
  'sdk-method': `Shape of an SDK method page:
# <client.resource.method>               e.g. "client.issues.list"
summary: <one sentence: what the call does>
signature: the exact exported signature.
parameters: every parameter with name, type (naming the exported type), required and default.
returns: the resolved return type, and delivery: object, envelope, thrown-error or discriminated-result.
errors: each error code with when it happens.
endpoint: the unit key of the endpoint the method calls.
examples: a TypeScript example first.`,
  type: `Shape of a type page:
# <TypeName>                             e.g. "IssueCreateInput"
summary: <one sentence: what values of this type represent>
typeKind: interface, alias, enum, union or class.
properties: each property with its exact type, whether it is optional, whether it can be null, and what it means.
members: each enum value or union variant with its meaning; discriminator names the property that tells variants apart.`,
  'data-model': `Shape of an object page:
# The <Name> object
summary: <one sentence: what this object represents>
Attributes: name, type, nullable, and one to three sentences each. Say when the value changes and when it stops changing. Give each allowed value of a status or enum its own one-line meaning.
Example: one full object with realistic values.`,
}

/** One good and one bad page for a kind (§4), when the kind has one. */
export const DOCS_PAGE_EXAMPLES: Partial<Record<DocsUnitKind, string>> = {
  'business-rule': `Good business-rule page:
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
Why it is bad: the title names code, the rule is code, and file paths are in the reader's text. Put the path in enforcedAt.`,
  endpoint: `Good endpoint summary and parameter:
# Send an invoice
summary: Emails a finalized invoice to the customer, with its PDF attached.
params: invoice (path, string, required) — The ID of the invoice to send, such as inv_123.

Bad (do not write like this):
# POST /v1/invoices/:id/send
summary: Express handler that calls invoiceService.send(orgId, id) after z.object({ id: z.string() }) validation.`,
  'how-to': `Good guide title and first step:
# Send invoice reminders
1. In 876 Invoice, open Settings › Reminders and turn on Send reminders for overdue invoices.

Bad:
# Reminders configuration module
1. Set reminders.enabled in the organization_settings table.`,
}

/** The checklist before the docs.write workflow (§5). */
export const DOCS_WRITE_CHECKLIST = `Before you call the docs.write workflow, check each page:
1. The title follows "Titles and menu labels": no method, path, file or code name.
2. summary is one sentence that says what it does.
3. The body uses this kind's headings, in order, and leaves out empty ones.
4. No file path, function name, schema code or permission key outside the How it's built fields.
5. Every parameter, attribute and status value has a type and a sentence that explains it.
6. There is a worked example with realistic values.
7. Rules say which countries they apply to when not all.
8. No secrets, tokens or real customer data.`
