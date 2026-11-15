# Documentation standard

This file pins the terms, the page kinds, the depth levels and the page templates of Progressive Docs. Text inside `text` fences is installed verbatim. Everything else explains it.

Software terms (Application, Product Area, Subsystem, Software Feature, Code Module and the rest) are pinned in `plans/software-definitions-and-planning-defaults/guidance/definitions.md` and are not repeated here.

## 1. What Stripe's documentation does, and what this standard adds

| Stripe does this | Progressive Docs equivalent |
| ---------------- | --------------------------- |
| Two bodies of writing: guides that explain a task, and a reference that states every contract | The feature page, and the reference pages reached from it (§2) |
| Every reference page has the same shape: the object, its attributes, each method, an example | One template per page kind, with described fields (§6) |
| A guide starts with what you can do, in plain language | Every guide page starts with "In plain words" (§6.1) |
| Lifecycle and flow diagrams | Workflow pages with a sequence or state exhibit |
| Error codes with causes and what to do | `error` pages |
| "Test your integration" | The feature field `checkItWorks` |
| A changelog | The generated "What changed" view (§3) |
| Quickstarts | The `quickstart` page kind |

Stripe documents a product for people outside it. An owner who did not write the code needs five more things, and this standard adds them:

| Addition | What it answers |
| -------- | --------------- |
| System map | What applications, services and SDKs exist, and what depends on what |
| Why | Which Decision made it this way, and what was considered |
| Trust | Is this page still true: where it came from, when it was last checked against the code, what could not be confirmed |
| Undecided | Where the code makes a choice nobody decided |
| Coverage | What is documented, what is a stub, what is still dark |

## 2. How documentation is organized

Readers navigate the way Stripe's documentation is navigated (D27): the Docs hub lists products (each Application, Service or Package under a Project's anchor Application), and every product shows the same doc sets: Overview, Get started, Guides, Knowledge base, its reference sets, and Changelog. A page's doc set comes from its kind (the table is `DOCS_SETS`, D27). Inside Guides and Knowledge base, pages are grouped by Product Area; inside a reference set, by resource (D28). Agents still choose page kinds, never doc sets, and nothing stores a doc set (D01 as amended). Understanding of a feature starts at its feature page in the Knowledge base; everything more detailed is a link from it.

### 2.1 Three questions (install verbatim into the guide `projects/progressive-docs`)

```text
## What it does, the rules it follows, how it is built

Keep three kinds of statement apart. Each has one home.

- **What it does** is functionality: what someone can do and what happens when they do. It goes on the feature page (and the screen's page). Test: a user can see it without knowing a rule exists.
- **The rules it follows** is business logic: what decides the outcome, that a person could have decided differently. Each rule gets its own Business Rule page. Test: change the rule and the feature still exists, but its outcome differs. Product rules count: "what happens when part of the selection is already bold" is a rule just as "how a late fee is calculated" is.
- **How it is built** is mechanism: the subsystem, the workflow, the data and the interfaces. Test: replace it and neither the feature nor the rule changes.

A feature page states what it does, names each rule in one sentence with a link, and names the mechanism with a link. It never contains a rule's formula or a mechanism's steps. Features that share a mechanism each get their own short page and link to the same subsystem; the mechanism is written once.
```

### 2.2 The interface depends on the kind of software (install the table verbatim into the same guide, under the heading `## Interfaces by kind of software`)

```text
Features, rules, workflows, subsystems and data models are documented the same way in every technology. Only the interface pages differ.

| Kind of software | Interface pages |
|---|---|
| Web or mobile application | ui-surface for each screen; endpoint for its own routes |
| Service or API | endpoint, event |
| SDK with resources and methods | sdk-resource, sdk-method |
| Library of plain functions, such as C headers | symbol, one per public function or type |
| UI kit | component |
| Command-line tool | cli-command |
| Firmware, embedded or game engine | symbol for the public interface; integration for each hardware or engine boundary; config |
| Data pipeline | job, data-model |

A register map or a memory layout is a Data Model. A hardware peripheral is an External Integration. An interrupt handler is a Worker or Job.
```

## 3. Generated views (never written by an agent)

