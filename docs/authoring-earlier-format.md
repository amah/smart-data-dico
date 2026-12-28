# Authoring in the earlier format

Checklist for projects **without** `"format": "uml"` in `dico.config.json`. The full spec is
[`format-reference.md`](format-reference.md). For projects in the UML format, use [`SKILL.md`](SKILL.md) and
[`uml-format.md`](uml-format.md); nothing on this page applies to them.

Such a project can be converted: **Convert to UML…** in the app's project menu, or `npm run convert:uml` from
the application source (`uml-format.md` says how). Only do it when the user asks: it changes every model file.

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
  state-machine `ownerRef`, transition `invoke[]` (action UUIDs). Verify every reference resolves:
  relationship ends to an entity in any package, the others to something in the same package.
- **`package.yaml` is the reserved package marker** (`name: <pkg>`). `metadata.yaml` is reserved
  at project level. Don't put domain content in either.
- **Multi-kind YAML:** filenames are convention only. A file may carry any mix of `entities:` /
  `relationships:` / `rules:` / `cases:` / `perspectives:` / `actions:` / `stateMachines:`. Put
  content where the convention says (see the table in `format-reference.md`) unless asked otherwise.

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
  `validation`) instead of repeating validation on every attribute. With `type: enum`, the allowed values are in
  `validation.enumValues`, as text.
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
