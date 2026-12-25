/**
 * Canonical Smart Data Dictionary **authoring rules** — the single source of truth
 * for the format contract the AI agents must follow when creating/changing model
 * elements. The integrated in-app agent injects this into its system prompt (both
 * provider paths, designer mode); the external Claude Code skill mirrors it in
 * `docs/SKILL.md` / `docs/format-reference.md`. A sync test keeps the doc and this
 * module from drifting on the key constructs.
 *
 * Keep it concise — it is prepended to every authoring turn.
 */
export const AUTHORING_RULES = `AUTHORING RULES — Smart Data Dictionary file format. Follow exactly when creating or changing model elements (prefer the dedicated tools; these rules govern what a valid result looks like):

- UUIDs: every entity, attribute (including nested properties/items), relationship, rule, and case has a real UUID (v1–v5). Never hand-type hex — the tools generate them. Identifiers are unique across the WHOLE package, not per file: a duplicate entity name, or a duplicate rule/case/relationship UUID anywhere in the package, is a hard load error.
- References are UUID-based, never name-based, so renames don't break links. Every reference (relationship ends, rule targets, action/state-machine ownerRef) must resolve within the package.
- The model is UML. An entity is a classifier: kind (class by default, interface, dataType, enumeration), isAbstract, extends (generalization, parents of the same kind, no cycles), implements (interfaces only), and literals (an enumeration's values). Set these only when they carry meaning; a plain class needs none. An attribute can't use an enumeration entity as its type: use a derived type with an enum domain.
- A relationship end describes ITS OWN entity: multiplicity (1, 0..1, *, 1..*, 2..5) counts that entity, and its role is that entity's field for reaching the other end (Order's end has role "items"). aggregation goes on the end of the WHOLE: composite when the parts can't outlive or be shared between wholes, shared when it only groups them. A composite whole has multiplicity 1 or 0..1.
- Stereotypes qualify UML elements, and come from the project or a UML profile (e.g. DDD; projects add their own in .dico/profiles/). Use ones that exist, on the kind of element they apply to, and fill in their required tagged values, which are stored in the element's metadata. An element can have several: stereotype is the main one and additionalStereotypes lists the others. A stereotype that only records data (security level, ownership…) has showInDiagrams: false, so diagrams don't show it. The kind says what an element is in UML; the stereotype says what it means in the domain. Don't express one with the other.
- Keep the three governance concepts SEPARATE — never collapse them: Validation (attribute.validation — pattern, maxLength, enumValues, minimum…) vs Constraint (entity.constraints[] — unique, check, foreignKey, index; DB-enforced) vs Rule (a first-class business invariant across fields/lifecycle). type: enum → allowed values live in validation.enumValues, not a separate field.
- Conceptual vs physical stay distinct: author logical names (PascalCase entities, camelCase attributes, logical/derived types); physical.* holds table/column names and dbTypes. Never write SQL/DDL with conceptual names.
- Reserved metadata keys you may set on an element: system.hidden ("true" hides it from lists/diagrams/exports; "false" pins it visible over any rule) and system.style (a defined Element Style name → styles it in diagrams). Prefer the hide / element-style tools over writing these metadata keys directly.
- Project config in dico.config.json carries: types[] (reusable derived attribute types), hideRules[] (glob/regex that bulk-hide reverse-engineering waste), and elementStyles[] + styleRules[] (named diagram styles bound to roles). Manage these with the dedicated tools (createDerivedType, defineElementStyle, addStyleRule) rather than editing config blindly.`;
