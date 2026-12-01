import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuthed } from '../store';
import * as api from '../mock/api';
import type { Priority, Task } from '../types';
import { PRIORITIES } from '../types';
import { setQuery } from '../router';
import { cx, fmtEstimate, fmtRel, parseEstimate } from '../utils';
import { AssigneePicker, Avatar, Empty, Icon, MenuItem, Popover, PRIORITY_META } from '../components/ui';
import { useShell } from '../components/Shell';

export function TaskDrawer({ taskId }: { taskId: string }) {
  const { db, me, act } = useAuthed();
  const shell = useShell();
  const ref = useRef<HTMLElement>(null);
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [tab, setTab] = useState<'comments' | 'activity'>('comments');

  const close = () => setQuery({ task: null });

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.modal') && !document.querySelector('.popover')) close();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, []);

  let chain: ReturnType<typeof api.requireTask> | null = null;
  let err = '';
  try {
    chain = api.requireTask(db, me.id, taskId);
  } catch (e) {
    err = e instanceof api.ApiError ? e.message : 'Error';
  }

  if (!chain) {
    return (
      <aside className="drawer" ref={ref} tabIndex={-1} aria-label="Task details">
        <div className="drawer-head">
          <span className="spacer" />
          <button className="icon-btn" onClick={close} aria-label="Close task">
            <Icon name="x" />
          </button>
        </div>
        <Empty icon="lock" title="Task unavailable">
          {err}.
        </Empty>
      </aside>
    );
  }

  const { task, list, space, workspace } = chain;
  const canWrite = api.canWrite(db, me.id, workspace.id);
  const statuses = api.workspaceStatuses(db, me.id, workspace.id);
  const members = api.workspaceMembers(db, me.id, workspace.id);
  const status = statuses.find((s) => s.id === task.statusId);
  const parent = task.parentId ? db.tasks.find((t) => t.id === task.parentId) : null;
  const creator = db.users.find((u) => u.id === task.createdBy);

  const update = (patch: api.TaskPatch) => {
    setSaved('saving');
    const r = act((d, uid) => api.updateTask(d, uid, task.id, patch));
    setSaved(r ? 'saved' : 'error');
    return !!r;
  };

  return (
    <aside className="drawer" ref={ref} tabIndex={-1} aria-label={`Task: ${task.title}`}>
      <div className="drawer-head">
        <div className="crumbs truncate">
          <span>{space.name}</span>
          <Icon name="chevronRight" size={12} />
          <a href={`#/list/${list.id}`}>{list.name}</a>
          {parent && (
            <>
              <Icon name="chevronRight" size={12} />
              <button className="link-btn" onClick={() => setQuery({ task: parent.id })}>
                {parent.title}
              </button>
            </>
          )}
        </div>
        <span className="spacer" />
        <span className={cx('save-state', saved)} aria-live="polite">
          {saved === 'saving' && 'Saving…'}
          {saved === 'saved' && (
            <>
              <Icon name="check" size={13} /> Saved
            </>
          )}
          {saved === 'error' && 'Not saved'}
        </span>
        <Popover label={<Icon name="more" />} ariaLabel="Task actions" align="end" width={200}>
          {(closeMenu) => (
            <>
              <MenuItem
                icon="link"
                onClick={() => {
                  closeMenu();
                  navigator.clipboard?.writeText(location.href).catch(() => {});
                  act(() => null, { success: 'Link copied', noFail: true });
                }}
              >
                Copy link
              </MenuItem>
              {canWrite && (
                <>
                  {task.archivedAt ? (
                    <MenuItem icon="refresh" onClick={() => (closeMenu(), act((d, uid) => api.restoreTask(d, uid, task.id), { success: 'Task restored' }))}>
                      Restore
                    </MenuItem>
                  ) : (
                    <MenuItem
                      icon="archive"
                      onClick={() => {
                        closeMenu();
                        if (act((d, uid) => api.archiveTask(d, uid, task.id), { success: 'Task archived' })) close();
                      }}
                    >
                      Archive
                    </MenuItem>
                  )}
                  <MenuItem
                    icon="trash"
                    danger
                    onClick={() => {
                      closeMenu();
                      shell.confirm({
                        title: 'Delete task?',
                        body: `“${task.title}” and its subtasks, comments and activity will be permanently deleted.`,
                        confirmLabel: 'Delete permanently',
                        danger: true,
                        onConfirm: () => {
                          if (act((d, uid) => api.deleteTask(d, uid, task.id), { success: 'Task deleted' })) close();
                        },
                      });
                    }}
                  >
                    Delete…
                  </MenuItem>
                </>
              )}
            </>
          )}
        </Popover>
        <button className="icon-btn" onClick={close} aria-label="Close task (Esc)">
          <Icon name="x" />
        </button>
      </div>

      <div className="drawer-body">
        {task.archivedAt && (
          <div className="alert alert-warn">
            <Icon name="archive" size={14} /> This task is archived.
          </div>
        )}
        {!canWrite && (
          <div className="alert alert-info">
            <Icon name="lock" size={14} /> You have read-only (guest) access to this workspace.
          </div>
        )}

        <TitleEditor key={task.id + task.title} value={task.title} disabled={!canWrite} onSave={(v) => update({ title: v })} />

        <dl className="props">
          <Prop label="Status" icon="check">
            <select className="input input-sm prop-select" value={task.statusId} disabled={!canWrite} onChange={(e) => update({ statusId: e.target.value })} style={{ ['--st' as string]: status?.color }}>
              {statuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Prop>
          <Prop label="Priority" icon="flag">
            <select
              className="input input-sm"
              value={task.priority}
              disabled={!canWrite}
              onChange={(e) => update({ priority: e.target.value as Priority })}
              style={{ color: PRIORITY_META[task.priority].color, fontWeight: 600 }}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_META[p].label}
                </option>
              ))}
            </select>
          </Prop>
          <Prop label="Assignees" icon="users">
            <div className="assignee-prop">
              {task.assigneeIds.map((id) => {
                const u = members.find((m) => m.id === id);
                return u ? (
                  <span key={id} className="chip">
                    <Avatar user={u} size={18} /> {u.name}
                  </span>
                ) : null;
              })}
              <AssigneePicker users={members} value={task.assigneeIds} disabled={!canWrite} compact={task.assigneeIds.length > 0} onChange={(ids) => update({ assigneeIds: ids })} />
            </div>
          </Prop>
          <Prop label="Start date" icon="calendar">
            <input className="input input-sm" type="date" value={task.startDate ?? ''} max={task.dueDate ?? undefined} disabled={!canWrite} onChange={(e) => update({ startDate: e.target.value || null })} />
          </Prop>
          <Prop label="Due date" icon="calendar">
            <input className="input input-sm" type="date" value={task.dueDate ?? ''} min={task.startDate ?? undefined} disabled={!canWrite} onChange={(e) => update({ dueDate: e.target.value || null })} />
          </Prop>
          <Prop label="Estimate" icon="clock">
            <EstimateEditor key={String(task.estimateMinutes)} value={task.estimateMinutes} disabled={!canWrite} onSave={(m) => update({ estimateMinutes: m })} />
          </Prop>
          <Prop label="Created" icon="edit">
            <span className="muted small">
              {creator?.name ?? 'Unknown'} · {fmtRel(task.createdAt)}
            </span>
          </Prop>
        </dl>

        <section className="drawer-section">
          <h3>Description</h3>
          <DescriptionEditor key={task.id} value={task.description} disabled={!canWrite} onSave={(v) => update({ description: v })} />
        </section>

        {!task.parentId && <Subtasks task={task} canWrite={canWrite} />}

        <section className="drawer-section">
          <div className="tabs small-tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'comments'} className={cx('tab', tab === 'comments' && 'active')} onClick={() => setTab('comments')}>
              <Icon name="message" size={14} /> Comments ({db.comments.filter((c) => c.taskId === task.id).length})
            </button>
            <button role="tab" aria-selected={tab === 'activity'} className={cx('tab', tab === 'activity' && 'active')} onClick={() => setTab('activity')}>
              <Icon name="activity" size={14} /> Activity
            </button>
          </div>
          {tab === 'comments' ? <Comments task={task} canWrite={canWrite} /> : <Activity task={task} />}
        </section>
      </div>
    </aside>
  );
}

