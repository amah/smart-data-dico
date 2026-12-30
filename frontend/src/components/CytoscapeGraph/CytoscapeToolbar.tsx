import { useEffect, useRef, useState } from 'react';
import { useCompactScreen } from '../../hooks/useCompactScreen';
import type { Core } from 'cytoscape';
import type { LayoutName, LayoutDirection } from './CytoscapeGraph.types';
import type { DiagramLayout } from '../../types';
import type { ElementStyle } from '../../utils/elementStyle';
import { CLEAR_STYLE, type FormatPainter } from './useFormatPainter';
import { Button, HeaderTools, Icon, TOOL_BUTTON } from '../ui';
import { elkOffer } from './elk';
import { exportSvg } from './exportSvg';
import { Only } from '../../hooks/useCanEdit';
import { isKeyForUs } from '../../look';

interface CytoscapeToolbarProps {
  cyRef: React.RefObject<Core | null>;
  layoutName: LayoutName;
  layoutDirection: LayoutDirection;
  onLayoutChange: (name: LayoutName) => void;
  onDirectionChange: (dir: LayoutDirection) => void;
  onRunLayout: () => void;
  onSearch: (query: string) => void;
  // Persistence
  layouts: DiagramLayout[];
  onSaveLayout: (name: string) => void;
  onLoadLayout: (id: string) => void;
  onDeleteLayout: (id: string) => void;
  // Export filename base (e.g. service/package name). Falls back to "diagram".
  exportFilenameBase?: string;
  // When provided, adds a "+" button that opens the create-entity modal.
  onAddEntity?: () => void;
  // Logical view: optional ORM-annotation toggle (only rendered when the
  // handler is provided, i.e. in the logical view).
  /** Whether the boxes show attributes and operations. */
  members?: boolean;
  onToggleMembers?: () => void;
  // Format painter (#element-style) — style entities from the diagram.
  painter?: FormatPainter;
  styles?: ElementStyle[];
}

/** One labelled row of the options. */
function OptionGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <div className="mb-1 text-sm font-medium" aria-hidden="true">{label}</div>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

