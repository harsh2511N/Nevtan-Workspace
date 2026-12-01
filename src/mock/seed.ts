// Dummy data. Dates are relative to "today" so the calendar, timeline,
// overdue and due-soon states always look realistic.

import type { DB, Priority, Task, TaskActivity, TaskComment } from '../types';
import { addDays, todayYmd } from '../utils';
import { defaultStatuses, hashToken } from './api';

export const DB_VERSION = 5;

/** v3 (violet/slate) → v4 NevTan palette, including status colours. */
const V4_COLORS: Record<string, string> = {
  '#6a4cf5': '#1d9e75',
  '#0284c7': '#14776b',
  '#ea580c': '#5c7f2f',
  '#059669': '#2d6e63',
  '#db2777': '#2f7d5a',
  '#ca8a04': '#5c7f2f',
  '#0d9488': '#3b7d6e',
  '#64748b': '#8a8881',
  '#3b82f6': '#2d6e63',
  '#d97706': '#9a6a13',
  '#16a34a': '#1d9e75',
  '#0ea5e9': '#14776b',
  '#f97316': '#5c7f2f',
  '#10b981': '#2d6e63',
  '#ec4899': '#2f7d5a',
  '#eab308': '#5c7f2f',
  '#14b8a6': '#14776b',
  '#8b5cf6': '#0f6e56',
};

/**
 * v4 → v5: decorative colours (people, workspaces, spaces) become green shades.
 * Status colours are deliberately NOT remapped here — amber "In Review" and the
 * neutral "To Do" carry meaning, so they stay as they are.
 */
const V5_DECOR: Record<string, string> = {
  '#3f6f8f': '#14776b',
  '#9a4f6a': '#2f7d5a',
  '#7a5ea8': '#0f6e56',
  '#a7682a': '#14776b',
  '#a72525': '#1f4f47',
  '#9a6a13': '#5c7f2f',
  '#5b5a55': '#3b7d6e',
};

/**
 * Re-skins stored data in place. A re-skin only changes colours, so every
 * account, task and comment the user already has is kept.
 */
export function migrateColors(db: DB): DB {
  const from = db.version ?? 0;
  const apply = (map: Record<string, string>, withStatuses: boolean) => {
    const paint = (c: string) => map[(c ?? '').toLowerCase()] ?? c;
    db.users.forEach((u) => (u.color = paint(u.color)));
    db.workspaces.forEach((w) => (w.color = paint(w.color)));
    db.spaces.forEach((sp) => (sp.color = paint(sp.color)));
    if (withStatuses) db.statuses.forEach((st) => (st.color = paint(st.color)));
  };
  if (from <= 3) apply(V4_COLORS, true);
  if (from <= 4) apply(V5_DECOR, false);
  db.version = DB_VERSION;
  return db;
}

const day = (n: number) => addDays(todayYmd(), n);
const ago = (days: number, hour = 10, min = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, min, 0, 0);
  return d.toISOString();
};

type St = 'todo' | 'prog' | 'review' | 'done';

const LIST_WS: Record<string, string> = {
  ls_sprint: 'prod',
  ls_backlog: 'prod',
  ls_bugs: 'prod',
  ls_ds: 'prod',
  ls_research: 'prod',
  ls_launch: 'mkt',
  ls_content: 'mkt',
  ls_deliv: 'client',
  ls_internal: 'client',
};

