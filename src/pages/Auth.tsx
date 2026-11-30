import { useState, type FormEvent, type ReactNode } from 'react';
import { useStore } from '../store';
import { ApiError } from '../mock/api';
import * as api from '../mock/api';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../mock/seed';
import { go, href, useRoute } from '../router';
import { Field, Icon, Logo } from '../components/ui';

function AuthLayout({ children, aside = true }: { children: ReactNode; aside?: boolean }) {
  return (
    <div className="auth">
      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-brand">
            <Logo size={32} />
            <span>Nevtan Workspace</span>
          </div>
          {children}
        </div>
        <p className="auth-foot muted small">Clickable mockup · dummy data stored in this browser only</p>
      </main>
      {aside && (
        <aside className="auth-aside" aria-hidden="true">
          <div className="auth-aside-inner">
            <h2>Plan, track and ship work — together.</h2>
            <ul>
              <li>
                <Icon name="grid" /> Spaces, folders and lists for every team
              </li>
              <li>
                <Icon name="board" /> List, Board, Calendar and Timeline views
              </li>
              <li>
                <Icon name="message" /> Comments, mentions and an activity trail
              </li>
              <li>
                <Icon name="shield" /> Strict organization-level tenancy
              </li>
            </ul>
            <div className="auth-preview">
              {['Implement refresh-token rotation', 'Launch landing page copy', 'Interview 6 pilot customers'].map((t, i) => (
                <div key={t} className="auth-preview-row">
                  <span className="status-dot" style={{ background: ['#3b82f6', '#d97706', '#64748b'][i] }} />
                  {t}
                </div>
              ))}
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}

const nextAfterAuth = (next: string | null) => {
  if (next && /^[a-z0-9/_-]+$/i.test(next)) go(next);
  else go('home');
};

export function LoginPage() {
  const { login } = useStore();
  const { query } = useRoute();
  const [email, setEmail] = useState(query.get('email') ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e?: FormEvent, override?: { email: string; password: string }) => {
    e?.preventDefault();
    const creds = override ?? { email, password };
    if (!creds.email || !creds.password) return setError('Enter your email and password');
    setBusy(true);
    setError('');
    try {
      await login(creds.email, creds.password);
      nextAfterAuth(query.get('next'));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <h1>Welcome back</h1>
      <p className="muted">Sign in to your workspace.</p>
      <form onSubmit={submit} className="stack" noValidate>
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}
        <Field label="Email">
          <input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </Field>
        <Field label="Password">
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p className="muted small center">
        New to Nevtan? <a href={href('register', { next: query.get('next') })}>Create an account</a>
      </p>
      <div className="demo-box">
        <div className="demo-title">
          <Icon name="sparkle" /> Demo accounts <span className="muted">(password {DEMO_PASSWORD})</span>
        </div>
        {DEMO_ACCOUNTS.map((a) => (
          <button key={a.email} className="demo-account" disabled={busy} onClick={() => submit(undefined, { email: a.email, password: DEMO_PASSWORD })}>
            <span>{a.label}</span>
            <span className="muted small">{a.email}</span>
          </button>
        ))}
      </div>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const { register } = useStore();
  const { query } = useRoute();
  const [form, setForm] = useState({ name: '', email: query.get('email') ?? '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (form.name.trim().length < 2) errs.name = 'Enter your full name';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'Enter a valid email address';
    if (form.password.length < 8) errs.password = 'Use at least 8 characters';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError('');
    try {
      await register(form.name, form.email, form.password);
      nextAfterAuth(query.get('next'));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <h1>Create your account</h1>
      <p className="muted">You’ll get a private organization and workspace to start with.</p>
      <form onSubmit={submit} className="stack" noValidate>
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}
        <Field label="Full name" error={errors.name}>
          <input className="input" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
        </Field>
        <Field label="Work email" error={errors.email}>
          <input className="input" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters">
          <input className="input" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <p className="muted small center">
        Already have an account? <a href={href('login', { next: query.get('next') })}>Sign in</a>
      </p>
    </AuthLayout>
  );
}

export function InvitePage({ token }: { token: string }) {
  const { db, me, act, switchOrg, logout } = useStore();
  const info = api.lookupInvitation(db, token);

  const accept = () => {
    const org = act((d, uid) => api.acceptInvitation(d, uid, token), { noFail: true });
    if (org) {
      switchOrg(org.id);
      go('home');
    }
  };

  let body: ReactNode;
  if (!info) {
    body = (
      <>
        <h1>Invitation not found</h1>
        <p className="muted">This link is invalid. Ask your admin to send a new invitation.</p>
      </>
    );
  } else if (info.state !== 'pending') {
    body = (
      <>
        <h1>Invitation {info.state}</h1>
        <p className="muted">
          {info.state === 'accepted' && 'This invitation has already been used. Invitations are single-use.'}
          {info.state === 'expired' && 'This invitation has expired. Invitations are valid for 7 days.'}
          {info.state === 'revoked' && 'This invitation was revoked by an admin.'}
        </p>
        <a className="btn" href={me ? '#/home' : '#/login'}>
          {me ? 'Go to workspace' : 'Sign in'}
        </a>
      </>
    );
  } else {
    const mismatch = me && me.email !== info.invitation.email;
    body = (
      <>
        <h1>Join {info.orgName}</h1>
        <p className="muted">
          {info.inviterName} invited <strong>{info.invitation.email}</strong> to join as <strong>{info.invitation.role.toLowerCase()}</strong>.
        </p>
        {!me && (
          <div className="stack">
            <a className="btn btn-primary btn-block" href={href('register', { next: `invite/${token}`, email: info.invitation.email })}>
              Create account to accept
            </a>
            <a className="btn btn-block" href={href('login', { next: `invite/${token}`, email: info.invitation.email })}>
              I already have an account
            </a>
          </div>
        )}
        {me && mismatch && (
          <div className="stack">
            <div className="alert alert-error" role="alert">
              You’re signed in as {me.email}. This invitation is for {info.invitation.email}.
            </div>
            <button className="btn btn-block" onClick={logout}>
              Sign out and switch account
            </button>
          </div>
        )}
        {me && !mismatch && (
          <button className="btn btn-primary btn-block" onClick={accept}>
            Accept invitation
          </button>
        )}
      </>
    );
  }
  return <AuthLayout aside={false}>{body}</AuthLayout>;
}
