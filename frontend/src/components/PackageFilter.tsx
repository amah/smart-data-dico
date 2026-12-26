import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Package } from '../types';
import { Icon } from './ui';

/** `?package=`: only this package is listed. An empty string for all of them. */
export function usePackageParam(): [string, (name: string) => void] {
  const [params, setParams] = useSearchParams();
  const setPackage = useCallback((name: string) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (name) next.set('package', name);
      else next.delete('package');
      return next;
    }, { replace: true });
  }, [setParams]);
  return [params.get('package') ?? '', setPackage];
}

interface PackageFilterProps {
  value: string;
  packages: Array<Pick<Package, 'id' | 'name'>>;
  onChange: (name: string) => void;
}

export default function PackageFilter({ value, packages, onChange }: PackageFilterProps) {
  return (
    <label className="relative inline-flex items-center gap-1.5 shrink-0 max-sm:w-11 max-sm:h-11 max-sm:justify-center max-sm:rounded-token-sm max-sm:border max-sm:border-[var(--border-strong)] max-sm:focus-within:outline max-sm:focus-within:outline-2" style={{ fontSize: 'var(--fs-sm)', color: value ? 'var(--accent)' : 'var(--text-muted)' }} title={value ? `Only ${value}` : undefined}>
      <Icon name="filter" size={12} />
      <select
        value={value}
        aria-label="Filter by package"
        onChange={(e) => onChange(e.target.value)}
        // On a phone the icon stands for it, tinted when a package is chosen.
        className="h-7 max-w-36 max-sm:absolute max-sm:inset-0 max-sm:w-full max-sm:h-full max-sm:opacity-0"
        style={{
          padding: '0 6px',
          fontSize: 'var(--fs-sm)',
          fontFamily: 'inherit',
          background: 'var(--bg-raised)',
          color: 'var(--text)',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--radius-sm)',
        }}
      >
        <option value="">all packages</option>
        {packages.map((p) => <option key={p.id ?? p.name} value={p.name}>{p.name}</option>)}
      </select>
    </label>
  );
}
