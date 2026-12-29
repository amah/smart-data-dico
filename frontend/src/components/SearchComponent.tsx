import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from '../navigation';
import { useAnswer } from '../model/hooks';
import { SEARCH_KINDS, type SearchKind } from '../plugins/search/kinds';
import type { SearchFilters } from '../plugins/search/services/SearchService';
import type { SearchResult } from '../types';

const TYPE_BADGES: Record<string, string> = {
  entity: 'badge-primary',
  attribute: 'badge-secondary',
  metadata: 'badge-accent',
  relationship: 'badge-info',
  package: 'badge-warning',
};

/** Documentation has its own page. */
const FILTER_KINDS = (Object.keys(SEARCH_KINDS) as SearchKind[]).filter((kind) => kind !== 'document' && kind !== 'documentation-chunk');

const NO_RESULTS: SearchResult[] = [];

const SearchComponent = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';

  const [query, setQuery] = useState(initialQuery);
  // What is searched is in the address.
  const wanted: SearchFilters = {};
  for (const key of ['type', 'service', 'stereotype', 'hasMetadata'] as const) {
    const value = searchParams.get(key);
    if (value && value !== 'all') wanted[key] = value;
  }
  const { answer, refusal, refresh } = useAnswer('search.results', initialQuery.trim() ? [initialQuery, ...(Object.keys(wanted).length ? [wanted] : [])] as [string, SearchFilters?] : undefined);
  const results = answer ?? NO_RESULTS;
  const loading = !!initialQuery.trim() && !answer && !refusal;
  const error = answer ? null : refusal?.reason;
  const [focusedIdx, setFocusedIdx] = useState(-1);
  const [filters, setFilters] = useState({
    type: searchParams.get('type') || 'all',
    service: searchParams.get('service') || 'all',
    stereotype: searchParams.get('stereotype') || 'all',
    hasMetadata: searchParams.get('hasMetadata') || '',
  });
  const { answer: availableServices = [] } = useAnswer('packages.names', []);
  const { answer: stereotypes = [] } = useAnswer('stereotypes.all', ['entity']);

  // Back and forward change the address, not the field.
  useEffect(() => setQuery(initialQuery), [initialQuery]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params: any = { q: query };
    if (filters.type !== 'all') params.type = filters.type;
    if (filters.service !== 'all') params.service = filters.service;
    if (filters.stereotype !== 'all') params.stereotype = filters.stereotype;
    if (filters.hasMetadata) params.hasMetadata = filters.hasMetadata;
    setSearchParams(params);
    if (query === initialQuery) void refresh();
  };

  const handleFilterChange = (key: string, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const highlightText = (text: string, term: string) => {
    if (!term.trim()) return text;
    const regex = new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    const parts = text.split(regex);
    return parts.map((part, i) =>
      regex.test(part) ? <mark key={i} className="bg-primary/30">{part}</mark> : part,
    );
  };

  const getResultLink = (result: SearchResult) => {
    if (result.route) return result.route;
    if (result.type === 'package') return `/packages/${result.service}`;
    if (result.type === 'relationship') return `/packages/${result.service}`;
    return `/packages/${result.service}/entities/${result.entityName}`;
  };

  return (
    <div className="card bg-base-100 shadow-xl">
      <div className="card-body">
        <h2 className="card-title text-2xl mb-6">Search Data Dictionary</h2>

        <form onSubmit={handleSearch} className="mb-6">
          <div className="flex gap-4">
            <div className="form-control flex-1">
              <div className="join w-full">
                <input
                  type="text"
                  placeholder="Search entities, attributes, metadata, relationships... (↑↓ to navigate, Enter to open)"
                  className="input input-bordered join-item w-full"
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setFocusedIdx(-1); }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setFocusedIdx(i => Math.min(i + 1, results.length - 1));
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setFocusedIdx(i => Math.max(i - 1, 0));
                    } else if (e.key === 'Enter' && focusedIdx >= 0 && focusedIdx < results.length) {
                      e.preventDefault();
                      navigate(getResultLink(results[focusedIdx]));
                    }
                  }}
                />
                <button type="submit" className="btn btn-primary join-item">Search</button>
              </div>
            </div>
          </div>
        </form>

        {/* Facet Filters */}
        <div className="flex flex-wrap gap-3 mb-6">
          <div className="form-control">
            <select
              className="select select-bordered select-sm"
              value={filters.type}
              onChange={(e) => handleFilterChange('type', e.target.value)}
            >
              <option value="all">All Types</option>
              {FILTER_KINDS.map((kind) => <option key={kind} value={kind}>{SEARCH_KINDS[kind]}</option>)}
            </select>
          </div>

          <div className="form-control">
            <select
              className="select select-bordered select-sm"
              value={filters.service}
              onChange={(e) => handleFilterChange('service', e.target.value)}
            >
              <option value="all">All Services</option>
              {availableServices.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="form-control">
            <select
              className="select select-bordered select-sm"
              value={filters.stereotype}
              onChange={(e) => handleFilterChange('stereotype', e.target.value)}
            >
              <option value="all">All Stereotypes</option>
              {stereotypes.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>

          <div className="form-control">
            <input
              type="text"
              className="input input-bordered input-sm w-56"
              placeholder='e.g. pii or pii=true'
              title="Filter results that carry a value under this name"
              value={filters.hasMetadata}
              onChange={(e) => handleFilterChange('hasMetadata', e.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center items-center h-64">
            <span className="loading loading-spinner loading-lg" />
          </div>
        ) : error ? (
          <div className="alert alert-error"><span>Failed to perform search. {error}</span></div>
        ) : results.length === 0 && initialQuery ? (
          <div className="alert alert-info">
            <span>No results found for "{initialQuery}". Try a different search term or adjust filters.</span>
          </div>
        ) : results.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="table table-sm w-full">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Name</th>
                  <th>Service</th>
                  <th>Description</th>
                  <th>Context</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {results.map((result, index) => {
                  const href = getResultLink(result);
                  return (
                    <tr
                      key={index}
                      className={`hover cursor-pointer ${focusedIdx === index ? 'bg-primary/10' : ''}`}
                      onClick={() => navigate(href)}
                    >
                      <td>
                        <span className={`badge badge-sm ${TYPE_BADGES[result.type] || 'badge-ghost'}`}>
                          {SEARCH_KINDS[result.type as SearchKind] ?? result.type}
                        </span>
                      </td>
                      <td className="font-mono font-medium">{highlightText(result.name, query)}</td>
                      <td><span className="badge badge-ghost badge-sm">{result.service}</span></td>
                      <td className="max-w-xs truncate text-sm">{highlightText(result.description, query)}</td>
                      <td className="text-xs text-base-content/60">{result.matchContext || ''}</td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <Link to={href} className="btn btn-xs btn-ghost">
                          View
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        {results.length > 0 && (
          <div className="mt-4 text-sm text-base-content/70">
            {results.length} {results.length === 1 ? 'result' : 'results'}
          </div>
        )}
      </div>
    </div>
  );
};

export default SearchComponent;