| View | Shows | Built from |
| ---- | ----- | ---------- |
| Docs hub | Every Project the reader can read with its products, their doc sets and a Reference row (D27); the System map sits at its top | the Software map and `DOCS_SETS` |
| System map | Every Application the reader can see across Projects, its Services and Packages, and the relations between them | the Software map and cross-Project relations |
| What changed | For one Application: completed Runs, newest first, each with its outcome, its "How it works now" text, the pages it changed and the Decisions it made | Runs, Execution Reports, page revisions, Decisions |
| Undecided | Every Business Rule with status `undefined` and every open question on a page | page fields |
| Coverage (Maintain only, D31) | Per product and doc set: pages that are up to date, out of date, not written or awaiting approval at the organization's depth | pages and the gaps computation (Phase 8c; readiness until then) |
| Glossary | Every `concept` page and every vocabulary term, alphabetically | pages and the SDK vocabularies |

## 4. Modes, audiences and statuses (install verbatim as descriptions)

The keys exist today and do not change.

```text
overview: Orients a newcomer: what this is, who uses it, what it does.
tutorial: Teaches by doing one first task from start to finish.
how-to: Gets one known task done, step by step.
reference: States exact facts to look up: fields, parameters, values.
explanation: Explains how and why something works.
runbook: Says how to operate or recover something.
architecture: Explains the structure and the choices behind it.
```

```text
user: Uses the product.
developer: Builds on it or changes it.
operator: Runs it in production.
administrator: Sets it up for an organization.
internal: The team that owns it.
```

```text
stub: The page exists and its source is mapped; nothing has been written.
draft: Written by an agent; not yet checked against merged code.
verified: Checked against the merged code it describes.
stale: The code it describes changed after it was last verified.
```

```text
observed: Read directly from the code.
inferred: Concluded from indirect evidence; say what is unknown.
```

```text
specified: A person stated or approved it. Name the Decision.
observed: Read from code; no person stated it.
undefined: The code makes a choice nobody decided.
```

Entity documentation depth:

```text
stub: Mapped; no page has content.
outline: The overview is written; detail pages are missing or stubs.
documented: Every page the organization's depth requires exists and none is a stub or stale.
```

## 5. Depth levels

One organization preference, `docs.depth`, decides how much is required. A lower level never forbids writing more.

```text
basic: Basic | Know what each feature does. Feature pages and overviews, in plain words.
standard: Standard | Know how it works and what its contracts are. Adds rules, workflows that the change touches, and every interface.
extensive: Extensive | Understand the software without reading its code. Adds screens, permissions, quickstarts, runbooks, examples and diagrams, with every field filled.
```

| | `basic` | `standard` | `extensive` |
| - | ------- | ---------- | ----------- |
| Pages required when code changes | `overview` for a new application or package; `feature` for a delivered Feature Issue or changed feature source | basic, plus every interface (`endpoint`, `sdk-resource`, `sdk-method`, `data-model`, `event`, `cli-command`) and `business-rule`, `job`, `integration`, `config`, `error` | standard, plus `workflow` for a feature whose steps cross more than one part, `ui-surface` for a changed screen, `permissions` when an access check changes, `quickstart` for a package, `runbook` for a service |
| Fields required on a page | fields marked `basic` | fields marked `basic` and `standard` | every field |
| Exhibits | none required | none required | one, where the template lists one |
| A page missing required fields | does not resolve its requirement | same | same |

Each template field carries the lowest level at which it is required (§6). On reference-layer templates not listed in §6, every field is `standard` and every field named `example` or `examples` is `extensive`.

## 6. Templates

Field lines are `name: type | level | description`. The description is installed verbatim.

### 6.1 `feature` (mode `explanation`; replaces the current template)

