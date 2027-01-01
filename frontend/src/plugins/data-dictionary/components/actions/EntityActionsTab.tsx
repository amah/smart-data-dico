/**
 * EntityActionsTab — Actions tab for the entity detail page (#179).
 *
 * Displays all actions owned by the entity in a table. Clicking a row
 * opens a side panel with the action's details and flow stepped-list.
 * ADMIN/EDITOR users get Create / Edit / Delete affordances.
 */

import { useState, useCallback, useMemo } from 'react';
import { Only } from '../../../../hooks/useCanEdit';
import type { Action, ActionKind, Event, FlowStep, ActionParam, FlowStepKind, Entity } from '../../../../types';
import { FLOW_STEP_KINDS, ACTION_KINDS } from '../../../../types';
import { model } from '../../../../model/access';
import { errorText } from '../../../../utils/errorText';
import { Button, EmptyState, Icon } from '../../../../components/ui';
import { ActionFlowList } from './ActionFlowList';
import { BehaviorDiagramInPage } from '../../../../components/BehaviorDiagram/BehaviorDiagramInPage';
import type { UmlClassifier } from '../../../../types/uml';

type FlowView = 'list' | 'diagram';

/** Small segmented List / Diagram toggle for the expanded flow view. */
function FlowViewToggle({ value, onChange }: { value: FlowView; onChange: (v: FlowView) => void }) {
  const options: { value: FlowView; label: string; icon: 'rows' | 'branch' }[] = [
    { value: 'list', label: 'List', icon: 'rows' },
    { value: 'diagram', label: 'Diagram', icon: 'branch' },
  ];
  return (
    <div
      role="group"
      aria-label="Flow view"
      style={{
        display: 'inline-flex',
        background: 'var(--bg-raised)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-sm)',
        overflow: 'hidden',
      }}
    >
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          style={{
            height: 22,
            padding: '3px 8px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            border: 0,
            borderLeft: i === 0 ? 0 : '1px solid var(--border)',
            background: value === o.value ? 'var(--accent)' : 'transparent',
            color: value === o.value ? 'var(--accent-fg)' : 'var(--text-muted)',
            fontSize: 'var(--fs-xs)',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          <Icon name={o.icon} size={12} />
          {o.label}
        </button>
      ))}
    </div>
  );
}

interface EntityActionsTabProps {
  entity: Entity;
  actions: Action[];
  /** Modeled events in scope, for the emitEvent/wait pickers + diagram (#201 Phase 2). */
  events?: Event[];
  /** The entity in the UML model, which the diagrams are drawn from. */
  classifier?: UmlClassifier;
  /** After a save. What is shown is read again without it. */
  onActionsChanged?: () => void;
}

// ── Action side panel ─────────────────────────────────────────────────────────

interface ActionPanelProps {
  action: Action | null;
  entityUuid: string;
  events: Event[];
  onClose: () => void;
  onSaved?: () => void;
}

