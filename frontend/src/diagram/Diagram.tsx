/** Boxes and lines on the screen, to zoom and move. The library that draws is loaded with the first diagram. */
import { useEffect, useRef, useState, type HTMLAttributes } from 'react';
import { resolved } from './color';
import type { createView } from './engine/createView';
import type { DiagramShape } from './shapes';
import type { Arrangement, DiagramItem, DiagramView, Look } from './types';

export interface DiagramProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Drawn again from the start when it is another list. */
  items: DiagramItem[];
  looks: Look[];
  /** Beside UML's own symbols. */
  shapes?: DiagramShape[];
  /** Done with every new list. Left out, the boxes are `at` their places, or `view.arrange` is called. */
  arrange?: Arrangement;
  /** The diagram once it is drawn, and null when it is gone. */
  onView?: (view: DiagramView | null) => void;
  /** Instead of showing everything again, when the element has another size. */
  onResize?: () => void;
  /** Around the diagram when all of it is shown. */
  padding?: number | (() => number);
}

let engine: { createView: typeof createView } | undefined;
const loadEngine = async () => (engine ??= await import('./engine/createView'));

/** Attributes with which a page, or one around it, changes its theme. */
const THEME = ['class', 'style', 'data-theme', 'data-variant'];

/** Calls back when a color variable that the looks name has another value. */
function onTheme(element: Element, looks: () => Look[], listener: () => void): () => void {
  const now = () => [...new Set(looks().flatMap(({ look }) => Object.values(look).flatMap((v) => (typeof v === 'object' && v ? Object.values(v) : [v]))))]
    .filter((v): v is string => typeof v === 'string' && v.startsWith('var(')).map((v) => resolved(v, element)).join('|');
  let before = now();
  const observer = new MutationObserver(() => {
    const after = now();
    if (after === before) return;
    before = after;
    listener();
  });
  for (let at: Element | null = element.parentElement; at; at = at.parentElement) observer.observe(at, { attributes: true, attributeFilter: THEME });
  return () => observer.disconnect();
}

export function Diagram({ items, looks, shapes, arrange, onView, onResize, padding = 40, ...attributes }: DiagramProps) {
  const container = useRef<HTMLDivElement>(null);
  const [isLoaded, setIsLoaded] = useState(!!engine);
  const [failure, setFailure] = useState<Error>();
  const drawn = useRef<ReturnType<typeof createView>>();
  const latest = useRef({ looks, onView, onResize, padding, arrange });
  latest.current = { looks, onView, onResize, padding, arrange };
  const isEmpty = items.length === 0;

  useEffect(() => {
    if (isLoaded || isEmpty) return;
    let isGone = false;
    loadEngine().then(() => { if (!isGone) setIsLoaded(true); }, (error) => { if (!isGone) setFailure(error as Error); });
    return () => { isGone = true; };
  }, [isLoaded, isEmpty]);

  useEffect(() => {
    const element = container.current;
    if (!element || !engine || !isLoaded || isEmpty) return;
    const room = () => { const { padding: p } = latest.current; return typeof p === 'function' ? p() : p; };
    const own = engine.createView(element, items, { looks: latest.current.looks, shapes, padding: room });
    drawn.current = own;
    const { view } = own;

    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (view.isGone) return;
        view.measure();
        if (latest.current.onResize) latest.current.onResize();
        else view.fit();
      });
    });
    observer.observe(element);
    const stopWatching = onTheme(element, () => latest.current.looks, own.repaint);
    latest.current.onView?.(view);
    if (latest.current.arrange) view.arrange(latest.current.arrange);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      stopWatching();
      own.end();
      drawn.current = undefined;
      latest.current.onView?.(null);
    };
  }, [items, shapes, isLoaded, isEmpty]);

  const drawnWith = useRef(looks);
  useEffect(() => {
    if (drawnWith.current === looks) return;
    drawnWith.current = looks;
    drawn.current?.view.look(looks);
  }, [looks]);

  // For the error boundary around it, as when a page can't be loaded.
  if (failure) throw failure;
  return <div ref={container} {...attributes} />;
}
