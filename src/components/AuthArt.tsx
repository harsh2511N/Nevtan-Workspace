// Marketing graphics for the sign-in page. The job here is to explain, in one
// screen, what the product actually is: a hierarchy you organize work into, a
// list of tasks, and the four ways to read that same list.
//
// The sample data lives in this file rather than the seed — it is a picture of
// a workspace, not a workspace — and the mock itself is aria-hidden so screen
// readers get the real copy instead of fake task titles.

import { Icon } from './ui';
import { cx } from '../utils';

const CHAIN = [
  { icon: 'grid', label: 'Space' },
  { icon: 'folder', label: 'Folder' },
  { icon: 'list', label: 'List' },
  { icon: 'check', label: 'Task' },
];

/** Space -> Folder -> List -> Task: the shape everything in the app hangs off. */
export function AuthChain() {
  return (
    <ol className="auth-chain">
      {CHAIN.map((c, i) => (
        <li key={c.label}>
          <span className="auth-chip">
            <Icon name={c.icon} size={12} />
            {c.label}
          </span>
          {i < CHAIN.length - 1 && <Icon className="auth-chain-sep" name="chevronRight" size={13} />}
        </li>
      ))}
    </ol>
  );
}

const TABS = [
  { icon: 'list', label: 'List', on: true },
  { icon: 'board', label: 'Board' },
  { icon: 'calendar', label: 'Calendar' },
  { icon: 'timeline', label: 'Timeline' },
];

// Status dots use the app's real status colours, so the picture stays honest.
const ROWS = [
  { title: 'Implement refresh-token rotation', dot: '#2d6e63', tag: 'High', tone: 'warn', face: 'AR', color: '#1d9e75' },
  { title: 'Launch landing page copy', dot: '#9a6a13', tag: 'Dec 4', tone: '', face: 'PS', color: '#14776b' },
  { title: 'Interview 6 pilot customers', dot: '#1d9e75', tag: 'Done', tone: 'good', face: 'JL', color: '#5c7f2f', done: true },
];

/** A small, honest picture of one list — header, view switcher, tasks, progress. */
export function ProductMock() {
  return (
    <div className="mock-wrap" aria-hidden="true">
      <div className="mock-ghost" />
      <div className="mock">
        <div className="mock-head">
          <span className="mock-dot" />
          <strong>Sprint 14</strong>
          <span className="mock-crumb">Product</span>
          <span className="mock-faces">
            {ROWS.map((r) => (
              <span key={r.face} style={{ background: r.color }}>
                {r.face}
              </span>
            ))}
          </span>
        </div>

        <div className="mock-tabs">
          {TABS.map((t) => (
            <span key={t.label} className={cx('mock-tab', t.on && 'on')}>
              <Icon name={t.icon} size={12} />
              {t.label}
            </span>
          ))}
        </div>

        <div className="mock-rows">
          {ROWS.map((r) => (
            <div className={cx('mock-row', r.done && 'is-done')} key={r.title}>
              <span className="mock-status" style={{ background: r.dot }} />
              <span className="mock-title">{r.title}</span>
              <span className={cx('mock-tag', r.tone && `mock-tag-${r.tone}`)}>{r.tag}</span>
            </div>
          ))}
        </div>

        <div className="mock-foot">
          <span className="mock-bar">
            <i style={{ width: '67%' }} />
          </span>
          <span>12 of 18 done</span>
        </div>
      </div>
    </div>
  );
}

const HIGHLIGHTS = [
  { icon: 'board', title: 'Four views, one plan', note: 'List, Board, Calendar, Timeline' },
  { icon: 'message', title: 'Context stays put', note: 'Comments, mentions, activity trail' },
  { icon: 'users', title: 'Built for teams', note: 'Assignees, watchers, shared lists' },
  { icon: 'shield', title: 'Strict tenancy', note: 'Roles and org-level isolation' },
];

/** The four claims, as tiles rather than a bullet list. */
export function AuthHighlights() {
  return (
    <ul className="auth-tiles">
      {HIGHLIGHTS.map((h) => (
        <li key={h.title}>
          <span className="auth-tile-icon">
            <Icon name={h.icon} size={15} />
          </span>
          <strong>{h.title}</strong>
          <span className="auth-tile-note">{h.note}</span>
        </li>
      ))}
    </ul>
  );
}
