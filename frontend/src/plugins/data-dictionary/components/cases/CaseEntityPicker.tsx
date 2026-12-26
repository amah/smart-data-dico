import { useState, useEffect } from 'react';
import { loadEntities, type FlatEntity } from './caseEntities';

interface CaseEntityPickerProps {
  selected: string[];
  onChange: (uuids: string[]) => void;
}

export default function CaseEntityPicker({ selected, onChange }: CaseEntityPickerProps) {
  const [entities, setEntities] = useState<FlatEntity[]>([]);
  const [search, setSearch] = useState('');
  const [hasFailed, setHasFailed] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadEntities().then(setEntities).catch(() => setHasFailed('yes')).finally(() => setLoading(false));
  }, []);

  const toggle = (uuid: string) => {
    if (selected.includes(uuid)) {
      onChange(selected.filter((u) => u !== uuid));
    } else {
      onChange([...selected, uuid]);
    }
  };

  const filtered = search
    ? entities.filter((e) => e.name.toLowerCase().includes(search.toLowerCase()) || e.service.toLowerCase().includes(search.toLowerCase()))
    : entities;

  // Group by service
  const grouped = new Map<string, FlatEntity[]>();
  for (const e of filtered) {
    if (!grouped.has(e.service)) grouped.set(e.service, []);
    grouped.get(e.service)!.push(e);
  }

  if (loading) return <span className="loading loading-spinner loading-sm" />;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <input
          type="text"
          className="input input-bordered input-sm flex-1"
          placeholder="Search entities…"
          aria-label="Search entities"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <span role="status" className="text-xs" style={{ color: 'var(--text-muted)' }}>{selected.length} selected</span>
      </div>

      {/* Selected chips */}
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {selected.map((uuid) => {
            const e = entities.find((x) => x.uuid === uuid);
            return (
              <span key={uuid} className="badge badge-primary gap-1">
                {e?.name || uuid.slice(0, 8)}
                <button type="button" className="text-xs min-w-6 min-h-6" aria-label={`Remove ${e?.name ?? 'this entity'}`} onClick={() => toggle(uuid)}>&times;</button>
              </span>
            );
          })}
        </div>
      )}

      {/* Entity list */}
      <div className="max-h-60 overflow-y-auto border border-base-300 rounded p-2 space-y-2">
        {[...grouped.entries()].map(([service, ents]) => (
          <div key={service}>
            <div className="text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>{service}</div>
            {ents.map((e) => (
              <label key={e.uuid} className="flex items-center gap-2 cursor-pointer py-0.5 max-sm:min-h-11 hover:bg-base-200 rounded px-1">
                <input
                  type="checkbox"
                  className="checkbox checkbox-xs checkbox-primary"
                  checked={selected.includes(e.uuid)}
                  onChange={() => toggle(e.uuid)}
                />
                <span className="text-sm">{e.name}</span>
              </label>
            ))}
          </div>
        ))}
        {filtered.length === 0 && <p className="text-xs" style={{ color: 'var(--text-muted)' }}>{hasFailed ? 'The entities could not be loaded. Reload the page to try again.' : 'No entity matches the search.'}</p>}
      </div>
    </div>
  );
}
