/** A project as a person would write it: few ids, own names, comments, and things the dictionary view can't show. */
export const handWritten = (): Map<string, string> => new Map(Object.entries({
  'dico.config.json': '{ "format": "uml", "hideRules": [] }\n',
  'model.uml.yaml': `# The webshop
model: webshop
profileApplications: [ddd]
`,
  '.dico/profiles/house.profile.yaml': `profile: house
label: House rules
stereotypes:
  - name: Audited   # everything the auditors look at
    extends: Classifier
    ownedAttributes:
      - { name: owner, type: String }
      - { name: level, type: AuditLevel }
  - name: PII
    alias: pii
    extends: Property
    ownedAttributes: [{ name: reason, type: String }]
ownedTypes:
  - metaclass: Enumeration
    name: AuditLevel
    ownedLiterals: [low, high]
`,
  'sales/sales.uml.yaml': `# Everything about sales
package: sales
description: Selling things

packagedElements:
  # The heart of it
  - metaclass: Class
    name: Order
    appliedStereotypes:
      ddd::AggregateRoot: { bounded-context: sales }
      house::Audited: { owner: Finance, level: high }
    ownedAttributes:
      - { name: number, type: String, isID: true }   # printed on the invoice
      - { name: state, type: OrderState }
      - { name: channel, type: Channel, multiplicity: 0..1 }
      - { name: contacts, type: String, multiplicity: 2..5 }
      - { name: ship to, type: Address }
      - name: total
        type: Real
        multiplicity: 0..1
        appliedStereotypes:
          house::PII: { reason: none }
    nestedClassifiers:
      - metaclass: Enumeration
        name: OrderState
        ownedLiterals:
          - { name: NEW, description: Just in }
          - PAID
      - { metaclass: DataType, name: Unused }
    ownedOperations:
      - name: pay
        ownedParameters:
          - { name: amount, type: Real }
          - { name: receipt, direction: return, type: String }
        method:
          - { metaclass: SendSignalAction, signal: Paid }
    ownedBehaviors:
      - metaclass: StateMachine
        name: life
        subvertices:
          - { metaclass: Pseudostate, kind: initial, name: start }
          - { metaclass: State, name: NEW }
          - { metaclass: State, name: PAID }
        transitions:
          - { source: start, target: NEW }
          - { source: NEW, target: PAID, trigger: pay, effect: [pay] }
    ownedRules:
      - name: has lines
        specification: At least one line
        constrainedElements: [number]
        appliedStereotypes: { 'governance::BusinessRule': { severity: error, enforcement: save } }

  - metaclass: Class
    name: Address
    ownedAttributes: [{ name: city, type: String }]

  - { metaclass: Enumeration, name: Channel, ownedLiterals: [web, shop] }
  - { metaclass: Signal, name: Paid, ownedAttributes: [{ name: amount, type: Real }] }

  - metaclass: Association
    name: places
    memberEnds:
      - { name: customer, type: people::Customer }
      - { name: orders, type: Order, multiplicity: '*', aggregation: shared }
`,
  'people/Customer.uml.yaml': `package: people
packagedElements:
  - metaclass: Class
    name: Customer
    generalizations: [Party]
    ownedAttributes: [{ name: home, type: sales::Address }]
  - { metaclass: Class, name: Party, isAbstract: true }
`,
}));
