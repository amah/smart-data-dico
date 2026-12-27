# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Primary: the data architect.** Models business applications: packages, entities, relationships, business cases, rules and state machines. When user needs conflict, screens are optimised for this person.

**Secondary: business analysts and developers.** They need accessible views of the same model: analysts to follow business cases and flows, developers to look up the model and build from it.

The app also has access roles (Admin, Editor, Viewer), which are separate from these audiences.

## Product Purpose

Model business applications richly enough that people can understand them and AI agents can generate code from them. The model covers every functional aspect of an application, not just its data structures.

Main objectives:

1. **Visualise models.**
2. **Make information straightforward to reach.**
3. **Show the differences between models.**
4. **Integrate AI seamlessly.**

Success means an architect can capture an application's functional design in one place, analysts and developers can each find the view they need, and the models and rules are complete enough for an AI agent to generate code from.

## Positioning

Application modelling built on Domain-Driven Design, business case flows and state machines, rather than a catalogue of tables and columns. One model serves architects, analysts, developers and AI agents.

## Operating Context

- Runs locally for a single user without login (browser or Electron desktop shell), or on a server for a team with login and roles.
- A project is a folder of YAML and JSON files, versioned with Git: workspaces are branches, and changes are saved, published, compared and merged.
- Models are authored by hand, through the AI chat, by import (JSON Schema, SQL DDL), or by reverse-engineering existing code and databases.
- External AI clients can reach the model through an MCP server.

## Capabilities and Constraints

**Capabilities**

- A UML 2.5.1 model in YAML: packages, classifiers, attributes, associations and data types, extended with stereotypes from built-in profiles (persistence, validation, governance, DDD) and the project's own
- Business cases, rules, operations, events, activities and state machines
- Actors and use cases, components, and deployment
- UML diagrams and tables of the same model, with a switch between them, favorites and search
- Comparison of model versions as a list or a diagram, and of the model with a database, with migration generation
- Quality and integrity reporting, review comments and a draft / submitted / approved / returned lifecycle
- AI chat that reads and edits the model, and read-only SQL execution against a connected database

**Constraints**

- **Very large models:** screens must stay usable with thousands of entities, not only the small bundled sample.
- SQL execution is read-only. Database passwords are never shown or stored in plain text.

**Terminology**

- The model is UML. Screens say Entity, Attribute and Relationship for what UML calls Class, Property and Association.
- "Case" is the current term; "Perspective" is its deprecated former name.
- Validation (attribute type limits), Constraint (database-level) and Rule (business invariant) are three distinct concepts and must not be merged.

**Undecided**

- Whether future design work must keep the existing design system (tokens, `components/ui`, calm/bold variants, density modes) or may replace it.
- Which screen sizes to prioritise, and how much must work on a phone.

## Evidence on Hand

- `samples/eshop/`: the bundled sample project (order, product and user services), with cases, rules, actions, events, a state machine and documentation. Too small to judge behaviour at scale.
- `scripts/generate-stress-dico.mjs`: generates a large model for testing at scale.
- No testimonials, customer names, usage figures or benchmarks are on hand. Do not invent any.

## Product Principles

1. **The architect comes first; everyone gets a way in.** Resolve conflicts for the data architect while keeping views accessible to analysts and developers.
2. **Model the whole application.** Cases, flows, rules and state machines matter as much as entities and tables.
3. **Information is straightforward to reach,** at thousands of entities as well as at ten.
4. **Change is visible.** Differences between models are a primary use of the product, not an administrative extra.
5. **AI is part of the work.** It is integrated into modelling, and models stay precise enough for agents to generate code from.

## Accessibility & Inclusion

WCAG 2.2 level AA is required, including contrast, keyboard operation, visible focus and screen-reader labelling. Diagrams and diffs are included.
