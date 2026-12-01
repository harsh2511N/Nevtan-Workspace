import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useAuthed } from '../store';
import * as api from '../mock/api';
import { go, href, type Route } from '../router';
import { cx } from '../utils';
import { Avatar, ConfirmModal, Icon, Logo, MenuItem, Popover, Toasts } from './ui';
import { CreateTaskModal, FormModal, SearchPalette, type CreateTaskDefaults, type FieldDef } from './Modals';
import { TaskDrawer } from '../views/TaskDrawer';

// ---------------------------------------------------------------- Shell context
interface FormSpec {
  title: string;
  description?: string;
  fields: FieldDef[];
  submitLabel?: string;
  onSubmit: (v: Record<string, string>) => boolean | void;
}
interface ConfirmSpec {
  title: string;
  body: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
}
interface ShellApi {
  openCreateTask: (d?: CreateTaskDefaults) => void;
  openSearch: () => void;
  openForm: (spec: FormSpec) => void;
  confirm: (spec: ConfirmSpec) => void;
}
const ShellCtx = createContext<ShellApi | null>(null);
export const useShell = () => useContext(ShellCtx)!;

export function Shell({ route, children, title }: { route: Route; children: ReactNode; title: ReactNode }) {
  const { me } = useAuthed();
  const [navOpen, setNavOpen] = useState(false);
  const [createTask, setCreateTask] = useState<CreateTaskDefaults | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [form, setForm] = useState<FormSpec | null>(null);
  const [confirm, setConfirm] = useState<ConfirmSpec | null>(null);
  const taskId = route.query.get('task');

  useEffect(() => setNavOpen(false), [route.parts.join('/')]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName) || (e.target as HTMLElement).isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === 'n' && !document.querySelector('.modal')) {
        e.preventDefault();
        const listId = route.parts[0] === 'list' ? route.parts[1] : undefined;
        setCreateTask({ listId });
      } else if (!typing && e.key === '/' && !document.querySelector('.modal')) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [route]);

  const shellApi: ShellApi = {
    openCreateTask: (d) => setCreateTask(d ?? {}),
    openSearch: () => setSearchOpen(true),
    openForm: setForm,
    confirm: setConfirm,
  };

  return (
    <ShellCtx.Provider value={shellApi}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className={cx('app', navOpen && 'nav-open', taskId && 'drawer-open')}>
        <Sidebar route={route} />
        <div className="scrim" onClick={() => setNavOpen(false)} aria-hidden="true" />
        <div className="main">
          <header className="topbar">
            <button className="icon-btn nav-toggle" onClick={() => setNavOpen(true)} aria-label="Open navigation">
              <Icon name="menu" />
            </button>
            <div className="topbar-title">{title}</div>
            <button className="search-trigger" onClick={() => setSearchOpen(true)} aria-label="Search (Ctrl+K)">
              <Icon name="search" size={15} />
              <span>Search</span>
              <kbd>⌘K</kbd>
            </button>
            <a className="btn btn-ghost hide-sm" href={href('members', { invite: '1' })}>
              <Icon name="users" size={15} /> Invite
            </a>
            <button
              className="btn btn-primary"
              onClick={() => setCreateTask({ listId: route.parts[0] === 'list' ? route.parts[1] : undefined })}
              aria-label="New task (N)"
            >
              <Icon name="plus" size={15} />
              <span className="hide-sm">New task</span>
            </button>
            <Avatar user={me} size={28} />
          </header>
          <main id="main" className="content" tabIndex={-1}>
            {children}
          </main>
        </div>
        {taskId && <TaskDrawer taskId={taskId} key={taskId} />}
      </div>
      {createTask && <CreateTaskModal defaults={createTask} onClose={() => setCreateTask(null)} />}
      {searchOpen && <SearchPalette onClose={() => setSearchOpen(false)} />}
      {form && <FormModal {...form} onClose={() => setForm(null)} />}
      {confirm && <ConfirmModal {...confirm} onClose={() => setConfirm(null)} />}
      <Toasts />
    </ShellCtx.Provider>
  );
}