function ActionPanel({ action, entityUuid, events, onClose, onSaved }: ActionPanelProps) {
  const isNew = action === null;

  const [name, setName] = useState(action?.name ?? '');
  const [description, setDescription] = useState(action?.description ?? '');
  const [internal, setInternal] = useState(action?.internal ?? false);
  const [actionKind, setActionKind] = useState<ActionKind | ''>(action?.actionKind ?? '');
  const [params, setParams] = useState<ActionParam[]>(action?.params ?? []);
  const [returnsType, setReturnsType] = useState(action?.returns?.type ?? '');
  const [flow, setFlow] = useState<FlowStep[]>(action?.flow ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = useCallback(async () => {
    if (!name.trim()) {
      setError('Name is required');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload: Partial<Action> = {
        name: name.trim(),
        description: description.trim() || undefined,
        ownerRef: entityUuid,
        internal,
        actionKind: actionKind || undefined,
        params,
        returns: returnsType ? { type: returnsType } : undefined,
        flow,
      };
      if (isNew) {
        await model().save('actions.add', [payload]);
      } else if (action) {
        await model().save('actions.save', [action.uuid, payload], action);
      }
      onSaved?.();
      onClose();
    } catch (e: unknown) {
      setError(errorText(e, 'Failed to save action'));
    } finally {
      setSaving(false);
    }
  }, [name, description, internal, actionKind, params, returnsType, flow, entityUuid, isNew, action, onSaved, onClose]);

  const addParam = () => setParams(ps => [...ps, { name: '', type: 'string', required: false }]);
  const updateParam = (i: number, field: keyof ActionParam, value: string | boolean) =>
    setParams(ps => ps.map((p, idx) => idx === i ? { ...p, [field]: value } : p));
  const removeParam = (i: number) => setParams(ps => ps.filter((_, idx) => idx !== i));

  const addFlowStep = (kind: FlowStepKind) => {
    const defaults: Record<FlowStepKind, FlowStep> = {
      assign:       { kind: 'assign',       target: '', value: '' },
      emitEvent:    { kind: 'emitEvent',    name: '' },
      invokeAction: { kind: 'invokeAction', actionRef: '' },
      branch:       { kind: 'branch',       when: '', then: [] },
      wait:         { kind: 'wait',         for: '' },
      callExternal: { kind: 'callExternal', target: '' },
    };
    setFlow(steps => [...steps, defaults[kind]]);
  };
  const removeFlowStep = (i: number) =>
    setFlow(steps => steps.filter((_, idx) => idx !== i));

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        width: 480,
        background: 'var(--bg-raised)',
        borderLeft: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 200,
        boxShadow: 'var(--shadow-panel)',
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '12px 16px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <span style={{ fontWeight: 600, fontSize: 'var(--fs-md)', flex: 1 }}>
          {isNew ? 'New action' : 'Edit action'}
        </span>
        <button
          onClick={onClose}
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}
        >
          <Icon name="close" size={16} />
        </button>
      </div>

      {/* Body — scrollable */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* Name */}
        <div>
          <label style={{ display: 'block', fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)', marginBottom: 4 }}>
            Name *
          </label>
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            style={{
              width: '100%',
              padding: '6px 8px',
              border: '1px solid var(--border-input)',
              borderRadius: 4,
              background: 'var(--bg)',
              color: 'var(--text)',
              fontSize: 'var(--fs-sm)',
              boxSizing: 'border-box',
            }}
            placeholder="e.g. cancel"
          />
        </div>

        {/* Description */}
        <div>
          <label style={{ display: 'block', fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)', marginBottom: 4 }}>
            Description
          </label>
          <textarea
            value={description}
            onChange={e => setDescription(e.target.value)}
            rows={2}
            style={{
              width: '100%',
              padding: '6px 8px',
              border: '1px solid var(--border-input)',
              borderRadius: 4,
              background: 'var(--bg)',
              color: 'var(--text)',
              fontSize: 'var(--fs-sm)',
              resize: 'vertical',
              boxSizing: 'border-box',
            }}
          />
        </div>

        {/* CQRS classification (#201 Phase 3) */}
        <div>
          <label style={{ display: 'block', fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)', marginBottom: 4 }}>
            Kind (CQRS)
          </label>
          <select
            value={actionKind}
            onChange={e => setActionKind(e.target.value as ActionKind | '')}
            style={{
              width: '100%', padding: '6px 8px', border: '1px solid var(--border-input)', borderRadius: 4,
              background: 'var(--bg)', color: 'var(--text)', fontSize: 'var(--fs-sm)', boxSizing: 'border-box',
            }}
          >
            <option value="">— unclassified —</option>
            {ACTION_KINDS.map(k => <option key={k} value={k}>{k}</option>)}
          </select>
        </div>

        {/* Internal flag */}
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 'var(--fs-sm)' }}>
          <input type="checkbox" checked={internal} onChange={e => setInternal(e.target.checked)} />
          <span>Internal (not exposed on public surface)</span>
        </label>

        {/* Returns */}
        <div>
          <label style={{ display: 'block', fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)', marginBottom: 4 }}>
            Returns type
          </label>
          <input
            value={returnsType}
            onChange={e => setReturnsType(e.target.value)}
            style={{
              width: '100%',
              padding: '6px 8px',
              border: '1px solid var(--border-input)',
              borderRadius: 4,
              background: 'var(--bg)',
              color: 'var(--text)',
              fontSize: 'var(--fs-sm)',
              boxSizing: 'border-box',
            }}
            placeholder="void, string, Order, ..."
          />
        </div>

        {/* Params */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Params</span>
            <Button size="sm" variant="ghost" icon="plus" onClick={addParam}>Add</Button>
          </div>
          {params.map((p, i) => (
            <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center' }}>
              <input
                value={p.name}
                onChange={e => updateParam(i, 'name', e.target.value)}
                placeholder="name"
                style={{
                  flex: 1,
                  padding: '4px 6px',
                  border: '1px solid var(--border-input)',
                  borderRadius: 4,
                  background: 'var(--bg)',
                  color: 'var(--text)',
                  fontSize: 'var(--fs-xs)',
                }}
              />
              <input
                value={p.type}
                onChange={e => updateParam(i, 'type', e.target.value)}
                placeholder="type"
                style={{
                  flex: 1,
                  padding: '4px 6px',
                  border: '1px solid var(--border-input)',
                  borderRadius: 4,
                  background: 'var(--bg)',
                  color: 'var(--text)',
                  fontSize: 'var(--fs-xs)',
                }}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 'var(--fs-xs)' }}>
                <input type="checkbox" checked={!!p.required} onChange={e => updateParam(i, 'required', e.target.checked)} />
                req
              </label>
              <button
                onClick={() => removeParam(i)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--danger)', padding: 2 }}
              >
                <Icon name="close" size={14} />
              </button>
            </div>
          ))}
          {params.length === 0 && (
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>No params</span>
          )}
        </div>

        {/* Flow steps */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Flow</span>
          </div>

          {/* Step adder */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
            {FLOW_STEP_KINDS.map(kind => (
              <button
                key={kind}
                onClick={() => addFlowStep(kind)}
                style={{
                  padding: '2px 8px',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  background: 'var(--bg)',
                  color: 'var(--text-subtle)',
                  fontSize: 'var(--fs-xs)',
                  cursor: 'pointer',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                + {kind}
              </button>
            ))}
          </div>

          {/* Editable flow list — simplified inline rows for v1 */}
          {flow.map((step, i) => (
            <div
              key={i}
              style={{
                display: 'flex',
                gap: 6,
                alignItems: 'flex-start',
                padding: '4px 0',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', minWidth: 20 }}>
                {i + 1}.
              </span>
              <span style={{ fontSize: 'var(--fs-xs)', fontFamily: 'var(--font-mono)', color: 'var(--accent)', minWidth: 90 }}>
                {step.kind}
              </span>
              {step.kind === 'assign' && (
                <>
                  <input
                    value={step.target}
                    onChange={e => setFlow(steps => steps.map((s, idx) => idx === i ? { ...s, target: e.target.value } as FlowStep : s))}
                    placeholder="target"
                    style={{ flex: 1, padding: '2px 4px', border: '1px solid var(--border-input)', borderRadius: 3, fontSize: 'var(--fs-xs)', background: 'var(--bg)', color: 'var(--text)' }}
                  />
                  <input
                    value={step.value}
                    onChange={e => setFlow(steps => steps.map((s, idx) => idx === i ? { ...s, value: e.target.value } as FlowStep : s))}
                    placeholder="value"
                    style={{ flex: 1, padding: '2px 4px', border: '1px solid var(--border-input)', borderRadius: 3, fontSize: 'var(--fs-xs)', background: 'var(--bg)', color: 'var(--text)' }}
                  />
                </>
              )}
              {step.kind === 'emitEvent' && (
                <>
                  <select
                    value={step.eventRef ?? ''}
                    onChange={e => {
                      const ev = events.find(x => x.uuid === e.target.value);
                      setFlow(steps => steps.map((s, idx) => idx === i
                        ? { ...s, eventRef: ev?.uuid || undefined, name: ev ? ev.name : (s as { name: string }).name } as FlowStep
                        : s));
                    }}
                    style={{ flex: '0 0 130px', padding: '2px 4px', border: '1px solid var(--border-input)', borderRadius: 3, fontSize: 'var(--fs-xs)', background: 'var(--bg)', color: 'var(--text)' }}
                  >
                    <option value="">— custom —</option>
                    {events.map(ev => <option key={ev.uuid} value={ev.uuid}>{ev.name}</option>)}
                  </select>
                  <input
                    value={step.name}
                    disabled={!!step.eventRef}
                    onChange={e => setFlow(steps => steps.map((s, idx) => idx === i ? { ...s, name: e.target.value } as FlowStep : s))}
                    placeholder="event name"
                    style={{ flex: 1, padding: '2px 4px', border: '1px solid var(--border-input)', borderRadius: 3, fontSize: 'var(--fs-xs)', background: 'var(--bg)', color: 'var(--text)' }}
                  />
                </>
              )}
              {step.kind === 'invokeAction' && (
                <input
                  value={step.actionRef}
                  onChange={e => setFlow(steps => steps.map((s, idx) => idx === i ? { ...s, actionRef: e.target.value } as FlowStep : s))}
                  placeholder="action UUID"
                  style={{ flex: 1, padding: '2px 4px', border: '1px solid var(--border-input)', borderRadius: 3, fontSize: 'var(--fs-xs)', background: 'var(--bg)', color: 'var(--text)' }}
                />
              )}
              {step.kind === 'branch' && (
                <input
                  value={step.when}
                  onChange={e => setFlow(steps => steps.map((s, idx) => idx === i ? { ...s, when: e.target.value } as FlowStep : s))}
                  placeholder="when expression"
                  style={{ flex: 1, padding: '2px 4px', border: '1px solid var(--border-input)', borderRadius: 3, fontSize: 'var(--fs-xs)', background: 'var(--bg)', color: 'var(--text)' }}
                />
              )}
              {step.kind === 'wait' && (
                <>
                  <select
                    value={step.eventRef ?? ''}
                    onChange={e => {
                      const ev = events.find(x => x.uuid === e.target.value);
                      setFlow(steps => steps.map((s, idx) => idx === i
                        ? { ...s, eventRef: ev?.uuid || undefined, for: ev ? ev.name : (s as { for: string }).for } as FlowStep
                        : s));
                    }}
                    style={{ flex: '0 0 130px', padding: '2px 4px', border: '1px solid var(--border-input)', borderRadius: 3, fontSize: 'var(--fs-xs)', background: 'var(--bg)', color: 'var(--text)' }}
                  >
                    <option value="">— custom —</option>
                    {events.map(ev => <option key={ev.uuid} value={ev.uuid}>{ev.name}</option>)}
                  </select>
                  <input
                    value={step.for}
                    disabled={!!step.eventRef}
                    onChange={e => setFlow(steps => steps.map((s, idx) => idx === i ? { ...s, for: e.target.value } as FlowStep : s))}
                    placeholder="event name or duration"
                    style={{ flex: 1, padding: '2px 4px', border: '1px solid var(--border-input)', borderRadius: 3, fontSize: 'var(--fs-xs)', background: 'var(--bg)', color: 'var(--text)' }}
                  />
                </>
              )}
              {step.kind === 'callExternal' && (
                <input
                  value={step.target}
                  onChange={e => setFlow(steps => steps.map((s, idx) => idx === i ? { ...s, target: e.target.value } as FlowStep : s))}
                  placeholder="service.operation"
                  style={{ flex: 1, padding: '2px 4px', border: '1px solid var(--border-input)', borderRadius: 3, fontSize: 'var(--fs-xs)', background: 'var(--bg)', color: 'var(--text)' }}
                />
              )}
              <button
                onClick={() => removeFlowStep(i)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--danger)', padding: 2, flexShrink: 0 }}
              >
                <Icon name="close" size={12} />
              </button>
            </div>
          ))}
          {flow.length === 0 && (
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>No steps — click a kind above to add</span>
          )}
        </div>

        {error && (
          <div style={{ color: 'var(--danger)', fontSize: 'var(--fs-sm)' }}>{error}</div>
        )}
      </div>

      {/* Footer */}
      <div
        style={{
          padding: '12px 16px',
          borderTop: '1px solid var(--border)',
          display: 'flex',
          gap: 8,
          justifyContent: 'flex-end',
        }}
      >
        <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving…' : isNew ? 'Create' : 'Update'}
        </Button>
      </div>
    </div>
  );
}

// ── Main tab component ────────────────────────────────────────────────────────

export function EntityActionsTab({ entity, actions, events = [], classifier, onActionsChanged }: EntityActionsTabProps) {
  const operationOf = useMemo(
    () => new Map((classifier?.ownedOperations ?? []).map(operation => [operation.id ?? '', { kind: 'activity' as const, operation }])),
    [classifier],
  );
  const hasActivity = useCallback((id: string) => operationOf.has(id), [operationOf]);
  const [selectedAction, setSelectedAction] = useState<Action | 'new' | null>(null);
  const [expandedUuid, setExpandedUuid] = useState<string | null>(null);
  const [flowView, setFlowView] = useState<FlowView>('list');
  const [deleting, setDeleting] = useState<string | null>(null);

  const handleDelete = useCallback(async (action: Action) => {
    if (!confirm(`Delete action "${action.name}"? This cannot be undone.`)) return;
    setDeleting(action.uuid);
    try {
      await model().save('actions.delete', [action.uuid]);
      onActionsChanged?.();
    } catch (e) {
      console.error('Failed to delete action:', e);
    } finally {
      setDeleting(null);
    }
  }, [onActionsChanged]);

  return (
    <div style={{ flex: 1, overflow: 'auto', padding: 16, position: 'relative' }}>

      {/* Toolbar */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
        <Only may="actions.add">
          <Button
            size="sm"
            variant="primary"
            icon="plus"
            onClick={() => setSelectedAction('new')}
          >
            New action
          </Button>
        </Only>
      </div>

      {/* Empty state */}
      {actions.length === 0 && (
        <EmptyState
          kind="empty"
          title="No actions"
          message={`${entity.name} has no actions yet. Actions model the behavior this entity exposes.`}
          action={{ label: 'Add action', onClick: () => setSelectedAction('new') }}
        />
      )}

      {/* Action rows */}
      {actions.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {actions.map(action => (
            <div
              key={action.uuid}
              style={{
                border: '1px solid var(--border)',
                borderRadius: 6,
                background: 'var(--bg-raised)',
                overflow: 'hidden',
              }}
            >
              {/* Row header */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 12px',
                  cursor: 'pointer',
                }}
                onClick={() => setExpandedUuid(x => x === action.uuid ? null : action.uuid)}
              >
                <Icon
                  name={expandedUuid === action.uuid ? 'chevron' : 'chevronR'}
                  size={14}
                  style={{ color: 'var(--text-muted)', flexShrink: 0 }}
                />
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-sm)', fontWeight: 600, flex: 1 }}>
                  {action.name}
                  {action.actionKind && (
                    <span
                      style={{
                        marginLeft: 8, padding: '0 6px', borderRadius: 3, fontSize: 'var(--fs-xs)', fontWeight: 600,
                        color: action.actionKind === 'command' ? 'var(--accent)' : 'var(--info, #0ea5e9)',
                        background: action.actionKind === 'command' ? 'color-mix(in srgb, var(--accent) 13%, transparent)' : 'color-mix(in srgb, #0ea5e9 13%, transparent)',
                      }}
                    >
                      {action.actionKind}
                    </span>
                  )}
                  {action.internal && (
                    <span style={{ marginLeft: 8, fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', fontWeight: 400 }}>
                      internal
                    </span>
                  )}
                </span>
                {action.description && (
                  <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)', flex: 2 }}>
                    {action.description}
                  </span>
                )}
                <Only may="actions.save">
                  <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="edit"
                      onClick={(e) => { e.stopPropagation(); setSelectedAction(action); }}
                    />
                    <Button
                      size="sm"
                      variant="danger"
                      icon="close"
                      disabled={deleting === action.uuid}
                      onClick={(e) => { e.stopPropagation(); handleDelete(action); }}
                    />
                  </div>
                </Only>
              </div>

              {/* Expanded detail */}
              {expandedUuid === action.uuid && (
                <div style={{ padding: '0 12px 12px 32px', borderTop: '1px solid var(--border)' }}>
                  {/* Params */}
                  {action.params && action.params.length > 0 && (
                    <div style={{ marginBottom: 8, marginTop: 8 }}>
                      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)', marginBottom: 4 }}>Params</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {action.params.map((p, i) => (
                          <span
                            key={i}
                            style={{
                              padding: '1px 8px',
                              borderRadius: 12,
                              background: 'var(--bg-subtle)',
                              border: '1px solid var(--border)',
                              fontSize: 'var(--fs-xs)',
                              fontFamily: 'var(--font-mono)',
                              color: 'var(--text)',
                            }}
                          >
                            {p.name}: {p.type}{p.required ? ' *' : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {/* Returns */}
                  {action.returns && (
                    <div style={{ marginBottom: 8, fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)' }}>
                      Returns: <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text)' }}>{action.returns.type}</span>
                    </div>
                  )}
                  {/* Flow */}
                  <div style={{ marginTop: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)', flex: 1 }}>Flow</span>
                      <FlowViewToggle value={flowView} onChange={setFlowView} />
                    </div>
                    {flowView === 'list' ? (
                      <ActionFlowList flow={action.flow ?? []} />
                    ) : (
                      operationOf.has(action.uuid) && (
                        <BehaviorDiagramInPage
                          behavior={operationOf.get(action.uuid)!}
                          owner={classifier?.name}
                          height={300}
                          hasActivity={hasActivity}
                          onOpenActivity={setExpandedUuid}
                        />
                      )
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Side panel */}
      {selectedAction !== null && (
        <ActionPanel
          action={selectedAction === 'new' ? null : selectedAction}
          entityUuid={entity.uuid}
          events={events}
          onClose={() => setSelectedAction(null)}
          onSaved={onActionsChanged}
        />
      )}
    </div>
  );
}
