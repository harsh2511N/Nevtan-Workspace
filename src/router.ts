import { useEffect, useState } from 'react';

export interface Route {
  parts: string[];
  query: URLSearchParams;
}

function parse(): Route {
  const raw = location.hash.replace(/^#\/?/, '');
  const [p, q = ''] = raw.split('?');
  return { parts: p.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(q) };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const onChange = () => setRoute(parse());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function href(path: string, query?: Record<string, string | null | undefined>) {
  const qs = new URLSearchParams();
  Object.entries(query ?? {}).forEach(([k, v]) => {
    if (v != null && v !== '') qs.set(k, v);
  });
  const s = qs.toString();
  return `#/${path.replace(/^\/+/, '')}${s ? `?${s}` : ''}`;
}

export function go(path: string, query?: Record<string, string | null | undefined>) {
  location.hash = href(path, query);
}

/** Merge into the current query string (keeps the current page). */
export function setQuery(patch: Record<string, string | null | undefined>, replace = false) {
  const { parts, query } = parse();
  Object.entries(patch).forEach(([k, v]) => {
    if (v == null || v === '') query.delete(k);
    else query.set(k, v);
  });
  const s = query.toString();
  const next = `#/${parts.map(encodeURIComponent).join('/')}${s ? `?${s}` : ''}`;
  if (replace) history.replaceState(null, '', next);
  if (replace) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = next;
}

/** Open a task's drawer from anywhere: navigate to its list and set ?task=. */
export function taskHref(listId: string, taskId: string, view?: string | null) {
  return href(`list/${listId}`, { view: view ?? undefined, task: taskId });
}
