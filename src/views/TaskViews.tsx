import { useEffect, useMemo, useRef, useState, type KeyboardEvent as RKE } from 'react';
import { useAuthed } from '../store';
import * as api from '../mock/api';
import type { Priority, Task, TaskList, TaskStatus, User } from '../types';
import { PRIORITIES } from '../types';
import { setQuery, type Route } from '../router';
import { addDays, cx, diffDays, fmtDue, fmtEstimate, parseYmd, todayYmd, toYmd } from '../utils';
import { AssigneePicker, AvatarStack, Empty, Icon, MenuItem, Popover, PriorityBadge, PRIORITY_META, Skeleton, useFakeLoading } from '../components/ui';
import { useShell } from '../components/Shell';

type View = 'list' | 'board' | 'calendar' | 'timeline';
const VIEWS: { key: View; label: string; icon: string }[] = [
  { key: 'list', label: 'List', icon: 'list' },
  { key: 'board', label: 'Board', icon: 'board' },
  { key: 'calendar', label: 'Calendar', icon: 'calendar' },
  { key: 'timeline', label: 'Timeline', icon: 'timeline' },
];

export const openTask = (id: string) => setQuery({ task: id });

interface Ctx {
  statuses: TaskStatus[];
  members: User[];
  canWrite: boolean;
  lists: TaskList[];
  showList: boolean;
  defaultListId: string | undefined;
}

