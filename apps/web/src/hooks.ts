import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

export type FilterParams = ReturnType<typeof useFilterParams>;

export function useFilterParams(defaults: Record<string, string> = {}, storageKey?: string) {
  const [urlParams, setSearchParams] = useSearchParams();
  const [pendingSearch, setPendingSearch] = useState(() => {
    if (!storageKey || urlParams.size) return null;
    try {
      return sessionStorage.getItem(storageKey) || null;
    } catch {
      return null;
    }
  });
  const searchParams = pendingSearch === null ? urlParams : new URLSearchParams(pendingSearch);
  const search = searchParams.toString();

  useEffect(() => {
    if (pendingSearch === null) return;
    setSearchParams(pendingSearch, { replace: true });
    setPendingSearch(null);
  }, [pendingSearch, setSearchParams]);

  useEffect(() => {
    if (!storageKey) return;
    try {
      sessionStorage.setItem(storageKey, search);
    } catch {
      // Фильтры продолжают работать через URL, если хранилище недоступно.
    }
  }, [storageKey, search]);

  const get = (key: string) => searchParams.get(key) || defaults[key] || '';

  const set = (updates: Record<string, string>) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(updates)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setSearchParams(next, { replace: true });
  };

  const toRecord = (): Record<string, string> => {
    const obj: Record<string, string> = {};
    searchParams.forEach((v, k) => { obj[k] = v; });
    return { ...defaults, ...obj };
  };

  return { get, set, toRecord };
}
