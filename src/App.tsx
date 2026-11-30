import { useEffect, type ReactNode } from 'react';
import { useStore } from './store';
import * as api from './mock/api';
import { go, useRoute } from './router';
import { InvitePage, LoginPage, RegisterPage } from './pages/Auth';
import { HomePage, InboxPage, MembersPage, MyTasksPage, SettingsPage } from './pages/Pages';
import { TaskScopePage } from './views/TaskViews';
import { Shell } from './components/Shell';
import { Empty, Toasts } from './components/ui';

const TITLES: Record<string, string> = {
  home: 'Home',
  inbox: 'Inbox',
  'my-tasks': 'My Tasks',
  members: 'Members',
  settings: 'Settings',
};

export default function App() {
  const { me, db, workspace } = useStore();
  const route = useRoute();
  const [r0, r1] = route.parts;

  const needsRedirect = !!me && (!r0 || r0 === 'login' || r0 === 'register');
  useEffect(() => {
    // The login/register form may already have navigated to its `next` target.
    if (!needsRedirect || !/^#?\/?(login|register)?(\?.*)?$/.test(location.hash)) return;
    const next = route.query.get('next');
    go(next && /^[a-z0-9/_-]+$/i.test(next) ? next : 'home');
  }, [needsRedirect]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Resolve names through the API so another tenant's names never leak into the tab title.
    let t: string | undefined = TITLES[r0];
    try {
      if (me && r0 === 'list') t = api.requireList(db, me.id, r1).list.name;
      if (me && r0 === 'space') t = api.requireSpace(db, me.id, r1).space.name;
    } catch {
      t = 'Not found';
    }
    document.title = `${t ? `${t} · ` : ''}Nevtan Workspace`;
  }, [r0, r1, db, me]);

  if (r0 === 'invite' && r1)
    return (
      <>
        <InvitePage token={r1} />
        <Toasts />
      </>
    );
  if (!me) return r0 === 'register' ? <RegisterPage /> : <LoginPage />;
  if (needsRedirect) return null;

  let page;
  let title: ReactNode = TITLES[r0] ?? '';
  switch (r0) {
    case 'home':
      page = <HomePage />;
      break;
    case 'inbox':
      page = <InboxPage />;
      break;
    case 'my-tasks':
      page = <MyTasksPage />;
      break;
    case 'members':
      page = <MembersPage route={route} />;
      break;
    case 'settings':
      page = <SettingsPage />;
      break;
    case 'list':
    case 'space':
      page = <TaskScopePage key={`${r0}:${r1}`} kind={r0} id={r1} route={route} />;
      title = workspace?.name ?? '';
      break;
    default:
      page = (
        <div className="page">
          <Empty title="Page not found" action={<a className="btn" href="#/home">Go home</a>} />
        </div>
      );
  }
  return (
    <Shell route={route} title={title}>
      {page}
    </Shell>
  );
}