```text
purpose: string | basic | What this lets someone do, in two to five sentences that a person who does not read code can follow. No file names, function names or jargon.
actors: string[] | basic | Who uses it: roles, apps or systems.
entryPoints: {type,label,source}[] | basic | Every way to start it. type is screen, menu, shortcut, gesture, endpoint, sdk, command, event or schedule. label is what the user sees or the caller writes. source is the path or path#symbol.
behaviour: string[] | basic | What it does, one observable statement each, as the code does it today.
preconditions: string[] | standard | What must be true first: a product module switched on, a permission, a plan, an earlier step, a state of the data.
options: {name,values,default,effect}[] | standard | Every choice the user or caller can make, and what each one changes.
effects: string[] | standard | What is different afterwards: records written or changed, events emitted, messages sent, files stored.
businessRules: string[] | standard | Unit keys of the business-rule pages this feature applies.
permissions: string[] | standard | Who may use it, by role or permission name, and the path#symbol that checks it.
failures: {when,whatHappens}[] | standard | Each way it can fail, and what the user or caller sees.
dependsOn: string[] | standard | Entity or unit keys of the subsystems, services, SDKs, integrations and data models it uses.
limits: string[] | standard | Known limits, unsupported cases and anything you could not confirm.
variants: {name,difference}[] | extensive | Named variations of the same capability and how each differs. A variation with its own entry point and its own rules is a separate feature.
related: string[] | extensive | Unit keys of the features people use with it or confuse it with.
checkItWorks: string[] | extensive | Steps a person can follow by hand to see it working, and what they should see at the end.
examples: {situation,result}[] | extensive | Concrete cases, including one unusual case.
```

Sections: `In plain words`, `How to use it`, `How it works`, `Options`, `Rules`, `What it changes`, `When it fails`, `Limits`, `Check it works`, `Related`.
Purpose: `A reader learns what the feature does, how to use it and how it works without reading its code.`
Exhibits: `diagram.flow`, `explainer.steps`, `model.scenarios`.

### 6.2 `overview` (mode `overview`; replaces the current template, whose fields have no descriptions)

```text
purpose: string | basic | What this is and why it exists, in two to five sentences that a person who does not read code can follow.
users: string[] | basic | Who uses it: kinds of people, other applications, or other code.
capabilities: string[] | basic | What it can do, one line each, naming the product area, feature or resource page where one exists.
parts: string[] | standard | Entity keys of what it is made of. For an application: its product areas, services and packages.
dependsOn: string[] | standard | Entity keys of what it needs in order to work, including software in other Projects.
ownsData: string[] | standard | Data models it is the only writer of.
quickstart: string | standard | The shortest way to run or use it, or the unit key of its quickstart page.
boundaries: string[] | standard | What it deliberately does not do, and what does that instead.
status: string | extensive | How mature it is: in production, internal only, frozen or planned, and what is known to be incomplete.
```

Sections: `In plain words`, `Who uses it`, `What it does`, `What it is made of`, `What it depends on`, `Quickstart`, `Boundaries`.
Purpose: `A newcomer knows what this is, who it is for and where to read next.`

### 6.3 `architecture` (mode `architecture`; replaces the current template)

```text
context: string | standard | Where it sits: who calls it and what it calls, in plain sentences.
containers: {name,kind,entityKey,responsibility}[] | standard | Each runtime part and the one thing it is responsible for.
dependencies: {name,entityKey,why}[] | standard | Each dependency and why it is needed.
dataFlow: string | standard | How a typical request or piece of data moves through the parts, step by step.
constraints: string[] | standard | Rules the structure must keep, such as what may call what.
dataOwnership: {model,owner}[] | extensive | The only writer of each data model.
decisions: string[] | extensive | Identifiers of the Decisions that shaped this structure.
```

Sections: `Context`, `Parts`, `Data flow`, `Data ownership`, `Constraints`.
Purpose: `A reader knows the parts, what each is responsible for, and how data moves between them.`
Exhibits: `diagram.flow`, `diagram.sequence`.

### 6.4 `ui-surface` (mode `explanation`; new)

```text
purpose: string | basic | What a person does on this screen, in plain words.
route: string | basic | Where it is: the URL pattern, menu path or window, and the source path of the screen.
audience: string[] | basic | Who sees it, by role or permission.
regions: {name,shows}[] | standard | Each part of the screen and what it shows.
actions: {control,does,feature}[] | standard | Each button, menu item, shortcut or gesture, what it does, and the unit key of the feature it starts.
states: {state,shows}[] | standard | What the screen shows when it is empty, loading, failed, read-only and full.
dataShown: string[] | extensive | Data models or resources the screen reads.
screenshots: string[] | extensive | Paths of reference images, each named for the state it shows.
```

