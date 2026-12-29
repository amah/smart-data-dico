import { Suspense, type ComponentProps } from 'react';
import { lazyPage } from '../../utils/lazyPage';
import PageBoundary from '../PageBoundary';
import { EmptyState } from '../ui';
import type { BehaviorDiagram } from './BehaviorDiagram';

const Diagram = lazyPage(async () => ({ default: (await import('./BehaviorDiagram')).BehaviorDiagram }));

/** For a page that is mostly text: the diagram library is loaded when there is a diagram to show. */
export function BehaviorDiagramInPage(props: ComponentProps<typeof BehaviorDiagram>) {
  return (
    <PageBoundary page="" title="This diagram could not be shown">
      <Suspense fallback={<div style={{ height: props.height }}><EmptyState kind="loading" title="Loading the diagram…" inline /></div>}><Diagram {...props} /></Suspense>
    </PageBoundary>
  );
}
