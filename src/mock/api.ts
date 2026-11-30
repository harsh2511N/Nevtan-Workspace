// Mock API. Every function takes the database draft and the authenticated
// user id, exactly like a NestJS service would take the request user. All
// tenant-owned reads and writes resolve the ownership chain
//   task → list → space → workspace → organization → membership
// and throw ApiError(404/403) when the caller has no access. The UI never
// filters data on its own for security purposes — it only calls these.

import type {
  DB,
  Folder,
  Invitation,
  Organization,
  OrgRole,
  Priority,
  Space,
  Task,
  TaskList,
  TaskStatus,
  User,
  Workspace,
} from '../types';
import { PRIORITIES, ROLE_RANK, ROLES } from '../types';
import { firstName, todayYmd } from '../utils';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export const nowIso = () => new Date().toISOString();

/** Non-cryptographic stand-in for SHA-256 so raw invite tokens are never stored. */
export function hashToken(token: string) {
  let h1 = 0x811c9dc5;
  let h2 = 0x12345678;
  for (let i = 0; i < token.length; i++) {
    const c = token.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822519);
  }
  return 'h_' + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
}

const notFound = (what = 'Resource') => new ApiError(404, 'NOT_FOUND', `${what} not found or you don't have access`);
const forbidden = (msg = 'You do not have permission to do that') => new ApiError(403, 'FORBIDDEN', msg);
const invalid = (msg: string) => new ApiError(400, 'VALIDATION_ERROR', msg);
const conflict = (msg: string) => new ApiError(409, 'CONFLICT', msg);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function requireName(value: string, label: string, max = 80) {
  const v = (value ?? '').trim();
  if (!v) throw invalid(`${label} is required`);
  if (v.length > max) throw invalid(`${label} must be at most ${max} characters`);
  return v;
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 40);

// ---------------------------------------------------------------------------
// Authorization
// ---------------------------------------------------------------------------

export type Need = 'read' | 'write' | 'admin';

export function roleIn(db: DB, userId: string, orgId: string): OrgRole | null {
  return db.orgMembers.find((m) => m.orgId === orgId && m.userId === userId)?.role ?? null;
}

function check(role: OrgRole | null, need: Need, what: string) {
  // Non-members get 404 so the existence of other tenants' data is hidden.
  if (!role) throw notFound(what);
  if (need === 'write' && ROLE_RANK[role] < ROLE_RANK.MEMBER) throw forbidden('Guests have read-only access');
  if (need === 'admin' && ROLE_RANK[role] < ROLE_RANK.ADMIN) throw forbidden('Only organization owners and admins can do that');
}

export function requireOrg(db: DB, userId: string, orgId: string, need: Need = 'read', what = 'Organization') {
  const org = db.orgs.find((o) => o.id === orgId);
  if (!org) throw notFound(what);
  check(roleIn(db, userId, org.id), need, what);
  return org;
}

export function requireWorkspace(db: DB, userId: string, wsId: string, need: Need = 'read', what = 'Workspace') {
  const ws = db.workspaces.find((w) => w.id === wsId);
  if (!ws) throw notFound(what);
  check(roleIn(db, userId, ws.orgId), need, what);
  return ws;
}

export function requireSpace(db: DB, userId: string, spaceId: string, need: Need = 'read', what = 'Space') {
  const space = db.spaces.find((s) => s.id === spaceId);
  if (!space) throw notFound(what);
  const workspace = requireWorkspace(db, userId, space.workspaceId, need, what);
  return { space, workspace };
}

export function requireList(db: DB, userId: string, listId: string, need: Need = 'read', what = 'List') {
  const list = db.lists.find((l) => l.id === listId);
  if (!list) throw notFound(what);
  const { space, workspace } = requireSpace(db, userId, list.spaceId, need, what);
  return { list, space, workspace };
}

export function requireTask(db: DB, userId: string, taskId: string, need: Need = 'read') {
  const task = db.tasks.find((t) => t.id === taskId);
  if (!task) throw notFound('Task');
  const chain = requireList(db, userId, task.listId, need, 'Task');
  return { task, ...chain };
}

export const canWrite = (db: DB, userId: string, wsId: string) => {
  const ws = db.workspaces.find((w) => w.id === wsId);
  const role = ws ? roleIn(db, userId, ws.orgId) : null;
  return !!role && ROLE_RANK[role] >= ROLE_RANK.MEMBER;
};

export const canAdmin = (db: DB, userId: string, orgId: string) => {
  const role = roleIn(db, userId, orgId);
  return !!role && ROLE_RANK[role] >= ROLE_RANK.ADMIN;
};

// ---------------------------------------------------------------------------
// Reads (scoped to the caller)
// ---------------------------------------------------------------------------

export function myOrgs(db: DB, userId: string): Organization[] {
  const ids = new Set(db.orgMembers.filter((m) => m.userId === userId).map((m) => m.orgId));
  return db.orgs.filter((o) => ids.has(o.id));
}