export default function CytoscapeToolbar({
  cyRef,
  layoutName,
  layoutDirection,
  onLayoutChange,
  onDirectionChange,
  onRunLayout,
  onSearch,
  layouts,
  onSaveLayout,
  onLoadLayout,
  onDeleteLayout,
  exportFilenameBase,
  onAddEntity,
  members,
  onToggleMembers,
  painter,
  styles = [],
}: CytoscapeToolbarProps) {
  const compact = useCompactScreen();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const optionsButtonRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  // The options close on Esc or a press outside them.
  useEffect(() => {
    if (!optionsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !isKeyForUs(e)) return;
      e.stopPropagation(); // leave focus mode and the painter alone
      setOptionsOpen(false);
      optionsButtonRef.current?.focus();
    };
    const onPress = (e: PointerEvent) => {
      if (!toolbarRef.current?.contains(e.target as Node)) setOptionsOpen(false);
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPress, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPress, true);
    };
  }, [optionsOpen]);

  const [searchQuery, setSearchQuery] = useState('');
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [layoutNameInput, setLayoutNameInput] = useState('');

  const handleSearch = (value: string) => {
    setSearchQuery(value);
    onSearch(value);
  };

  const handleSave = () => {
    if (layoutNameInput.trim()) {
      onSaveLayout(layoutNameInput.trim());
      setLayoutNameInput('');
      setShowSaveDialog(false);
    }
  };

  const filenameBase = (exportFilenameBase || 'diagram').replace(/[^a-z0-9-_]/gi, '_');

  const handleExportPng = () => {
    const cy = cyRef.current;
    if (!cy) return;
    const png = cy.png({ full: true, scale: 2, bg: 'white' });
    const link = document.createElement('a');
    link.href = png;
    link.download = `${filenameBase}.png`;
    link.click();
  };

  const handleExportSvg = () => {
    const svg = cyRef.current && exportSvg(cyRef.current);
    if (!svg) return;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filenameBase}.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Format painter — copy a style from an entity (info panel) or paint with the
  // clipboard style: click the brush (once = one target, double-click = keep on),
  // then click entities. Esc / Done stops.
  const toggleBrush = () => {
    painter?.toggle();
    // Uncover the entities to paint, once a double tap (keep on) is ruled out.
    clearTimeout(closeTimer.current);
    if (optionsOpen) closeTimer.current = setTimeout(() => setOptionsOpen(false), 350);
  };

  const painterControls = painter && (() => {
    const clip = painter.clipboard;
    const clipLabel = clip === null ? ''
      : clip === CLEAR_STYLE ? 'Default'
      : (styles.find((s) => s.name === clip)?.label || clip);
    const empty = clip === null;
    return (
      <div className="flex items-center gap-1">
        <button
          className={`btn btn-xs ${painter.armed ? 'btn-primary' : 'btn-ghost'}`}
          onClick={toggleBrush}
          onDoubleClick={painter.armSticky}
          disabled={empty}
          title={empty
            ? 'Copy a style first — select an entity, then “Copy format” in its panel'
            : painter.armed
              ? `Painting «${clipLabel}»${painter.sticky ? ' (keep on — Esc to stop)' : ' — click an entity'}. Double-click to keep on.`
              : `Paint «${clipLabel}» — click the brush then click entities (double-click = keep on)`}
        >
          🖌 {painter.armed ? (painter.sticky ? 'Painting…' : 'Paint') : 'Format'}
          {clipLabel && `: ${clipLabel}`}
        </button>
        {painter.armed && (
          <button className="btn btn-xs btn-ghost" onClick={painter.disarm} title="Stop painting (Esc)">
            Done
          </button>
        )}
      </div>
    );
  })();

  const searchInput = (
    <input
      type="text"
      // 16px text on phones: iOS zooms the page into smaller inputs.
      className={compact
        ? 'input input-bordered h-11 flex-1 min-w-0 px-3 text-base'
        : 'input input-bordered h-7 min-h-0 w-36 min-w-0 px-2 text-sm'}
      placeholder="Search"
      aria-label="Search nodes"
      value={searchQuery}
      onChange={(e) => handleSearch(e.target.value)}
    />
  );

  // Commands that act on the canvas close the options so the result shows.
  const andClose = <A extends unknown[]>(action: (...args: A) => void) => (...args: A) => {
    if (optionsOpen) optionsButtonRef.current?.focus();
    setOptionsOpen(false);
    action(...args);
  };

  const layoutList = (
    <>
      {layouts.map((l) => (
        <div key={l.id} className="flex items-center gap-1">
          <button
            className="btn btn-xs btn-ghost flex-1 justify-start"
            onClick={andClose(() => onLoadLayout(l.id))}
          >
            {l.name}
          </button>
          <Only may="diagrams.deleteLayout">
            <button
              className="btn btn-xs btn-ghost text-error"
              onClick={() => onDeleteLayout(l.id)}
            >
              &times;
            </button>
          </Only>
        </div>
      ))}
      {layouts.length === 0 && (
        <div className="text-xs opacity-50 px-2 py-1">No saved layouts</div>
      )}
    </>
  );

  // Commands in labelled rows. A selected choice is tinted, so the solid colour is
  // left to the main action.
  const chosen = (on: boolean) => (on
    ? 'border-primary bg-primary/10 hover:bg-primary/10 hover:border-primary'
    : 'border-base-300 bg-base-100');
  const choice = (label: string, on: boolean, onChoose: () => void, title?: string) => (
    <button
      key={label}
      type="button"
      className={`join-item btn btn-sm flex-1 px-1 ${chosen(on)}`}
      aria-pressed={on}
      onClick={andClose(onChoose)}
      title={title}
    >
      {label}
    </button>
  );
  const plainButton = 'btn btn-sm border-base-300 bg-base-100';

  const optionControls = (
    <>
      <OptionGroup label="Arrange">
        <div className="join flex-1">
          {choice('Dagre', layoutName === 'dagre', () => onLayoutChange('dagre'), 'Hierarchical layout (Dagre)')}
          {!!elkOffer() && choice('ELK', layoutName === 'elk', () => onLayoutChange('elk'), 'Structured layout with orthogonal edges (ELK)')}
          {choice('Force', layoutName === 'fcose', () => onLayoutChange('fcose'), 'Force-directed layout')}
        </div>
        <button type="button" className={plainButton} onClick={andClose(onRunLayout)} title="Re-run layout">
          Re-layout
        </button>
      </OptionGroup>

      {(layoutName === 'dagre' || layoutName === 'elk') && (
        <OptionGroup label="Direction">
          <div className="join flex-1">
            {(['TB', 'LR', 'BT', 'RL'] as LayoutDirection[]).map((dir) => (
              choice(dir, layoutDirection === dir, () => onDirectionChange(dir))
            ))}
          </div>
        </OptionGroup>
      )}

      <OptionGroup label="Saved layouts">
        {showSaveDialog ? (
          <>
            <input
              type="text"
              className="input input-bordered flex-1 min-w-0"
              placeholder="Layout name"
              aria-label="Layout name"
              value={layoutNameInput}
              onChange={(e) => setLayoutNameInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSave()}
              autoFocus
            />
            <button type="button" className="btn btn-sm btn-primary" onClick={handleSave}>Save</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setShowSaveDialog(false)}>Cancel</button>
          </>
        ) : (
          <>
            <div className="dropdown flex-1">
              <label tabIndex={0} className={`${plainButton} w-full`}>Layouts ({layouts.length})</label>
              <div tabIndex={0} className="dropdown-content z-50 menu p-2 shadow bg-base-100 rounded-box w-64">
                {layoutList}
              </div>
            </div>
            <Only may="diagrams.addLayout">
              <button type="button" className={`${plainButton} flex-1`} onClick={() => setShowSaveDialog(true)}>
                Save layout
              </button>
            </Only>
          </>
        )}
      </OptionGroup>

      <OptionGroup label="Export">
        <button type="button" className={`${plainButton} flex-1`} onClick={andClose(handleExportPng)}>PNG</button>
        <button type="button" className={`${plainButton} flex-1`} onClick={andClose(handleExportSvg)}>SVG</button>
      </OptionGroup>

      {onToggleMembers && compact && (
        <OptionGroup label="Show">
          <button type="button" className={`btn btn-sm flex-1 ${chosen(!!members)}`} aria-pressed={!!members} onClick={andClose(onToggleMembers)}>
            Attributes and operations
          </button>
        </OptionGroup>
      )}

      {/* Nothing to paint with until a style has been copied. */}
      {painter && compact && painter.clipboard !== null && (
        <OptionGroup label="Copied style">{painterControls}</OptionGroup>
      )}
    </>
  );

  return (
    <HeaderTools>
      <div ref={toolbarRef} className="relative flex items-center gap-1.5 min-w-0 max-sm:flex-1">
        {searchInput}
        {painter && (painter.armed || !compact) && painter.clipboard !== null && !optionsOpen && painterControls}
        {onToggleMembers && !compact && (
          <Button variant={members ? 'soft' : 'secondary'} className="shrink-0" aria-pressed={!!members} onClick={onToggleMembers} title="Show attributes and operations in the boxes">
            Attributes
          </Button>
        )}
        {onAddEntity && !(compact && painter?.armed) && (
          <Button variant="primary" icon="plus" className={TOOL_BUTTON} onClick={andClose(onAddEntity)} aria-label="Add entity" title="Add entity (or right-click empty canvas)">
            <span className="max-sm:hidden">Entity</span>
          </Button>
        )}
        <button
          ref={optionsButtonRef}
          type="button"
          className="inline-flex items-center gap-1.5 px-2.5 h-7 shrink-0 max-sm:h-11 max-sm:w-11 max-sm:justify-center"
          style={{ fontSize: 'var(--fs-sm)', background: optionsOpen ? 'var(--bg-active)' : 'var(--bg-raised)', color: 'var(--text)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-sm)' }}
          aria-expanded={optionsOpen}
          title="Layout, export and other options"
          onClick={() => setOptionsOpen((v) => !v)}
        >
          <Icon name="gear" size={13} /><span className="max-sm:sr-only">Options</span>
        </button>
        {optionsOpen && (
          // Overlays the canvas: pushing it down would resize and re-fit the diagram.
          <div className="absolute right-0 top-full mt-1 z-50 w-[calc(100cqw-2rem)] max-w-sm flex flex-col gap-4 p-3 bg-base-100 border border-base-300 rounded-lg shadow-lg max-sm:[&_.btn]:h-11 [&_.btn]:min-w-11 max-sm:[&_.input]:h-11 max-sm:[&_.input]:text-base">
            {optionControls}
          </div>
        )}
      </div>
    </HeaderTools>
  );
}
