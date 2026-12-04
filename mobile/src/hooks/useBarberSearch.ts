import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/services';
import type { BarberListItem, BarberSearchFilters } from '@/types/models';

const PAGE_SIZE = 20;

interface Results {
  /** The search these results belong to. */
  key: string;
  items: BarberListItem[];
  total: number | null;
  error: Error | null;
}

/**
 * Paged barber search. Restarts when the filters (or location) change, ignores
 * responses that belong to an older search, and loads the next page on demand.
 */
export function useBarberSearch(filters: BarberSearchFilters, refreshKey = 0) {
  const [nonce, setNonce] = useState(0);
  // Numbers first: the JSON part may itself contain '#'.
  const requestKey = `${refreshKey}#${nonce}#${JSON.stringify(filters)}`;
  const [results, setResults] = useState<Results>({ key: '', items: [], total: null, error: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const latest = useRef(requestKey);
  latest.current = requestKey;

  const fetchPage = useCallback(async (key: string, offset: number) => {
    const f = JSON.parse(key.split('#').slice(2).join('#')) as BarberSearchFilters;
    try {
      const res = await api.searchBarbers({ ...f, limit: PAGE_SIZE, offset });
      if (key !== latest.current) return;
      setResults((prev) => {
        const base = offset === 0 || prev.key !== key ? [] : prev.items;
        const seen = new Set(base.map((b) => b.id));
        return { key, items: [...base, ...res.items.filter((b) => !seen.has(b.id))], total: res.total, error: null };
      });
    } catch (e) {
      if (key === latest.current) setResults((prev) => ({ ...prev, key, error: e as Error, ...(offset === 0 && { items: [], total: null }) }));
    } finally {
      if (key === latest.current) setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    fetchPage(requestKey, 0);
  }, [fetchPage, requestKey]);

  const loading = results.key !== requestKey;
  const { items, total, error } = loading ? { items: [], total: null, error: null } : results;
  const hasMore = total != null && items.length < total;

  const loadMore = useCallback(() => {
    if (loading || loadingMore || !hasMore || error) return;
    setLoadingMore(true);
    fetchPage(requestKey, items.length);
  }, [loading, loadingMore, hasMore, error, fetchPage, requestKey, items.length]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  return { items, total, loading, loadingMore, error, hasMore, loadMore, reload };
}
