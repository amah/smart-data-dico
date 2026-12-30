/**
 * Format painter (#element-style) — style entities straight from the diagram,
 * PowerPoint-style. A "format" is a named Element Style; the painter holds one in
 * a clipboard (copied from an entity or picked from the list) and applies it to
 * tapped entities:
 *
 *   - copyStyle(name) puts a style on the clipboard.
 *   - toggle()/arm()/disarm() control the brush. While armed, a node tap is
 *     intercepted (see interceptTap) and the clipboard style is applied instead of
 *     opening the info panel. One-shot by default; sticky (double-click the brush)
 *     keeps it armed to paint many.
 *   - applyToNode persists the override (system.style) AND restyles the node live
 *     (styleName data attribute + «badge» in the label) so the canvas updates
 *     without a reload.
 *
 * `null`/'default' clears the override (falls back to rules/role detection). The
 * label is composed by the same helper as the diagram's (nodeLabel).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DiagramView, DrawnBox } from '../../diagram';
import { model } from '../../model/access';
import type { Refusal } from '../../model/operations';
import type { ElementStyle } from '../../utils/elementStyle';
import { nodeLabel } from './umlLabel';
import { isKeyForUs } from '../../look';

/** Sentinel clipboard value meaning "clear the style (back to default)". */
export const CLEAR_STYLE = '__default__';

export interface FormatPainter {
  /** Style name on the clipboard, CLEAR_STYLE, or null when empty. */
  clipboard: string | null;
  armed: boolean;
  sticky: boolean;
  /** Put a style (or CLEAR_STYLE) on the clipboard without arming. */
  copyStyle: (name: string | null) => void;
  /** Copy the given style AND arm the brush (info-panel "Copy format"). */
  copyAndArm: (name: string | null) => void;
  /** Toggle the brush on/off (one-shot). */
  toggle: () => void;
  /** Arm the brush and keep it armed after each paint (double-click the brush). */
  armSticky: () => void;
  disarm: () => void;
  /** Apply a style to one entity node now (used by the info-panel list + Paste). */
  applyToNode: (node: DrawnBox, styleName: string | null) => Promise<void>;
  /** Node-tap interceptor for useCytoscapeInteractions: paints + returns true when armed. */
  interceptTap: (node: DrawnBox) => boolean;
  /** Last save failure (rolled back on the canvas), or null. Auto-clears after a few seconds. */
  error: string | null;
  clearError: () => void;
}

export function useFormatPainter(
  view: DiagramView | null,
  styles: ElementStyle[],
  fallbackService?: string,
  onApplied?: (service: string, entity: string, styleName: string | null) => void,
): FormatPainter {
  const [clipboard, setClipboard] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const [sticky, setSticky] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Refs so the tap interceptor (bound once inside the interactions hook) always
  // reads the latest state without re-binding.
  const clipboardRef = useRef<string | null>(null);
  const armedRef = useRef(false);
  const stickyRef = useRef(false);
  clipboardRef.current = clipboard;
  armedRef.current = armed;
  stickyRef.current = sticky;

  const styleByName = useMemo(() => new Map(styles.map((s) => [s.name, s])), [styles]);
  const stylesRef = useRef(styleByName);
  stylesRef.current = styleByName;
  const onAppliedRef = useRef(onApplied);
  onAppliedRef.current = onApplied;
  const fallbackServiceRef = useRef(fallbackService);
  fallbackServiceRef.current = fallbackService;

  const applyToNode = useCallback(async ({ id, item }: DrawnBox, styleName: string | null) => {
    if (!view) return;
    const clear = !styleName || styleName === CLEAR_STYLE;
    const service = (item.service as string) || fallbackServiceRef.current || '';
    const entity = (item.name as string) || (item.label as string);
    if (!service || !entity) {
      setError(`Can't style "${entity || id}" — its package is unknown.`);
      return;
    }

    // Snapshot for rollback if the save fails (optimistic update below).
    const { label, labelBody, keywords, stereotypes, styleName: prevStyle, displayLabel: prevDisplay } = item;

    // 1) Optimistic live restyle: `styleName` gives it the look of that style;
    //    refresh the «badge» line in the label from the resolved style.
    const style = clear ? undefined : stylesRef.current.get(styleName!);
    view.change(id, { styleName: clear ? undefined : styleName, displayLabel: nodeLabel({ label, labelBody, keywords, stereotypes }, style) });

    // 2) Persist the override (non-destructive system.style metadata). On failure,
    //    roll the canvas back and surface why — never leave a change that didn't save.
    try {
      await model().save('classes.style', [service, entity, clear ? null : styleName!]);
      setError(null);
      onAppliedRef.current?.(service, entity, clear ? null : styleName!);
    } catch (e: unknown) {
      if (!view.isGone) view.change(id, { styleName: prevStyle ?? undefined, displayLabel: prevDisplay ?? (label || '') });
      const refusal = (e as { refusal?: Refusal })?.refusal;
      const reason = refusal?.kind === 'forbidden' ? 'not authorised (need editor access)'
        : refusal?.kind === 'missing' ? 'entity not found'
        : refusal?.reason.replace(/\.$/, '') ?? 'save failed';
      setError(`Couldn't save style for "${entity}": ${reason}.`);
    }
  }, [view]);

  const interceptTap = useCallback((node: DrawnBox): boolean => {
    if (!armedRef.current || clipboardRef.current === null) return false;
    void applyToNode(node, clipboardRef.current);
    if (!stickyRef.current) { setArmed(false); }
    return true; // handled — suppress the info panel
  }, [applyToNode]);

  const copyStyle = useCallback((name: string | null) => {
    setClipboard(name ?? CLEAR_STYLE);
  }, []);

  const copyAndArm = useCallback((name: string | null) => {
    setClipboard(name ?? CLEAR_STYLE);
    setArmed(true);
  }, []);

  const toggle = useCallback(() => { setArmed((a) => !a); setSticky(false); }, []);
  const armSticky = useCallback(() => { setArmed(true); setSticky(true); }, []);
  const disarm = useCallback(() => { setArmed(false); setSticky(false); }, []);
  const clearError = useCallback(() => setError(null), []);

  // Auto-dismiss a save error after a few seconds.
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 6000);
    return () => clearTimeout(t);
  }, [error]);

  // Esc disarms the brush (mirrors focus-mode Esc).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && armedRef.current && isKeyForUs(e)) disarm(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [disarm]);

  // Reflect the armed brush as a canvas cursor hint.
  useEffect(() => {
    const el = view?.element;
    if (el) el.style.cursor = armed ? 'copy' : '';
    return () => { if (el) el.style.cursor = ''; };
  }, [view, armed]);

  return { clipboard, armed, sticky, copyStyle, copyAndArm, toggle, armSticky, disarm, applyToNode, interceptTap, error, clearError };
}
