/** What once left the diagram page blank, or answered a click several times. */
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { shapesByName } from '../../../diagram';
import { umlBox } from '../../../diagram/umlBox';
import { headless } from '../../../test/headlessDiagram';
import type { UmlClassifier } from '../../../types/uml';
import DiagramBoundary, { ATTRIBUTES_SHOWN } from '../DiagramBoundary';
import { buildPhysicalElements } from '../physicalElements';
import { compartments } from '../compartments';
import { umlNodeData } from '../umlLabel';
import { cls, edge, persistence, table } from './fixtures';

const COLORS = { text: '#111', line: '#222', background: '#fff' };

it('draws the tables when one is linked to an embeddable class', () => {
  const address = cls('Address', persistence('MappedClass', { embeddable: true }));
  const elements = buildPhysicalElements([cls('Order', table('orders')), address], [edge('Order', 'Address')]);
  expect(() => headless(elements)).not.toThrow();
});

it('shows literals that are numbers', () => {
  const { literals } = umlNodeData({ metaclass: 'Enumeration', name: 'Level', package: 'p', ownedLiterals: [1, { name: 2 }] } as unknown as UmlClassifier);
  expect(compartments('structural', { literals })).toEqual([['1', '2']]);
});

it('cuts text between characters, whatever they are made of', () => {
  for (let before = 15; before < 60; before++) {
    expect(() => umlBox('Order', [[`${'a'.repeat(before)}${'😀'.repeat(30)}`]], {}, shapesByName([]), COLORS)).not.toThrow();
  }
  expect(() => umlBox('Order', [['half \ud83d']], {}, shapesByName([]), COLORS)).not.toThrow();
});

it('says that a diagram fails, and tries again without the attributes', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.setItem(ATTRIBUTES_SHOWN, 'shown');
  const Drawing = () => {
    if (localStorage.getItem(ATTRIBUTES_SHOWN)) throw new Error('broken');
    return <p>drawn</p>;
  };
  render(<DiagramBoundary><Drawing /></DiagramBoundary>);
  expect(screen.getByText("This diagram can't be drawn")).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try with names only' }));
  expect(screen.getByText('drawn')).toBeInTheDocument();
});

it('stops listening when asked to', () => {
  const { cy, view } = headless([{ id: 'a' }]);
  const [gone, tapped] = [vi.fn(), vi.fn()];
  view.on('tap', gone)();
  const stop = view.on('tap', tapped);
  cy.$('#a').emit('tap');
  expect([gone, tapped].map((f) => f.mock.calls.length)).toEqual([0, 1]);
  expect(tapped.mock.calls[0][0].box.id).toBe('a');
  stop();
  cy.$('#a').emit('tap');
  expect(tapped).toHaveBeenCalledTimes(1);
});