Sections: `What it is for`, `Layout`, `Actions`, `States`.
Purpose: `A reader can picture the screen and knows what every control does.`
Entity: creates a `ui-surface` entity when none owns the source.

### 6.5 `permissions` (mode `reference`; new)

```text
subject: string | standard | What is protected: an application, a product area or a resource.
roles: {name,description}[] | standard | Each role or kind of caller that exists.
grants: {permission,roles,allows}[] | standard | Each permission, the roles that hold it and what it allows.
dataScope: string | standard | Which records each role can reach: its own, one organization's, or every organization's.
enforcedAt: string[] | standard | Every path#symbol that checks a permission.
notEnforced: string[] | extensive | Places that only hide something in the interface without a check on the server.
```

Sections: `Roles`, `Permissions`, `Data scope`, `Where it is enforced`.
Purpose: `A reader knows who can do what, and where that is checked.`
Entity: attaches to the owner.

### 6.6 `runbook` (mode `runbook`; new)

```text
service: string | standard | Entity key of the service or worker this is for.
deploy: string[] | standard | How a change reaches production, step by step, and how to confirm which version is running.
rollback: string[] | standard | How to return to the previous version.
health: {check,healthy}[] | standard | How to tell it is working.
dependencies: string[] | standard | What must be running for it to work, and what breaks when each is down.
config: string[] | standard | Names of the config keys it needs. Never a value.
failures: {symptom,cause,fix}[] | extensive | Incidents that have happened and how each was resolved.
```

Sections: `Deploy`, `Roll back`, `Health`, `Known failures`.
Purpose: `Someone who did not build it can deploy it, check it and recover it.`
Entity: attaches to the owner.

### 6.7 `quickstart` (mode `tutorial`; new)

```text
goal: string | standard | What the reader will have working at the end.
prerequisites: string[] | standard | What they need before they start.
steps: {title,instruction,code}[] | standard | Each step in order, with code that runs as written.
result: string | standard | What they see when it worked.
next: string[] | extensive | Unit keys of the pages to read next.
```

Sections: `Before you begin`, `Steps`, `Result`, `Next`.
Purpose: `A reader gets one real result in a few minutes.`
Entity: attaches to the owner.

### 6.8 `workflow`, `business-rule`, `integration`, `sdk-resource`, `sdk-method`

Their fields and descriptions stay as they are. Levels: every field is `standard`, except `sdk-method.examples`, `sdk-method.since`, `business-rule.edgeCases` and `workflow.idempotency`, which are `extensive`. `workflow` and `business-rule` gain one field each, first in the list:

```text
purpose: string | standard | What this is for, in two to five sentences that a person who does not read code can follow.
```

and a first section `In plain words`.

### 6.9 Remaining templates

The fields keep their current names and types from `DOCS_TEMPLATES`; levels and descriptions follow below.

#### `module`

```text
purpose: string | standard | What this module is responsible for, in plain words.
entryPoints: string[] | standard | The public paths or symbols through which other code starts work in this module.
dependencies: string[] | standard | The modules, packages or services this module calls or imports to do its work.
exports: string[] | standard | The functions, types and values this module makes available to other code.
invariants: string[] | standard | Conditions this module keeps true before and after its operations.
```

#### `endpoint`

```text
method: string | standard | The HTTP method callers use for this route.
path: string | standard | The route's URL pattern, including any path placeholders.
auth: string | standard | The credential type and how callers supply it, or that the route is public.
permissions: string[] | standard | The exact permissions or roles the credential needs, with an empty list for a public route.
dataScope: string | standard | Which records one call can reach and who may reach records across organizations.
params: {name,in,type,required,default,description}[] | standard | Every parameter, where it is sent, its type, whether it is needed, its default and what it means.
requestBody: schema | standard | The accepted body shape, including field types and validation rules, or that no body is accepted.
responses: {status:schema} | standard | Each HTTP response status and the body shape returned with it.
errors: string[] | standard | The error codes this route can return and the conditions that cause each one.
sideEffects: string[] | standard | Records changed, events emitted or other work started by a successful call.
example: string | extensive | A complete request and its response using safe sample values.
```

