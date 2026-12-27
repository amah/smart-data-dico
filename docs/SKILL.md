---
name: smart-data-dico
description: "Author, edit, and validate Smart Data Dictionary files (entities, relationships, rules, cases, actions, state machines, stereotypes, dico.config.json). Use whenever creating or modifying YAML/JSON under a folder that contains dico.config.json — the project marker for a Smart Data Dictionary, in any repo. The full format spec and related docs are bundled alongside this skill."
---

# Smart Data Dictionary — format authoring skill

Use this skill when creating or editing a **file-based Smart Data Dictionary** — any
`.yaml`/`.json` under a folder that contains `dico.config.json` (the project marker).
These dictionary projects are usually separate from the application source: they hold only
the data files, not the app's TypeScript. This skill works in any such project.

This skill folder bundles the project's docs. The authoritative format spec is
**`uml-format.md`** for projects in the UML format and **`format-reference.md`** for the earlier one; `user-guide.md`, `api-reference.md`,
`deployment.md`, and `adr/` provide supporting context.

## Step 0 — orient

0. Open `dico.config.json`. If it has `"format": "uml"`, the model is in `*.uml.yaml` files: follow
   **`uml-format.md`** instead, and ignore the file layout, key names and UUID rules below. Never
   add `*.model.yaml` or `package.yaml` files to such a project. The three governance concepts
   still apply. Everything else on this page is about the earlier format.
