import { expect, it } from 'vitest';
import { formatEndLabel } from '../mapGraphDataToCytoscape';

it.each([
  ['items', '1..*', 'items 1..*'],
  ['order', '1', 'order 1'],
  [undefined, '*', '*'],
  ['items', undefined, 'items'],
  [undefined, undefined, ''],
  ['  trimmed ', '*', 'trimmed *'],
])('name=%s, multiplicity=%s → "%s"', (name, multiplicity, expected) => {
  expect(formatEndLabel({ name, multiplicity })).toBe(expected);
});