export function orgMembers(db: DB, userId: string, orgId: string) {
  requireOrg(db, userId, orgId);
  return db.orgMembers
    .filter((m) => m.orgId === orgId)
    .map((m) => ({ ...m, user: db.users.find((u) => u.id === m.userId)! }))
    .filter((m) => m.user);
}

export function workspaceMembers(db: DB, userId: string, wsId: string): User[] {
  const ws = requireWorkspace(db, userId, wsId);
  return orgMembers(db, userId, ws.orgId).map((m) => m.user);
}

export function workspaceStatuses(db: DB, userId: string, wsId: string): TaskStatus[] {
  requireWorkspace(db, userId, wsId);
  return db.statuses.filter((s) => s.workspaceId === wsId).sort((a, b) => a.position - b.position);
}

export function isDoneStatus(db: DB, statusId: string) {
  return !!db.statuses.find((s) => s.id === statusId)?.isDone;
}

export type SortKey = 'manual' | 'due' | 'priority' | 'title' | 'created' | 'updated';

export interface TaskQuery {
  listIds: string[];
  search?: string;
  statusId?: string;
  priority?: Priority | '';
  assignee?: string; // 'me' | 'none' | userId
  sort?: SortKey;
  archived?: boolean;
  includeSubtasks?: boolean;
  limit?: number;
}

const PRIORITY_ORDER: Record<Priority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