// ---------------------------------------------------------------- Sidebar
function Sidebar({ route }: { route: Route }) {
  const { db, me, org, workspace, myOrgs, act, switchOrg, switchWorkspace, logout } = useAuthed();
  const shell = useShell();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [r0, r1] = route.parts;
  const unread = db.notifications.filter((n) => n.userId === me.id && !n.readAt).length;
  const writable = workspace ? api.canWrite(db, me.id, workspace.id) : false;
  const admin = org ? api.canAdmin(db, me.id, org.id) : false;

  const spaces = workspace ? db.spaces.filter((s) => s.workspaceId === workspace.id) : [];
  const favorites = db.favorites
    .filter((f) => f.userId === me.id)
    .map((f) => db.lists.find((l) => l.id === f.listId))
    .filter((l): l is NonNullable<typeof l> => {
      if (!l) return false;
      try {
        api.requireList(db, me.id, l.id);
        return true;
      } catch {
        return false;
      }
    });
  const openCount = (listId: string) =>
    db.tasks.filter((t) => t.listId === listId && !t.parentId && !t.archivedAt && !api.isDoneStatus(db, t.statusId)).length;

  const newSpace = () =>
    workspace &&
    shell.openForm({
      title: 'New space',
      description: 'Spaces group related folders and lists — e.g. a team or a department.',
      fields: [
        { name: 'name', label: 'Space name', placeholder: 'e.g. Customer Success' },
        { name: 'color', label: 'Color', type: 'color' },
      ],
      onSubmit: (v) => {
        const s = act((d, uid) => api.createSpace(d, uid, { workspaceId: workspace.id, name: v.name, color: v.color }), { success: 'Space created' });
        if (!s) return false;
        go(`space/${s.id}`);
      },
    });

  const newList = (spaceId: string, folderId?: string) => {
    const folders = db.folders.filter((f) => f.spaceId === spaceId);
    shell.openForm({
      title: 'New list',
      fields: [
        { name: 'name', label: 'List name', placeholder: 'e.g. Sprint 25' },
        {
          name: 'folderId',
          label: 'Folder',
          type: 'select',
          initial: folderId ?? '',
          options: [{ value: '', label: 'No folder' }, ...folders.map((f) => ({ value: f.id, label: f.name }))],
        },
      ],
      onSubmit: (v) => {
        const l = act((d, uid) => api.createList(d, uid, { spaceId, folderId: v.folderId || null, name: v.name }), { success: 'List created' });
        if (!l) return false;
        go(`list/${l.id}`);
      },
    });
  };

  const newFolder = (spaceId: string) =>
    shell.openForm({
      title: 'New folder',
      fields: [{ name: 'name', label: 'Folder name', placeholder: 'e.g. Q1 Projects' }],
      onSubmit: (v) => !!act((d, uid) => api.createFolder(d, uid, { spaceId, name: v.name }), { success: 'Folder created' }) || false,
    });

  const rename = (kind: 'space' | 'list', id: string, current: string) =>
    shell.openForm({
      title: `Rename ${kind}`,
      submitLabel: 'Save',
      fields: [{ name: 'name', label: 'Name', initial: current }],
      onSubmit: (v) =>
        !!act((d, uid) => (kind === 'space' ? api.renameSpace(d, uid, id, v.name) : api.renameList(d, uid, id, v.name)), { success: 'Renamed' }) || false,
    });

  const remove = (kind: 'space' | 'list', id: string, name: string) =>
    shell.confirm({
      title: `Delete ${kind}?`,
      body: `“${name}” and all of its tasks will be permanently deleted. This cannot be undone.`,
      confirmLabel: `Delete ${kind}`,
      danger: true,
      onConfirm: () => {
        const ok = act((d, uid) => (kind === 'space' ? api.deleteSpace(d, uid, id) : api.deleteList(d, uid, id)), { success: `${kind === 'space' ? 'Space' : 'List'} deleted` });
        if (ok) go('home');
      },
    });

  const newOrg = () =>
    shell.openForm({
      title: 'New organization',
      description: 'Organizations are fully isolated tenants with their own members, workspaces and data.',
      fields: [{ name: 'name', label: 'Organization name', placeholder: 'e.g. Acme Inc.' }],
      onSubmit: (v) => {
        const o = act((d, uid) => api.createOrganization(d, uid, { name: v.name }), { success: 'Organization created' });
        if (!o) return false;
        switchOrg(o.id);
        go('home');
      },
    });

  const newWorkspace = () =>
    org &&
    shell.openForm({
      title: 'New workspace',
      description: `Add a workspace to ${org.name}.`,
      fields: [{ name: 'name', label: 'Workspace name', placeholder: 'e.g. Operations' }],
      onSubmit: (v) => {
        const w = act((d, uid) => api.createWorkspace(d, uid, { orgId: org.id, name: v.name }), { success: 'Workspace created' });
        if (!w) return false;
        switchWorkspace(w.id);
        go('home');
      },
    });

  const listLink = (list: { id: string; name: string }, indent = 0) => {
    const active = r0 === 'list' && r1 === list.id;
    return (
      <div key={list.id} className={cx('nav-row', active && 'active')} style={{ paddingLeft: 10 + indent * 14 }}>
        <a className="nav-link" href={`#/list/${list.id}`} aria-current={active ? 'page' : undefined}>
          <Icon name="list" size={14} />
          <span className="grow truncate">{list.name}</span>
          <span className="nav-count">{openCount(list.id) || ''}</span>
        </a>
        {writable && (
          <Popover label={<Icon name="more" size={14} />} ariaLabel={`List options for ${list.name}`} buttonClass="icon-btn nav-action" align="end" width={180}>
            {(close) => (
              <>
                <MenuItem icon="edit" onClick={() => (close(), rename('list', list.id, list.name))}>
                  Rename
                </MenuItem>
                <MenuItem icon="trash" danger onClick={() => (close(), remove('list', list.id, list.name))}>
                  Delete list
                </MenuItem>
              </>
            )}
          </Popover>
        )}
      </div>
    );
  };

  return (
    <nav className="sidebar" aria-label="Primary">
      <div className="sidebar-head">
        <Popover
          buttonClass="org-switcher"
          width={280}
          ariaLabel="Switch organization or workspace"
          label={
            <>
              <span className="org-mark" style={{ background: workspace?.color ?? 'var(--accent)' }}>
                {(org?.name ?? '?')[0]}
              </span>
              <span className="org-text">
                <span className="org-name truncate">{org?.name ?? 'No organization'}</span>
                <span className="ws-name truncate">{workspace?.name ?? '—'}</span>
              </span>
              <Icon name="chevronDown" size={14} />
            </>
          }
        >
          {(close) => (
            <div className="switcher">
              {myOrgs.map((o) => (
                <div key={o.id} className="switcher-org">
                  <div className="switcher-org-name">
                    <Icon name="building" size={14} /> {o.name}
                    <span className="role-tag">{api.roleIn(db, me.id, o.id)?.toLowerCase()}</span>
                  </div>
                  {db.workspaces
                    .filter((w) => w.orgId === o.id)
                    .map((w) => (
                      <button
                        key={w.id}
                        className={cx('menu-item', w.id === workspace?.id && 'selected')}
                        onClick={() => {
                          switchWorkspace(w.id);
                          close();
                          go('home');
                        }}
                      >
                        <span className="ws-dot" style={{ background: w.color }} />
                        <span>{w.name}</span>
                        {w.id === workspace?.id && <Icon name="check" size={14} />}
                      </button>
                    ))}
                </div>
              ))}
              <div className="menu-sep" />
              {admin && (
                <MenuItem icon="plus" onClick={() => (close(), newWorkspace())}>
                  New workspace in {org?.name}
                </MenuItem>
              )}
              <MenuItem icon="building" onClick={() => (close(), newOrg())}>
                New organization
              </MenuItem>
            </div>
          )}
        </Popover>
      </div>

      <div className="sidebar-scroll">
        <div className="nav-group">
          {[
            { key: 'home', icon: 'home', label: 'Home' },
            { key: 'inbox', icon: 'inbox', label: 'Inbox', count: unread },
            { key: 'my-tasks', icon: 'check', label: 'My Tasks' },
            { key: 'members', icon: 'users', label: 'Members' },
            { key: 'settings', icon: 'settings', label: 'Settings' },
          ].map((n) => (
            <div key={n.key} className={cx('nav-row', r0 === n.key && 'active')}>
              <a className="nav-link" href={`#/${n.key}`} aria-current={r0 === n.key ? 'page' : undefined}>
                <Icon name={n.icon} size={15} />
                <span className="grow">{n.label}</span>
                {!!n.count && <span className="badge">{n.count}</span>}
              </a>
            </div>
          ))}
        </div>

        {favorites.length > 0 && (
          <div className="nav-group">
            <div className="nav-heading">Favorites</div>
            {favorites.map((l) => (
              listLink(l)
            ))}
          </div>
        )}

        <div className="nav-group">
          <div className="nav-heading">
            <span>Spaces</span>
            {writable && (
              <button className="icon-btn nav-action show" onClick={newSpace} aria-label="New space">
                <Icon name="plus" size={14} />
              </button>
            )}
          </div>
          {!spaces.length && <p className="muted small pad-x">No spaces yet.</p>}
          {spaces.map((s) => {
            const isCollapsed = collapsed[s.id];
            const folders = db.folders.filter((f) => f.spaceId === s.id);
            const loose = db.lists.filter((l) => l.spaceId === s.id && !l.folderId);
            const active = r0 === 'space' && r1 === s.id;
            return (
              <div key={s.id} className="space">
                <div className={cx('nav-row', active && 'active')}>
                  <button
                    className="icon-btn caret"
                    aria-label={isCollapsed ? `Expand ${s.name}` : `Collapse ${s.name}`}
                    aria-expanded={!isCollapsed}
                    onClick={() => setCollapsed({ ...collapsed, [s.id]: !isCollapsed })}
                  >
                    <Icon name={isCollapsed ? 'chevronRight' : 'chevronDown'} size={13} />
                  </button>
                  <a className="nav-link" href={`#/space/${s.id}`} aria-current={active ? 'page' : undefined}>
                    <span className="space-mark" style={{ background: s.color }}>
                      {s.name[0]}
                    </span>
                    <span className="grow truncate">{s.name}</span>
                  </a>
                  {writable && (
                    <Popover label={<Icon name="plus" size={14} />} ariaLabel={`Add to ${s.name}`} buttonClass="icon-btn nav-action" align="end" width={190}>
                      {(close) => (
                        <>
                          <MenuItem icon="list" onClick={() => (close(), newList(s.id))}>
                            New list
                          </MenuItem>
                          <MenuItem icon="folder" onClick={() => (close(), newFolder(s.id))}>
                            New folder
                          </MenuItem>
                          <div className="menu-sep" />
                          <MenuItem icon="edit" onClick={() => (close(), rename('space', s.id, s.name))}>
                            Rename space
                          </MenuItem>
                          {admin && (
                            <MenuItem icon="trash" danger onClick={() => (close(), remove('space', s.id, s.name))}>
                              Delete space
                            </MenuItem>
                          )}
                        </>
                      )}
                    </Popover>
                  )}
                </div>
                {!isCollapsed && (
                  <>
                    {folders.map((f) => (
                      <div key={f.id}>
                        <div className="nav-row folder-row" style={{ paddingLeft: 24 }}>
                          <span className="nav-link static">
                            <Icon name="folder" size={14} />
                            <span className="grow truncate">{f.name}</span>
                          </span>
                          {writable && (
                            <button className="icon-btn nav-action" aria-label={`New list in ${f.name}`} onClick={() => newList(s.id, f.id)}>
                              <Icon name="plus" size={14} />
                            </button>
                          )}
                        </div>
                        {db.lists
                          .filter((l) => l.folderId === f.id)
                          .map((l) => (
                            listLink(l, 2)
                          ))}
                      </div>
                    ))}
                    {loose.map((l) => (
                      listLink(l, 1)
                    ))}
                    {!folders.length && !loose.length && <p className="muted small" style={{ paddingLeft: 38 }}>No lists yet</p>}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="sidebar-foot">
        <a className="me" href="#/settings">
          <Avatar user={me} size={28} />
          <span className="me-text">
            <span className="truncate">{me.name}</span>
            <span className="muted small truncate">{me.email}</span>
          </span>
        </a>
        <button className="icon-btn" onClick={logout} aria-label="Sign out" title="Sign out">
          <Icon name="logout" />
        </button>
      </div>
      <div className="sidebar-brand">
        <Logo size={15} /> <span>NevTan Workspace</span>
      </div>
    </nav>
  );
}
