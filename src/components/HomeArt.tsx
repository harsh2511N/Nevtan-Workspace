// Explanatory graphics for Home: a small board illustration for the hero and a
// diagram of the hierarchy + the four views. Everything is theme-aware — fills
// come from CSS custom properties, so both light and dark work unchanged.

import { Icon } from './ui';

/** Abstract kanban illustration: cards moving left to right, ending in a tick. */
export function HeroArt() {
  const card = (x: number, y: number, strong = false) => (
    <g key={`${x}-${y}`}>
      <rect className="ha-card" x={x} y={y} width="72" height="30" rx="8" />
      <rect className={strong ? 'ha-line-strong' : 'ha-line'} x={x + 9} y={y + 9} width="44" height="4" rx="2" />
      <rect className="ha-line" x={x + 9} y={y + 18} width="26" height="4" rx="2" />
    </g>
  );
  return (
    <svg className="hero-art" viewBox="0 0 300 170" role="img" aria-label="Tasks moving across a board into a completed column">
      <defs>
        <linearGradient id="ha-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1d9e75" />
          <stop offset="1" stopColor="#0f6e56" />
        </linearGradient>
      </defs>

      {/* three columns */}
      <rect className="ha-col" x="4" y="8" width="88" height="154" rx="12" />
      <rect className="ha-col" x="102" y="8" width="88" height="154" rx="12" />
      <rect className="ha-col" x="200" y="8" width="88" height="154" rx="12" />

      {/* column headers */}
      <rect className="ha-head" x="14" y="20" width="34" height="5" rx="2.5" />
      <rect className="ha-head" x="112" y="20" width="42" height="5" rx="2.5" />
      <rect className="ha-head" x="210" y="20" width="30" height="5" rx="2.5" />

      {/* cards */}
      {card(14, 36)}
      {card(14, 74)}
      {card(14, 112)}
      {card(112, 36, true)}
      {card(210, 36)}

      {/* the card in flight, plus where it is going */}
      <rect className="ha-target" x="210" y="74" width="72" height="30" rx="8" />
      <g transform="rotate(-5 148 92)">
        <rect className="ha-float" x="112" y="77" width="72" height="30" rx="8" />
        <rect className="ha-line-strong" x="121" y="86" width="40" height="4" rx="2" />
        <rect className="ha-line" x="121" y="95" width="24" height="4" rx="2" />
      </g>
      <path className="ha-arrow" d="M190 92c8 0 10-4 18-4" strokeWidth="1.6" strokeLinecap="round" />
      <path className="ha-arrow" d="m204 84 5 4-5 4" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />

      {/* done badge on the last column */}
      <circle cx="272" cy="40" r="11" fill="url(#ha-grad)" />
      <path d="m267 40 3.4 3.4 6-6.8" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />

      {/* assignee chips on the bottom card */}
      <circle className="ha-dot" cx="24" cy="140" r="6" />
      <circle className="ha-dot ha-dot-2" cx="34" cy="140" r="6" />
    </svg>
  );
}

const CHAIN = [
  { icon: 'grid', label: 'Space', note: 'A team or department' },
  { icon: 'folder', label: 'Folder', note: 'Groups related lists' },
  { icon: 'list', label: 'List', note: 'Where tasks live' },
  { icon: 'check', label: 'Task', note: 'With subtasks & comments' },
];

const VIEWS = [
  { icon: 'list', label: 'List', note: 'Grouped by status, edit inline' },
  { icon: 'board', label: 'Board', note: 'Drag between columns' },
  { icon: 'calendar', label: 'Calendar', note: 'Drag to reschedule' },
  { icon: 'timeline', label: 'Timeline', note: 'Start and due dates as bars' },
];

/** The "what is this product" panel: hierarchy, then the four views on it. */
export function WorkflowGuide() {
  return (
    <section className="panel guide">
      <div className="panel-head">
        <h2>How NevTan Workspace works</h2>
        <span className="muted small hide-sm">Organize once, read it four ways</span>
      </div>

      <ol className="guide-chain">
        {CHAIN.map((c, i) => (
          <li key={c.label}>
            <div className="guide-node">
              <span className="guide-node-icon">
                <Icon name={c.icon} size={16} />
              </span>
              <span className="guide-node-text">
                <strong>{c.label}</strong>
                <span className="muted small">{c.note}</span>
              </span>
            </div>
            {i < CHAIN.length - 1 && (
              <span className="guide-arrow" aria-hidden="true">
                <Icon name="arrowRight" size={14} />
              </span>
            )}
          </li>
        ))}
      </ol>

      <div className="guide-views">
        {VIEWS.map((v) => (
          <div className="guide-view" key={v.label}>
            <span className="guide-view-icon">
              <Icon name={v.icon} size={15} />
            </span>
            <strong>{v.label}</strong>
            <span className="muted small">{v.note}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