#### `data-model`

```text
name: string | standard | The model's name as it appears in its schema or storage definition.
fields: {name,type,required,default}[] | standard | Every stored field, its type, whether it is needed and its default value.
relations: object[] | standard | Each link to another model, including the linking fields and whether it connects one or many records.
indexes: string[] | standard | Each index, the fields it covers and whether it enforces uniqueness.
constraints: string[] | standard | The checks that limit valid records, including uniqueness, allowed values and deletion rules.
```

#### `symbol`

```text
signature: string | standard | The exact public declaration of the function, type or value.
parameters: object[] | standard | Every accepted argument or type parameter, with its name, type, meaning and any default.
returns: string | standard | The return type and what the returned value means, or that nothing is returned.
throws: string[] | standard | Each error the symbol can raise and the condition that causes it.
example: string | extensive | A runnable use of the symbol with the expected result.
```

#### `component`

```text
import: string | standard | The import statement consumers use to access this component.
props: {name,type,default,required}[] | standard | Every accepted property, its type, its default and whether callers need to supply it.
parts: string[] | standard | The named parts consumers can compose, replace or style and what each part does.
variants: object[] | standard | The supported appearance or behaviour choices, their accepted values and their defaults.
a11y: {role,keys} | standard | The accessibility role and the keyboard controls the component supports.
utilities: {class,css}[] | standard | The styling classes supplied for this component and the CSS each applies.
```

#### `cli-command`

```text
usage: string | standard | The command syntax, showing its subcommands and which arguments or flags are optional.
args: object[] | standard | Every positional argument in order, with its meaning, type and whether it is needed.
flags: {long,short,type,default,env}[] | standard | Every flag's long and short names, value type, default and matching environment variable.
exitCodes: {code:meaning} | standard | Each exit code and what it tells the caller about the result.
env: object[] | standard | Environment variables the command reads, what each controls and any defaults, without secret values.
```

#### `config`

```text
keys: {name,type,default,required,secret,scope,description}[] | standard | Every configuration key, its type, default, whether it is needed or secret, where it applies and what it controls, without secret values.
```

#### `error`

```text
code: string | standard | The stable error code callers use to identify this failure.
namespace: string | standard | The service or error family that owns this code.
status: number | standard | The HTTP status returned for this error, or that no HTTP status applies.
meaning: string | standard | What went wrong, in words the person receiving the error can understand.
causes: string[] | standard | The inputs, states or external failures that can produce this error.
resolution: string[] | standard | Actions the caller or operator can take to resolve the cause.
thrownBy: string[] | standard | The paths or path#symbol locations that raise this error.
retryable: boolean | standard | Whether the same operation can succeed on retry without changing the request or fixing the cause first.
```

#### `event`

```text
name: string | standard | The exact event name or topic used by producers and consumers.
payload: schema | standard | The message body shape, including field types and which fields can be absent.
producer: string | standard | The service or module that emits the event and when it emits it.
consumers: string[] | standard | The services or modules that handle the event and what each does with it.
delivery: string | standard | How the event reaches consumers, including delivery guarantees, retries and possible duplicates.
ordering: string | standard | Whether events arrive in order and the key or boundary within which that order holds.
example: string | extensive | A complete sample event with safe values that match the payload schema.
```

#### `job`

```text
trigger: string | standard | The schedule, event or manual action that starts the job.
inputs: schema | standard | The input data the job accepts, including field types and which fields are needed.
outputs: schema | standard | The result data the job produces, or that it produces no result data.
retries: string | standard | Which failures are retried, how long it waits and how many attempts it makes.
idempotency: string | standard | What happens if the same work runs again and how duplicate effects are prevented, if at all.
failureRecovery: string | standard | How failed work is detected, recovered or replayed and when an operator needs to act.
```

#### `concept`

```text
definition: string | standard | What this term means in this product, in plain words.
invariants: string[] | standard | Statements that always hold true for this concept in the product.
relationships: string[] | standard | How this concept relates to other named concepts, with links to their pages where available.
examples: string[] | extensive | Concrete situations that show the concept and distinguish it from similar ideas.
```

