---
name: smart-data-dico
description: "Author, edit, review and validate Smart Data Dictionary models: UML classes, associations, enumerations, stereotypes and profiles, business rules, state machines, operations, events, use cases, components, deployment and business cases, stored as YAML. Use whenever reading, creating or changing files under a folder that contains dico.config.json (the project marker), in any repo, or when generating code from such a model. The full format spec is bundled alongside this skill."
---

# Smart Data Dictionary: authoring skill

A Smart Data Dictionary project is a folder with `dico.config.json` and YAML files. The model is UML 2.5.1.
The project is usually separate from the source code of the application it describes.

## Step 0: which format

Open `dico.config.json`.

- **`"format": "uml"`**: the model is in `*.uml.yaml` files. Follow this page; the full spec is
  **`uml-format.md`**.
- **No `format`**: the project uses the earlier format (`*.model.yaml`, `package.yaml`). Follow
  **`authoring-earlier-format.md`** instead, with `format-reference.md` as the spec. Only "Three concepts"
  and "Check your work" below apply to it.

Never mix them: no `*.model.yaml` or `package.yaml` in a UML project, and no `*.uml.yaml` in an earlier one.
A new project gets `{ "version": 1, "format": "uml" }`.

Then look at a neighbouring class or package, and follow its style, profiles and naming.

## Files

| File | Holds |
|---|---|
| `model.uml.yaml` | `model: <name>`, `profileApplications: [ddd]`, rules for the whole model |
| `types.uml.yaml` | `model: <name>`, data types and enumerations shared by all packages |
| `.dico/profiles/<name>.profile.yaml` | the project's stereotypes |
| `<package>/package.uml.yaml` | `package: <folder>`, its description and `ownedRules` |
| `<package>/<Class>.uml.yaml` | one class with its operations, signals and state machines |
| `<package>/associations.uml.yaml` | associations |
| `<package>/<Name>.case.uml.yaml` | a business view |
| `<package>/use-cases`, `components`, `deployment.uml.yaml` | what is around the classes |

A package is a folder, and a sub-package a folder in it, named by its path: `package: billing/refunds`. File names are a convention: elements are found by content. Every model file
starts with `package:` or `model:`, then `packagedElements:`.

## A class

```yaml
package: billing
packagedElements:
  - metaclass: Class                  # or Interface, DataType, Enumeration, Signal
    name: Invoice
    description: What a customer owes for an order
    appliedStereotypes:
      ddd::AggregateRoot: { bounded-context: Billing }
      persistence::Table: { name: invoices }
    ownedAttributes:
      - { name: id, type: UUID, multiplicity: 1, isID: true }
      - { name: status, type: InvoiceStatus, multiplicity: 1, defaultValue: DRAFT }
      - name: total
        type: Real
        multiplicity: 1
        appliedStereotypes:
          validation::Number: { minimum: 0, precision: 12, scale: 2 }
    ownedRules:
      - name: total-matches-lines
        description: The total is the sum of the lines.
        specification: total = lines.amount->sum()
        constrainedElements: ["Invoice::total"]
        appliedStereotypes:
          governance::BusinessRule: { severity: error, enforcement: save }
    nestedClassifiers:
      - { metaclass: Enumeration, name: InvoiceStatus, ownedLiterals: [DRAFT, SENT, PAID] }
      - metaclass: Signal
        name: invoice.sent
    ownedOperations:
      - name: send
        method:
          - { metaclass: SendSignalAction, signal: invoice.sent }
    ownedBehaviors:
      - metaclass: StateMachine
        name: lifecycle
        appliedStereotypes:
          dico::TracksAttribute: { attribute: status }
        subvertices:
          - { metaclass: Pseudostate, kind: initial, name: initial }
          - { metaclass: State, name: DRAFT }
          - { metaclass: State, name: SENT }
          - { metaclass: FinalState, name: PAID }
        transitions:
          - { source: initial, target: DRAFT }
          - { source: DRAFT, target: SENT, trigger: invoice.send, effect: [send] }
          - { source: SENT, target: PAID, trigger: payment.received }
```

And how it is linked, in `associations.uml.yaml`:

```yaml
  - metaclass: Association
    description: The lines of an invoice
    memberEnds:
      - { name: lines, type: InvoiceLine, multiplicity: 1..*, aggregation: composite }
      - { name: invoice, type: Invoice, multiplicity: 1 }
```

## Rules that are easy to get wrong

- **References are names**, looked up in the element's own namespace, then outwards. Qualify another package's
  class: `user-service::User`. After renaming by hand, update every name that refers to it, in all files.
  Renaming in the app does this for you.
- **`id` is optional.** Leave it out for new elements. Never change or reuse an existing one: favorites, history
  and diagrams depend on it. If you do add one, generate it, never type it.
- **Multiplicity says required and list**: `1` is required (and the default), `0..1` optional, `0..*` or `"*"` a
  list. Quote `"*"`. There is no `required` key and no array type.
- **An association end is typed by the class it leads to.** `{ name: lines, type: InvoiceLine }` reads "an Invoice
  has lines". `aggregation: composite` goes on the end that leads to the **parts**, when they belong to one whole
  and disappear with it; the other end is then `1` or `0..1`. This is the opposite of the earlier format, and
  of the tools listed below.
- **Primitive types** are `String Integer Real Boolean Date Time DateTime Timestamp Duration UUID Object Any`. For
  a closed list of values, use an `Enumeration`. For a reusable limited type, add a `DataType` with
  `generalizations: [String]` to `types.uml.yaml`.
