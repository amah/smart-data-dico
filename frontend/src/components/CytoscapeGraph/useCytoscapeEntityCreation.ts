import { useCallback, useEffect, useRef, useState } from 'react';
import type { DiagramView } from '../../diagram';
import { model } from '../../model/access';
import type { Entity, EntityKind } from '../../types';
import type { UmlClassifier } from '../../types/uml';
import { toNode, type DiagramNode } from './diagramModel';
import { mapGraphDataToCytoscape } from './mapGraphDataToCytoscape';
import { apiErrorDetail } from '../../utils/apiErrorDetail';
import { METACLASS_OF_KIND, type StereotypesById } from '../../utils/uml';
import { suppressNextContextMenu } from './suppressContextMenu';

export interface PendingCreate {
  /** Package options offered in the modal. */
  packageOptions: string[];
  /** Pre-selected package. */
  defaultPackage: string;
  /** Position on the diagram to drop the new node. */
  position: { x: number; y: number } | null;
}

interface EntityCreationState {
  pending: PendingCreate | null;
  /** Why the last attempt failed, shown in the modal. */
  error: string | null;
  /** A save is in flight. */
  saving: boolean;
  /**
   * Opens the modal. If `position` is omitted, the node is placed at the
   * current viewport center, or the nearest free spot if that is taken.
   */
  startCreate: (defaultPackage: string, position?: { x: number; y: number }) => void;
  confirmCreate: (data: {
    packageName: string;
    name: string;
    description: string;
    stereotype?: string;
  }) => Promise<void>;
  cancelCreate: () => void;
}

export function useCytoscapeEntityCreation(
  /** The live instance (state, not a ref) so handlers bind once it exists. */
  view: DiagramView | null,
  options: {
    packageOptions: string[];
    defaultPackage: string;
    stereotypes?: StereotypesById;
    onEntityCreated?: (node: DiagramNode) => void;
  },
): EntityCreationState {
  const [pending, setPending] = useState<PendingCreate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  // What is on screen now, for use after a save has been awaited.
  const latest = useRef({ view, pending });
  latest.current = { view, pending };
  const optionsRef = useRef(options);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  // Background right-click → open create modal at the click position
  useEffect(() => {
    if (!view) return;

    return view.on('menu', ({ box, line, at }) => {
      // Only when the user right-clicked on empty canvas, not on a node or edge
      if (box || line) return;
      suppressNextContextMenu();
      const opts = optionsRef.current;
      if (opts.packageOptions.length === 0) return;
      setError(null);
      setPending({
        packageOptions: opts.packageOptions,
        defaultPackage: opts.defaultPackage,
        position: at ?? null,
      });
    });
  }, [view]);

  const startCreate = useCallback(
    (defaultPackage: string, position?: { x: number; y: number }) => {
      const opts = optionsRef.current;
      setError(null);
      setPending({
        packageOptions: opts.packageOptions,
        defaultPackage: defaultPackage || opts.defaultPackage,
        position: position ?? null,
      });
    },
    [],
  );

  const cancelCreate = useCallback(() => {
    setPending(null);
    setError(null);
  }, []);

  const confirmCreate = useCallback(
    async (data: { packageName: string; name: string; description: string; stereotype?: string; kind?: EntityKind }) => {
      if (!pending || savingRef.current) return;
      setError(null);
      savingRef.current = true;
      setSaving(true);
      const entity: Entity = {
        uuid: crypto.randomUUID(),
        name: data.name,
        description: data.description || undefined,
        stereotype: data.stereotype || undefined,
        ...(data.kind && { kind: data.kind }),
        attributes: [],
      };

      try {
        await model().save('classes.add', [data.packageName, entity]);
      } catch (err) {
        console.error('Failed to create entity:', err);
        // The form may have been cancelled, or reopened, in the meantime.
        if (latest.current.pending === pending) {
          setError(apiErrorDetail(err) ?? 'The server could not be reached. Check that it is running, then try again.');
        }
        return;
      } finally {
        savingRef.current = false;
        setSaving(false);
      }

      const node = toNode({
        metaclass: METACLASS_OF_KIND[data.kind ?? 'class'], id: entity.uuid, name: entity.name, description: entity.description,
        package: data.packageName, stereotypes: entity.stereotype ? [entity.stereotype] : undefined,
      } satisfies UmlClassifier);
      // Saved: a drawing problem from here on must not read as a failed save.
      setPending((current) => (current === pending ? null : current));
      try {
        const { view } = latest.current;
        if (view) {
          const { size, pan, zoom } = view;
          const at = pending.position ?? { x: (size.width / 2 - pan.x) / zoom, y: (size.height / 2 - pan.y) / zoom };
          view.add(mapGraphDataToCytoscape([node], [], undefined, optionsRef.current.stereotypes).map((e) => ({ ...e, at })));
          // A right-click chose its own spot; the view centre may be taken.
          if (!pending.position) view.placeFree(node.id);
          // Brief highlight pulse so the user can spot the new node
          view.mark('highlighted', [...view.marked('highlighted'), node.id]);
          setTimeout(() => { if (!view.isGone) view.mark('highlighted', view.marked('highlighted').filter((id) => id !== node.id)); }, 1800);
        }
      } catch (err) {
        console.error('Entity saved, but it could not be drawn:', err);
      }
      optionsRef.current.onEntityCreated?.(node);
    },
    [pending],
  );

  return { pending, error, saving, startCreate, confirmCreate, cancelCreate };
}
