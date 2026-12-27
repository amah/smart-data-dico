import { ModelReader } from '../../../uml/reader.js';
import { UmlProject } from '../../../uml/project.js';

/** A small UML project with one of everything a search can find. */
export const SHOP: Record<string, string> = {
  'dico.config.json': '{"format":"uml"}',
  'model.uml.yaml': `
model: shop
profileApplications: [ddd]
packagedElements:
  - { metaclass: Enumeration, name: Currency, description: ISO currency, ownedLiterals: [EUR, USD] }
`,
  '.dico/profiles/shop.profile.yaml': `
profile: shop
stereotypes:
  - { name: Secured, extends: Classifier, showInDiagrams: false, ownedAttributes: [{ name: level, type: String }] }
`,
  'ordering/package.uml.yaml': `
package: ordering
description: Order lifecycle
ownedRules:
  - { id: rule-freeze, name: YearEndFreeze, description: No orders in the last week, appliedStereotypes: { governance::BusinessRule: { severity: error } } }
packagedElements:
  - metaclass: Class
    id: order
    name: Order
    description: Customer order
    appliedStereotypes:
      ddd::AggregateRoot: {}
      shop::Secured: { level: confidential }
      persistence::Table: { name: orders_tbl }
      governance::Lifecycle: { status: approved }
    ownedAttributes:
      - { name: orderTotal, type: Real, description: total amount, appliedStereotypes: { persistence::Column: { name: tot_amt } } }
      - { name: status, type: OrderStatus }
    ownedRules:
      - { id: r1, name: TotalMatchesLines, specification: total = sum(lines), appliedStereotypes: { governance::BusinessRule: { severity: error } } }
      - { name: uq_order_number, appliedStereotypes: { persistence::UniqueKey: { columns: [order_no] } } }
    ownedOperations:
      - { id: op1, name: cancelOrder, description: Stops an order, ownedParameters: [{ name: reason, type: String }] }
    ownedBehaviors:
      - metaclass: StateMachine
        id: sm1
        name: fulfillment
        subvertices:
          - { metaclass: Pseudostate, kind: initial, name: initial }
          - { metaclass: State, name: PACKED }
        transitions:
          - { source: initial, target: PACKED }
    nestedClassifiers:
      - { metaclass: Enumeration, name: OrderStatus, ownedLiterals: [PENDING, { name: SHIPPED, description: Left the warehouse }] }
      - { metaclass: Signal, id: s1, name: order.shipped, ownedAttributes: [{ name: parcel, type: String }] }
  - { metaclass: Class, id: item, name: OrderItem, description: Line item within an order }
  - metaclass: Association
    id: rel1
    memberEnds:
      - { name: lines, type: OrderItem, multiplicity: "1..*", aggregation: composite }
      - { name: owner, type: Order }
  - { metaclass: Package, id: c1, name: Checkout, description: checkout flow, elementImports: [Order] }
`,
  'ordering/archive/package.uml.yaml': `
package: ordering/archive
packagedElements:
  - { metaclass: Class, id: old, name: ArchivedOrder }
`,
  'catalog/package.uml.yaml': `
package: catalog
packagedElements:
  - metaclass: Class
    id: product
    name: Product
    description: A product for sale
    ownedAttributes: [{ name: sku, type: String, description: stock keeping unit }]
`,
};

export const readerOf = (files: Record<string, string>): ModelReader => {
  const project = UmlProject.open(new Map(Object.entries(files)));
  if (project.problems.length > 0) throw new Error(project.problems.join('; '));
  return new ModelReader(project.umlModel);
};
