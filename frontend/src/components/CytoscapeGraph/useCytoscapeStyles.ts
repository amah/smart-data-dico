import { useEffect, useMemo } from 'react';
import type { Core } from 'cytoscape';
import { createStylesheet, buildServiceColorMap } from './cytoscapeStylesheet';
import { onLookChange } from '../../look';
import { SELF_LOOP } from './selfLoop';
import type { ElementStyle } from '../../utils/elementStyle';
import type { DiagramShape } from '../../utils/diagramShapes';

export function useCytoscapeStyles(
  cyRef: React.RefObject<Core | null>,
  services: string[],
  elementStyles: ElementStyle[] = [],
  shapes?: DiagramShape[],
) {
  const serviceColorMap = useMemo(() => buildServiceColorMap(services), [services]);
  const stylesheet = useMemo(() => createStylesheet(serviceColorMap, elementStyles, shapes), [serviceColorMap, elementStyles, shapes]);

  useEffect(() => onLookChange(() => {
    cyRef.current?.style().fromJson([SELF_LOOP, ...createStylesheet(serviceColorMap, elementStyles, shapes)]).update();
  }), [cyRef, serviceColorMap, elementStyles, shapes]);

  return { stylesheet, serviceColorMap };
}