export function createSeed(): DB {
  let pos = 0;
  const t = (
    id: string,
    listId: string,
    title: string,
    st: St,
    priority: Priority,
    assigneeIds: string[],
    due: number | null,
    extra: Partial<Task> = {},
  ): Task => ({
    id,
    listId,
    parentId: null,
    title,
    description: '',
    statusId: `st_${LIST_WS[listId]}_${st}`,
    priority,
    assigneeIds,
    startDate: null,
    dueDate: due === null ? null : day(due),
    estimateMinutes: null,
    position: (pos += 1000),
    createdBy: LIST_WS[listId] === 'client' ? 'u_bianca' : 'u_alex',
    createdAt: ago(14),
    updatedAt: ago(1),
    archivedAt: null,
    ...extra,
  });
  const sub = (id: string, parent: Task, title: string, st: St, assignees: string[] = [], due: number | null = null) =>
    t(id, parent.listId, title, st, 'normal', assignees, due, { parentId: parent.id });

  const auth = t('tk_auth', 'ls_sprint', 'Implement refresh-token rotation', 'prog', 'high', ['u_priya'], 2, {
    startDate: day(-3),
    estimateMinutes: 480,
    description:
      'Rotate refresh tokens on every use and store only a hash.\n\nAcceptance criteria:\n• Reusing an old token revokes the whole session family\n• Logout revokes the current session\n• Tokens expire after 30 days of inactivity',
  });
  const tenant = t('tk_tenant', 'ls_sprint', 'Add cross-tenant authorization tests', 'todo', 'urgent', ['u_priya', 'u_alex'], 1, {
    estimateMinutes: 360,
    startDate: day(0),
    description:
      'User A must not be able to read, update or delete User B’s organization, workspace or task. Cover every tenant-owned endpoint.',
  });
  const dnd = t('tk_dnd', 'ls_sprint', 'Board drag-and-drop with keyboard alternative', 'review', 'normal', ['u_jordan', 'u_priya'], 0, {
    estimateMinutes: 240,
    startDate: day(-4),
    description: 'Cards move between status columns with drag-and-drop. Keyboard users can use Alt + ← / → on a focused card.',
  });
  const tasks: Task[] = [
    auth,
    sub('tk_auth_1', auth, 'Store hashed refresh tokens', 'done', ['u_priya']),
    sub('tk_auth_2', auth, 'Revoke sessions on logout', 'prog', ['u_priya'], 1),
    sub('tk_auth_3', auth, 'Detect token reuse', 'todo'),
    tenant,
    sub('tk_tenant_1', tenant, 'Task read / update / delete cases', 'todo', ['u_priya']),
    sub('tk_tenant_2', tenant, 'Comment endpoints', 'todo'),
    dnd,
    t('tk_drawer', 'ls_sprint', 'Task detail drawer: comments & activity', 'prog', 'high', ['u_alex'], 4, {
      startDate: day(-1),
      estimateMinutes: 300,
    }),
    t('tk_pagination', 'ls_sprint', 'Cursor pagination for task lists', 'todo', 'normal', ['u_priya'], 6, { startDate: day(3), estimateMinutes: 180 }),
    t('tk_health', 'ls_sprint', 'Readiness probe for API container', 'done', 'low', ['u_priya'], -2, { estimateMinutes: 60 }),
    t('tk_errors', 'ls_sprint', 'Consistent API error body', 'done', 'normal', ['u_alex'], -4, { estimateMinutes: 120 }),

    t('tk_saved', 'ls_backlog', 'Saved views and reusable filters', 'todo', 'normal', [], null),
    t('tk_recurring', 'ls_backlog', 'Recurring tasks', 'todo', 'low', [], null),
    t('tk_fts', 'ls_backlog', 'Full-text search with PostgreSQL', 'todo', 'normal', ['u_priya'], 21, { startDate: day(15) }),
    t('tk_sse', 'ls_backlog', 'Realtime updates via Server-Sent Events', 'todo', 'high', [], 28, { startDate: day(20) }),

    t('tk_bug1', 'ls_bugs', 'Sidebar flickers when switching workspaces', 'prog', 'high', ['u_jordan'], -1),
    t('tk_bug2', 'ls_bugs', 'Due date shows the wrong day in UTC−8', 'todo', 'urgent', ['u_priya'], -3, {
      description: 'Reported by two pilot customers. Dates must be stored as calendar dates, not midnight UTC timestamps.',
    }),
    t('tk_bug3', 'ls_bugs', 'Invite email has a broken link', 'done', 'normal', ['u_alex'], -6),

    t('tk_tokens', 'ls_ds', 'Status & priority color tokens (AA contrast)', 'review', 'high', ['u_jordan'], 1, { startDate: day(-5) }),
    t('tk_prims', 'ls_ds', 'Button, input and dropdown primitives', 'prog', 'normal', ['u_jordan', 'u_alex'], 5, { startDate: day(0) }),
    t('tk_dark', 'ls_ds', 'Dark mode surfaces', 'todo', 'low', ['u_jordan'], 12, { startDate: day(8) }),

    t('tk_interviews', 'ls_research', 'Interview 6 pilot customers', 'prog', 'normal', ['u_jordan', 'u_alex'], 7, { startDate: day(-7) }),
    t('tk_synth', 'ls_research', 'Synthesize onboarding friction findings', 'todo', 'normal', ['u_alex'], 10, { startDate: day(7) }),

    t('tk_landing', 'ls_launch', 'Launch landing page copy', 'review', 'high', ['u_sam'], 3, { startDate: day(-2) }),
    t('tk_ph', 'ls_launch', 'Product launch checklist', 'todo', 'normal', ['u_sam', 'u_alex'], 9),
    t('tk_webinar', 'ls_launch', 'Customer webinar', 'todo', 'normal', ['u_sam'], 15, { startDate: day(13) }),
    t('tk_press', 'ls_launch', 'Press kit', 'done', 'low', ['u_sam'], -5),

    t('tk_blog', 'ls_content', 'Blog: Why we built NevTan Workspace', 'prog', 'normal', ['u_sam'], 2, { startDate: day(-1) }),
    t('tk_news', 'ls_content', 'Newsletter — December edition', 'todo', 'low', ['u_sam'], 8),
    t('tk_case', 'ls_content', 'Case study: pilot customer', 'todo', 'normal', [], 18),
    t('tk_oldpricing', 'ls_content', 'Old pricing page draft', 'todo', 'low', [], null, { archivedAt: ago(3) }),

    // Separate tenant (Orbit Studio) — invisible to Nevtan Labs users.
    t('tk_logo', 'ls_deliv', 'Acme logo exploration', 'prog', 'high', ['u_bianca'], 3, { startDate: day(-2) }),
    t('tk_guide', 'ls_deliv', 'Brand guidelines PDF', 'todo', 'normal', ['u_leo'], 10),
    t('tk_pres', 'ls_deliv', 'Stakeholder presentation', 'todo', 'urgent', ['u_bianca', 'u_leo'], 1),
    t('tk_mood', 'ls_deliv', 'Moodboard', 'done', 'low', ['u_leo'], -4),
    t('tk_invoice', 'ls_internal', 'Send November invoices', 'todo', 'high', ['u_bianca'], 0),
  ];

  const comments: TaskComment[] = [
    { id: 'c1', taskId: 'tk_auth', authorId: 'u_alex', body: 'Let’s make sure tokens are hashed at rest before we ship.', createdAt: ago(3, 9) },
    { id: 'c2', taskId: 'tk_auth', authorId: 'u_priya', body: 'Yes — hashing is done, reuse detection is next.', createdAt: ago(2, 16) },
    { id: 'c3', taskId: 'tk_dnd', authorId: 'u_priya', body: 'Pushed the keyboard fallback: Alt + ← / → moves cards between columns.', createdAt: ago(1, 11) },
    { id: 'c4', taskId: 'tk_dnd', authorId: 'u_jordan', body: '@Alex can you review the focus styles before we merge?', createdAt: ago(0, 8, 30) },
    { id: 'c5', taskId: 'tk_landing', authorId: 'u_sam', body: 'Draft is ready for review. Headline options are in the description.', createdAt: ago(1, 14) },
    { id: 'c6', taskId: 'tk_logo', authorId: 'u_leo', body: 'Uploaded three directions to the shared drive.', createdAt: ago(1, 10) },
  ];

  const activities: TaskActivity[] = [];
  tasks.forEach((task) =>
    activities.push({ id: `a_${task.id}`, taskId: task.id, actorId: task.createdBy, action: task.parentId ? 'created this subtask' : 'created this task', createdAt: task.createdAt }),
  );
  activities.push(
    { id: 'a_x1', taskId: 'tk_auth', actorId: 'u_priya', action: 'changed status from To Do to In Progress', createdAt: ago(3, 11) },
    { id: 'a_x2', taskId: 'tk_dnd', actorId: 'u_jordan', action: 'changed status from In Progress to In Review', createdAt: ago(1, 12) },
    { id: 'a_x3', taskId: 'tk_tenant', actorId: 'u_priya', action: 'assigned Alex Rivera', createdAt: ago(0, 9) },
    { id: 'a_x4', taskId: 'tk_errors', actorId: 'u_alex', action: 'changed status from In Review to Done', createdAt: ago(2, 17) },
  );

  return {
    version: DB_VERSION,
    users: [
      { id: 'u_alex', name: 'Alex Rivera', email: 'demo@nevtan.test', password: 'demo1234', color: '#1d9e75', title: 'Product Lead', createdAt: ago(120) },
      { id: 'u_priya', name: 'Priya Shah', email: 'priya@nevtan.test', password: 'demo1234', color: '#14776b', title: 'Senior Engineer', createdAt: ago(110) },
      { id: 'u_jordan', name: 'Jordan Lee', email: 'jordan@nevtan.test', password: 'demo1234', color: '#5c7f2f', title: 'Product Designer', createdAt: ago(100) },
      { id: 'u_sam', name: 'Sam Okafor', email: 'sam@nevtan.test', password: 'demo1234', color: '#2d6e63', title: 'Marketing Manager', createdAt: ago(90) },
      { id: 'u_mei', name: 'Mei Tanaka', email: 'mei@nevtan.test', password: 'demo1234', color: '#2f7d5a', title: 'Contractor (guest)', createdAt: ago(30) },
      { id: 'u_bianca', name: 'Bianca Torres', email: 'bianca@orbit.test', password: 'demo1234', color: '#1f4f47', title: 'Studio Director', createdAt: ago(80) },
      { id: 'u_leo', name: 'Leo Martins', email: 'leo@orbit.test', password: 'demo1234', color: '#3b7d6e', title: 'Designer', createdAt: ago(70) },
    ],
    orgs: [
      { id: 'org_nevtan', name: 'Nevtan Labs', slug: 'nevtan-labs', createdAt: ago(120) },
      { id: 'org_orbit', name: 'Orbit Studio', slug: 'orbit-studio', createdAt: ago(80) },
    ],
    orgMembers: [
      { orgId: 'org_nevtan', userId: 'u_alex', role: 'OWNER', joinedAt: ago(120) },
      { orgId: 'org_nevtan', userId: 'u_priya', role: 'ADMIN', joinedAt: ago(110) },
      { orgId: 'org_nevtan', userId: 'u_jordan', role: 'MEMBER', joinedAt: ago(100) },
      { orgId: 'org_nevtan', userId: 'u_sam', role: 'MEMBER', joinedAt: ago(90) },
      { orgId: 'org_nevtan', userId: 'u_mei', role: 'GUEST', joinedAt: ago(30) },
      { orgId: 'org_orbit', userId: 'u_bianca', role: 'OWNER', joinedAt: ago(80) },
      { orgId: 'org_orbit', userId: 'u_leo', role: 'MEMBER', joinedAt: ago(70) },
    ],
    workspaces: [
      { id: 'ws_prod', orgId: 'org_nevtan', name: 'Product & Engineering', color: '#1d9e75', createdAt: ago(120) },
      { id: 'ws_mkt', orgId: 'org_nevtan', name: 'Marketing', color: '#2f7d5a', createdAt: ago(90) },
      { id: 'ws_client', orgId: 'org_orbit', name: 'Client Projects', color: '#5c7f2f', createdAt: ago(80) },
    ],
    statuses: [
      ...defaultStatuses('ws_prod', ['st_prod_todo', 'st_prod_prog', 'st_prod_review', 'st_prod_done']),
      ...defaultStatuses('ws_mkt', ['st_mkt_todo', 'st_mkt_prog', 'st_mkt_review', 'st_mkt_done']),
      ...defaultStatuses('ws_client', ['st_client_todo', 'st_client_prog', 'st_client_review', 'st_client_done']),
    ],
    spaces: [
      { id: 'sp_eng', workspaceId: 'ws_prod', name: 'Engineering', color: '#2d6e63', createdAt: ago(120) },
      { id: 'sp_design', workspaceId: 'ws_prod', name: 'Design', color: '#5c7f2f', createdAt: ago(100) },
      { id: 'sp_campaigns', workspaceId: 'ws_mkt', name: 'Campaigns', color: '#2f7d5a', createdAt: ago(90) },
      { id: 'sp_acme', workspaceId: 'ws_client', name: 'Acme Rebrand', color: '#14776b', createdAt: ago(80) },
      { id: 'sp_ops', workspaceId: 'ws_client', name: 'Studio Ops', color: '#3b7d6e', createdAt: ago(80) },
    ],
    folders: [{ id: 'fd_platform', spaceId: 'sp_eng', name: 'Platform' }],
    lists: [
      { id: 'ls_sprint', spaceId: 'sp_eng', folderId: 'fd_platform', name: 'Sprint 24', createdAt: ago(20) },
      { id: 'ls_backlog', spaceId: 'sp_eng', folderId: 'fd_platform', name: 'Backlog', createdAt: ago(60) },
      { id: 'ls_bugs', spaceId: 'sp_eng', folderId: null, name: 'Bugs', createdAt: ago(60) },
      { id: 'ls_ds', spaceId: 'sp_design', folderId: null, name: 'Design System', createdAt: ago(50) },
      { id: 'ls_research', spaceId: 'sp_design', folderId: null, name: 'User Research', createdAt: ago(40) },
      { id: 'ls_launch', spaceId: 'sp_campaigns', folderId: null, name: 'Q1 Launch', createdAt: ago(30) },
      { id: 'ls_content', spaceId: 'sp_campaigns', folderId: null, name: 'Content Calendar', createdAt: ago(30) },
      { id: 'ls_deliv', spaceId: 'sp_acme', folderId: null, name: 'Deliverables', createdAt: ago(30) },
      { id: 'ls_internal', spaceId: 'sp_ops', folderId: null, name: 'Admin', createdAt: ago(30) },
    ],
    tasks,
    comments,
    activities,
    notifications: [
      { id: 'n1', userId: 'u_alex', actorId: 'u_jordan', type: 'mentioned', text: 'Jordan Lee mentioned you on “Board drag-and-drop with keyboard alternative”', taskId: 'tk_dnd', readAt: null, createdAt: ago(0, 8, 30) },
      { id: 'n2', userId: 'u_alex', actorId: 'u_priya', type: 'assigned', text: 'Priya Shah assigned you to “Add cross-tenant authorization tests”', taskId: 'tk_tenant', readAt: null, createdAt: ago(0, 9) },
      { id: 'n3', userId: 'u_alex', actorId: 'u_priya', type: 'commented', text: 'Priya Shah commented on “Implement refresh-token rotation”', taskId: 'tk_auth', readAt: ago(2), createdAt: ago(2, 16) },
      { id: 'n4', userId: 'u_alex', actorId: 'u_sam', type: 'commented', text: 'Sam Okafor commented on “Launch landing page copy”', taskId: 'tk_landing', readAt: null, createdAt: ago(1, 14) },
      { id: 'n5', userId: 'u_bianca', actorId: 'u_leo', type: 'commented', text: 'Leo Martins commented on “Acme logo exploration”', taskId: 'tk_logo', readAt: null, createdAt: ago(1, 10) },
    ],
    invitations: [
      {
        id: 'inv_taylor',
        orgId: 'org_nevtan',
        email: 'taylor@nevtan.test',
        role: 'MEMBER',
        tokenHash: hashToken('welcome-taylor'),
        expiresAt: new Date(Date.now() + 6 * 86400000).toISOString(),
        acceptedAt: null,
        revokedAt: null,
        invitedBy: 'u_alex',
        createdAt: ago(1),
      },
      {
        id: 'inv_casey',
        orgId: 'org_nevtan',
        email: 'casey@nevtan.test',
        role: 'GUEST',
        tokenHash: hashToken('expired-casey'),
        expiresAt: ago(2),
        acceptedAt: null,
        revokedAt: null,
        invitedBy: 'u_priya',
        createdAt: ago(9),
      },
    ],
    favorites: [
      { userId: 'u_alex', listId: 'ls_sprint' },
      { userId: 'u_alex', listId: 'ls_launch' },
    ],
  };
}

export const DEMO_ACCOUNTS = [
  { email: 'demo@nevtan.test', label: 'Alex Rivera — Owner, Nevtan Labs' },
  { email: 'jordan@nevtan.test', label: 'Jordan Lee — Member, Nevtan Labs' },
  { email: 'mei@nevtan.test', label: 'Mei Tanaka — Guest (read-only)' },
  { email: 'bianca@orbit.test', label: 'Bianca Torres — Owner, Orbit Studio (other tenant)' },
];
export const DEMO_PASSWORD = 'demo1234';