export function queryTasks(db: DB, userId: string, q: TaskQuery) {
  const allowed = new Set<string>();
  for (const id of q.listIds) {
    requireList(db, userId, id);
    allowed.add(id);
  }
  const search = q.search?.trim().toLowerCase();
  let items = db.tasks.filter((t) => {
    if (!allowed.has(t.listId)) return false;
    if (!q.includeSubtasks && t.parentId) return false;
    if (q.archived ? !t.archivedAt : t.archivedAt) return false;
    if (q.statusId && t.statusId !== q.statusId) return false;
    if (q.priority && t.priority !== q.priority) return false;
    if (q.assignee === 'me' && !t.assigneeIds.includes(userId)) return false;
    if (q.assignee === 'none' && t.assigneeIds.length) return false;
    if (q.assignee && q.assignee !== 'me' && q.assignee !== 'none' && !t.assigneeIds.includes(q.assignee)) return false;
    if (search && !t.title.toLowerCase().includes(search) && !t.description.toLowerCase().includes(search)) return false;
    return true;
  });
  const sort = q.sort ?? 'manual';
  const cmp: Record<SortKey, (a: Task, b: Task) => number> = {
    manual: (a, b) => a.position - b.position,
    due: (a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'),
    priority: (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority],
    title: (a, b) => a.title.localeCompare(b.title),
    created: (a, b) => b.createdAt.localeCompare(a.createdAt),
    updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
  };
  items = [...items].sort(cmp[sort] ?? cmp.manual);
  const total = items.length;
  const limit = Math.min(Math.max(q.limit ?? 100, 1), 500); // bounded page size
  return { items: items.slice(0, limit), total, hasMore: total > limit };
}

/** Tasks across every workspace of an org the caller belongs to (Home / My Tasks). */
export function orgTasks(db: DB, userId: string, orgId: string) {
  requireOrg(db, userId, orgId);
  const wsIds = new Set(db.workspaces.filter((w) => w.orgId === orgId).map((w) => w.id));
  const spaceIds = new Set(db.spaces.filter((s) => wsIds.has(s.workspaceId)).map((s) => s.id));
  const listIds = new Set(db.lists.filter((l) => spaceIds.has(l.spaceId)).map((l) => l.id));
  return db.tasks.filter((t) => listIds.has(t.listId) && !t.archivedAt);
}

export function subtasksOf(db: DB, userId: string, taskId: string) {
  requireTask(db, userId, taskId);
  return db.tasks.filter((t) => t.parentId === taskId && !t.archivedAt).sort((a, b) => a.position - b.position);
}

export function taskComments(db: DB, userId: string, taskId: string) {
  requireTask(db, userId, taskId);
  return db.comments.filter((c) => c.taskId === taskId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function taskActivity(db: DB, userId: string, taskId: string) {
  requireTask(db, userId, taskId);
  return db.activities.filter((a) => a.taskId === taskId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function search(db: DB, userId: string, text: string) {
  const q = text.trim().toLowerCase();
  const orgIds = new Set(myOrgs(db, userId).map((o) => o.id));
  const wsIds = new Set(db.workspaces.filter((w) => orgIds.has(w.orgId)).map((w) => w.id));
  const spaces = db.spaces.filter((s) => wsIds.has(s.workspaceId));
  const spaceIds = new Set(spaces.map((s) => s.id));
  const lists = db.lists.filter((l) => spaceIds.has(l.spaceId));
  const listIds = new Set(lists.map((l) => l.id));
  if (!q) return { tasks: [] as Task[], lists: [] as TaskList[], spaces: [] as Space[] };
  return {
    tasks: db.tasks.filter((t) => listIds.has(t.listId) && !t.archivedAt && t.title.toLowerCase().includes(q)).slice(0, 12),
    lists: lists.filter((l) => l.name.toLowerCase().includes(q)).slice(0, 6),
    spaces: spaces.filter((s) => s.name.toLowerCase().includes(q)).slice(0, 4),
  };
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export function register(db: DB, input: { name: string; email: string; password: string }) {
  const name = requireName(input.name, 'Name', 80);
  const email = (input.email ?? '').trim().toLowerCase();
  if (name.length < 2) throw invalid('Name must be at least 2 characters');
  if (!EMAIL_RE.test(email)) throw invalid('Enter a valid email address');
  if ((input.password ?? '').length < 8) throw invalid('Password must be at least 8 characters');
  if (db.users.some((u) => u.email === email)) throw conflict('An account with this email already exists');
  const palette = ['#6a4cf5', '#0ea5e9', '#f97316', '#10b981', '#ec4899', '#eab308', '#14b8a6', '#8b5cf6'];
  const user: User = {
    id: uid(),
    name,
    email,
    password: input.password,
    color: palette[db.users.length % palette.length],
    createdAt: nowIso(),
  };
  db.users.push(user);
  bootstrapOrg(db, user.id, `${firstName(name)}'s Organization`);
  return user;
}

export function login(db: DB, input: { email: string; password: string }) {
  const email = (input.email ?? '').trim().toLowerCase();
  const user = db.users.find((u) => u.email === email);
  if (!user || user.password !== input.password) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  return user;
}

export function updateProfile(db: DB, userId: string, patch: { name?: string; title?: string; color?: string }) {
  const user = db.users.find((u) => u.id === userId);
  if (!user) throw new ApiError(401, 'UNAUTHENTICATED', 'Session expired');
  if (patch.name !== undefined) user.name = requireName(patch.name, 'Name');
  if (patch.title !== undefined) user.title = patch.title.trim().slice(0, 80);
  if (patch.color !== undefined) {
    if (!COLOR_RE.test(patch.color)) throw invalid('Invalid color');
    user.color = patch.color;
  }
  return user;
}

// ---------------------------------------------------------------------------
// Organizations & workspaces
// ---------------------------------------------------------------------------

export function defaultStatuses(wsId: string, ids?: string[]): TaskStatus[] {
  const base: Omit<TaskStatus, 'id' | 'workspaceId' | 'position'>[] = [
    { name: 'To Do', color: '#64748b', isDone: false },
    { name: 'In Progress', color: '#3b82f6', isDone: false },
    { name: 'In Review', color: '#d97706', isDone: false },
    { name: 'Done', color: '#16a34a', isDone: true },
  ];
  return base.map((s, i) => ({ ...s, id: ids?.[i] ?? uid(), workspaceId: wsId, position: i }));
}

function bootstrapOrg(db: DB, userId: string, name: string): Organization {
  const org: Organization = { id: uid(), name, slug: `${slugify(name)}-${uid().slice(0, 4)}`, createdAt: nowIso() };
  db.orgs.push(org);
  db.orgMembers.push({ orgId: org.id, userId, role: 'OWNER', joinedAt: nowIso() });
  createWorkspaceRaw(db, org.id, 'My Workspace', userId, true);
  return org;
}

function createWorkspaceRaw(db: DB, orgId: string, name: string, userId: string, starter: boolean) {
  const ws: Workspace = { id: uid(), orgId, name, color: '#6a4cf5', createdAt: nowIso() };
  db.workspaces.push(ws);
  const statuses = defaultStatuses(ws.id);
  db.statuses.push(...statuses);
  const space: Space = { id: uid(), workspaceId: ws.id, name: 'General', color: '#6a4cf5', createdAt: nowIso() };
  db.spaces.push(space);
  const list: TaskList = { id: uid(), spaceId: space.id, folderId: null, name: starter ? 'Getting started' : 'Tasks', createdAt: nowIso() };
  db.lists.push(list);
  if (starter) {
    const seeds: [string, number, Priority][] = [
      ['Welcome to Nevtan Workspace — open me', 0, 'high'],
      ['Drag this card to another column in Board view', 0, 'normal'],
      ['Create your first space and list from the sidebar', 1, 'normal'],
      ['Invite a teammate from Members', 0, 'low'],
    ];
    seeds.forEach(([title, st, priority], i) => {
      const t = baseTask(list.id, title, statuses[st].id, userId, i);
      t.priority = priority;
      if (i === 0) {
        t.description =
          'This workspace is yours. Tasks live in lists, lists live in spaces (optionally inside folders).\n\nTry: change the status, set a due date, add a comment, or create a subtask below.';
        t.assigneeIds = [userId];
        t.dueDate = todayYmd();
      }
      db.tasks.push(t);
      logActivity(db, t.id, userId, 'created this task');
    });
  }
  return ws;
}

export function createOrganization(db: DB, userId: string, input: { name: string }) {
  const name = requireName(input.name, 'Organization name');
  return bootstrapOrg(db, userId, name);
}

export function renameOrganization(db: DB, userId: string, orgId: string, name: string) {
  const org = requireOrg(db, userId, orgId, 'admin');
  org.name = requireName(name, 'Organization name');
  return org;
}

export function createWorkspace(db: DB, userId: string, input: { orgId: string; name: string }) {
  requireOrg(db, userId, input.orgId, 'admin');
  const name = requireName(input.name, 'Workspace name');
  if (db.workspaces.some((w) => w.orgId === input.orgId && w.name.toLowerCase() === name.toLowerCase()))
    throw conflict('A workspace with that name already exists');
  return createWorkspaceRaw(db, input.orgId, name, userId, false);
}

export function renameWorkspace(db: DB, userId: string, wsId: string, name: string) {
  const ws = requireWorkspace(db, userId, wsId, 'admin');
  ws.name = requireName(name, 'Workspace name');
  return ws;
}

// ---------------------------------------------------------------------------
// Hierarchy: spaces, folders, lists
// ---------------------------------------------------------------------------

export function createSpace(db: DB, userId: string, input: { workspaceId: string; name: string; color?: string }) {
  requireWorkspace(db, userId, input.workspaceId, 'write');
  const name = requireName(input.name, 'Space name');
  if (db.spaces.some((s) => s.workspaceId === input.workspaceId && s.name.toLowerCase() === name.toLowerCase()))
    throw conflict('A space with that name already exists');
  const color = input.color && COLOR_RE.test(input.color) ? input.color : '#6a4cf5';
  const space: Space = { id: uid(), workspaceId: input.workspaceId, name, color, createdAt: nowIso() };
  db.spaces.push(space);
  return space;
}

export function renameSpace(db: DB, userId: string, spaceId: string, name: string) {
  const { space } = requireSpace(db, userId, spaceId, 'write');
  space.name = requireName(name, 'Space name');
  return space;
}

export function deleteSpace(db: DB, userId: string, spaceId: string) {
  const { space, workspace } = requireSpace(db, userId, spaceId, 'admin');
  const listIds = db.lists.filter((l) => l.spaceId === space.id).map((l) => l.id);
  listIds.forEach((id) => removeListRaw(db, id));
  db.folders = db.folders.filter((f) => f.spaceId !== space.id);
  db.spaces = db.spaces.filter((s) => s.id !== space.id);
  return workspace;
}

export function createFolder(db: DB, userId: string, input: { spaceId: string; name: string }) {
  requireSpace(db, userId, input.spaceId, 'write');
  const folder: Folder = { id: uid(), spaceId: input.spaceId, name: requireName(input.name, 'Folder name') };
  db.folders.push(folder);
  return folder;
}

export function createList(db: DB, userId: string, input: { spaceId: string; folderId?: string | null; name: string }) {
  requireSpace(db, userId, input.spaceId, 'write');
  const folderId = input.folderId || null;
  // Never trust ancestry from the client: the folder must belong to this space.
  if (folderId && !db.folders.some((f) => f.id === folderId && f.spaceId === input.spaceId))
    throw invalid('Folder does not belong to this space');
  const name = requireName(input.name, 'List name');
  const list: TaskList = { id: uid(), spaceId: input.spaceId, folderId, name, createdAt: nowIso() };
  db.lists.push(list);
  return list;
}

export function renameList(db: DB, userId: string, listId: string, name: string) {
  const { list } = requireList(db, userId, listId, 'write');
  list.name = requireName(name, 'List name');
  return list;
}

function removeListRaw(db: DB, listId: string) {
  const taskIds = new Set(db.tasks.filter((t) => t.listId === listId).map((t) => t.id));
  db.tasks = db.tasks.filter((t) => !taskIds.has(t.id));
  db.comments = db.comments.filter((c) => !taskIds.has(c.taskId));
  db.activities = db.activities.filter((a) => !taskIds.has(a.taskId));
  db.notifications = db.notifications.filter((n) => !n.taskId || !taskIds.has(n.taskId));
  db.favorites = db.favorites.filter((f) => f.listId !== listId);
  db.lists = db.lists.filter((l) => l.id !== listId);
}

export function deleteList(db: DB, userId: string, listId: string) {
  const { space } = requireList(db, userId, listId, 'write');
  removeListRaw(db, listId);
  return space;
}

export function toggleFavorite(db: DB, userId: string, listId: string) {
  requireList(db, userId, listId);
  const i = db.favorites.findIndex((f) => f.userId === userId && f.listId === listId);
  if (i >= 0) db.favorites.splice(i, 1);
  else db.favorites.push({ userId, listId });
  return i < 0;
}

// ---------------------------------------------------------------------------
// Statuses (workspace-configurable)
// ---------------------------------------------------------------------------

export function addStatus(db: DB, userId: string, wsId: string, input: { name: string; color: string; isDone?: boolean }) {
  requireWorkspace(db, userId, wsId, 'admin');
  const name = requireName(input.name, 'Status name', 30);
  const existing = db.statuses.filter((s) => s.workspaceId === wsId);
  if (existing.some((s) => s.name.toLowerCase() === name.toLowerCase())) throw conflict('Status already exists');
  const status: TaskStatus = {
    id: uid(),
    workspaceId: wsId,
    name,
    color: COLOR_RE.test(input.color) ? input.color : '#64748b',
    position: Math.max(-1, ...existing.map((s) => s.position)) + 1,
    isDone: !!input.isDone,
  };
  db.statuses.push(status);
  return status;
}

export function updateStatus(db: DB, userId: string, statusId: string, patch: { name?: string; color?: string; isDone?: boolean }) {
  const st = db.statuses.find((s) => s.id === statusId);
  if (!st) throw notFound('Status');
  requireWorkspace(db, userId, st.workspaceId, 'admin');
  if (patch.name !== undefined) st.name = requireName(patch.name, 'Status name', 30);
  if (patch.color !== undefined && COLOR_RE.test(patch.color)) st.color = patch.color;
  if (patch.isDone !== undefined) st.isDone = patch.isDone;
  return st;
}

export function moveStatus(db: DB, userId: string, statusId: string, dir: -1 | 1) {
  const st = db.statuses.find((s) => s.id === statusId);
  if (!st) throw notFound('Status');
  requireWorkspace(db, userId, st.workspaceId, 'admin');
  const list = db.statuses.filter((s) => s.workspaceId === st.workspaceId).sort((a, b) => a.position - b.position);
  const i = list.indexOf(st);
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  [list[i].position, list[j].position] = [list[j].position, list[i].position];
}

export function deleteStatus(db: DB, userId: string, statusId: string) {
  const st = db.statuses.find((s) => s.id === statusId);
  if (!st) throw notFound('Status');
  requireWorkspace(db, userId, st.workspaceId, 'admin');
  const rest = db.statuses.filter((s) => s.workspaceId === st.workspaceId && s.id !== st.id).sort((a, b) => a.position - b.position);
  if (!rest.length) throw invalid('A workspace needs at least one status');
  db.tasks.forEach((t) => {
    if (t.statusId === st.id) t.statusId = rest[0].id;
  });
  db.statuses = db.statuses.filter((s) => s.id !== st.id);
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

function baseTask(listId: string, title: string, statusId: string, userId: string, position: number): Task {
  const ts = nowIso();
  return {
    id: uid(),
    listId,
    parentId: null,
    title,
    description: '',
    statusId,
    priority: 'normal',
    assigneeIds: [],
    startDate: null,
    dueDate: null,
    estimateMinutes: null,
    position,
    createdBy: userId,
    createdAt: ts,
    updatedAt: ts,
    archivedAt: null,
  };
}

function logActivity(db: DB, taskId: string, actorId: string, action: string) {
  db.activities.push({ id: uid(), taskId, actorId, action, createdAt: nowIso() });
}

function notify(db: DB, userId: string, actorId: string, type: Notification['type'], text: string, taskId: string | null) {
  if (userId === actorId) return;
  db.notifications.push({ id: uid(), userId, actorId, type, text, taskId, readAt: null, createdAt: nowIso() });
}
type Notification = DB['notifications'][number];

function validateAssignees(db: DB, orgId: string, ids: string[]) {
  const unique = [...new Set(ids)];
  for (const id of unique) {
    if (!db.orgMembers.some((m) => m.orgId === orgId && m.userId === id)) throw invalid('Assignee is not a member of this organization');
  }
  return unique;
}

function validateDate(v: string | null | undefined, label: string) {
  if (v == null || v === '') return null;
  if (!DATE_RE.test(v)) throw invalid(`${label} must be a valid date`);
  return v;
}

export interface CreateTaskInput {
  listId: string;
  title: string;
  statusId?: string;
  priority?: Priority;
  assigneeIds?: string[];
  dueDate?: string | null;
  startDate?: string | null;
  parentId?: string | null;
  description?: string;
}

export function createTask(db: DB, userId: string, input: CreateTaskInput) {
  const { list, workspace } = requireList(db, userId, input.listId, 'write');
  const title = (input.title ?? '').trim();
  if (!title) throw invalid('Task title is required');
  if (title.length > 500) throw invalid('Task title must be at most 500 characters');
  const statuses = db.statuses.filter((s) => s.workspaceId === workspace.id).sort((a, b) => a.position - b.position);
  const statusId = input.statusId ?? statuses[0]?.id;
  if (!statuses.some((s) => s.id === statusId)) throw invalid('Status does not belong to this workspace');
  if (input.priority && !PRIORITIES.includes(input.priority)) throw invalid('Invalid priority');
  if (input.parentId) {
    const parent = db.tasks.find((t) => t.id === input.parentId);
    if (!parent || parent.listId !== list.id) throw invalid('Parent task must be in the same list');
  }
  const maxPos = Math.max(0, ...db.tasks.filter((t) => t.listId === list.id).map((t) => t.position));
  const t = baseTask(list.id, title, statusId!, userId, maxPos + 1000);
  t.priority = input.priority ?? 'normal';
  t.assigneeIds = validateAssignees(db, workspace.orgId, input.assigneeIds ?? []);
  t.dueDate = validateDate(input.dueDate, 'Due date');
  t.startDate = validateDate(input.startDate, 'Start date');
  t.parentId = input.parentId ?? null;
  t.description = (input.description ?? '').slice(0, 20000);
  db.tasks.push(t);
  logActivity(db, t.id, userId, t.parentId ? 'created this subtask' : 'created this task');
  const actor = db.users.find((u) => u.id === userId)!;
  t.assigneeIds.forEach((id) => notify(db, id, userId, 'assigned', `${actor.name} assigned you to “${t.title}”`, t.id));
  return t;
}

export type TaskPatch = Partial<
  Pick<Task, 'title' | 'description' | 'statusId' | 'priority' | 'assigneeIds' | 'startDate' | 'dueDate' | 'estimateMinutes'>
>;

export function updateTask(db: DB, userId: string, taskId: string, patch: TaskPatch) {
  const { task, workspace } = requireTask(db, userId, taskId, 'write');
  const actor = db.users.find((u) => u.id === userId)!;
  const changes: string[] = [];

  if (patch.title !== undefined && patch.title.trim() !== task.title) {
    const title = patch.title.trim();
    if (!title) throw invalid('Task title is required');
    if (title.length > 500) throw invalid('Task title must be at most 500 characters');
    task.title = title;
    changes.push(`renamed the task to “${title}”`);
  }
  if (patch.description !== undefined && patch.description !== task.description) {
    if (patch.description.length > 20000) throw invalid('Description is too long');
    task.description = patch.description;
    changes.push('updated the description');
  }
  if (patch.statusId !== undefined && patch.statusId !== task.statusId) {
    const st = db.statuses.find((s) => s.id === patch.statusId && s.workspaceId === workspace.id);
    if (!st) throw invalid('Status does not belong to this workspace');
    const from = db.statuses.find((s) => s.id === task.statusId)?.name ?? '—';
    task.statusId = st.id;
    changes.push(`changed status from ${from} to ${st.name}`);
    if (st.isDone) {
      const watchers = new Set([...task.assigneeIds, task.createdBy]);
      watchers.forEach((id) => notify(db, id, userId, 'completed', `${actor.name} completed “${task.title}”`, task.id));
    }
  }
  if (patch.priority !== undefined && patch.priority !== task.priority) {
    if (!PRIORITIES.includes(patch.priority)) throw invalid('Invalid priority');
    changes.push(`changed priority from ${task.priority} to ${patch.priority}`);
    task.priority = patch.priority;
  }
  if (patch.assigneeIds !== undefined) {
    const next = validateAssignees(db, workspace.orgId, patch.assigneeIds);
    const added = next.filter((id) => !task.assigneeIds.includes(id));
    const removed = task.assigneeIds.filter((id) => !next.includes(id));
    const name = (id: string) => db.users.find((u) => u.id === id)?.name ?? 'someone';
    added.forEach((id) => {
      changes.push(`assigned ${name(id)}`);
      notify(db, id, userId, 'assigned', `${actor.name} assigned you to “${task.title}”`, task.id);
    });
    removed.forEach((id) => changes.push(`unassigned ${name(id)}`));
    task.assigneeIds = next;
  }
  const start = patch.startDate !== undefined ? validateDate(patch.startDate, 'Start date') : task.startDate;
  const due = patch.dueDate !== undefined ? validateDate(patch.dueDate, 'Due date') : task.dueDate;
  if (start && due && start > due) throw invalid('Start date must be on or before the due date');
  if (patch.startDate !== undefined && start !== task.startDate) {
    task.startDate = start;
    changes.push(start ? `set start date to ${start}` : 'cleared the start date');
  }
  if (patch.dueDate !== undefined && due !== task.dueDate) {
    task.dueDate = due;
    changes.push(due ? `set due date to ${due}` : 'cleared the due date');
  }
  if (patch.estimateMinutes !== undefined && patch.estimateMinutes !== task.estimateMinutes) {
    const e = patch.estimateMinutes;
    if (e !== null && (!Number.isInteger(e) || e < 0 || e > 100000)) throw invalid('Estimate must be a whole number of minutes');
    task.estimateMinutes = e;
    changes.push(e === null ? 'cleared the estimate' : `set estimate to ${e} min`);
  }
  if (changes.length) {
    task.updatedAt = nowIso();
    changes.forEach((c) => logActivity(db, task.id, userId, c));
  }
  return task;
}

/** Board drag & drop: change status and place before `beforeTaskId` (or at the end). */
export function moveTask(db: DB, userId: string, taskId: string, input: { statusId: string; beforeTaskId: string | null }) {
  const { task, workspace } = requireTask(db, userId, taskId, 'write');
  if (!db.statuses.some((s) => s.id === input.statusId && s.workspaceId === workspace.id)) throw invalid('Invalid status');
  const column = db.tasks
    .filter((t) => t.statusId === input.statusId && t.id !== task.id && t.listId === task.listId)
    .sort((a, b) => a.position - b.position);
  let position: number;
  const beforeIdx = input.beforeTaskId ? column.findIndex((t) => t.id === input.beforeTaskId) : -1;
  if (beforeIdx === -1) {
    position = (column[column.length - 1]?.position ?? 0) + 1000;
  } else {
    const before = column[beforeIdx].position;
    const prev = beforeIdx > 0 ? column[beforeIdx - 1].position : before - 2000;
    position = (prev + before) / 2;
  }
  const prevStatus = task.statusId;
  task.position = position;
  if (prevStatus !== input.statusId) updateTask(db, userId, taskId, { statusId: input.statusId });
  else task.updatedAt = nowIso();
  return task;
}

/** Used to roll back an optimistic move when the (simulated) server rejects it. */
export function restorePlacement(db: DB, userId: string, taskId: string, prev: { statusId: string; position: number }) {
  const { task } = requireTask(db, userId, taskId, 'write');
  task.statusId = prev.statusId;
  task.position = prev.position;
}

export function archiveTask(db: DB, userId: string, taskId: string) {
  const { task } = requireTask(db, userId, taskId, 'write');
  task.archivedAt = nowIso();
  logActivity(db, task.id, userId, 'archived this task');
  return task;
}

export function restoreTask(db: DB, userId: string, taskId: string) {
  const { task } = requireTask(db, userId, taskId, 'write');
  task.archivedAt = null;
  logActivity(db, task.id, userId, 'restored this task');
  return task;
}

export function deleteTask(db: DB, userId: string, taskId: string) {
  const { task } = requireTask(db, userId, taskId, 'write');
  const ids = new Set([task.id, ...db.tasks.filter((t) => t.parentId === task.id).map((t) => t.id)]);
  db.tasks = db.tasks.filter((t) => !ids.has(t.id));
  db.comments = db.comments.filter((c) => !ids.has(c.taskId));
  db.activities = db.activities.filter((a) => !ids.has(a.taskId));
  db.notifications = db.notifications.filter((n) => !n.taskId || !ids.has(n.taskId));
  return task;
}

export function addComment(db: DB, userId: string, taskId: string, body: string) {
  const { task, workspace } = requireTask(db, userId, taskId, 'write');
  const text = (body ?? '').trim();
  if (!text) throw invalid('Comment cannot be empty');
  if (text.length > 5000) throw invalid('Comment must be at most 5000 characters');
  const comment = { id: uid(), taskId, authorId: userId, body: text, createdAt: nowIso() };
  db.comments.push(comment);
  logActivity(db, task.id, userId, 'commented');
  const actor = db.users.find((u) => u.id === userId)!;
  const members = db.orgMembers.filter((m) => m.orgId === workspace.orgId).map((m) => db.users.find((u) => u.id === m.userId)!);
  const mentioned = new Set<string>();
  for (const m of text.matchAll(/@([A-Za-z]+)/g)) {
    const u = members.find((x) => x && firstName(x.name).toLowerCase() === m[1].toLowerCase());
    if (u) mentioned.add(u.id);
  }
  mentioned.forEach((id) => notify(db, id, userId, 'mentioned', `${actor.name} mentioned you on “${task.title}”`, task.id));
  task.assigneeIds
    .filter((id) => !mentioned.has(id))
    .forEach((id) => notify(db, id, userId, 'commented', `${actor.name} commented on “${task.title}”`, task.id));
  return comment;
}

export function deleteComment(db: DB, userId: string, commentId: string) {
  const c = db.comments.find((x) => x.id === commentId);
  if (!c) throw notFound('Comment');
  requireTask(db, userId, c.taskId, 'write');
  if (c.authorId !== userId) throw forbidden('You can only delete your own comments');
  db.comments = db.comments.filter((x) => x.id !== commentId);
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export function myNotifications(db: DB, userId: string) {
  return db.notifications.filter((n) => n.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function markNotificationRead(db: DB, userId: string, id: string, read = true) {
  const n = db.notifications.find((x) => x.id === id && x.userId === userId);
  if (!n) throw notFound('Notification');
  n.readAt = read ? nowIso() : null;
}

export function markAllRead(db: DB, userId: string) {
  db.notifications.forEach((n) => {
    if (n.userId === userId && !n.readAt) n.readAt = nowIso();
  });
}

// ---------------------------------------------------------------------------
// Members & invitations
// ---------------------------------------------------------------------------

export function inviteMember(db: DB, userId: string, input: { orgId: string; email: string; role: OrgRole }) {
  requireOrg(db, userId, input.orgId, 'admin');
  const email = (input.email ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw invalid('Enter a valid email address');
  if (!ROLES.includes(input.role) || input.role === 'OWNER') throw invalid('Choose Admin, Member or Guest');
  const existing = db.users.find((u) => u.email === email);
  if (existing && roleIn(db, existing.id, input.orgId)) throw conflict('That person is already a member');
  if (db.invitations.some((i) => i.orgId === input.orgId && i.email === email && !i.acceptedAt && !i.revokedAt && i.expiresAt > nowIso()))
    throw conflict('An active invitation already exists for that email');
  const token = uid().replace(/-/g, '');
  const inv: Invitation = {
    id: uid(),
    orgId: input.orgId,
    email,
    role: input.role,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
    acceptedAt: null,
    revokedAt: null,
    invitedBy: userId,
    createdAt: nowIso(),
  };
  db.invitations.push(inv);
  return { invitation: inv, token };
}

export function revokeInvitation(db: DB, userId: string, invitationId: string) {
  const inv = db.invitations.find((i) => i.id === invitationId);
  if (!inv) throw notFound('Invitation');
  requireOrg(db, userId, inv.orgId, 'admin');
  if (inv.acceptedAt) throw conflict('Invitation was already accepted');
  inv.revokedAt = nowIso();
}

export function invitationState(inv: Invitation): 'pending' | 'accepted' | 'revoked' | 'expired' {
  if (inv.acceptedAt) return 'accepted';
  if (inv.revokedAt) return 'revoked';
  if (inv.expiresAt < nowIso()) return 'expired';
  return 'pending';
}

/** Public lookup used by the invite landing page (no auth needed, minimal info). */
export function lookupInvitation(db: DB, token: string) {
  const inv = db.invitations.find((i) => i.tokenHash === hashToken(token));
  if (!inv) return null;
  const org = db.orgs.find((o) => o.id === inv.orgId);
  const inviter = db.users.find((u) => u.id === inv.invitedBy);
  return { invitation: inv, orgName: org?.name ?? 'Unknown', inviterName: inviter?.name ?? 'Someone', state: invitationState(inv) };
}

export function acceptInvitation(db: DB, userId: string, token: string) {
  const inv = db.invitations.find((i) => i.tokenHash === hashToken(token));
  if (!inv) throw notFound('Invitation');
  const state = invitationState(inv);
  if (state === 'accepted') throw conflict('This invitation has already been used');
  if (state === 'revoked') throw new ApiError(410, 'INVITE_REVOKED', 'This invitation was revoked');
  if (state === 'expired') throw new ApiError(410, 'INVITE_EXPIRED', 'This invitation has expired');
  const user = db.users.find((u) => u.id === userId)!;
  if (user.email !== inv.email) throw forbidden(`This invitation was sent to ${inv.email}. Sign in with that account to accept it.`);
  if (roleIn(db, userId, inv.orgId)) throw conflict('You are already a member of this organization');
  db.orgMembers.push({ orgId: inv.orgId, userId, role: inv.role, joinedAt: nowIso() });
  inv.acceptedAt = nowIso();
  const org = db.orgs.find((o) => o.id === inv.orgId)!;
  notify(db, inv.invitedBy, userId, 'invite_accepted', `${user.name} accepted your invitation to ${org.name}`, null);
  return org;
}

export function changeMemberRole(db: DB, userId: string, input: { orgId: string; targetUserId: string; role: OrgRole }) {
  requireOrg(db, userId, input.orgId, 'admin');
  const me = roleIn(db, userId, input.orgId)!;
  const member = db.orgMembers.find((m) => m.orgId === input.orgId && m.userId === input.targetUserId);
  if (!member) throw notFound('Member');
  if (!ROLES.includes(input.role)) throw invalid('Invalid role');
  if ((input.role === 'OWNER' || member.role === 'OWNER') && me !== 'OWNER') throw forbidden('Only owners can grant or change the Owner role');
  const owners = db.orgMembers.filter((m) => m.orgId === input.orgId && m.role === 'OWNER');
  if (member.role === 'OWNER' && input.role !== 'OWNER' && owners.length === 1)
    throw invalid('An organization must keep at least one owner');
  member.role = input.role;
}

export function removeMember(db: DB, userId: string, input: { orgId: string; targetUserId: string }) {
  const self = input.targetUserId === userId;
  requireOrg(db, userId, input.orgId, self ? 'read' : 'admin');
  const member = db.orgMembers.find((m) => m.orgId === input.orgId && m.userId === input.targetUserId);
  if (!member) throw notFound('Member');
  if (member.role === 'OWNER' && roleIn(db, userId, input.orgId) !== 'OWNER') throw forbidden('Only owners can remove an owner');
  const owners = db.orgMembers.filter((m) => m.orgId === input.orgId && m.role === 'OWNER');
  if (member.role === 'OWNER' && owners.length === 1) throw invalid('An organization must keep at least one owner');
  db.orgMembers = db.orgMembers.filter((m) => m !== member);
  // Unassign from the org's tasks.
  const wsIds = new Set(db.workspaces.filter((w) => w.orgId === input.orgId).map((w) => w.id));
  const spaceIds = new Set(db.spaces.filter((s) => wsIds.has(s.workspaceId)).map((s) => s.id));
  const listIds = new Set(db.lists.filter((l) => spaceIds.has(l.spaceId)).map((l) => l.id));
  db.tasks.forEach((t) => {
    if (listIds.has(t.listId)) t.assigneeIds = t.assigneeIds.filter((id) => id !== input.targetUserId);
  });
  db.favorites = db.favorites.filter((f) => !(f.userId === input.targetUserId && listIds.has(f.listId)));
}
