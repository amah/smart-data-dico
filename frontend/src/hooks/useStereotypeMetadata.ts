import { useState, useEffect, useMemo } from 'react';
import { stereotypeApi } from '../services/api';
import type { Stereotype, StereotypeTarget, Attribute, MetadataEntry, MetadataValue } from '../types';

export interface MetadataColumn {
  /** Metadata definition name (key in the metadata array) */
  name: string;
  /** Human-readable label */
  label: string;
  /** Value type: string, number, flag, boolean, date, rule */
  type: string;
  /** Whether required by the stereotype */
  required: boolean;
  /** Description tooltip */
  description?: string;
  /** Source stereotype id */
  stereotypeId: string;
  /** Source stereotype name */
  stereotypeName: string;
}

/**
 * Fetches all stereotypes and derives metadata column definitions.
 * Can be filtered by appliesTo target (entity, attribute, relationship).
 */
export function useStereotypeMetadata(appliesTo?: StereotypeTarget) {
  const [stereotypes, setStereotypes] = useState<Stereotype[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    stereotypeApi
      .getAll(appliesTo)
      .then(setStereotypes)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [appliesTo]);

  const stereotypeColumns = useMemo<MetadataColumn[]>(() => {
    const cols: MetadataColumn[] = [];
    for (const st of stereotypes) {
      for (const md of st.metadataDefinitions || []) {
        cols.push({
          name: md.name,
          label: md.name.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
          type: md.type,
          required: !!md.required,
          description: md.description,
          stereotypeId: st.id,
          stereotypeName: st.name,
        });
      }
    }
    return cols;
  }, [stereotypes]);

  /**
   * Every metadata column once. Columns are matched by name, so a field that
   * several stereotypes share (for example by inheriting it) is one column.
   */
  const allColumns = useMemo(() => {
    const byName = new Map<string, MetadataColumn>();
    for (const col of stereotypeColumns) if (!byName.has(col.name)) byName.set(col.name, col);
    return [...byName.values()];
  }, [stereotypeColumns]);

  /** Map from stereotype id to its columns */
  const columnsByStereotype = useMemo(() => {
    const map: Record<string, MetadataColumn[]> = {};
    for (const col of stereotypeColumns) {
      if (!map[col.stereotypeId]) map[col.stereotypeId] = [];
      map[col.stereotypeId].push(col);
    }
    return map;
  }, [stereotypeColumns]);

  return { stereotypes, allColumns, columnsByStereotype, loading };
}

/**
 * Get the metadata columns relevant to a set of attributes
 * (based on which stereotypes are actually used).
 */
export function getActiveColumns(
  attributes: Attribute[],
  allColumns: MetadataColumn[],
): MetadataColumn[] {
  // Collect all metadata keys actually present across attributes
  const usedKeys = new Set<string>();
  for (const attr of attributes) {
    for (const entry of attr.metadata || []) {
      usedKeys.add(entry.name);
    }
  }
  // Return columns that match used keys
  return allColumns.filter(col => usedKeys.has(col.name));
}

/**
 * Helper: get a metadata value from any element that carries a metadata
 * array (attribute, entity, relationship).
 * Returns MetadataValue | undefined (widened from string|number|boolean in #164).
 */
export function getMetadataValue(
  target: { metadata?: MetadataEntry[] },
  metadataName: string,
): MetadataValue | undefined {
  const entry = (target.metadata || []).find(m => m.name === metadataName);
  return entry?.value;
}

/**
 * Helper: set a metadata value, returning a new metadata array.
 * Accepts MetadataValue (widened from string|number|boolean in #164).
 */
export function setMetadataValue(
  currentMetadata: MetadataEntry[] | undefined,
  name: string,
  value: MetadataValue,
): MetadataEntry[] {
  const entries = [...(currentMetadata || [])];
  const idx = entries.findIndex(m => m.name === name);
  if (idx >= 0) {
    entries[idx] = { ...entries[idx], value };
  } else {
    entries.push({ name, value });
  }
  return entries;
}
