# Smart Data Dictionary: user guide

How to model an application with Smart Data Dictionary: its data, behaviour, rules and business cases.

## Contents

1. [What a model is made of](#what-a-model-is-made-of)
2. [Getting started](#getting-started)
3. [Navigation](#navigation)
4. [Packages](#packages)
5. [Entities](#entities)
6. [Attributes and relationships](#attributes-and-relationships)
7. [Stereotypes and profiles](#stereotypes-and-profiles)
8. [Rules and integrity](#rules-and-integrity)
9. [State Machines](#state-machines)
10. [Cases](#cases)
11. [Version Control](#version-control)
12. [Visualization](#visualization)
13. [Quality](#quality)
14. [Search](#search)
15. [Hiding and styling model elements](#hiding-and-styling-model-elements)
16. [Import, export and reverse-engineering](#import-export-and-reverse-engineering)
17. [AI assistant](#ai-assistant)
18. [Running Generated SQL](#running-generated-sql)
19. [Troubleshooting](#troubleshooting)

## What a model is made of

The model follows UML, the standard modelling language. You don't need to know UML to use the app.

| In the app | In UML | Example |
|---|---|---|
| Package | Package | `order-service` |
| Entity | Class, Interface, Data type or Enumeration | `Order` |
| Attribute | Property | `orderNumber` |
| Relationship | Association | an order has items |
| Stereotype | Stereotype, from a profile | «Aggregate Root» on `Order` |
| Action, event, state machine | Operation, Signal, State machine | `cancel`, `order.cancelled` |
| Rule | Constraint | the total is positive |
| Case | a selection of classes to look at together | Ordering |

Actors, use cases, components and deployment complete it.

The model is a folder of YAML files, versioned with Git, that you can also edit by hand: see
[UML format](uml-format.md).

## Getting started

### Opening a project

Start the app on a project folder; without one, it creates an empty project.

```bash
npx @hamak/smart-data-dico --data-dir ./my-project
```

The project menu, at the top of the page, opens or creates another project. On your own computer there is no login. On a
team server, log in first; what you can do depends on your role:

- **Viewer**: read everything
- **Editor**: also create and change
- **Admin**: also delete, approve, undo a version and configure the server

### Converting an older project

Projects made before the UML format still open. Some features need the UML format: use cases, components and
deployment, and editing stereotypes field by field. Choose **Convert to UML…** in the project menu. The app first
checks that nothing would be lost and keeps a backup in `.dico/backups/`. Everyone working on the project needs a
version of the app that reads UML projects.

## Navigation

### Main Navigation

The menu on the left starts with the two ways to explore a model:

- **Diagrams**: draw packages, entities and their behaviour
- **Tables**: list packages, entities, attributes and cases

Then come **Home**, **Changes** (compare versions, history, save), **Quality**, **Documentation** and
**Settings** (data types, metamodel, stereotypes, styles). The section you are in shows its pages.

**Diagram | Table**, at the top right, shows the same package or entity the other way. You stay in the
one you are in: clicking in a diagram opens details next to the diagram, clicking in a table opens
them next to the table. To leave, use **Show in diagram** or **Open entity page** in the details. The
address of a page includes the package and the entity that is open, so it can be shared.

The **star** beside it adds what the page shows to your favorites: a package, an entity, a table, or a
kind of diagram. A state machine or activity has its own star, next to its name. **Favorites** are in the
menu and on the home page, with **Recent** (the elements you looked at last) below them. They are yours
alone, separate for each project, and not part of the model's files. A favorite follows its element when
that is renamed or moved. One that was deleted is crossed out until you remove it.

Below them are the packages, one level at a time. Click one to see what is in it, use the arrow to
go back, or type in the filter to find a package or an entity.

With keyboard shortcuts on, `G` then `D` or `T` goes to Diagrams or Tables, and `D` switches.

## Packages

A package groups what belongs together: a service, a module or a bounded context. **Home** shows them all, with
their entities, cases and quality; **New package** adds one.

Open a package to see its entities, sub-packages and relationships. From there:

- **Add entity** adds one, **Batch add** several at once;
- **Add case** starts a [case](#cases). It is stored in the package of its first root entity;
- **Edit** and **Delete** concern the package itself.

## Entities

### Creating an entity

Choose **Add entity** on the page of a package and give a name and a description. In a diagram, **Entity** above it
does the same, and also asks for the kind and the stereotype. The entity's page opens next, or is one click away.

### The page of an entity

| Tab | What it is for |
|---|---|
| **Attributes** | the fields, with type, values, description and rules |
| **Relationships** | what the entity is linked to, seen from this entity |
| **Definition** | kind, supertypes, stereotypes and database constraints |
| **ORM** | how the entity is stored |
| **Lineage** | where its data comes from |
| **Impact** | what would be affected by a change: relationships, cases, diagrams |
| **Comments** | review comments |
| **Rules** | business rules on this entity |
| **Actions**, **Events**, **State Machines** | its behaviour |

The open tab is part of the address, so you can send a link to it. **Clone** starts a new entity from this one.
Deleting is for administrators: use the row of the entity in a table.

### Definition

- **Kind**: class, interface, data type or enumeration. Changing it is refused, with the reason, when something else
  in the model depends on it.
- **Abstract**, **Extends** and **Implements** place it among other classes. An enumeration has its **literals**.
- **Stereotypes**: each one is a block with its own fields. **Add a stereotype…** adds another, the cross on a block
  removes it with its values.
- **Other values** holds values that no stereotype defines. When several elements have the same one, make a stereotype
  of it.
- **Table constraints** lists unique keys, checks, foreign keys and indexes, imported from the database.

Nothing changes until you choose **Save**. **Discard** takes back what you haven't saved.

### ORM

Shows on one page how the entity, its attributes and its associations are stored: table, columns, and mapping to
classes. Only what differs from the default is listed; the others are named under **Stored the default way**. Each
value links to the block where you can change it. In a project in the earlier format, you edit these values here.

### Review

An entity is a **draft** until an editor chooses **Submit**. An administrator then approves it, or returns it with
comments; once corrected, it is submitted again.

## Attributes and relationships

### Attributes

In the **Attributes** tab, **Add row** adds a field and **Quick edit** changes several in the table. Click an
attribute to edit it in a panel, or **Full editor** there for the whole form. Its own page opens from the **ORM** tab:

- **Form editor** changes its name, type, description, default value and examples, and whether it is required,
  unique or part of the primary key.
- **Stereotypes** has the rest, as blocks: limits on its values (**Text**, **Number**, **Allowed values**), how it is
  stored (**Column**, **Mapped property**), and what your profiles add, such as **PII**.

A type is a standard one, such as `string` or `datetime`, or one of your own. **Settings → Data types** defines
reusable types with their limits: an `email`, an amount of money, a list of codes.

### Relationships

**Add relationship**, in the **Relationships** tab, links two entities, also of different packages. Each side has:

- a **multiplicity**, how many of this entity go with one of the other: `1`, `0..1`, `*`, `1..*` or a range such as
  `2..5`;
- a **role**, the name of the field that reaches the other side: `items` on the side of Order means `Order.items`;
- an **aggregation**: **Composition** when this entity owns the other, as an order owns its items, **Aggregation**
  when it only groups it.

Choose composition with care: cases take in the parts of an entity by themselves. Click a relationship to change its
multiplicities, or **Full editor** for the ends, roles and aggregation. Its stereotypes are on its own page: open it
from the **ORM** tab.

## Stereotypes and profiles

A stereotype says what an element means in your domain, and gives it fields: «Aggregate Root» has a bounded context,
«PII» a category. An element can have several. Every custom value belongs to one.

- **Settings → Stereotypes** lists and edits the project's own, by kind of element.
- **Settings → Metamodel** shows the UML core and the profiles. **DDD** is built in: choose **Apply to this project**
  to use its stereotypes. **New profile** adds one of yours, written in YAML ([how](uml-format.md#your-metamodel-profiles)).

Not every stereotype belongs in a diagram. One that only records data, such as a security level, can be kept out of
diagrams (`showInDiagrams: false` in its profile). Everything else still shows it.

## Rules and integrity

Three things keep data correct, and each has its place:

| What | Example | Where to edit it |
|---|---|---|
| **Validation**: limits on one value | at most 254 characters | stereotypes of the attribute, or its data type |
| **Constraint**: enforced by the database | unique order number | imported from a database schema, shown in **Definition** |
| **Rule**: decided by the business | the total equals the sum of the lines | **Rules** tab, **New rule** |

A rule has a severity, says when it is enforced (advisory, on save, or at a step of a process), and applies to an
entity, a package, a case or the whole model. **Quality → Integrity** lists all three together, with filters.

## State Machines

State machines document an entity's lifecycle. Open an entity and select the **State Machines**
tab to view its machines, expand their diagrams, or create and edit them. Each machine defines an
initial state, one or more named states, and zero or more transitions.

- `stateAttribute` optionally identifies the entity attribute that stores the current state.
- Marking a state terminal keeps wildcard transitions from originating there. It is drawn as a UML
  final state, unless a transition leaves it. Explicit outgoing transitions from a terminal state are
  currently allowed.
- A transition's `on` and `guard` values are descriptive strings; the application does not execute
  them. `on` is not a reference to a modeled Event UUID.
- A transition can invoke an ordered list of modeled actions. Those action UUIDs must belong to
  the same package.

Editors and administrators can create and update machines. Only administrators can delete them.
API/UI writes validate entity, attribute, state, transition, and action references. After editing
files by hand, run the validator: in a UML project it checks states, transitions and operations. In the earlier
format, files get only collision checks, so use the checklist in the format reference.

### State machines, activities, sequences and events

**Diagrams** lists **State machines**, **Activities** and **Sequences** of the whole model, or of the
package you are in. Choose one in the list beside the diagram, or filter it by class, package or name.
Above the diagram are links to the class, to what it calls and to what uses it. Each diagram has its
own address, so you can send a link to it.

**Tables** has the same as **State machines** and **Activities**, plus **Events** with who sends and who
receives each. A name opens it on the page of its class; **Activity**, **Sequence** and **State
machine** open the diagram.

### Use cases, components and deployment

**Diagrams** and **Tables** both list these three. They need a project in the UML format: use **Convert to
UML…** in the project menu for an older one.

- **Use cases**: who does what with the system. Actors are linked to use cases, which can include,
  extend or specialize others, and are drawn inside the component they belong to.
- **Components**: the parts of the system. Two are connected when one provides an interface that the
  other needs. An interface is an entity with the kind **Interface**, set in its Definition tab.
- **Deployment**: the machines and servers (nodes), and the artifacts installed on them.

Use the **Add** buttons above the diagram or table. Click an element for its details, where you can also
edit or delete it. Deleting one removes its relations and leaves the others in the model.

## Cases

A **case** shows the part of the model that one business activity needs. It starts from one or more root
entities, such as the root of an aggregate, and takes the parts they are made of (composition, and
attributes whose type is another class). Whatever else they are linked to is listed as well, marked
**Linked**, but is not in the case until you add it.

- **To extend a case**, choose **Add** on the row of a linked entity, or **Add to case** in the header for
  the list of all of them. What the added entity is linked to then appears below it, ready to be added too.
- **To reduce it**, choose **Remove** on the row. A part that is removed stays listed as linked. **Hide**, in
  the **Add to case** list, takes an entity out of sight; the same list shows it again.
- An entity that several others lead to is in the case once. The other rows say **Already in the case** and
  lead to it.
- **Fields** shows the fields of every entity; the number of fields on a row shows those of that entity.
- **Diagram** and **Table** switch between the two views of the same case.
- With the keyboard, the up and down arrows go from row to row, right opens a row and left closes it.

Choose **Edit the case** in the **…** menu to change the root entities, or how many levels of parts come
along by themselves.

## Version Control

The system includes version control to track changes to your data dictionaries.

### Saving

Choose **Changes → Save and publish**, or **Save and publish** in the workspace menu at the top right.
The page shows what changed in the model since the last saved version, as in **Compare versions**, and
the files concerned. **Save** keeps all of it as a new version. Without a description, the version is
named after its changes. **Publish** sends the saved versions to the team, **Get the latest** fetches theirs.

### Comparing versions

**Changes → Compare versions** shows what changed in the model between two versions. It starts with the last saved version and your current files; choose others under **Before** and **After**.

- **List** follows the model: package, then its classes and associations, then their attributes, ends, operations, states and transitions. Under each is the property that changed, with its value before and after. Every kind of element is compared, also cases, rules, events, profiles and what stereotypes say.
- **Diagram** draws the classes and associations that changed in one class diagram: `+` added, `−` removed, `~` changed. Click one to see its changes.
- **May break** marks what can need work elsewhere, and says why: a value that is now required, a name that code uses, a type that no longer fits.
- Filter by name, package, kind of element, or what happened to it. The filters are kept in the address, so you can send a link to what you see.

With many changes, the list starts with the packages and how much changed in each. Arrow keys move through it as in a file tree. If a version can't be read, the page says why.

**History**, also under **Changes**, lists the saved versions. **What changed** compares a version with
the one before it, **Compare with now** with the current files.

### Undoing a version

In **History**, click **Undo…** next to a version. You first see what would change. **Undo version**
then takes back that one version and saves the result as a new one. Later versions stay.

### Merging a workspace

Choose **Merge** in the workspace menu, then the workspace to bring into the current one. You see its
changes before you confirm. A merge is done completely or not at all: with unsaved changes, with the
same lines changed on both sides, or when the resulting model would be broken, it is refused with the
reason and your files stay as they are.

## Visualization

The visualization feature helps you understand the relationships between entities.

### Viewing Entity Relationships

1. Click on **Diagrams**. You see the packages, with an arrow to each package they need. Click one to
   see what it needs and why, double-click it to open it. With many arrows, only those of the package
   you click are drawn. **Classes** shows all packages at once
2. Click an entity for its details, or double-click it to see only what it is connected to
3. Use the controls to zoom in/out and pan the diagram

### UML Diagrams of Behaviour

Choose the kind of diagram in the list above it, or in the menu, and then the behaviour to show. The links next to it lead to the activities it uses and to what uses it.

- **State machines**: the states of an entity and the transitions between them, written as
  `trigger [guard] / actions`. Transitions from any state leave the frame around these states.
- **Activities**: the steps of an action. Signals sent and awaited have UML's own symbols. Click a
  called action to open its activity.
- **Sequences**: who takes part when an action is called, and the messages between them. It is
  worked out from the steps of the actions, so there is nothing more to model. An external system
  has a dashed box, and a signal ends in a dot when nothing in the model waits for it.

  **By participant** shows the same messages as a communication diagram: who talks to whom, numbered
  in order, `1.2` being part of `1`.

All three are edited in the State Machines and Actions tabs of the entity.

### Arranging and exporting

**Options** above the diagram has:

- **Arrange**: a choice of automatic layouts. You can also drag the boxes;
- **Saved layouts**: keep an arrangement under a name, and open it again later;
- **Export**: the diagram as a PNG or SVG image.

**Attributes** shows or hides the fields in the boxes. **Physical** draws the tables and columns of a package instead
of its classes. On a phone, these controls are in **Options**.

## Quality

**Quality** scores each package: how much of it is described, correct and linked. It covers classes, and
in the UML format also actors, use cases, components, artifacts and nodes. Open a package to see the
score of each element, or click the number under **To improve** for the list of what to do. The list has
errors (a type that doesn't exist, a link that leads nowhere), warnings (a stereotype that misses a
value) and advice (no description, a use case without an actor, a state no transition leads to).

## Search

Search looks through the whole model: entities, attributes, relationships, packages, and also states, operations,
events, use cases, components, rules, cases, stereotypes and their values.

Type in the search box, then narrow the results by **type**, **service** (package) or **stereotype**, or to elements
that have a value under a given name, such as `pii`. Click a result to open it on its page.

The state of the search index is in the bar at the bottom. Without an index (Node before 22.5), search still works, but
more slowly.

## Hiding and styling model elements

Two non-destructive view features keep large models readable — nothing is deleted, and both are reversible.

### Hide clutter (backup/temp tables from reverse-engineering)
- **Hide one element**: use the Hide action in the entity list; it drops out of lists, diagrams, search, and exports. Toggle **Show hidden** to see and un-hide them.
- **Hide in bulk** with rules: add patterns (e.g. `*_bak`, `tmp_*`) so matching tables are hidden everywhere at once — useful right after a reverse-engineering run. An explicit Un-hide always wins over a rule. See `hide-model-data.md`.

### Style elements by role
- Classes are drawn as in UML. Their boxes show only the name, so that the relations stand out: click one for its attributes and other details. **Attributes** above the diagram (on a phone, in **Options**) shows attributes and operations in the boxes. The choice is remembered, but diagrams with more than 60 classes start with them hidden.
- A style can use another UML symbol, or a shape of your own from **Element Styles** or a UML profile.
- Open **Element Styles** (`/element-styles`) to define named styles (colors, border, shape, icon, badge, emphasis) and rules that bind them to a **stereotype**, a detected **role** (aggregate root, relation/junction table, reference/lookup, remote reference), or a name pattern.
- Styled elements stand out in the diagrams (e.g. aggregate roots emphasized) and carry a colored badge in the entity list. The AI assistant can also define styles and apply them on request. See `element-style.md`.

## Import, export and reverse-engineering

**Settings → Import and export** takes in a SQL script, a live database (Oracle, PostgreSQL, MySQL, SQL Server) or a
JSON Schema. A schema import shows what would change before you confirm, and keeps your descriptions. It exports a
package as JSON Schema or Markdown.

**Changes → Compare with a database** shows where the model and a real schema differ.

**Settings → Reverse-engineer** derives a model from the source code of an application, from its Liquibase changelog
and Java classes. See [reverse-engineering](reverse-engineering-ui.md).

## AI assistant

The assistant answers questions about the model and changes it when you ask: entities, relationships, rules, state
machines, use cases, styles. Set the provider and key once in **Settings**. Type `/` for ready-made requests.

It follows the `CLAUDE.md` and `AGENTS.md` files of your project, and the skills in its `.claude/skills/` folder.

Other AI tools can work on the same model:

- **Claude Code**, with the [authoring skill](../README.md#claude-code-skill), edits the files directly;
- **Claude Desktop, Cursor** and others use the [MCP server](../README.md#mcp-server-dico-mcp).

## Running Generated SQL

When the AI assistant produces a SQL query, the fenced ```sql block in the chat
shows a **▶ Run** button so you can execute it against the package's real database
without leaving the app.

### Running a query

1. Click **▶ Run** on a ```sql code block.
2. The first time for a package, a **Connect** form opens, pre-filled from the
   package's physical configuration (dialect, host, database). Enter the database
   **user** and **password** and click **Connect & run**. For **SQLite**, choose the
   `sqlite` dialect and give the database **file** path — no user or password is needed.
   (For Postgres/MySQL/SQL Server/Oracle the matching driver must be installed — see the
   README's driver table; SQLite works out of the box.)
3. Results appear in a grid. Scroll down to load more rows — they are fetched in
   chunks on demand, so large result sets don't have to load all at once.
4. Use **Copy CSV** to copy the visible results to the clipboard.

> The connection is **read-only**: only a single `SELECT` query runs. Statements
> that would modify data are rejected before reaching the database.

### Credentials

Your database credentials are kept **in memory for your session only**, scoped to
the package, and expire after about 30 minutes of inactivity. The password is saved to disk only if
you tick **Remember password on this machine**, and then [encrypted](sql-password-storage.md). It is never logged, and never returned in any response. Use the
account's read-only role.

### Errors go back to the assistant

If the query fails (for example, a wrong column name), the failed SQL and the
database error are posted back into the chat. The assistant explains what went
wrong and replies with a corrected query — which carries its own **▶ Run** button,
so you can run the fix in one click. Repeat as needed; each failure is handed back
to the assistant conversationally.

## Troubleshooting

**A change is refused.** The message says why, and nothing was written. Usually something else in the model depends on
what you change, such as an interface that a class still implements.

**A file can't be read.** It is named at the top of the app, and nothing can be saved until it is fixed. To list all
problems of a project at once:

```bash
npx @hamak/smart-data-dico --validate ./my-project
```

**Changes or History is empty.** The project folder has to be a Git repository, with at least one saved version.

**A button is missing or refused.** Your role may not allow it: see [Getting started](#getting-started).

**An entity isn't in a list or diagram.** It may be hidden. Turn on **Show hidden** in the table of entities.

To use the model from another program, see the [API reference](api-reference.md).
