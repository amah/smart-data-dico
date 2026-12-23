import { Cardinality } from '../../types';

/**
 * Derive a default navigation property name from an entity name + cardinality.
 * E.g. "OrderItem" + many → "orderItems", "Address" + many → "addresses",
 * "Order" + one → "order".
 */
export function defaultEndName(entityName: string, cardinality: Cardinality): string {
  const camel = entityName.charAt(0).toLowerCase() + entityName.slice(1);
  if (cardinality !== Cardinality.MANY) return camel;
  if (/(s|x|z|ch|sh)$/i.test(camel)) return `${camel}es`;
  if (/[^aeiou]y$/i.test(camel)) return `${camel.slice(0, -1)}ies`;
  return `${camel}s`;
}