#### `how-to`

```text
goal: string | standard | The task the reader will complete and the result they will have.
prerequisites: string[] | standard | The access, tools, configuration and starting state the reader needs before beginning.
steps: string[] | standard | Actions to perform in order, naming the controls or commands the reader uses.
verification: string | standard | How the reader checks that the task succeeded and what they should see.
troubleshooting: string[] | standard | Likely problems during the task, how to recognize them and what to do about each.
```

#### `decision`

```text
status: string | standard | Whether the decision is proposed, accepted, rejected or superseded, naming its replacement when there is one.
context: string | standard | The problem, circumstances and constraints that led to the decision.
decision: string | standard | The choice that was made, why it was chosen and the identifier of the recorded Decision.
consequences: string[] | standard | The benefits, costs and limits that follow from this choice.
alternatives: string[] | standard | Other choices considered and why each was set aside.
```

#### `metric`

```text
key: string | standard | The metric's stable key as used by code and dashboards.
owner: string | standard | The service or subsystem that defines and computes the metric.
category: string | standard | The group under which readers find this metric in the catalog.
unit: string | standard | The unit of measurement, including the time unit for durations or the currency rule for money.
dataScope: string | standard | Whether the metric covers one organization, all organizations or both.
definition: string | standard | What the metric counts or measures, including what it excludes.
source: string | standard | The path or path#symbol that defines the metric.
```

#### `analytics-report`

```text
key: string | standard | The report's stable key as used by callers and the report catalog.
owner: string | standard | The service or subsystem that defines and runs the report.
category: string | standard | The group under which readers find this report in the catalog.
dataScope: string | standard | Whether the report covers one organization, all organizations or both.
columns: {name,type,description}[] | standard | Every output column in order, with its name, type and meaning.
filters: {name,type,description}[] | standard | Every filter a caller can supply, with its name, type and what it includes or excludes.
definition: string | standard | The question this report answers, in one plain sentence.
source: string | standard | The path or path#symbol that defines the report.
```

Kinds not yet reached: none.

## 7. What is a feature (install verbatim into the guide `projects/progressive-docs`)

```text
## What counts as a feature

A Software Feature is something a person would name and can start. It passes three tests:

1. **Name.** People who use the product have a word for it: Copy, Crop, Create an invoice.
2. **Entry point.** There is at least one way to start it: a screen, a menu item, a shortcut, an endpoint, a command.
3. **Result.** Something observable is different afterwards.

Then place what you found:

- A choice inside it (a crop ratio, "delete cropped pixels") is an **option** on the feature page.
- A named variation (Copy formatting, Copy as picture) is a **variant** on the feature page. It becomes its own feature only when it has its own entry point and its own rules.
- The machinery behind it (the clipboard, the canvas engine, the ranking algorithm) is a **Subsystem**. Several features rely on one subsystem; the feature page links to it and does not explain it.
- The sequence it runs is a **Workflow** page when the steps cross more than one part.
- A policy it applies (what is copied when nothing is selected, the smallest allowed crop) is a **Business Rule** page.
- The screen it lives on is a **UI Surface** page.

One page per feature. Never one page per function, per file or per button.
```

## 8. Worked examples

### Bold, Italic and Underline, in a word processor

```
Application: Word processor
└─ Product Area: Formatting
   ├─ Software Feature: Bold                  ← what it does
   │    entry points   shortcut Ctrl+B; ribbon button B; Font dialog
   │    behaviour      the selected text becomes bold; with no selection, the next typed text is bold
   │    rules          → Business Rule: Toggling a selection that is only partly formatted
   │                   → Business Rule: What a format applies to when nothing is selected
   │    effects        the bold property is set on each run of text in the selection; one undo step
   │    depends on     → Subsystem: Character formatting
   │    check it works select a word, press Ctrl+B, the word is bold and the B button is lit
   ├─ Software Feature: Italic                same shape; links the same two rules and the same subsystem
   └─ Software Feature: Underline             same, plus options: style (single, double, dotted) and colour
Business Rule: Toggling a selection that is only partly formatted      ← the rule, written once
     rule      If any part of the selection lacks the format, the whole selection gets it; only if all of it has the format is it removed.
     status    specified, by Decision D-12
Subsystem: Character formatting               ← the mechanism, written once
   ├─ Workflow: Apply a character format to a selection
   └─ Data Model: Text run properties
```