// ============================================================ Scope page
export function TaskScopePage({ kind, id, route }: { kind: 'list' | 'space'; id: string; route: Route }) {
  const { db, me, workspace, switchWorkspace, act } = useAuthed();
  const shell = useShell();
  const q = route.query;
  const view = (VIEWS.some((v) => v.key === q.get('view')) ? q.get('view') : 'list') as View;

  // Resolve the scope through the API so cross-tenant ids return "not found".
  let scope: { name: string; wsId: string; listIds: string[]; lists: TaskList[]; spaceName: string; spaceId: string } | null = null;
  let errorMsg = '';
  try {
    if (kind === 'list') {
      const { list, space } = api.requireList(db, me.id, id);
      scope = { name: list.name, wsId: space.workspaceId, listIds: [list.id], lists: [list], spaceName: space.name, spaceId: space.id };
    } else {
      const { space } = api.requireSpace(db, me.id, id);
      const lists = db.lists.filter((l) => l.spaceId === space.id);
      scope = { name: space.name, wsId: space.workspaceId, listIds: lists.map((l) => l.id), lists, spaceName: space.name, spaceId: space.id };
    }
  } catch (e) {
    errorMsg = e instanceof api.ApiError ? e.message : 'Something went wrong';
  }

  useEffect(() => {
    if (scope && workspace?.id !== scope.wsId) switchWorkspace(scope.wsId);
  }, [scope?.wsId]); // eslint-disable-line react-hooks/exhaustive-deps

  const loading = useFakeLoading(`${kind}:${id}:${view}`);

  if (!scope) {
    return (
      <div className="page">
        <Empty icon="lock" title="Not found" action={<a className="btn" href="#/home">Back to Home</a>}>
          {errorMsg}. If you think you should have access, ask an admin of that organization to invite you.
        </Empty>
      </div>
    );
  }

  const filters = {
    search: q.get('q') ?? '',
    statusId: q.get('status') ?? '',
    priority: (q.get('priority') ?? '') as Priority | '',
    assignee: q.get('assignee') ?? '',
    sort: (q.get('sort') ?? 'manual') as api.SortKey,
    archived: q.get('archived') === '1',
  };
  const limit = Number(q.get('limit') ?? 50);
  const result = api.queryTasks(db, me.id, { listIds: scope.listIds, ...filters, limit });
  const statuses = api.workspaceStatuses(db, me.id, scope.wsId);
  const members = api.workspaceMembers(db, me.id, scope.wsId);
  const ctx: Ctx = {
    statuses,
    members,
    canWrite: api.canWrite(db, me.id, scope.wsId),
    lists: scope.lists,
    showList: kind === 'space',
    defaultListId: scope.listIds[0],
  };
  const isFav = kind === 'list' && db.favorites.some((f) => f.userId === me.id && f.listId === id);
  const activeFilters = [filters.search, filters.statusId, filters.priority, filters.assignee, filters.archived ? '1' : ''].filter(Boolean).length;

  return (
    <div className="page page-full">
      <div className="page-head">
        <div className="crumbs">
          <a href={`#/space/${scope.spaceId}`}>{scope.spaceName}</a>
          {kind === 'list' && (
            <>
              <Icon name="chevronRight" size={12} />
              <span>{scope.name}</span>
            </>
          )}
        </div>
        <div className="page-title-row">
          <h1>{scope.name}</h1>
          {kind === 'list' && (
            <button
              className={cx('icon-btn', isFav && 'fav-on')}
              aria-pressed={isFav}
              aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
              onClick={() => act((d, uid) => api.toggleFavorite(d, uid, id), { noFail: true })}
            >
              <Icon name="star" />
            </button>
          )}
          {!ctx.canWrite && (
            <span className="tag">
              <Icon name="lock" size={12} /> Read-only
            </span>
          )}
          <span className="spacer" />
        </div>
        <div className="tabs" role="tablist" aria-label="Views">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              role="tab"
              aria-selected={view === v.key}
              className={cx('tab', view === v.key && 'active')}
              onClick={() => setQuery({ view: v.key === 'list' ? null : v.key })}
            >
              <Icon name={v.icon} size={15} /> {v.label}
            </button>
          ))}
        </div>
      </div>

      <Toolbar filters={filters} statuses={statuses} members={members} activeCount={activeFilters} onAdd={ctx.canWrite ? () => shell.openCreateTask({ listId: ctx.defaultListId }) : undefined} />

      <div className="view-body">
        {loading ? (
          <Skeleton rows={8} />
        ) : result.total === 0 && view !== 'calendar' && view !== 'timeline' && activeFilters > 0 ? (
          <Empty
            icon="search"
            title="No tasks match these filters"
            action={
              <button className="btn" onClick={() => setQuery({ q: null, status: null, priority: null, assignee: null, archived: null })}>
                Clear filters
              </button>
            }
          />
        ) : view === 'list' ? (
          <ListView tasks={result.items} ctx={ctx} archived={filters.archived} />
        ) : view === 'board' ? (
          <BoardView tasks={result.items} ctx={ctx} />
        ) : view === 'calendar' ? (
          <CalendarView tasks={result.items} ctx={ctx} />
        ) : (
          <TimelineView tasks={result.items} ctx={ctx} />
        )}
        {!loading && result.hasMore && (
          <div className="center pad">
            <button className="btn" onClick={() => setQuery({ limit: String(limit + 50) })}>
              Load more ({result.total - result.items.length} remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================ Toolbar
function Toolbar({
  filters,
  statuses,
  members,
  activeCount,
  onAdd,
}: {
  filters: { search: string; statusId: string; priority: string; assignee: string; sort: string; archived: boolean };
  statuses: TaskStatus[];
  members: User[];
  activeCount: number;
  onAdd?: () => void;
}) {
  const [text, setText] = useState(filters.search);
  useEffect(() => setText(filters.search), [filters.search]);
  // Debounced "server-side" search.
  useEffect(() => {
    const t = setTimeout(() => {
      if (text !== filters.search) setQuery({ q: text || null }, true);
    }, 250);
    return () => clearTimeout(t);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="toolbar" role="search">
      <div className="search-inline">
        <Icon name="search" size={14} />
        <input className="input input-sm input-bare" placeholder="Search tasks…" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search tasks in this view" />
      </div>
      <select className="input input-sm" value={filters.statusId} onChange={(e) => setQuery({ status: e.target.value || null })} aria-label="Filter by status">
        <option value="">All statuses</option>
        {statuses.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <select className="input input-sm" value={filters.priority} onChange={(e) => setQuery({ priority: e.target.value || null })} aria-label="Filter by priority">
        <option value="">Any priority</option>
        {PRIORITIES.map((p) => (
          <option key={p} value={p}>
            {PRIORITY_META[p].label}
          </option>
        ))}
      </select>
      <select className="input input-sm" value={filters.assignee} onChange={(e) => setQuery({ assignee: e.target.value || null })} aria-label="Filter by assignee">
        <option value="">Anyone</option>
        <option value="me">Assigned to me</option>
        <option value="none">Unassigned</option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
      <select className="input input-sm" value={filters.sort} onChange={(e) => setQuery({ sort: e.target.value === 'manual' ? null : e.target.value })} aria-label="Sort by">
        <option value="manual">Sort: Manual</option>
        <option value="due">Sort: Due date</option>
        <option value="priority">Sort: Priority</option>
        <option value="title">Sort: Title</option>
        <option value="created">Sort: Newest</option>
        <option value="updated">Sort: Recently updated</option>
      </select>
      <label className="check-inline small">
        <input type="checkbox" checked={filters.archived} onChange={(e) => setQuery({ archived: e.target.checked ? '1' : null })} /> Archived
      </label>
      {activeCount > 0 && (
        <button className="btn btn-ghost btn-sm" onClick={() => setQuery({ q: null, status: null, priority: null, assignee: null, archived: null })}>
          Clear ({activeCount})
        </button>
      )}
      <span className="spacer" />
      {onAdd && (
        <button className="btn btn-sm btn-primary-soft" onClick={onAdd}>
          <Icon name="plus" size={14} /> Add task
        </button>
      )}
    </div>
  );
}

// ============================================================ Shared bits
function useTaskActions() {
  const { act, db } = useAuthed();
  const shell = useShell();
  return {
    update: (id: string, patch: api.TaskPatch, success?: string) => act((d, uid) => api.updateTask(d, uid, id, patch), { success }),
    toggleDone: (t: Task, statuses: TaskStatus[]) => {
      const done = statuses.find((s) => s.isDone);
      const open = statuses.find((s) => !s.isDone);
      const isDone = api.isDoneStatus(db, t.statusId);
      const target = isDone ? open : done;
      if (target) act((d, uid) => api.updateTask(d, uid, t.id, { statusId: target.id }), { success: isDone ? 'Reopened' : 'Completed 🎉' });
    },
    archive: (t: Task) => act((d, uid) => api.archiveTask(d, uid, t.id), { success: 'Task archived' }),
    restore: (t: Task) => act((d, uid) => api.restoreTask(d, uid, t.id), { success: 'Task restored' }),
    remove: (t: Task) =>
      shell.confirm({
        title: 'Delete task?',
        body: `“${t.title}” and its subtasks, comments and activity will be permanently deleted. Consider archiving instead.`,
        confirmLabel: 'Delete permanently',
        danger: true,
        onConfirm: () => act((d, uid) => api.deleteTask(d, uid, t.id), { success: 'Task deleted' }),
      }),
    copyLink: (t: Task) => {
      const url = `${location.origin}${location.pathname}#/list/${t.listId}?task=${t.id}`;
      navigator.clipboard?.writeText(url).catch(() => {});
      act(() => null, { success: 'Link copied', noFail: true });
    },
  };
}

function TaskMeta({ task }: { task: Task }) {
  const { db } = useAuthed();
  const subs = db.tasks.filter((t) => t.parentId === task.id && !t.archivedAt);
  const subsDone = subs.filter((t) => api.isDoneStatus(db, t.statusId)).length;
  const comments = db.comments.filter((c) => c.taskId === task.id).length;
  return (
    <span className="task-meta">
      {subs.length > 0 && (
        <span title={`${subsDone} of ${subs.length} subtasks done`}>
          <Icon name="subtask" size={12} /> {subsDone}/{subs.length}
        </span>
      )}
      {comments > 0 && (
        <span title={`${comments} comments`}>
          <Icon name="message" size={12} /> {comments}
        </span>
      )}
    </span>
  );
}

function DueLabel({ task, done }: { task: Task; done: boolean }) {
  if (!task.dueDate) return null;
  const diff = diffDays(task.dueDate, todayYmd());
  return (
    <span className={cx('due', !done && diff < 0 && 'overdue', !done && diff === 0 && 'today')}>
      <Icon name="calendar" size={12} />
      {fmtDue(task.dueDate)}
      {!done && diff < 0 && <span className="sr-only"> (overdue)</span>}
    </span>
  );
}

function RowMenu({ task, canWrite }: { task: Task; canWrite: boolean }) {
  const a = useTaskActions();
  return (
    <Popover label={<Icon name="more" />} ariaLabel={`Actions for ${task.title}`} align="end" width={190}>
      {(close) => (
        <>
          <MenuItem icon="arrowRight" onClick={() => (close(), openTask(task.id))}>
            Open
          </MenuItem>
          <MenuItem icon="link" onClick={() => (close(), a.copyLink(task))}>
            Copy link
          </MenuItem>
          {canWrite && (
            <>
              <div className="menu-sep" />
              {task.archivedAt ? (
                <MenuItem icon="refresh" onClick={() => (close(), a.restore(task))}>
                  Restore
                </MenuItem>
              ) : (
                <MenuItem icon="archive" onClick={() => (close(), a.archive(task))}>
                  Archive
                </MenuItem>
              )}
              <MenuItem icon="trash" danger onClick={() => (close(), a.remove(task))}>
                Delete…
              </MenuItem>
            </>
          )}
        </>
      )}
    </Popover>
  );
}

function InlineAdd({ onAdd, label = 'Add task', disabled }: { onAdd: (title: string) => boolean; label?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState('');
  if (disabled) return null;
  if (!open)
    return (
      <button className="inline-add" onClick={() => setOpen(true)}>
        <Icon name="plus" size={14} /> {label}
      </button>
    );
  return (
    <form
      className="inline-add-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!v.trim()) return;
        if (onAdd(v)) setV('');
      }}
    >
      <input
        className="input input-sm"
        autoFocus
        placeholder="Task name — press Enter to save, Esc to cancel"
        value={v}
        maxLength={500}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            setOpen(false);
            setV('');
          }
        }}
        onBlur={() => !v && setOpen(false)}
        aria-label="New task name"
      />
      <button className="btn btn-sm btn-primary">Save</button>
    </form>
  );
}

// ============================================================ List view
function ListView({ tasks, ctx, archived }: { tasks: Task[]; ctx: Ctx; archived: boolean }) {
  const { act, db } = useAuthed();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const a = useTaskActions();
  const listName = (id: string) => ctx.lists.find((l) => l.id === id)?.name;

  if (archived) {
    return tasks.length ? (
      <div className="table-wrap">
        <table className="task-table">
          <thead>
            <tr>
              <th>Archived task</th>
              <th className="col-hide-sm">Archived</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => (
              <tr key={t.id}>
                <td>
                  <button className="task-title-btn" onClick={() => openTask(t.id)}>
                    {t.title}
                  </button>
                </td>
                <td className="muted small col-hide-sm">{t.archivedAt && new Date(t.archivedAt).toLocaleDateString()}</td>
                <td className="col-actions">
                  {ctx.canWrite && (
                    <button className="btn btn-sm" onClick={() => a.restore(t)}>
                      Restore
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : (
      <Empty icon="archive" title="No archived tasks" />
    );
  }

  return (
    <div className="list-view">
      {ctx.statuses.map((s) => {
        const items = tasks.filter((t) => t.statusId === s.id);
        const isCollapsed = collapsed[s.id];
        return (
          <section key={s.id} className="group" aria-label={`${s.name}, ${items.length} tasks`}>
            <div className="group-head">
              <button className="icon-btn caret" onClick={() => setCollapsed({ ...collapsed, [s.id]: !isCollapsed })} aria-expanded={!isCollapsed} aria-label={`Toggle ${s.name}`}>
                <Icon name={isCollapsed ? 'chevronRight' : 'chevronDown'} size={14} />
              </button>
              <span className="status-pill solid" style={{ ['--st' as string]: s.color }}>
                {s.name}
              </span>
              <span className="muted small">{items.length}</span>
            </div>
            {!isCollapsed && (
              <div className="table-wrap">
                <table className="task-table">
                  {items.length > 0 && (
                    <thead>
                      <tr>
                        <th className="col-check" aria-label="Complete" />
                        <th>Name</th>
                        <th className="col-assignee">Assignees</th>
                        <th className="col-status col-hide-sm">Status</th>
                        <th className="col-priority">Priority</th>
                        <th className="col-due">Due date</th>
                        <th className="col-est col-hide-sm">Estimate</th>
                        <th className="col-actions" aria-label="Actions" />
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {items.map((t) => {
                      const done = s.isDone;
                      return (
                        <tr key={t.id} className={cx('task-row', done && 'is-done')}>
                          <td className="col-check">
                            <button
                              className={cx('checkbox', done && 'on')}
                              style={{ ['--st' as string]: s.color }}
                              aria-label={done ? `Reopen ${t.title}` : `Mark ${t.title} complete`}
                              aria-pressed={done}
                              disabled={!ctx.canWrite}
                              onClick={() => a.toggleDone(t, ctx.statuses)}
                            >
                              {done && <Icon name="check" size={12} />}
                            </button>
                          </td>
                          <td className="col-title">
                            <button className="task-title-btn" onClick={() => openTask(t.id)}>
                              {t.title}
                            </button>
                            <TaskMeta task={t} />
                            {ctx.showList && <span className="list-tag">{listName(t.listId)}</span>}
                          </td>
                          <td className="col-assignee">
                            <AssigneePicker users={ctx.members} value={t.assigneeIds} disabled={!ctx.canWrite} compact onChange={(ids) => a.update(t.id, { assigneeIds: ids })} />
                          </td>
                          <td className="col-status col-hide-sm">
                            <select
                              className="cell-select"
                              value={t.statusId}
                              disabled={!ctx.canWrite}
                              onChange={(e) => a.update(t.id, { statusId: e.target.value })}
                              aria-label={`Status of ${t.title}`}
                              style={{ ['--st' as string]: s.color }}
                            >
                              {ctx.statuses.map((x) => (
                                <option key={x.id} value={x.id}>
                                  {x.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="col-priority">
                            <PrioritySelect value={t.priority} disabled={!ctx.canWrite} label={t.title} onChange={(p) => a.update(t.id, { priority: p })} />
                          </td>
                          <td className="col-due">
                            <DateCell value={t.dueDate} done={done} disabled={!ctx.canWrite} label={`Due date of ${t.title}`} onChange={(v) => a.update(t.id, { dueDate: v })} />
                          </td>
                          <td className="col-est muted small col-hide-sm">{fmtEstimate(t.estimateMinutes) || '—'}</td>
                          <td className="col-actions">
                            <RowMenu task={t} canWrite={ctx.canWrite} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <InlineAdd
                  disabled={!ctx.canWrite || !ctx.defaultListId}
                  onAdd={(title) => !!act((d, uid) => api.createTask(d, uid, { listId: ctx.defaultListId!, title, statusId: s.id }), { success: 'Task added' })}
                />
              </div>
            )}
          </section>
        );
      })}
      {db && null}
    </div>
  );
}

function PrioritySelect({ value, onChange, disabled, label }: { value: Priority; onChange: (p: Priority) => void; disabled?: boolean; label: string }) {
  return (
    <span className="priority-select" style={{ color: PRIORITY_META[value].color }}>
      <Icon name="flag" size={13} />
      <select className="cell-select bare" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as Priority)} aria-label={`Priority of ${label}`}>
        {PRIORITIES.map((p) => (
          <option key={p} value={p}>
            {PRIORITY_META[p].label}
          </option>
        ))}
      </select>
    </span>
  );
}

function DateCell({ value, onChange, done, disabled, label }: { value: string | null; onChange: (v: string | null) => void; done: boolean; disabled?: boolean; label: string }) {
  const diff = value ? diffDays(value, todayYmd()) : 0;
  return (
    <span className={cx('date-cell', value && !done && diff < 0 && 'overdue', value && !done && diff === 0 && 'today')}>
      <span className="date-label">{value ? fmtDue(value) : <span className="muted">—</span>}</span>
      <input type="date" className="date-input" value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value || null)} aria-label={label} />
    </span>
  );
}

// ============================================================ Board view
function BoardView({ tasks, ctx }: { tasks: Task[]; ctx: Ctx }) {
  const { act, db, toast, shouldFail } = useAuthed();
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<{ statusId: string; beforeId: string | null } | null>(null);
  const [announce, setAnnounce] = useState('');
  const sorted = useMemo(() => [...tasks].sort((a, b) => a.position - b.position), [tasks]);
  const listName = (id: string) => ctx.lists.find((l) => l.id === id)?.name;

  const move = (taskId: string, statusId: string, beforeId: string | null) => {
    const task = db.tasks.find((t) => t.id === taskId);
    if (!task) return;
    if (task.statusId === statusId && beforeId === task.id) return;
    const prev = { statusId: task.statusId, position: task.position };
    // Optimistic: apply immediately, then "confirm" with the server.
    const ok = act((d, uid) => api.moveTask(d, uid, taskId, { statusId, beforeTaskId: beforeId }), { noFail: true });
    if (!ok) return;
    const st = ctx.statuses.find((s) => s.id === statusId);
    setAnnounce(`Moved “${task.title}” to ${st?.name}`);
    if (shouldFail()) {
      setTimeout(() => {
        act((d, uid) => api.restorePlacement(d, uid, taskId, prev), { noFail: true });
        toast('error', `Couldn’t move “${task.title}” (simulated server error). Change rolled back.`);
        setAnnounce(`Move failed, “${task.title}” returned to its previous column`);
      }, 700);
    }
  };

  const onCardKey = (e: RKE, t: Task) => {
    if (e.key === 'Enter') openTask(t.id);
    if (!ctx.canWrite || !e.altKey) return;
    const i = ctx.statuses.findIndex((s) => s.id === t.statusId);
    if (e.key === 'ArrowRight' && i < ctx.statuses.length - 1) {
      e.preventDefault();
      move(t.id, ctx.statuses[i + 1].id, null);
    } else if (e.key === 'ArrowLeft' && i > 0) {
      e.preventDefault();
      move(t.id, ctx.statuses[i - 1].id, null);
    }
  };

  // Keep focus on the moved card after a keyboard move.
  const focusId = useRef<string | null>(null);
  useEffect(() => {
    if (focusId.current) {
      document.querySelector<HTMLElement>(`[data-card="${focusId.current}"]`)?.focus();
      focusId.current = null;
    }
  });

  return (
    <>
      <div className="sr-only" aria-live="assertive">
        {announce}
      </div>
      {ctx.canWrite && <p className="hint small muted">Drag cards between columns — or focus a card and press Alt + ← / → to move it.</p>}
      <div className="board">
        {ctx.statuses.map((s, si) => {
          const items = sorted.filter((t) => t.statusId === s.id);
          const isOver = over?.statusId === s.id && dragId;
          return (
            <section
              key={s.id}
              className={cx('column', isOver && 'drag-over')}
              aria-label={`${s.name} column, ${items.length} tasks`}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                if (over?.statusId !== s.id || over.beforeId !== null) setOver({ statusId: s.id, beforeId: null });
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragId && over) move(dragId, over.statusId, over.beforeId);
                setDragId(null);
                setOver(null);
              }}
            >
              <div className="column-head">
                <span className="status-dot" style={{ background: s.color }} />
                <span className="column-title">{s.name}</span>
                <span className="muted small">{items.length}</span>
              </div>
              <div className="column-body">
                {items.map((t) => (
                  <div key={t.id}>
                    {over?.beforeId === t.id && dragId !== t.id && <div className="drop-line" />}
                    <article
                      data-card={t.id}
                      className={cx('card', dragId === t.id && 'dragging', s.isDone && 'is-done')}
                      draggable={ctx.canWrite}
                      tabIndex={0}
                      role="button"
                      aria-label={`${t.title}. ${PRIORITY_META[t.priority].label} priority${t.dueDate ? `, due ${fmtDue(t.dueDate)}` : ''}. Press Enter to open${ctx.canWrite ? ', Alt plus arrow keys to move' : ''}.`}
                      onClick={() => openTask(t.id)}
                      onKeyDown={(e) => {
                        if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) focusId.current = t.id;
                        onCardKey(e, t);
                      }}
                      onDragStart={(e) => {
                        setDragId(t.id);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', t.id);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOver(null);
                      }}
                      onDragOver={(e) => {
                        if (!dragId) return;
                        e.preventDefault();
                        e.stopPropagation();
                        if (over?.beforeId !== t.id) setOver({ statusId: s.id, beforeId: t.id });
                      }}
                    >
                      {ctx.showList && <span className="list-tag">{listName(t.listId)}</span>}
                      <div className="card-title">{t.title}</div>
                      <div className="card-foot">
                        <PriorityBadge priority={t.priority} compact />
                        <DueLabel task={t} done={s.isDone} />
                        <TaskMeta task={t} />
                        <span className="spacer" />
                        <AvatarStack users={ctx.members.filter((m) => t.assigneeIds.includes(m.id))} size={20} />
                      </div>
                      {ctx.canWrite && (
                        <div className="card-move" onClick={(e) => e.stopPropagation()}>
                          <button
                            className="icon-btn"
                            disabled={si === 0}
                            onClick={() => move(t.id, ctx.statuses[si - 1].id, null)}
                            aria-label={si > 0 ? `Move to ${ctx.statuses[si - 1].name}` : 'Move left'}
                            tabIndex={-1}
                          >
                            <Icon name="arrowLeft" size={13} />
                          </button>
                          <button
                            className="icon-btn"
                            disabled={si === ctx.statuses.length - 1}
                            onClick={() => move(t.id, ctx.statuses[si + 1].id, null)}
                            aria-label={si < ctx.statuses.length - 1 ? `Move to ${ctx.statuses[si + 1].name}` : 'Move right'}
                            tabIndex={-1}
                          >
                            <Icon name="arrowRight" size={13} />
                          </button>
                        </div>
                      )}
                    </article>
                  </div>
                ))}
                {isOver && over?.beforeId === null && <div className="drop-line" />}
                {!items.length && !isOver && <div className="column-empty">No tasks</div>}
              </div>
              <InlineAdd
                disabled={!ctx.canWrite || !ctx.defaultListId}
                onAdd={(title) => !!act((d, uid) => api.createTask(d, uid, { listId: ctx.defaultListId!, title, statusId: s.id }), { success: 'Task added' })}
              />
            </section>
          );
        })}
      </div>
    </>
  );
}

// ============================================================ Calendar view
function CalendarView({ tasks, ctx }: { tasks: Task[]; ctx: Ctx }) {
  const { act } = useAuthed();
  const shell = useShell();
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [dragId, setDragId] = useState<string | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);
  const today = todayYmd();
  const start = new Date(month);
  start.setDate(1 - ((month.getDay() + 6) % 7)); // Monday-start grid
  const days = Array.from({ length: 42 }, (_, i) => toYmd(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
  const byDay = (d: string) => tasks.filter((t) => t.dueDate === d);
  const unscheduled = tasks.filter((t) => !t.dueDate);
  const statusOf = (id: string) => ctx.statuses.find((s) => s.id === id);

  const reschedule = (taskId: string, day: string | null) => act((d, uid) => api.updateTask(d, uid, taskId, { dueDate: day }), { success: day ? `Rescheduled to ${fmtDue(day)}` : 'Due date cleared' });

  const chip = (t: Task) => {
    const st = statusOf(t.statusId);
    return (
      <button
        key={t.id}
        className={cx('cal-chip', st?.isDone && 'is-done')}
        style={{ ['--st' as string]: st?.color }}
        draggable={ctx.canWrite}
        onDragStart={(e) => {
          setDragId(t.id);
          e.dataTransfer.setData('text/plain', t.id);
        }}
        onDragEnd={() => {
          setDragId(null);
          setOverDay(null);
        }}
        onClick={() => openTask(t.id)}
        title={`${t.title} — ${st?.name}`}
      >
        <span className="status-dot" />
        <span className="truncate">{t.title}</span>
      </button>
    );
  };

  return (
    <div className="calendar-wrap">
      <div className="calendar">
        <div className="cal-head">
          <h2>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
          <span className="spacer" />
          <button className="btn btn-sm" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>
            Today
          </button>
          <button className="icon-btn" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
            <Icon name="chevronLeft" />
          </button>
          <button className="icon-btn" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
            <Icon name="chevronRight" />
          </button>
        </div>
        <div className="cal-grid" role="grid">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
            <div key={d} className="cal-dow" role="columnheader">
              {d}
            </div>
          ))}
          {days.map((d) => {
            const inMonth = parseYmd(d).getMonth() === month.getMonth();
            const items = byDay(d);
            return (
              <div
                key={d}
                role="gridcell"
                className={cx('cal-cell', !inMonth && 'out', d === today && 'is-today', overDay === d && 'drag-over')}
                onDragOver={(e) => {
                  if (!dragId) return;
                  e.preventDefault();
                  setOverDay(d);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragId) reschedule(dragId, d);
                  setDragId(null);
                  setOverDay(null);
                }}
              >
                <div className="cal-date">
                  <span>{parseYmd(d).getDate()}</span>
                  {ctx.canWrite && (
                    <button className="icon-btn cal-add" aria-label={`Add task due ${d}`} onClick={() => shell.openCreateTask({ listId: ctx.defaultListId, dueDate: d })}>
                      <Icon name="plus" size={12} />
                    </button>
                  )}
                </div>
                <div className="cal-items">
                  {items.slice(0, 3).map(chip)}
                  {items.length > 3 && <span className="muted small">+{items.length - 3} more</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <aside
        className={cx('unscheduled', overDay === 'none' && 'drag-over')}
        onDragOver={(e) => {
          if (!dragId) return;
          e.preventDefault();
          setOverDay('none');
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (dragId) reschedule(dragId, null);
          setDragId(null);
          setOverDay(null);
        }}
      >
        <h3>Unscheduled</h3>
        <p className="muted small">Drag onto a day to set a due date.</p>
        <div className="stack-sm">{unscheduled.length ? unscheduled.map(chip) : <span className="muted small">Everything has a date 🎯</span>}</div>
      </aside>
    </div>
  );
}

// ============================================================ Timeline view
function TimelineView({ tasks, ctx }: { tasks: Task[]; ctx: Ctx }) {
  const [offset, setOffset] = useState(0);
  const DAYS = 35;
  const today = todayYmd();
  const rangeStart = addDays(today, -7 + offset);
  const days = Array.from({ length: DAYS }, (_, i) => addDays(rangeStart, i));
  const rangeEnd = days[days.length - 1];
  const dated = tasks
    .filter((t) => t.startDate || t.dueDate)
    .sort((a, b) => (a.startDate ?? a.dueDate!).localeCompare(b.startDate ?? b.dueDate!));
  const undated = tasks.length - dated.length;
  const statusOf = (id: string) => ctx.statuses.find((s) => s.id === id);
  const todayIdx = diffDays(today, rangeStart);

  return (
    <div className="timeline">
      <div className="cal-head">
        <h2>
          {fmtDue(rangeStart)} – {fmtDue(rangeEnd)}
        </h2>
        <span className="spacer" />
        <button className="btn btn-sm" onClick={() => setOffset(0)}>
          Today
        </button>
        <button className="icon-btn" aria-label="Earlier" onClick={() => setOffset(offset - 7)}>
          <Icon name="chevronLeft" />
        </button>
        <button className="icon-btn" aria-label="Later" onClick={() => setOffset(offset + 7)}>
          <Icon name="chevronRight" />
        </button>
      </div>
      <div className="tl-scroll">
        <div className="tl-grid" style={{ ['--days' as string]: DAYS }}>
          <div className="tl-label tl-corner">Task</div>
          <div className="tl-days">
            {days.map((d) => {
              const dt = parseYmd(d);
              const wk = dt.getDay() === 0 || dt.getDay() === 6;
              return (
                <div key={d} className={cx('tl-day', wk && 'weekend', d === today && 'is-today')}>
                  <span className="tl-dow">{dt.toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
                  <span>{dt.getDate()}</span>
                </div>
              );
            })}
          </div>
          {dated.map((t) => {
            const s = t.startDate ?? t.dueDate!;
            const e = t.dueDate ?? t.startDate!;
            const a = Math.max(0, diffDays(s, rangeStart));
            const b = Math.min(DAYS - 1, diffDays(e, rangeStart));
            const visible = b >= 0 && a <= DAYS - 1 && a <= b;
            const st = statusOf(t.statusId);
            return (
              <div className="tl-row" key={t.id}>
                <button className="tl-label task-title-btn" onClick={() => openTask(t.id)}>
                  <span className="status-dot" style={{ background: st?.color }} />
                  <span className="truncate">{t.title}</span>
                </button>
                <div className="tl-track">
                  {todayIdx >= 0 && todayIdx < DAYS && <div className="tl-today" style={{ left: `calc(${todayIdx} * var(--day-w) + var(--day-w) / 2)` }} />}
                  {visible && (
                    <button
                      className={cx('tl-bar', st?.isDone && 'is-done')}
                      style={{ left: `calc(${a} * var(--day-w) + 2px)`, width: `calc(${b - a + 1} * var(--day-w) - 4px)`, ['--st' as string]: st?.color }}
                      onClick={() => openTask(t.id)}
                      title={`${t.title}: ${s} → ${e}`}
                    >
                      <span className="truncate">{t.title}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {!dated.length && <Empty icon="timeline" title="No dated tasks">Add a start or due date to see tasks on the timeline.</Empty>}
      {undated > 0 && <p className="muted small pad">{undated} task(s) without dates are hidden.</p>}
    </div>
  );
}
