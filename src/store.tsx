import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DB, Organization, User, Workspace } from './types';
import * as api from './mock/api';
import { ApiError } from './mock/api';
import { createSeed, DB_VERSION, migrateColors } from './mock/seed';

// "Session" = the mock equivalent of an HttpOnly session cookie. Only the
// user id is stored; the fake database is persisted to localStorage so every
// flow survives a page reload.
const DB_KEY = 'nevtan-mock-db';
const SESSION_KEY = 'nevtan-mock-session';
const PREFS_KEY = 'nevtan-mock-prefs';
const CTX_KEY = 'nevtan-mock-ctx';

export interface Prefs {
  theme: 'light' | 'dark' | 'system';
  simulateErrors: boolean;
  latency: boolean;
}
export interface Toast {
  id: number;
  kind: 'success' | 'error' | 'info';
  text: string;
}
interface Ctx {
  orgId: string | null;
  workspaceId: string | null;
}

function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function save(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable — app still works in memory */
  }
}

type Act = <T>(fn: (draft: DB, meId: string) => T, opts?: { success?: string; noFail?: boolean }) => T | undefined;

interface Store {
  db: DB;
  me: User | null;
  org: Organization | null;
  workspace: Workspace | null;
  myOrgs: Organization[];
  workspaces: Workspace[];
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;
  act: Act;
  toast: (kind: Toast['kind'], text: string) => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<User>;
  logout: () => void;
  resetDemo: () => void;
  switchOrg: (orgId: string) => void;
  switchWorkspace: (wsId: string) => void;
  shouldFail: () => boolean;
}

const StoreContext = createContext<Store | null>(null);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function StoreProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB>(() => {
    const stored = load<DB>(DB_KEY);
    if (!stored) return createSeed();
    if (stored.version === DB_VERSION) return stored;
    // Re-skins only change colors, so existing data is repainted, not dropped.
    if (stored.version >= 3) return migrateColors(stored);
    return createSeed();
  });
  const [session, setSession] = useState<string | null>(() => load<string>(SESSION_KEY));
  const [prefs, setPrefsState] = useState<Prefs>(() => ({ theme: 'light', simulateErrors: false, latency: true, ...(load<Prefs>(PREFS_KEY) ?? {}) }));
  const [ctx, setCtx] = useState<Ctx>(() => load<Ctx>(CTX_KEY) ?? { orgId: null, workspaceId: null });
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dbRef = useRef(db);
  dbRef.current = db;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const sessionRef = useRef(session);
  sessionRef.current = session;

  useEffect(() => save(DB_KEY, db), [db]);
  useEffect(() => save(SESSION_KEY, session), [session]);
  useEffect(() => save(PREFS_KEY, prefs), [prefs]);
  useEffect(() => save(CTX_KEY, ctx), [ctx]);

  // Theme
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const dark = prefs.theme === 'dark' || (prefs.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      root.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [prefs.theme]);

  // Sync across browser tabs (e.g. log in as two different users side by side).
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === DB_KEY && e.newValue) setDb(JSON.parse(e.newValue));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const toastId = useRef(1);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (kind: Toast['kind'], text: string) => {
      const id = toastId.current++;
      setToasts((t) => [...t.slice(-3), { id, kind, text }]);
      setTimeout(() => dismissToast(id), kind === 'error' ? 5000 : 3000);
    },
    [dismissToast],
  );

  const shouldFail = useCallback(() => prefsRef.current.simulateErrors && Math.random() < 0.35, []);

  const act: Act = useCallback(
    (fn, opts) => {
      const meId = sessionRef.current;
      if (!meId) {
        toast('error', 'Your session has expired. Please sign in again.');
        return undefined;
      }
      if (!opts?.noFail && shouldFail()) {
        toast('error', 'Simulated server error (500) — nothing was saved. Please retry.');
        return undefined;
      }
      const draft = structuredClone(dbRef.current);
      try {
        const result = fn(draft, meId);
        dbRef.current = draft;
        setDb(draft);
        if (opts?.success) toast('success', opts.success);
        return result;
      } catch (e) {
        if (e instanceof ApiError) toast('error', e.message);
        else {
          console.error(e);
          toast('error', 'Something went wrong. Please try again.');
        }
        return undefined;
      }
    },
    [toast, shouldFail],
  );

  const runAnon = useCallback(async <T,>(fn: (draft: DB) => T): Promise<T> => {
    if (prefsRef.current.latency) await sleep(450);
    const draft = structuredClone(dbRef.current);
    const result = fn(draft); // throws ApiError to the caller (form shows it)
    dbRef.current = draft;
    setDb(draft);
    return result;
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const user = await runAnon((d) => api.login(d, { email, password }));
      setSession(user.id);
      setCtx({ orgId: null, workspaceId: null });
      return user;
    },
    [runAnon],
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const user = await runAnon((d) => api.register(d, { name, email, password }));
      setSession(user.id);
      setCtx({ orgId: null, workspaceId: null });
      return user;
    },
    [runAnon],
  );

  const logout = useCallback(() => {
    setSession(null);
    setCtx({ orgId: null, workspaceId: null });
    location.hash = '#/login';
  }, []);

  const resetDemo = useCallback(() => {
    const fresh = createSeed();
    dbRef.current = fresh;
    setDb(fresh);
    if (sessionRef.current && !fresh.users.some((u) => u.id === sessionRef.current)) setSession(null);
    setCtx({ orgId: null, workspaceId: null });
    toast('success', 'Demo data has been reset');
  }, [toast]);

  const me = session ? db.users.find((u) => u.id === session) ?? null : null;
  const myOrgs = useMemo(() => (me ? api.myOrgs(db, me.id) : []), [db, me]);
  const org = myOrgs.find((o) => o.id === ctx.orgId) ?? myOrgs[0] ?? null;
  const workspaces = useMemo(() => (org ? db.workspaces.filter((w) => w.orgId === org.id) : []), [db, org]);
  const workspace = workspaces.find((w) => w.id === ctx.workspaceId) ?? workspaces[0] ?? null;

  const switchOrg = useCallback((orgId: string) => setCtx({ orgId, workspaceId: null }), []);
  const switchWorkspace = useCallback(
    (wsId: string) => {
      const ws = dbRef.current.workspaces.find((w) => w.id === wsId);
      if (ws) setCtx({ orgId: ws.orgId, workspaceId: ws.id });
    },
    [],
  );

  const setPrefs = useCallback((p: Partial<Prefs>) => setPrefsState((prev) => ({ ...prev, ...p })), []);

  const value: Store = {
    db,
    me,
    org,
    workspace,
    myOrgs,
    workspaces,
    prefs,
    setPrefs,
    act,
    toast,
    toasts,
    dismissToast,
    login,
    register,
    logout,
    resetDemo,
    switchOrg,
    switchWorkspace,
    shouldFail,
  };
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const s = useContext(StoreContext);
  if (!s) throw new Error('useStore must be used inside StoreProvider');
  return s;
}

/** For components rendered only inside the authenticated shell. */
export function useAuthed() {
  const s = useStore();
  if (!s.me) throw new Error('Not authenticated');
  return { ...s, me: s.me };
}
