# UML Format Reference

Programs can read and write this format with [`@hamak/smart-data-dico-uml`](../packages/uml/README.md).

The model as UML 2.5.1, in YAML. The names of the keys and element kinds are UML's. The YAML is ours: UML's own file format is XMI.

> **Status:** this is the main format. New projects are created in it. The app still opens and saves projects in the earlier one (`format-reference.md`), and offers to convert them.

```bash
cd backend
npm run convert:uml -- <projectDir> --check      # report only
npm run convert:uml -- <projectDir> <newDir>     # write the UML project to a new folder
npm run convert:uml -- <projectDir> --in-place   # convert the project where it is
npm run convert:uml -- --back <umlDir> <newDir>  # to the earlier format
npm run validate:dico -- <projectDir>            # check a project in either format
```

Before writing, the converter converts the result back and compares: if anything would be lost it says what, and writes nothing.

In the app, use **Convert to UML…** in the project menu. Like `--in-place`, it changes the project itself. It first copies the files it replaces to `.dico/backups/<time>/`, which git ignores, and puts everything back if a step fails. To undo it later, delete the UML files and copy the backup back. Everyone working on the project needs a version of the app that reads UML projects.

## Files

```
my-project/
├── dico.config.json                  # "format": "uml", and display settings
├── model.uml.yaml                    # model name, applied profiles, rules for the whole model
├── types.uml.yaml                    # data types shared by all packages
├── .dico/profiles/*.profile.yaml     # your metamodel
└── order-service/                    # one folder per package
    ├── package.uml.yaml              # the package itself, and its rules
    ├── Order.uml.yaml                # one class, with its operations and state machines
    ├── associations.uml.yaml
    ├── use-cases.uml.yaml            # actors and use cases
    ├── components.uml.yaml
    ├── deployment.uml.yaml           # artifacts, nodes and connections between them
    └── Ordering.case.uml.yaml        # a business view
```

Each `*.uml.yaml` file starts with `package: <folder>` or `model: <name>`, followed by `packagedElements`. How elements are spread over files is up to you.

## Names

Elements refer to each other by name. A name is looked up in the element's own namespace, then in each one around it: `OrderItem`, `user-service::User`, `Order::status`. `#<id>` refers to an element by id, for those without a name or with an ambiguous one. Primitive types are always available: `String`, `Integer`, `Real`, `Boolean`, `Date`, `Time`, `DateTime`, `Timestamp`, `Duration`, `UUID`, `Object`, `Any`. `uml::Date` means the primitive when a class of yours is called `Date`.

`id` stays the same when an element is renamed. After renaming by hand, update the names that refer to it; the checker lists those left behind.

## Class

```yaml
package: order-service
packagedElements:
  - metaclass: Class                  # Class | Interface | DataType | Enumeration | Signal
    id: 96a3ac78-…
    name: Order
    isAbstract: false
    generalizations: [Document]
    interfaceRealizations: [Payable]
    appliedStereotypes:               # any number, each with its own values
      shop::PricedAggregate: { currency: EUR }
      persistence::Table: { name: orders, schema: commerce }
    ownedAttributes:
      - id: 291d2c7a-…
        name: orderNumber
        type: String
        multiplicity: 1               # 1 when left out; 0..1 is optional, 0..* is a list
        appliedStereotypes:
          validation::Text: { pattern: "^ORD-" }
      - { name: status, type: OrderStatus, multiplicity: 1, defaultValue: PENDING }
      - { name: totalAmount, type: Real, multiplicity: 1 }
      - { name: shippingAddress, type: Address, multiplicity: 1, aggregation: composite }
    ownedRules:
      - name: total-is-positive
        specification: totalAmount > 0          # or { language: SQL, body: … }
        constrainedElements: ["Order::totalAmount"]
        appliedStereotypes:
          governance::BusinessRule: { severity: error, enforcement: save }
    nestedClassifiers:
      - { metaclass: Enumeration, name: OrderStatus, ownedLiterals: [PENDING, SHIPPED] }
```

Items of a list needn't say what they are, except in `packagedElements`, `nestedClassifiers` and `method`, and states. When one does, it must be what the list is for: the checker reports an element in the wrong list, such as a `StateMachine` under `nestedClassifiers`, and names the right one.

