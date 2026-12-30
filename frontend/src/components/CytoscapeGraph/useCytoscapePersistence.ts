import { useState, useCallback } from 'react';
import type { DiagramView } from '../../diagram';
import type { DiagramLayout } from '../../types';
import { model } from '../../model/access';

interface PersistenceResult {
  layouts: DiagramLayout[];
  loading: boolean;
  loadLayouts: (service?: string) => void;
  saveLayout: (name: string, service?: string) => void;
  loadLayout: (id: string) => void;
  deleteLayout: (id: string) => void;
  applyLayout: (layout: DiagramLayout) => void;
}

export function useCytoscapePersistence(view: DiagramView | null): PersistenceResult {
  const [layouts, setLayouts] = useState<DiagramLayout[]>([]);
  const [loading, setLoading] = useState(false);

  const loadLayouts = useCallback(async (service?: string) => {
    try {
      setLoading(true);
      setLayouts(await model().read('diagrams.layouts', [service]));
    } catch (err) {
      console.warn('Could not load diagram layouts:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const applyLayout = useCallback(
    (layout: DiagramLayout) => {
      if (!view || view.isGone) return;
      view.together(() => {
        Object.entries(layout.entities).forEach(([uuid, pos]) => {
          view.place(uuid, { x: pos.x, y: pos.y });
          view.change(uuid, { expanded: pos.showProperties });
        });
      });
      view.move({ zoom: layout.zoom, pan: layout.pan });
    },
    [view],
  );

  const saveLayout = useCallback(
    async (name: string, service?: string) => {
      const entities: DiagramLayout['entities'] = {};
      for (const { id, item, at, isGroup } of view?.boxes() ?? []) {
        if (!isGroup) entities[id] = { x: at.x, y: at.y, showProperties: item.expanded ?? false, name: item.label };
      }

      const layout = {
        id: `${service || 'all'}-${Date.now()}`,
        name,
        service,
        entities,
        zoom: view?.zoom ?? 1,
        pan: view?.pan ?? { x: 0, y: 0 },
      };

      try {
        const saved = await model().save('diagrams.addLayout', [layout]);
        setLayouts((prev) => [...prev, saved]);
      } catch (err) {
        console.error('Failed to save layout:', err);
      }
    },
    [view],
  );

  const loadLayout = useCallback(
    async (id: string) => {
      try {
        applyLayout(await model().read('diagrams.layout', [id]));
      } catch (err) {
        console.error('Failed to load layout:', err);
      }
    },
    [applyLayout],
  );

  const deleteLayout = useCallback(async (id: string) => {
    try {
      await model().save('diagrams.deleteLayout', [id]);
      setLayouts((prev) => prev.filter((l) => l.id !== id));
    } catch (err) {
      console.error('Failed to delete layout:', err);
    }
  }, []);

  return { layouts, loading, loadLayouts, saveLayout, loadLayout, deleteLayout, applyLayout };
}