1. Read **`format-reference.md`** (in this skill's directory) for the section you're touching.
2. If an example already exists in the project (another package's `*.model.yaml`,
   `relationships.model.yaml`, etc.), mirror its style and conventions.
3. If you happen to be working **inside the `smart-data-dico` application source repo**, the
   authoritative types live in `backend/src/models/` (`EntitySchema.ts`, `Rule.ts`, `Action.ts`,
   `StateMachine.ts`) — prefer those over the bundled doc if they've diverged, and flag the drift.

## Hard rules (these are load-time errors or silent corruption if broken)

- **Every `uuid` is required and must be a real UUID v1–v5** matching
  `^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`.
  Applies to entities, every attribute (including nested `properties`/`items`), relationships,
  cases, and to relationship/rule targets that reference by UUID. **Never hand-invent UUIDs by
  typing hex** — generate them: `node -e "console.log(crypto.randomUUID())"` (or `uuidgen`).
  Action/state-machine/transition UUIDs are author-chosen slugs (e.g. `act-order-cancel`,
  `tr-f-1`). Action and state-machine UUIDs must be unique within their kind across the package;
  transition UUIDs must be unique within their state machine.
- **Identifiers are unique across the whole package**, not per file. Duplicate entity name, or
  duplicate rule/case/relationship/action/state-machine UUID anywhere in the package folder is a
  **hard load error citing both paths**. The loader merges all files in a package, so a collision
  across two files fails just as hard as within one.
- **References are UUID-based, never name-based**, so renames don't break links: relationship
  `ends[].entity` / `source.entity` / `target.entity`, rule `targets[].uuid`, action `ownerRef`,
  state-machine `ownerRef`, transition `invoke[]` (action UUIDs). Verify every reference resolves
  to something that exists in the same package.
- **`package.yaml` is the reserved package marker** (`name: <pkg>`). `metadata.yaml` is reserved
  at project level. Don't put domain content in either.
- **Multi-kind YAML:** filenames are convention only. A file may carry any mix of `entities:` /
  `relationships:` / `rules:` / `cases:` / `perspectives:` / `actions:` / `stateMachines:`. Put
  content where the convention says (see the table in `format-reference.md`) unless asked otherwise.

## Don't collapse the three governance concepts

| Concept | Goes in | Never put it... |
|---|---|---|
| **Validation** (shape: `pattern`, `maxLength`, `enumValues`, `minimum`…) | `attribute.validation` | as a constraint or a rule |
| **Constraint** (DB-enforced: `unique`, `check`, `foreignKey`, `index`) | `entity.constraints[]` | as validation |
| **Rule** (business invariant) | first-class `Rule` (entity/package/case/global) | synthesized from validation |

`type: enum` → the allowed values live in `validation.enumValues`, not a separate field.

## When adding each element — checklist

- **Entity** (`entities:` in `<Name>.model.yaml`): `uuid`, `name`, `attributes` required. Use
  `type: object` → `properties:` (keyed map) and `type: array` → `items:` for nested shapes; every
  nested attribute still needs its own `uuid`. An entity is a UML class by default; optional
  fields say more (`format-reference.md` §3.1): `kind` (`interface`, `dataType`, `enumeration`),
  `isAbstract`, `extends` (same kind, no cycles), `implements` (interfaces only) and `literals`
  (an enumeration's values). Avoid legacy `id`/`microservice`/`version`/inline
  `relationships` fields some older files still carry.
- **Attribute type**: a standard `AttributeType` (`string number integer boolean datetime date
  time date-time timestamp duration enum object array uuid`) **or** a derived-type name declared
  in `dico.config.json.types[]`. For a reusable validated type, add it there (`basedOn` +
  `validation`) instead of repeating validation on every attribute.
- **Relationship** (`relationships.model.yaml`): prefer the symmetric `ends: [ {entity,
  cardinality, role?}, {…} ]` shape. `cardinality` is `one`|`many`; an exact UML `multiplicity`
  (`1`, `0..1`, `1..*`, `2..5`, `"*"`) can replace it. Each end describes its own entity: `role` is
  that entity's field for reaching the other end, and `aggregation: composite|shared` goes on the
  end of the whole, whose multiplicity is then `1` or `0..1` when composite. Keep `source`/`target` only
  when matching existing legacy data in the same file.
- **Rule** (`rules.model.yaml` or inlined on the entity): kebab-case `name`, markdown
  `description`, `severity` (info|warning|error), `enforcement` (save|process|advisory), `scope`,
  and ≥1 `targets[]`. Scope-specific field required: `entityUuid` / `packageName` / `caseUuid`.
  `process` enforcement needs a `process-stage-field` metadata entry.
- **Case** (`<Name>.case.yaml`): `uuid`, `name`, `rootEntities` (entity UUIDs); annotate paths via
  `nodes[]`. Parts come along by themselves; `traverse: true` adds a linked entity, `traverse: false`
  leaves a part out, `exclude: true` hides it, and `metadata` notes something.
- **Action** (`<Name>.actions.yaml`): `uuid`, `name`, `ownerRef` (entity UUID); flow steps must use
  a valid `kind` (`assign emitEvent invokeAction branch wait callExternal`) with that kind's fields.
  `invokeAction.actionRef` must resolve within the package. Modeling only — strings are opaque.
- **State machine** (`<Name>.statemachine.yaml`): `uuid`, `name`, entity `ownerRef`, `initialState`
  (a declared state), at least one `states[]` entry, and `transitions[]` (which may be empty).
  `stateAttribute`, when present, is an attribute name on the owner. States are `{ name,
  description?, terminal? }`; names are unique within the machine. Every transition requires
  `{ uuid, from, to, on }`: `from` is a declared state or `"*"`, `to` is a declared state, and
  transition UUIDs are unique within the machine. `on` and optional `guard` are opaque strings;
  `on` is not an Event UUID. Optional `invoke[]` is an ordered list of action UUIDs. The
  `(ownerRef, name)` pair must be unique per entity. `terminal` is currently a presentation
  marker: explicit outgoing transitions are accepted, while the UI omits terminal states when
  expanding wildcard edges. State machines are modeling-only and are not executed.
- **Stereotype**: canonical form is a **schema-entity** under `.dico/schemas/<slug>.entity.yaml`
  tagged `stereotype: metadata-schema`, with an `appliesTo` metadata entry and `displayName` when
  the label differs from the slug. Stereotypes can also come from a UML profile: the built-in `ddd`
  (`"profiles": ["ddd"]` in `dico.config.json`) or the project's own in `.dico/profiles/<name>.yaml`
  (§8.1). Use one that fits the element's kind and store its required tagged values in the
  element's `metadata`. An element can have several: `stereotype` is the main one and
  `additionalStereotypes` lists the others. A stereotype that only records data (security level,
  ownership…) has `showInDiagrams: false`, so diagrams don't show it. UUIDs are minted once and never regenerated. The legacy
  `.dico/stereotypes.yaml` is usually `[]`.

## Views — hiding & styling (non-destructive, `dico.config.json` + reserved metadata)

These affect *views*, not the data. Prefer the app's tools/UI over hand-editing.

- **Hide** an element (declutter reverse-engineering waste): set `system.hidden: "true"` on it (`"false"` pins it visible over a rule), or add a `hideRules[]` entry to `dico.config.json` — `{ match: physicalTableName|entityName|packageName, pattern, regex? }`. Hidden elements stay on disk but drop out of lists/diagrams/search/exports.
- **Style** an element by role: define named `elementStyles[]` (theme-token colors) + `styleRules[]` (`{ match: stereotype|role|entityName|physicalTableName, pattern, style }`) in `dico.config.json`, or set `system.style: <style-name>` on one element. See `format-reference.md` §2.2 / §7.1.

## Validate your work

There is no standalone validate CLI. Verify by these means, in order:

1. **Self-check** every file against the checklist above and the JSON Schema shapes described in
   `format-reference.md` (§3 entities, §6 relationships). Confirm: all UUIDs well-formed and
   unique package-wide; every reference resolves; required fields present; validation vs.
   constraint vs. rule not conflated.
2. **End-to-end:** load the project in the Smart Data Dictionary app
   (`smart-data-dico --data-dir <project>`, or point the dev server's `DATA_DIR` at it). The
   content-driven loader detects supported UUID/name collisions. It does **not** resolve every
   reference and, specifically for state machines, only enforces machine UUID and
   `(ownerRef, name)` collisions. It ignores state-machine entries missing `uuid`, `name`, or
   `ownerRef`; it does not validate their states, transitions, `stateAttribute`, or `invoke[]`.
   A clean boot is therefore useful but is not definitive validation.
3. **Programmatic (only if the app source is on hand):** from the app's `backend/`, run the
   exported `validateEntity` / `validateRelationship` on your YAML. Write a small `tsx` script
   (the inline `tsx -e` form does NOT resolve the `.js`→`.ts` import — use a file):
   ```bash
   # run from the smart-data-dico backend/ directory
   cat > /tmp/dico-check.mts <<'EOF'
   import { load } from 'js-yaml';
   import { readFileSync } from 'fs';
   import { validateEntity } from './src/models/EntitySchema.js';
   const doc: any = load(readFileSync(process.argv[2], 'utf8'));
   for (const e of doc.entities ?? []) console.log(e.name, JSON.stringify(validateEntity(e)));
   EOF
   cp /tmp/dico-check.mts ./dico-check.mts
   npx tsx ./dico-check.mts /path/to/Your.model.yaml
   rm -f ./dico-check.mts
   ```
   Note: YAML parses unquoted ISO timestamps to JS `Date`, so `createdAt`/`updatedAt` may report
   `is not of a type(s) string` — that's a parse artifact, not a file error.

Never commit or push unless asked.
