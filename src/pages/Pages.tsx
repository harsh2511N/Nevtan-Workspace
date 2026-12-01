import { useEffect, useState, type FormEvent } from 'react';
import { useAuthed } from '../store';
import * as api from '../mock/api';
import type { OrgRole, Task } from '../types';
import { ROLES } from '../types';
import { go, setQuery, taskHref, type Route } from '../router';
import { cx, diffDays, fmtDue, fmtRel, firstName, todayYmd } from '../utils';
import { Avatar, Empty, Field, Icon, PriorityBadge, Skeleton, StatusPill, useFakeLoading } from '../components/ui';
import { useShell } from '../components/Shell';
import { HeroArt, WorkflowGuide } from '../components/HomeArt';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../mock/seed';

// ============================================================ Home
export function HomePage() {
  const { db, me, org, workspace } = useAuthed();
  const shell = useShell();
  const loading = useFakeLoading(`home:${org?.id}`);
  if (!org) return <NoOrg />;
  const all = api.orgTasks(db, me.id, org.id);
  const mine = all.filter((t) => t.assigneeIds.includes(me.id));
  const open = mine.filter((t) => !api.isDoneStatus(db, t.statusId));
  const today = todayYmd();
  const overdue = open.filter((t) => t.dueDate && t.dueDate < today);
  const dueToday = open.filter((t) => t.dueDate === today);
  const upcoming = open.filter((t) => t.dueDate && diffDays(t.dueDate, today) > 0 && diffDays(t.dueDate, today) <= 7).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const taskIds = new Set(all.map((t) => t.id));
  const completedWeek = db.activities.filter((a) => taskIds.has(a.taskId) && a.createdAt > weekAgo && /to (Done|Complete)/i.test(a.action)).length;
  const recent = db.activities
    .filter((a) => taskIds.has(a.taskId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8);

  const wsTasks = workspace
    ? all.filter((t) => {
        const l = db.lists.find((x) => x.id === t.listId);
        const s = db.spaces.find((x) => x.id === l?.spaceId);
        return s?.workspaceId === workspace.id && !t.parentId;
      })
    : [];
  const statuses = workspace ? api.workspaceStatuses(db, me.id, workspace.id) : [];

  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="page">
      <section className="home-hero">
        <div className="home-hero-text">
          <span className="eyebrow home-hero-eyebrow">NevTan Workspace</span>
          <h1>
            {greet}, {firstName(me.name)}
          </h1>
          <p>Here’s what’s happening in {org.name}. Plan it, track it, ship it — together.</p>
          <div className="home-hero-actions">
            <button className="btn btn-primary" onClick={() => shell.openCreateTask()}>
              <Icon name="plus" size={15} /> New task
            </button>
            <a className="btn" href="#/my-tasks">
              <Icon name="check" size={15} /> My tasks
            </a>
          </div>
        </div>
        <HeroArt />
      </section>
      {loading ? (
        <Skeleton rows={6} />
      ) : (
        <>
          <div className="stats">
            <Stat label="Assigned to me" value={open.length} icon="check" />
            <Stat label="Due today" value={dueToday.length} icon="calendar" tone={dueToday.length ? 'warn' : undefined} />
            <Stat label="Overdue" value={overdue.length} icon="clock" tone={overdue.length ? 'danger' : undefined} />
            <Stat label="Completed this week" value={completedWeek} icon="sparkle" tone="good" />
          </div>
          <div className="home-grid">
            <section className="panel">
              <div className="panel-head">
                <h2>My work</h2>
                <a href="#/my-tasks" className="small">
                  View all
                </a>
              </div>
              {!open.length ? (
                <Empty title="You’re all caught up" action={<button className="btn btn-primary" onClick={() => shell.openCreateTask()}>Create a task</button>}>
                  Nothing is assigned to you right now.
                </Empty>
              ) : (
                <>
                  <TaskBucket title="Overdue" tone="danger" tasks={overdue} />
                  <TaskBucket title="Today" tone="warn" tasks={dueToday} />
                  <TaskBucket title="Next 7 days" tasks={upcoming} />
                </>
              )}
            </section>
            <div className="stack">
              {workspace && (
                <section className="panel panel-green">
                  <div className="panel-head">
                    <h2>{workspace.name}</h2>
                    <span className="muted small">{wsTasks.length} tasks</span>
                  </div>
                  <div className="bars">
                    {statuses.map((s) => {
                      const n = wsTasks.filter((t) => t.statusId === s.id).length;
                      return (
                        <div key={s.id} className="bar-row">
                          <span className="bar-label">{s.name}</span>
                          <span className="bar-track">
                            <span className="bar-fill" style={{ width: `${wsTasks.length ? (n / wsTasks.length) * 100 : 0}%`, background: s.color }} />
                          </span>
                          <span className="bar-num">{n}</span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="space-links">
                    {db.spaces
                      .filter((s) => s.workspaceId === workspace.id)
                      .map((s) => (
                        <a key={s.id} href={`#/space/${s.id}`} className="space-link">
                          <span className="space-mark" style={{ background: s.color }}>
                            {s.name[0]}
                          </span>
                          {s.name}
                        </a>
                      ))}
                  </div>
                </section>
              )}
              <section className="panel panel-green">
                <div className="panel-head">
                  <h2>Recent activity</h2>
                </div>
                <ul className="activity">
                  {recent.map((a) => {
                    const actor = db.users.find((u) => u.id === a.actorId);
                    const t = db.tasks.find((x) => x.id === a.taskId);
                    return (
                      <li key={a.id}>
                        {actor && <Avatar user={actor} size={20} />}
                        <span className="grow">
                          <strong>{actor?.name}</strong> {a.action} {t && <a href={taskHref(t.listId, t.id)}>{t.title}</a>}
                        </span>
                        <span className="muted small nowrap">{fmtRel(a.createdAt)}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          </div>
          <WorkflowGuide />
        </>
      )}
    </div>
  );
}

function Stat({ label, value, icon, tone }: { label: string; value: number; icon: string; tone?: 'warn' | 'danger' | 'good' }) {
  return (
    <div className={cx('stat', tone && `stat-${tone}`)}>
      <span className="stat-icon">
        <Icon name={icon} size={16} />
      </span>
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}

function TaskLine({ t }: { t: Task }) {
  const { db } = useAuthed();
  const st = db.statuses.find((s) => s.id === t.statusId);
  const list = db.lists.find((l) => l.id === t.listId);
  const overdue = t.dueDate && t.dueDate < todayYmd() && !st?.isDone;
  return (
    <a className="task-line" href={taskHref(t.listId, t.id)}>
      <StatusPill status={st} />
      <span className="grow truncate">{t.title}</span>
      <span className="list-tag hide-sm">{list?.name}</span>
      <PriorityBadge priority={t.priority} compact />
      <span className={cx('due', overdue && 'overdue')}>{fmtDue(t.dueDate)}</span>
    </a>
  );
}

function TaskBucket({ title, tasks, tone }: { title: string; tasks: Task[]; tone?: 'warn' | 'danger' }) {
  if (!tasks.length) return null;
  return (
    <div className="bucket">
      <div className={cx('bucket-title', tone && `tone-${tone}`)}>
        {title} <span className="muted">{tasks.length}</span>
      </div>
      {tasks.map((t) => (
        <TaskLine key={t.id} t={t} />
      ))}
    </div>
  );
}

function NoOrg() {
  return (
    <div className="page">
      <Empty icon="building" title="You’re not in any organization">
        Create one from the switcher at the top of the sidebar, or accept an invitation link.
      </Empty>
    </div>
  );
}

// ============================================================ My Tasks
export function MyTasksPage() {
  const { db, me, org, act } = useAuthed();
  const [showDone, setShowDone] = useState(false);
  const loading = useFakeLoading(`mytasks:${org?.id}`);
  if (!org) return <NoOrg />;
  const mine = api.orgTasks(db, me.id, org.id).filter((t) => t.assigneeIds.includes(me.id));
  const today = todayYmd();
  const isDone = (t: Task) => api.isDoneStatus(db, t.statusId);
  const visible = mine.filter((t) => showDone || !isDone(t));
  const buckets: { title: string; tone?: 'danger' | 'warn'; items: Task[] }[] = [
    { title: 'Overdue', tone: 'danger', items: visible.filter((t) => !isDone(t) && t.dueDate && t.dueDate < today) },
    { title: 'Today', tone: 'warn', items: visible.filter((t) => t.dueDate === today) },
    { title: 'This week', items: visible.filter((t) => t.dueDate && t.dueDate > today && diffDays(t.dueDate, today) <= 7) },
    { title: 'Later', items: visible.filter((t) => t.dueDate && diffDays(t.dueDate, today) > 7) },
    { title: 'No due date', items: visible.filter((t) => !t.dueDate) },
    ...(showDone ? [{ title: 'Done (past)', items: visible.filter((t) => isDone(t) && t.dueDate && t.dueDate < today) }] : []),
  ];

  return (
    <div className="page">
      <div className="page-head">
        <h1>My Tasks</h1>
        <p className="muted">Everything assigned to you across {org.name}.</p>
      </div>
      <div className="toolbar">
        <label className="check-inline small">
          <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show completed
        </label>
      </div>
      {loading ? (
        <Skeleton />
      ) : !visible.length ? (
        <Empty title="Nothing assigned to you">Tasks assigned to you in any workspace of this organization will show up here.</Empty>
      ) : (
        <div className="panel">
          {buckets.map((b) =>
            b.items.length ? (
              <div className="bucket" key={b.title}>
                <div className={cx('bucket-title', b.tone && `tone-${b.tone}`)}>
                  {b.title} <span className="muted">{b.items.length}</span>
                </div>
                {b.items.map((t) => {
                  const wsId = db.statuses.find((s) => s.id === t.statusId)?.workspaceId ?? '';
                  const statuses = api.workspaceStatuses(db, me.id, wsId);
                  return (
                    <div key={t.id} className="task-line">
                      <select
                        className="cell-select"
                        value={t.statusId}
                        disabled={!api.canWrite(db, me.id, wsId)}
                        style={{ ['--st' as string]: statuses.find((s) => s.id === t.statusId)?.color }}
                        onChange={(e) => act((d, uid) => api.updateTask(d, uid, t.id, { statusId: e.target.value }), { success: 'Status updated' })}
                        aria-label={`Status of ${t.title}`}
                      >
                        {statuses.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      <a className="grow truncate task-link" href={taskHref(t.listId, t.id)}>
                        {t.title}
                      </a>
                      <span className="list-tag hide-sm">{db.lists.find((l) => l.id === t.listId)?.name}</span>
                      <PriorityBadge priority={t.priority} compact />
                      <span className="due">{fmtDue(t.dueDate)}</span>
                    </div>
                  );
                })}
              </div>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================ Inbox
export function InboxPage() {
  const { db, me, act } = useAuthed();
  const [filter, setFilter] = useState<'unread' | 'all'>('all');
  const loading = useFakeLoading('inbox');
  const all = api.myNotifications(db, me.id);
  const items = filter === 'unread' ? all.filter((n) => !n.readAt) : all;
  const unread = all.filter((n) => !n.readAt).length;

  const open = (id: string, taskId: string | null) => {
    act((d, uid) => api.markNotificationRead(d, uid, id), { noFail: true });
    const t = taskId && db.tasks.find((x) => x.id === taskId);
    if (t) location.hash = taskHref(t.listId, t.id);
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>Inbox</h1>
        <p className="muted">Assignments, mentions and comments on your tasks.</p>
      </div>
      <div className="toolbar">
        <div className="segmented" role="tablist">
          <button role="tab" aria-selected={filter === 'all'} className={cx(filter === 'all' && 'on')} onClick={() => setFilter('all')}>
            All
          </button>
          <button role="tab" aria-selected={filter === 'unread'} className={cx(filter === 'unread' && 'on')} onClick={() => setFilter('unread')}>
            Unread {unread > 0 && <span className="badge">{unread}</span>}
          </button>
        </div>
        <span className="spacer" />
        <button className="btn btn-sm" disabled={!unread} onClick={() => act((d, uid) => api.markAllRead(d, uid), { success: 'All caught up' })}>
          Mark all as read
        </button>
      </div>
      {loading ? (
        <Skeleton />
      ) : !items.length ? (
        <Empty icon="inbox" title={filter === 'unread' ? 'No unread notifications' : 'Your inbox is empty'}>
          You’ll be notified when someone assigns you, mentions you or comments on your tasks.
        </Empty>
      ) : (
        <ul className="panel notif-list">
          {items.map((n) => {
            const actor = db.users.find((u) => u.id === n.actorId);
            return (
              <li key={n.id} className={cx('notif', !n.readAt && 'unread')}>
                {actor && <Avatar user={actor} size={32} />}
                <button className="notif-main" onClick={() => open(n.id, n.taskId)}>
                  <span className="notif-text">{n.text}</span>
                  <span className="muted small">
                    <span className={cx('notif-type', n.type)}>{n.type.replace('_', ' ')}</span> · {fmtRel(n.createdAt)}
                  </span>
                </button>
                <button
                  className="icon-btn"
                  onClick={() => act((d, uid) => api.markNotificationRead(d, uid, n.id, !n.readAt), { noFail: true })}
                  aria-label={n.readAt ? 'Mark as unread' : 'Mark as read'}
                  title={n.readAt ? 'Mark as unread' : 'Mark as read'}
                >
                  <span className={cx('read-dot', !n.readAt && 'on')} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ============================================================ Members
export function MembersPage({ route }: { route: Route }) {
  const { db, me, org, act } = useAuthed();
  const shell = useShell();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<OrgRole>('MEMBER');
  const [lastLink, setLastLink] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(route.query.get('invite') === '1');
  useEffect(() => {
    if (route.query.get('invite') === '1') {
      setInviteOpen(true);
      setQuery({ invite: null }, true);
    }
  }, [route.query]);

  if (!org) return <NoOrg />;
  const admin = api.canAdmin(db, me.id, org.id);
  const myRole = api.roleIn(db, me.id, org.id);
  const members = api.orgMembers(db, me.id, org.id).sort((a, b) => a.user.name.localeCompare(b.user.name));
  const invites = admin ? db.invitations.filter((i) => i.orgId === org.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : [];

  const invite = (e: FormEvent) => {
    e.preventDefault();
    const r = act((d, uid) => api.inviteMember(d, uid, { orgId: org.id, email, role }), { success: `Invitation created for ${email}` });
    if (r) {
      setLastLink(`${location.origin}${location.pathname}#/invite/${r.token}`);
      setEmail('');
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>Members</h1>
        <p className="muted">
          People in <strong>{org.name}</strong>. Your role: <span className="role-tag">{myRole?.toLowerCase()}</span>
        </p>
      </div>

      {admin && (
        <section className="panel">
          <div className="panel-head">
            <h2>Invite people</h2>
            {!inviteOpen && (
              <button className="btn btn-sm btn-primary" onClick={() => setInviteOpen(true)}>
                <Icon name="plus" size={14} /> Invite
              </button>
            )}
          </div>
          {inviteOpen && (
            <form className="invite-form" onSubmit={invite}>
              <Field label="Email">
                <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@company.com" autoFocus />
              </Field>
              <Field label="Role">
                <select className="input" value={role} onChange={(e) => setRole(e.target.value as OrgRole)}>
                  <option value="ADMIN">Admin — manage members & settings</option>
                  <option value="MEMBER">Member — create and edit work</option>
                  <option value="GUEST">Guest — read-only</option>
                </select>
              </Field>
              <button className="btn btn-primary">Send invite</button>
            </form>
          )}
          {lastLink && (
            <div className="alert alert-info invite-link">
              <div>
                <strong>Invitation link (shown once):</strong> share this single-use link. It expires in 7 days. In production it would be emailed.
                <code>{lastLink}</code>
              </div>
              <button
                className="btn btn-sm"
                onClick={() => {
                  navigator.clipboard?.writeText(lastLink).catch(() => {});
                  act(() => null, { success: 'Link copied', noFail: true });
                }}
              >
                <Icon name="copy" size={14} /> Copy
              </button>
            </div>
          )}
        </section>
      )}

      <section className="panel">
        <div className="panel-head">
          <h2>Members ({members.length})</h2>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th className="col-hide-sm">Email</th>
                <th>Role</th>
                <th className="col-hide-sm">Joined</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.userId}>
                  <td>
                    <span className="row-gap">
                      <Avatar user={m.user} size={28} />
                      <span>
                        {m.user.name} {m.userId === me.id && <span className="muted small">(you)</span>}
                        <span className="muted small block">{m.user.title}</span>
                      </span>
                    </span>
                  </td>
                  <td className="muted col-hide-sm">{m.user.email}</td>
                  <td>
                    {admin && m.userId !== me.id ? (
                      <select
                        className="input input-sm"
                        value={m.role}
                        onChange={(e) => act((d, uid) => api.changeMemberRole(d, uid, { orgId: org.id, targetUserId: m.userId, role: e.target.value as OrgRole }), { success: 'Role updated' })}
                        aria-label={`Role for ${m.user.name}`}
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r[0] + r.slice(1).toLowerCase()}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="role-tag">{m.role.toLowerCase()}</span>
                    )}
                  </td>
                  <td className="muted small col-hide-sm">{new Date(m.joinedAt).toLocaleDateString()}</td>
                  <td className="col-actions">
                    {(admin || m.userId === me.id) && (
                      <button
                        className="btn btn-sm btn-ghost danger-text"
                        onClick={() =>
                          shell.confirm({
                            title: m.userId === me.id ? 'Leave organization?' : `Remove ${m.user.name}?`,
                            body: m.userId === me.id ? `You will lose access to all of ${org.name}'s workspaces.` : `${m.user.name} will lose access to ${org.name} and be unassigned from its tasks.`,
                            confirmLabel: m.userId === me.id ? 'Leave' : 'Remove',
                            danger: true,
                            onConfirm: () => {
                              const ok = act((d, uid) => api.removeMember(d, uid, { orgId: org.id, targetUserId: m.userId }), { success: m.userId === me.id ? 'You left the organization' : 'Member removed' });
                              if (ok !== undefined && m.userId === me.id) go('home');
                            },
                          })
                        }
                      >
                        {m.userId === me.id ? 'Leave' : 'Remove'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {admin && (
        <section className="panel">
          <div className="panel-head">
            <h2>Invitations</h2>
          </div>
          {!invites.length ? (
            <p className="muted small">No invitations yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th className="col-hide-sm">Expires</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {invites.map((i) => {
                    const st = api.invitationState(i);
                    return (
                      <tr key={i.id}>
                        <td>{i.email}</td>
                        <td>
                          <span className="role-tag">{i.role.toLowerCase()}</span>
                        </td>
                        <td>
                          <span className={cx('inv-state', st)}>{st}</span>
                        </td>
                        <td className="muted small col-hide-sm">{new Date(i.expiresAt).toLocaleDateString()}</td>
                        <td className="col-actions">
                          {st === 'pending' && (
                            <button className="btn btn-sm btn-ghost danger-text" onClick={() => act((d, uid) => api.revokeInvitation(d, uid, i.id), { success: 'Invitation revoked' })}>
                              Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="muted small">
            Demo: the seeded invite for taylor@nevtan.test can be opened at <a href="#/invite/welcome-taylor">#/invite/welcome-taylor</a>. Register as that email to accept it.
          </p>
        </section>
      )}
      {!admin && (
        <p className="muted small">
          <Icon name="lock" size={12} /> Only owners and admins can invite people or change roles.
        </p>
      )}
    </div>
  );
}

// ============================================================ Settings
export function SettingsPage() {
  const { db, me, org, workspace, act, prefs, setPrefs, resetDemo } = useAuthed();
  const shell = useShell();
  const [tab, setTab] = useState<'profile' | 'workspace' | 'preferences' | 'demo'>('profile');
  const [name, setName] = useState(me.name);
  const [title, setTitle] = useState(me.title ?? '');
  const admin = org ? api.canAdmin(db, me.id, org.id) : false;
  const statuses = workspace ? api.workspaceStatuses(db, me.id, workspace.id) : [];
  const COLORS = ['#1d9e75', '#0f6e56', '#2d6e63', '#1f4f47', '#2f7d5a', '#14776b', '#5c7f2f', '#3b7d6e'];

  return (
    <div className="page">
      <div className="page-head">
        <h1>Settings</h1>
      </div>
      <div className="tabs" role="tablist">
        {(['profile', 'workspace', 'preferences', 'demo'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={cx('tab', tab === t && 'active')} onClick={() => setTab(t)}>
            {t === 'demo' ? 'Demo data' : t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <section className="panel narrow">
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              act((d, uid) => api.updateProfile(d, uid, { name, title }), { success: 'Profile saved' });
            }}
          >
            <div className="row-gap">
              <Avatar user={me} size={56} />
              <div>
                <div className="field-label">Avatar color</div>
                <div className="swatches">
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={cx('swatch', me.color === c && 'on')}
                      style={{ background: c }}
                      aria-label={`Color ${c}`}
                      aria-pressed={me.color === c}
                      onClick={() => act((d, uid) => api.updateProfile(d, uid, { color: c }), { noFail: true })}
                    />
                  ))}
                </div>
              </div>
            </div>
            <Field label="Full name">
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Job title">
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Email" hint="Email changes require verification (not part of the mockup).">
              <input className="input" value={me.email} disabled />
            </Field>
            <div>
              <button className="btn btn-primary">Save profile</button>
            </div>
          </form>
        </section>
      )}

      {tab === 'workspace' && workspace && org && (
        <>
          <section className="panel narrow">
            <div className="panel-head">
              <h2>General</h2>
            </div>
            <div className="stack">
              <RenameRow label="Organization name" value={org.name} disabled={!admin} onSave={(v) => !!act((d, uid) => api.renameOrganization(d, uid, org.id, v), { success: 'Organization renamed' })} />
              <RenameRow label="Workspace name" value={workspace.name} disabled={!admin} onSave={(v) => !!act((d, uid) => api.renameWorkspace(d, uid, workspace.id, v), { success: 'Workspace renamed' })} />
            </div>
          </section>
          <section className="panel narrow">
            <div className="panel-head">
              <h2>Statuses</h2>
              {admin && (
                <button
                  className="btn btn-sm"
                  onClick={() =>
                    shell.openForm({
                      title: 'New status',
                      fields: [
                        { name: 'name', label: 'Name', placeholder: 'e.g. Blocked' },
                        { name: 'color', label: 'Color', type: 'color' },
                        { name: 'isDone', label: 'Type', type: 'select', options: [{ value: '', label: 'Active' }, { value: '1', label: 'Closed (counts as done)' }] },
                      ],
                      onSubmit: (v) => !!act((d, uid) => api.addStatus(d, uid, workspace.id, { name: v.name, color: v.color, isDone: v.isDone === '1' }), { success: 'Status added' }) || false,
                    })
                  }
                >
                  <Icon name="plus" size={14} /> Add status
                </button>
              )}
            </div>
            <p className="muted small">Statuses are shared by every list in “{workspace.name}” and become columns in Board view.</p>
            <ul className="status-list">
              {statuses.map((s, i) => (
                <li key={s.id}>
                  <span className="status-dot" style={{ background: s.color }} />
                  <span className="grow">
                    {s.name} {s.isDone && <span className="tag">closed</span>}
                  </span>
                  {admin && (
                    <>
                      <button className="icon-btn" disabled={i === 0} onClick={() => act((d, uid) => api.moveStatus(d, uid, s.id, -1), { noFail: true })} aria-label={`Move ${s.name} up`}>
                        <Icon name="chevronLeft" size={14} className="rot90" />
                      </button>
                      <button
                        className="icon-btn"
                        disabled={i === statuses.length - 1}
                        onClick={() => act((d, uid) => api.moveStatus(d, uid, s.id, 1), { noFail: true })}
                        aria-label={`Move ${s.name} down`}
                      >
                        <Icon name="chevronRight" size={14} className="rot90" />
                      </button>
                      <button
                        className="icon-btn"
                        aria-label={`Rename ${s.name}`}
                        onClick={() =>
                          shell.openForm({
                            title: 'Edit status',
                            submitLabel: 'Save',
                            fields: [
                              { name: 'name', label: 'Name', initial: s.name },
                              { name: 'color', label: 'Color', type: 'color', initial: s.color },
                            ],
                            onSubmit: (v) => !!act((d, uid) => api.updateStatus(d, uid, s.id, { name: v.name, color: v.color }), { success: 'Status updated' }) || false,
                          })
                        }
                      >
                        <Icon name="edit" size={14} />
                      </button>
                      <button
                        className="icon-btn"
                        aria-label={`Delete ${s.name}`}
                        onClick={() =>
                          shell.confirm({
                            title: `Delete “${s.name}”?`,
                            body: `Tasks in this status will move to “${statuses.find((x) => x.id !== s.id)?.name}”.`,
                            confirmLabel: 'Delete status',
                            danger: true,
                            onConfirm: () => act((d, uid) => api.deleteStatus(d, uid, s.id), { success: 'Status deleted' }),
                          })
                        }
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
            {!admin && (
              <p className="muted small">
                <Icon name="lock" size={12} /> Only owners and admins can change workspace settings.
              </p>
            )}
          </section>
        </>
      )}

      {tab === 'preferences' && (
        <section className="panel narrow">
          <div className="stack">
            <Field label="Theme">
              <div className="segmented">
                {(['light', 'dark', 'system'] as const).map((t) => (
                  <button key={t} type="button" className={cx(prefs.theme === t && 'on')} aria-pressed={prefs.theme === t} onClick={() => setPrefs({ theme: t })}>
                    {t[0].toUpperCase() + t.slice(1)}
                  </button>
                ))}
              </div>
            </Field>
            <label className="toggle-row">
              <input type="checkbox" checked={prefs.latency} onChange={(e) => setPrefs({ latency: e.target.checked })} />
              <span>
                <strong>Simulate network latency</strong>
                <span className="muted small block">Shows loading skeletons when navigating and signing in.</span>
              </span>
            </label>
            <label className="toggle-row">
              <input type="checkbox" checked={prefs.simulateErrors} onChange={(e) => setPrefs({ simulateErrors: e.target.checked })} />
              <span>
                <strong>Simulate server errors</strong>
                <span className="muted small block">~1 in 3 saves fail, so you can see error toasts and optimistic rollback on the board.</span>
              </span>
            </label>
          </div>
        </section>
      )}

      {tab === 'demo' && (
        <section className="panel narrow">
          <div className="stack">
            <p>
              All data in this mockup is dummy data stored in your browser’s localStorage. Open a second browser profile or private window to sign in as another user
              side by side.
            </p>
            <div>
              <div className="field-label">Demo accounts (password: {DEMO_PASSWORD})</div>
              <ul className="plain-list">
                {DEMO_ACCOUNTS.map((a) => (
                  <li key={a.email}>
                    <code>{a.email}</code> — {a.label}
                  </li>
                ))}
              </ul>
            </div>
            <div className="alert alert-info">
              <Icon name="shield" size={14} /> <strong>Tenant isolation check:</strong> sign in as Bianca (Orbit Studio) and open{' '}
              <a href="#/list/ls_sprint">#/list/ls_sprint</a> — you’ll get “not found”, because every read resolves task → list → space → workspace → organization membership.
            </div>
            <div>
              <button
                className="btn btn-danger"
                onClick={() =>
                  shell.confirm({
                    title: 'Reset demo data?',
                    body: 'All changes, new accounts and tasks you created will be erased and the original dummy data restored.',
                    confirmLabel: 'Reset data',
                    danger: true,
                    onConfirm: resetDemo,
                  })
                }
              >
                <Icon name="refresh" size={14} /> Reset demo data
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function RenameRow({ label, value, onSave, disabled }: { label: string; value: string; onSave: (v: string) => boolean; disabled: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <form
      className="row-gap end-row"
      onSubmit={(e) => {
        e.preventDefault();
        if (v !== value) onSave(v);
      }}
    >
      <Field label={label}>
        <input className="input" value={v} onChange={(e) => setV(e.target.value)} disabled={disabled} />
      </Field>
      {!disabled && (
        <button className="btn" disabled={v === value}>
          Save
        </button>
      )}
    </form>
  );
}