`isID: true` marks the identifier. `description` is short for a UML comment.

## Association

```yaml
  - metaclass: Association
    id: rel-order-item-001
    memberEnds:
      - { name: items, type: OrderItem, multiplicity: 1..*, aggregation: composite }
      - { name: order, type: Order, multiplicity: 1 }
```

An end is a property **typed by the class it leads to**. The first line reads "an Order has `items`, one or more, which it owns". The earlier format wrote the role and the aggregation on the opposite end.

## Behaviour

- **Operations** (`ownedOperations`): `ownedParameters` (`direction: return` for the result), `visibility`, `isQuery` (`true` query, `false` command). `method` lists UML actions in order: `AddStructuralFeatureValueAction`, `SendSignalAction`, `AcceptEventAction`, `CallOperationAction`, `CallBehaviorAction`, `ConditionalNode`. Their keys are [below](#actions).
- **Signals**: the events. One nested in a class is sent by that class.
- **State machines** (`ownedBehaviors`): `subvertices` (`State`, `FinalState`, and a `Pseudostate` of kind `initial`) and `transitions` (`source`, `target`, `trigger`, `guard`, `effect`). A transition from any state leaves a composite state that groups all states that aren't final. What marks it is its stereotype `dico::AnyState`, not its name.

### Actions

| Action | Keys |
|---|---|
| `AddStructuralFeatureValueAction` | `feature`, `value` |
| `SendSignalAction` | `signal` |
| `AcceptEventAction` | `signal`, or `event` for what isn't a signal of the model |
| `CallOperationAction` | `operation` |
| `CallBehaviorAction` | `behavior`, and `arguments` when it has any |
| `ConditionalNode` | `test`, `then` (a list of actions), and `else` when needed |

```yaml
    ownedOperations:
      - name: pay
        method:
          - { metaclass: AddStructuralFeatureValueAction, feature: status, value: PAID }
          - metaclass: ConditionalNode
            test: totalAmount > 1000
            then:
              - { metaclass: CallOperationAction, operation: notifySales }
              - { metaclass: SendSignalAction, signal: order.paid }
```

An action without a key it needs makes the file unreadable, with an unclear message.

## Use cases, components and deployment

These say what is around the classes. They are optional, and exist only in this format.

```yaml
package: order-service
packagedElements:
  - metaclass: Actor
    name: Customer
  - metaclass: UseCase
    name: Place an order
    subjects: [ Shop ]                # the component that offers it
    includes: [ Sign in ]
    extensionPoints: [ payment ]
  - metaclass: UseCase
    name: Apply a voucher
    extends:
      - { extendedCase: Place an order, extensionPoint: payment, condition: the customer has one }
  - metaclass: Association            # who takes part
    memberEnds:
      - { type: Customer }
      - { type: Place an order }

  - metaclass: Component
    name: Shop
    provided: [ Ordering ]            # interfaces
    required: [ Payments ]
    realizations: [ Order, Quote ]    # classes that implement it

  - metaclass: Artifact
    name: shop.war
    manifestations: [ Shop ]          # what it contains
  - metaclass: ExecutionEnvironment   # or Node, or Device
    name: Tomcat
    deployments: [ shop.war ]
  - metaclass: CommunicationPath
    memberEnds:
      - { type: Tomcat }
      - { type: Database server }
```

`generalizations` works for actors and use cases as for classes. An actor may have the name of a class. The checker reports names that lead nowhere or to the wrong kind of element, an `extensionPoint` that the extended case doesn't have, and use cases that include themselves, directly or through others.

The AI chat and the MCP server read and edit them with `listSystemElements`, `createSystemElement`, `updateSystemElement` and `deleteSystemElement`, which use the same key names and refer to elements by name.

A case (`*.case.uml.yaml`) is something else: a selection of classes to look at together. It starts from the classes in `elementImports` and has the parts they are made of. `nodes` changes that, or adds a note to a class or attribute. A path starts at a root, with names joined by `/`:

```yaml
package: order-service
packagedElements:
  - metaclass: Package
    name: Ordering
    elementImports: [ Order ]
    appliedStereotypes:
      dico::Case:
        nodes:
          - { path: Order/User, traverse: true }        # add a linked class, with its parts
          - { path: Order/Address, traverse: false }    # leave a part out
          - { path: Order/Quote, exclude: true }        # don't list it at all
          - path: Order/totalAmount                     # a note
            metadata: [ { name: consistency-rule, value: Must equal the sum of the lines } ]
```

## Your metamodel: profiles

```yaml
# .dico/profiles/shop.profile.yaml
profile: shop
imports: [ddd]                             # profiles whose stereotypes it specializes
stereotypes:
  - name: PricedAggregate
    generalizations: ["ddd::AggregateRoot"]
    ownedAttributes:                       # its tagged values
      - { name: currency, type: String, multiplicity: 1 }
    notation: { badge: PA, border: warning }   # look in diagrams (ours, not UML's)
  - name: Sensitive
    extends: Property                      # the UML metaclass it is for
    ownedAttributes:
      - { name: category, type: String, multiplicity: 1 }
  - name: Secured
    extends: Classifier
    showInDiagrams: false                  # only records data, so diagrams leave it out (ours too)
    ownedAttributes:
      - { name: level, type: String, multiplicity: 1 }
```

A `notation` can also replace the UML box with a `shape`, or put an `icon` in its corner. Both name one of UML's symbols, or a shape the profile defines:

```yaml
profile: retail
shapes:
  - { name: price-tag, path: M0 0 H70 L100 50 L70 100 H0 Z }   # SVG path data, on a 100 × 100 view box unless `viewBox` says otherwise
stereotypes:
  - name: Offer
    extends: Class
    notation: { shape: price-tag, border: warning }
```

The names are listed in [element-style.md](element-style.md#shapes).

`showInDiagrams` is true by default, and inherited through `generalizations`. Of the stereotypes that diagrams show, the first one with a `notation` gives the element its look, so their order in `appliedStereotypes` matters.

There is no loose metadata: every custom value belongs to a stereotype, which says what type it has and whether it is needed. These profiles are built in and always apply:

| Profile | Stereotypes |
|---|---|
| `persistence` | `Table`, `Column`, `MappedClass`, `MappedProperty`, `MappedAssociation`, `AssociationKey`, `UniqueKey`, `Check`, `ForeignKey`, `Index` |
| `validation` | `Text`, `Number`, `AllowedValues`, `Collection` |
| `governance` | `BusinessRule`, `ProcessStage`, `Lifecycle`, `Review`, `Documented`, `CodeList`, `Reference`, `Lineage`, `Unit`, `TagSeverity` |
| `dico` | `View`, `Case`, `TracksAttribute`, `AnyState`, `Terminal`, `Preserved` |

`ddd` is built in too, and applies when `profileApplications` lists it or a profile imports it. Their properties, with those that must have a value in bold (`[]` is a list):

| Stereotype | For | Properties |
|---|---|---|
| `persistence::Table` | class | `name`, `schema` |
| `persistence::Column` | attribute | `name`, `type`, `nullable`, `unique`, `isForeignKey`, `generated`, `identity`, `autoIncrement` |
| `persistence::MappedClass` | class | `package`, `className`, `embeddable`, `mappedSuperclass`, `inheritanceStrategy` (`SINGLE_TABLE`, `JOINED`, `TABLE_PER_CLASS`), `discriminatorColumn`, `discriminatorValue`, `idClass`, `embeddedId` |
| `persistence::MappedProperty` | attribute | `javaType`, `generatedValue` (`IDENTITY`, `SEQUENCE`, `TABLE`, `UUID`, `AUTO`, `NONE`), `sequenceName`, `allocationSize`, `enumerated` (`STRING`, `ORDINAL`), `enumType`, `version`, `transient`, `lob`, `temporal` (`DATE`, `TIME`, `TIMESTAMP`), `converter`, `elementCollection`, `embedded` |
| `persistence::MappedAssociation` | association | `fetch` (`LAZY`, `EAGER`), `cascade[]` (`ALL`, `PERSIST`, `MERGE`, `REMOVE`, `REFRESH`, `DETACH`), `orphanRemoval`, `optional`, `mappedBy`, `owningEnd`, `joinTable`, `joinColumns`, `inverseJoinColumns`, `constraintName` |
| `persistence::AssociationKey` | association end | **`attributes[]`** |
| `persistence::UniqueKey`, `Index` | constraint | **`columns[]`** |
| `persistence::ForeignKey` | constraint | **`columns[]`**, **`table`**, **`referencedColumns[]`**, `onDelete`, `onUpdate` |
| `persistence::Check` | constraint | none: the SQL is the constraint's `specification` |
| `validation::Text` | attribute, data type | `minLength`, `maxLength`, `pattern`, `format` |
| `validation::Number` | attribute, data type | `minimum`, `maximum`, `precision`, `scale` |
| `validation::AllowedValues` | attribute, data type | **`values[]`**, as text |
| `governance::BusinessRule` | constraint | `severity`, `enforcement`, `tags[]` |
| `governance::ProcessStage` | constraint | **`field`**, `value` |
| `governance::Documented` | attribute | `examples[]` |
| `governance::CodeList`, `Reference` | enumeration, data type | `source` |
| `governance::Lineage` | association | none |
| `dico::View` | any | `label`, `hidden`, `hiddenReason`, `style` |
| `dico::TracksAttribute` | state machine | **`attribute`** |
| `ddd::BoundedContext` | package | `subdomain`, `owner-team` |
| `ddd::AggregateRoot` | class | **`bounded-context`**, `invariants` |
| `ddd::ValueObject` | class, data type | `immutable` |
| `ddd::Repository` | class | **`aggregate`** |
| `ddd::DomainEntity`, `DomainService` | class | none |
| `ddd::Identity` | attribute | none |

The others are written by the app or the converter. The definitions are in `backend/src/uml/library.ts` of the application source.

## Editing in the app and by hand

You can do both. The app notices changes to the files within seconds.

- Saving from the app changes only the elements you edited. Comments, layout and what the screens don't show, such as the names of enumerations, stay.
- `id` is optional. An element without one gets an id worked out from its name. The app writes it to the file when you change that element, so that renaming it later doesn't break references.
- New elements go to a file of their own, except associations and events, which are kept together.
- Renaming a class in the app updates the names that refer to it, in all files.
- A save that the UML files can't hold exactly is refused with the reason, and nothing is written.
- A file that can't be read is named at the top of the app. The rest is shown, and nothing can be saved until it is fixed.

## Comparing with older versions

The model diff reads commits from before the conversion through the same converter, so only real changes are listed.

## What the converter does

| Earlier format | UML |
|---|---|
| `entities[]`, `kind` | `Class`, `Interface`, `DataType`, `Enumeration` |
| `stereotype: aggregate-root` | `ddd::AggregateRoot`, or `project::AggregateRoot` when the project defines its own |
| `additionalStereotypes` | the other `appliedStereotypes`, in the same order |
| `physical.*`, `orm.*`, `system.*` metadata | `persistence::…`, `dico::View` |
| other metadata | the property with that name of one of the element's stereotypes; else a generated profile, `custom` |
| `required`, `type: array` | `multiplicity` |
| inline objects and enum values | nested `DataType` and `Enumeration` |
| `orm.embedded` with `orm.javaType` | an attribute typed by that class, `aggregation: composite` |
| `validation`, `constraints`, `rules` | `validation::…`; `ownedRules` with `persistence::…` or `governance::BusinessRule` |
| `dico.config.json` `types[]` | shared types |
| actions, events, cases | operations, signals, packages with `dico::Case` |

The earlier format has no room for use cases, actors, components, artifacts and nodes, so `--back` refuses to convert a project that has them, and names them.

Keys without a UML meaning are kept under `dico::Preserved` and reported.

These differences are treated as spelling, and don't come back when converting in reverse:

- which file an element was in, file names, comments, and the order of elements within a package, of states, of metadata and of constraints;
- `source`/`target` next to `ends`, `cardinality` next to `multiplicity`, `stereotype: composition` for a composite aggregation, `orm.extends` for `extends`, `isPrimaryKey` metadata for `primaryKey`;
- keys that say nothing: empty lists and objects, empty (null) values, `required: false`, `unique: false`, `primaryKey: false`, `internal: false`, `terminal: false`, `resolved: false`, `isAbstract: false`, `kind: class`, `type: structural`, `returns: void`;
- the owner repeated on a rule (`scope`, `packageName`, `entityUuid`, `caseUuid`).