- **Supertypes**: `generalizations` (same metaclass, no cycles) and `interfaceRealizations` (interfaces only), with
  `isAbstract` when no instance exists of the class itself.
- **Steps of an operation** (`method`) each need their own keys, such as `operation` for `CallOperationAction` or
  `test` and `then` for `ConditionalNode`. The list is in `uml-format.md`, "Actions".
- Quote names and values with `:`, `#`, `{`, or a leading `*` or `@`.

## Stereotypes: where custom data goes

There is no loose `metadata`. Each custom value belongs to a stereotype, under `appliedStereotypes` as
`profile::Name: { property: value }`. An element can have several.

| Need | Use |
|---|---|
| Table, column, ORM mapping | `persistence::Table`, `MappedClass` on a class; `Column`, `MappedProperty` on an attribute; `MappedAssociation` on an association |
| Limits on a value | `validation::Text` (`minLength maxLength pattern format`), `Number` (`minimum maximum precision scale`), `AllowedValues` |
| Unique key, check, foreign key, index | `persistence::UniqueKey`, `Check`, `ForeignKey`, `Index` on an `ownedRules` entry |
| Business rule | `governance::BusinessRule` (`severity`: info, warning, error; `enforcement`: save, process, advisory) |
| When a `process` rule is checked | `governance::ProcessStage` (`field`, `value`) on the same rule |
| Examples of a value | `governance::Documented` (`examples`) |
| Hide an element, or give it a diagram style | `dico::View` (`hidden`, `style`) |
| DDD | `ddd::BoundedContext`, `DomainEntity`, `AggregateRoot`, `ValueObject`, `DomainService`, `Repository`, `Identity` |
| Anything else | a stereotype in the project's own profile |

- Look first at what exists: the project's `.dico/profiles/` often has its own `AggregateRoot` or `Pii`. Use that
  one rather than the built-in. `ddd` must be listed in `profileApplications`, or imported by a profile.
- Fill in every property with multiplicity `1`, and use only properties the stereotype defines. Those of the
  built-in ones are listed in `uml-format.md`, "Your metamodel: profiles", with the needed ones in bold.
- The metaclass says what an element is in UML, the stereotype what it means in the domain. Don't express one
  with the other.
- Leave out storage details that only repeat the default. Say what differs.

A stereotype of your own:

```yaml
# .dico/profiles/shop.profile.yaml
profile: shop
stereotypes:
  - name: Secured
    extends: Classifier               # or Property, Association, Package, Constraint
    showInDiagrams: false             # it only records data
    ownedAttributes:
      - { name: level, type: String, multiplicity: 1 }
```

## Three concepts, never merged

| Concept | In the UML format | In the earlier format |
|---|---|---|
| **Validation**: what makes one value acceptable | `validation::…` on the attribute or data type | `attribute.validation` |
| **Constraint**: enforced by the database | `ownedRules` with `persistence::…` | `entity.constraints[]` |
| **Rule**: a business invariant | `ownedRules` with `governance::BusinessRule` | `rules:` |

Don't write a rule that only repeats a validation.

## Around the classes, and business views

- **Use cases**: `Actor` and `UseCase` (`includes`, `extends`, `extensionPoints`, and `subjects`: the components that offer it), linked by an
  `Association` without end names. **Components**: `provided`, `required`, `realizations`. **Deployment**:
  `Artifact` (`manifestations`), `Node`, `Device` or `ExecutionEnvironment` (`deployments`),
  `CommunicationPath`. Examples are in `uml-format.md`.
- **A case** is a selection of classes to look at together, not a use case: a `Package` with `dico::Case` and
  `elementImports` for its root classes. Composite parts come along by themselves. To add a linked class, give
  `dico::Case` a node: `nodes: [ { path: Invoice/customer, traverse: true } ]`. `traverse: false` leaves a part out, and `exclude: true` doesn't list it at all.

## Tools instead of files

When the project's MCP server or the in-app assistant is available, prefer its tools for what they cover; they
check the change and refuse it with a reason. In `createEntity` and `createRelationship` the keys are those of the
earlier format: `kind`, `extends`, `implements`, `literals`, and `aggregation` on the end of the **whole**.

Both can be used while the app is open. The app sees changes to files within seconds.

## Reading a model to generate code

Read `types.uml.yaml` and the profiles first, then the package. Take table and class names from `persistence::…`
where they are set. Turn validations into field checks, constraints into the schema, business rules into domain
code with tests, and state machines into the allowed transitions. When the model is silent or contradicts itself,
ask or say so; don't invent.

## Check your work

Always run the validator, for either format, and fix every error:

```bash
npx @hamak/smart-data-dico --validate <projectDir>     # with the published package
npm run validate:dico -- <projectDir>                  # from backend/ in the application source
```

It reads the project as the app does and ends with `PASSED` or a list of errors with file and element; the exit
code is 1 on errors. A version or build that predates the UML format, or an element kind you use, rejects a correct project
(`metaclass must be one of…`): use `npm run validate:dico` from up-to-date source, which needs no build.
**It doesn't report unknown or misspelt keys** outside stereotypes, such as `multiplicty` or `required`, so compare
the keys you wrote with `uml-format.md`. Read the warnings too: they include missing and unknown stereotype values.
They don't stop the project from loading. Known one to ignore: `Rule scope must be one of…` on a rule written
inside a class.

In the app, **Quality** also lists what could be better: missing descriptions, states nothing leads to, use cases
without an actor.

Don't commit or push unless asked.