Three short feature pages, two rule pages, one subsystem. Nobody has to read the subsystem to know what Bold does.

### Copy, in a word processor

```
Application: Word processor
└─ Product Area: Editing
   ├─ Software Feature: Copy                  ← one feature page
   │    entry points   shortcut Ctrl+C; menu Edit > Copy; context menu Copy; toolbar button
   │    options        none
   │    variants       Copy formatting (own shortcut and own rules → separate feature)
   │    effects        clipboard holds the selection as plain text, rich text and HTML
   │    rules          → Business Rule: What is copied when nothing is selected
   │    failures       selection too large; protected document
   │    depends on     → Subsystem: Clipboard
   │    check it works select a sentence, press Ctrl+C, paste into a plain-text editor
   ├─ Software Feature: Paste
   └─ Software Feature: Copy formatting
Subsystem: Clipboard                          ← the mechanism; Copy, Cut and Paste all rely on it
   ├─ Workflow: Put a selection on the clipboard
   ├─ Data Model: Clipboard entry
   └─ External Integration: Operating system clipboard
```

### Crop, in an image editor

```
Application: Image editor
└─ Product Area: Transform
   └─ Software Feature: Crop
        entry points   toolbar Crop tool; shortcut C; menu Image > Crop
        options        aspect ratio (free, original, fixed); straighten; delete cropped pixels (default on); fill mode
        behaviour      a crop box appears; dragging handles resizes it; Enter applies; Escape cancels
        effects        canvas size changes; every layer is clipped or offset; one history step is added
        rules          → Business Rule: Smallest allowed crop
                       → Business Rule: What happens to pixels outside the crop
        failures       locked layer; linked smart object
        depends on     → Subsystem: Canvas engine; → Subsystem: History
        variants       Perspective crop (own tool and own rules → separate feature)
     UI Surface: Crop options bar             ← the controls, one page
Subsystem: Canvas engine
   └─ Workflow: Apply a crop                   ← box → validate → resize canvas → transform layers → record history
```

### Firmware in C

```
Application: Sensor node firmware
├─ Product Area: Power
│  └─ Software Feature: Enter low-power mode
│       entry points   command over the serial link; inactivity timer
│       rules          → Business Rule: How long without activity before sleeping
│       depends on     → Subsystem: Power management
├─ Subsystem: Power management
│  ├─ Workflow: Go to sleep and wake
│  ├─ Data Model: Power control register map
│  └─ External Integration: Voltage regulator
├─ Worker or Job: Timer interrupt handler
└─ Package: Driver library
   └─ symbol pages: power_enter_sleep(), power_set_wake_source()   signature, parameters, returns, errors, example
```

The feature, the rule and the workflow read exactly as they would in a web application. Only the interface is different: `symbol` pages for functions in a header, not endpoints.

### An HTTP API, in the style of Stripe's reference

```
Service: billing-api
└─ API Resource: invoices                     ← one entity
   ├─ endpoint page: List invoices            generated from OpenAPI; the agent adds purpose, side effects and an example
   ├─ endpoint page: Create an invoice
   └─ endpoint page: Retrieve an invoice
   Each page: description, parameters with types and errors in the centre; the call, an example request and its response on the right.
   error pages                                 generated from the error registry
   permissions page: Who can read invoices
```

### An SDK

```
Package: @876/billing                          consumes → Service: billing-api
├─ overview page                               what it is for, who imports it, what it covers
├─ quickstart page                             install, create a client, make one call, see the result
├─ API Resource: customers
│  ├─ sdk-resource page: The Customer object   every attribute with its type and meaning
│  ├─ sdk-method page: customers.create        signature, parameters, returns, errors, example
│  └─ sdk-method page: customers.list
└─ error pages
Signatures, parameters and types are generated from the package's type declarations. The agent writes purpose, behaviour and examples.
```