function Prop({ label, icon, children }: { label: string; icon: string; children: ReactNode }) {
  return (
    <div className="prop">
      <dt>
        <Icon name={icon} size={14} /> {label}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

function TitleEditor({ value, onSave, disabled }: { value: string; onSave: (v: string) => boolean; disabled: boolean }) {
  const [v, setV] = useState(value);
  const [error, setError] = useState('');
  const commit = () => {
    if (v.trim() === value) return;
    if (!v.trim()) {
      setError('Title is required');
      setV(value);
      return;
    }
    if (!onSave(v)) setV(value);
    setError('');
  };
  return (
    <div>
      <textarea
        className="title-input"
        value={v}
        rows={1}
        maxLength={500}
        disabled={disabled}
        onChange={(e) => setV(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            (e.target as HTMLTextAreaElement).blur();
          }
          if (e.key === 'Escape') {
            e.stopPropagation();
            setV(value);
          }
        }}
        aria-label="Task title"
      />
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}

function EstimateEditor({ value, onSave, disabled }: { value: number | null; onSave: (m: number | null) => boolean; disabled: boolean }) {
  const [v, setV] = useState(fmtEstimate(value));
  const [err, setErr] = useState('');
  const commit = () => {
    const m = parseEstimate(v);
    if (Number.isNaN(m)) return setErr('Use e.g. 90, 45m, 2h or 1h 30m');
    setErr('');
    if (m !== value) onSave(m);
  };
  return (
    <span>
      <input
        className="input input-sm"
        placeholder="e.g. 2h 30m"
        value={v}
        disabled={disabled}
        onChange={(e) => setV(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        aria-label="Estimate"
        aria-invalid={!!err}
      />
      {err && <span className="field-error">{err}</span>}
    </span>
  );
}

function DescriptionEditor({ value, onSave, disabled }: { value: string; onSave: (v: string) => boolean; disabled: boolean }) {
  const [v, setV] = useState(value);
  const [editing, setEditing] = useState(false);
  if (!editing) {
    return (
      <div
        className={cx('description', !value && 'placeholder', !disabled && 'editable')}
        role={disabled ? undefined : 'button'}
        tabIndex={disabled ? undefined : 0}
        onClick={() => !disabled && setEditing(true)}
        onKeyDown={(e) => !disabled && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setEditing(true))}
        aria-label={disabled ? undefined : 'Edit description'}
      >
        {value || (disabled ? 'No description.' : 'Add a description…')}
      </div>
    );
  }
  return (
    <div className="stack-sm">
      <textarea className="input" rows={6} value={v} autoFocus onChange={(e) => setV(e.target.value)} aria-label="Description" maxLength={20000} />
      <div className="row-gap">
        <button
          className="btn btn-sm btn-primary"
          onClick={() => {
            if (onSave(v)) setEditing(false);
          }}
        >
          Save
        </button>
        <button
          className="btn btn-sm"
          onClick={() => {
            setV(value);
            setEditing(false);
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function Subtasks({ task, canWrite }: { task: Task; canWrite: boolean }) {
  const { db, me, act } = useAuthed();
  const [v, setV] = useState('');
  const subs = api.subtasksOf(db, me.id, task.id);
  const wsId = db.statuses.find((x) => x.id === task.statusId)?.workspaceId;
  const statuses = db.statuses.filter((s) => s.workspaceId === wsId);
  const done = statuses.find((s) => s.isDone);
  const open = [...statuses].sort((a, b) => a.position - b.position).find((s) => !s.isDone);
  const doneCount = subs.filter((s) => api.isDoneStatus(db, s.statusId)).length;
  return (
    <section className="drawer-section">
      <h3>
        Subtasks{' '}
        {subs.length > 0 && (
          <span className="muted small">
            {doneCount}/{subs.length}
          </span>
        )}
      </h3>
      {subs.length > 0 && (
        <div className="progress" role="progressbar" aria-valuenow={doneCount} aria-valuemin={0} aria-valuemax={subs.length} aria-label="Subtask progress">
          <div style={{ width: `${(doneCount / subs.length) * 100}%` }} />
        </div>
      )}
      <ul className="subtasks">
        {subs.map((s) => {
          const isDone = api.isDoneStatus(db, s.statusId);
          return (
            <li key={s.id} className={cx(isDone && 'is-done')}>
              <button
                className={cx('checkbox', isDone && 'on')}
                style={{ ['--st' as string]: '#1d9e75' }}
                disabled={!canWrite}
                aria-pressed={isDone}
                aria-label={isDone ? `Reopen ${s.title}` : `Complete ${s.title}`}
                onClick={() => {
                  const target = isDone ? open : done;
                  if (target) act((d, uid) => api.updateTask(d, uid, s.id, { statusId: target.id }));
                }}
              >
                {isDone && <Icon name="check" size={12} />}
              </button>
              <button className="link-btn grow" onClick={() => setQuery({ task: s.id })}>
                {s.title}
              </button>
              {s.assigneeIds.length > 0 && <Avatar user={db.users.find((u) => u.id === s.assigneeIds[0])!} size={18} />}
            </li>
          );
        })}
      </ul>
      {canWrite && (
        <form
          className="row-gap"
          onSubmit={(e) => {
            e.preventDefault();
            if (!v.trim()) return;
            if (act((d, uid) => api.createTask(d, uid, { listId: task.listId, title: v, parentId: task.id }), { success: 'Subtask added' })) setV('');
          }}
        >
          <input className="input input-sm grow" placeholder="Add a subtask…" value={v} onChange={(e) => setV(e.target.value)} aria-label="New subtask" maxLength={500} />
          <button className="btn btn-sm" disabled={!v.trim()}>
            Add
          </button>
        </form>
      )}
    </section>
  );
}

function renderBody(body: string) {
  return body.split(/(@[A-Za-z]+)/g).map((part, i) =>
    part.startsWith('@') ? (
      <span key={i} className="mention">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

function Comments({ task, canWrite }: { task: Task; canWrite: boolean }) {
  const { db, me, act } = useAuthed();
  const [v, setV] = useState('');
  const comments = api.taskComments(db, me.id, task.id);
  const listRef = useRef<HTMLUListElement>(null);
  const members = db.orgMembers
    .filter((m) => m.orgId === db.workspaces.find((w) => w.id === db.spaces.find((s) => s.id === db.lists.find((l) => l.id === task.listId)?.spaceId)?.workspaceId)?.orgId)
    .map((m) => db.users.find((u) => u.id === m.userId)!)
    .filter(Boolean);
  const mentionQuery = v.match(/@([A-Za-z]*)$/)?.[1];
  const suggestions = mentionQuery !== undefined ? members.filter((u) => u.id !== me.id && u.name.toLowerCase().startsWith(mentionQuery.toLowerCase())).slice(0, 5) : [];

  const submit = () => {
    if (!v.trim()) return;
    if (act((d, uid) => api.addComment(d, uid, task.id, v))) {
      setV('');
      setTimeout(() => listRef.current?.lastElementChild?.scrollIntoView({ block: 'nearest' }), 0);
    }
  };

  return (
    <div className="comments">
      {!comments.length && <p className="muted small">No comments yet. Start the conversation.</p>}
      <ul ref={listRef}>
        {comments.map((c) => {
          const author = db.users.find((u) => u.id === c.authorId);
          return (
            <li key={c.id} className="comment">
              {author && <Avatar user={author} size={28} />}
              <div className="comment-body">
                <div className="comment-head">
                  <strong>{author?.name ?? 'Unknown'}</strong>
                  <span className="muted small">{fmtRel(c.createdAt)}</span>
                  {c.authorId === me.id && canWrite && (
                    <button className="link-btn small muted" onClick={() => act((d, uid) => api.deleteComment(d, uid, c.id), { success: 'Comment deleted' })}>
                      Delete
                    </button>
                  )}
                </div>
                <p>{renderBody(c.body)}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {canWrite && (
        <div className="composer">
          <Avatar user={me} size={28} />
          <div className="grow composer-box">
            <textarea
              className="input"
              rows={2}
              placeholder="Write a comment… use @ to mention a teammate"
              value={v}
              onChange={(e) => setV(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
              }}
              aria-label="Write a comment"
              maxLength={5000}
            />
            {suggestions.length > 0 && (
              <div className="mention-menu" role="listbox" aria-label="Mention suggestions">
                {suggestions.map((u) => (
                  <button key={u.id} className="menu-item" onClick={() => setV(v.replace(/@([A-Za-z]*)$/, `@${u.name.split(' ')[0]} `))}>
                    <Avatar user={u} size={18} /> {u.name}
                  </button>
                ))}
              </div>
            )}
            <div className="row-gap end">
              <span className="muted small">⌘/Ctrl + Enter to send</span>
              <button className="btn btn-sm btn-primary" onClick={submit} disabled={!v.trim()}>
                Comment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Activity({ task }: { task: Task }) {
  const { db, me } = useAuthed();
  const items = api.taskActivity(db, me.id, task.id);
  return (
    <ul className="activity">
      {items.map((a) => {
        const actor = db.users.find((u) => u.id === a.actorId);
        return (
          <li key={a.id}>
            <span className="activity-dot" aria-hidden="true" />
            <span>
              <strong>{actor?.name ?? 'Someone'}</strong> {a.action}
            </span>
            <span className="muted small">{fmtRel(a.createdAt)}</span>
          </li>
        );
      })}
    </ul>
  );
}
