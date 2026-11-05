import { useSearchParams } from 'react-router';

export type FilterParams = ReturnType<typeof useFilterParams>;

export function useFilterParams(defaults: Record<string, string> = {}) {
  const [searchParams, setSearchParams] = useSearchParams();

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
