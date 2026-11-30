import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useAuthed } from '../store';
import * as api from '../mock/api';
import type { Priority } from '../types';
import { PRIORITIES } from '../types';
import { go, taskHref } from '../router';
import { AssigneePicker, Field, Icon, Modal, PRIORITY_META } from './ui';
import { cx } from '../utils';

// ---------------------------------------------------------------- Generic form modal
export interface FieldDef {
  name: string;
  label: string;
  type?: 'text' | 'select' | 'color' | 'email';
  options?: { value: string; label: string }[];
  placeholder?: string;
  initial?: string;
  hint?: string;
}

const SWATCHES = ['#6a4cf5', '#0284c7', '#059669', '#ca8a04', '#ea580c', '#db2777', '#0d9488', '#64748b'];

export function FormModal({
  title,
  description,
  fields,
  submitLabel = 'Create',
  onSubmit,
  onClose,
}: {
  title: string;
  description?: string;
  fields: FieldDef[];
  submitLabel?: string;
  onSubmit: (values: Record<string, string>) => boolean | void;
  onClose: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.name, f.initial ?? (f.type === 'color' ? SWATCHES[0] : f.options?.[0]?.value ?? '')])),
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (onSubmit(values) !== false) onClose();
  };
  return (
    <Modal title={title} description={description} onClose={onClose}>
      <form onSubmit={submit} className="stack">
        {fields.map((f) => (
          <Field key={f.name} label={f.label} hint={f.hint}>
            {f.type === 'select' ? (
              <select className="input" value={values[f.name]} onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}>
                {f.options!.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : f.type === 'color' ? (
              <div className="swatches" role="radiogroup" aria-label={f.label}>
                {SWATCHES.map((c) => (
                  <button
                    type="button"
                    key={c}
                    role="radio"
                    aria-checked={values[f.name] === c}
                    aria-label={c}
                    className={cx('swatch', values[f.name] === c && 'on')}
                    style={{ background: c }}
                    onClick={() => setValues({ ...values, [f.name]: c })}
                  />
                ))}
              </div>
            ) : (
              <input
                className="input"
                type={f.type === 'email' ? 'email' : 'text'}
                placeholder={f.placeholder}
                value={values[f.name]}
                onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
              />
            )}
          </Field>
        ))}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary">{submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- Create task
export interface CreateTaskDefaults {
  listId?: string;
  statusId?: string;
  dueDate?: string;
  parentId?: string;
}

export function CreateTaskModal({ defaults, onClose }: { defaults: CreateTaskDefaults; onClose: () => void }) {
  const { db, me, workspace, act } = useAuthed();
  const lists = useMemo(() => {
    if (!workspace) return [];
    const spaces = db.spaces.filter((s) => s.workspaceId === workspace.id);
    return spaces.flatMap((s) => db.lists.filter((l) => l.spaceId === s.id).map((l) => ({ ...l, spaceName: s.name })));
  }, [db, workspace]);
  const [listId, setListId] = useState(defaults.listId ?? lists[0]?.id ?? '');
  const listWs = listId ? db.spaces.find((s) => s.id === db.lists.find((l) => l.id === listId)?.spaceId)?.workspaceId : undefined;
  const statuses = listWs ? db.statuses.filter((s) => s.workspaceId === listWs).sort((a, b) => a.position - b.position) : [];
  const members = listWs ? api.workspaceMembers(db, me.id, listWs) : [];
  const [title, setTitle] = useState('');
  const [statusId, setStatusId] = useState(defaults.statusId ?? '');
  const [priority, setPriority] = useState<Priority>('normal');
  const [assignees, setAssignees] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState(defaults.dueDate ?? '');
  const [description, setDescription] = useState('');
  const [another, setAnother] = useState(false);
  const [error, setError] = useState('');
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (statusId && !statuses.some((s) => s.id === statusId)) setStatusId('');
  }, [listId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!lists.length) {
    return (
      <Modal title="New task" onClose={onClose}>
        <p className="muted">Create a space and a list first — tasks always live inside a list.</p>
      </Modal>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setError('Give the task a title');
    const task = act(
      (d, uid) =>
        api.createTask(d, uid, {
          listId,
          title,
          statusId: statusId || undefined,
          priority,
          assigneeIds: assignees,
          dueDate: dueDate || null,
          description,
          parentId: defaults.parentId,
        }),
      { success: 'Task created' },
    );
    if (!task) return;
    if (another) {
      setTitle('');
      setDescription('');
      titleRef.current?.focus();
    } else {
      onClose();
      location.hash = taskHref(listId, task.id, new URLSearchParams(location.hash.split('?')[1] ?? '').get('view'));
    }
  };

  return (
    <Modal title={defaults.parentId ? 'New subtask' : 'New task'} onClose={onClose} width={560}>
      <form onSubmit={submit} className="stack">
        <Field label="Title" error={error}>
          <input
            ref={titleRef}
            className="input input-lg"
            placeholder="What needs to be done?"
            maxLength={500}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setError('');
            }}
            data-autofocus
          />
        </Field>
        <div className="grid-2">
          <Field label="List">
            <select className="input" value={listId} onChange={(e) => setListId(e.target.value)} disabled={!!defaults.parentId}>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.spaceName} / {l.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select className="input" value={statusId || statuses[0]?.id} onChange={(e) => setStatusId(e.target.value)}>
              {statuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Priority">
            <select className="input" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_META[p].label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Due date">
            <input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        </div>
        <div className="field">
          <span className="field-label">Assignees</span>
          <AssigneePicker users={members} value={assignees} onChange={setAssignees} />
        </div>
        <Field label="Description">
          <textarea className="input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Add details (optional)" />
        </Field>
        <div className="modal-actions">
          <label className="check-inline">
            <input type="checkbox" checked={another} onChange={(e) => setAnother(e.target.checked)} /> Create another
          </label>
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary">Create task</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- Search palette (⌘K)
export function SearchPalette({ onClose }: { onClose: () => void }) {
  const { db, me, switchWorkspace } = useAuthed();
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const res = api.search(db, me.id, q);
  const listName = (id: string) => db.lists.find((l) => l.id === id)?.name ?? '';
  const items = [
    ...res.tasks.map((t) => ({ key: t.id, icon: 'check', label: t.title, sub: listName(t.listId), go: () => (location.hash = taskHref(t.listId, t.id)) })),
    ...res.lists.map((l) => ({ key: l.id, icon: 'list', label: l.name, sub: 'List', go: () => go(`list/${l.id}`) })),
    ...res.spaces.map((s) => ({
      key: s.id,
      icon: 'grid',
      label: s.name,
      sub: 'Space',
      go: () => {
        switchWorkspace(s.workspaceId);
        go(`space/${s.id}`);
      },
    })),
  ];
  const pick = (i: number) => {
    items[i]?.go();
    onClose();
  };
  return (
    <Modal title="Search" onClose={onClose} width={600}>
      <div className="search-box">
        <Icon name="search" />
        <input
          className="input input-lg input-bare"
          placeholder="Search tasks, lists and spaces…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setIdx(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setIdx((i) => Math.min(i + 1, items.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setIdx((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter') pick(idx);
          }}
          role="combobox"
          aria-expanded={items.length > 0}
          aria-controls="search-results"
          aria-activedescendant={items[idx] ? `sr-${items[idx].key}` : undefined}
          data-autofocus
        />
      </div>
      <div id="search-results" role="listbox" className="search-results">
        {!q && <p className="muted small pad">Type to search across every organization you belong to. Data from other tenants is never returned.</p>}
        {q && !items.length && <p className="muted small pad">No results for “{q}”.</p>}
        {items.map((it, i) => (
          <div
            id={`sr-${it.key}`}
            key={it.key}
            role="option"
            aria-selected={i === idx}
            className={cx('search-item', i === idx && 'active')}
            onMouseEnter={() => setIdx(i)}
            onClick={() => pick(i)}
          >
            <Icon name={it.icon} />
            <span className="grow">{it.label}</span>
            <span className="muted small">{it.sub}</span>
          </div>
        ))}
      </div>
    </Modal>
  );
}
