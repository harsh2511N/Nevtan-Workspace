# NevTan Workspace — clickable mockup

A frontend-only mockup of NevTan Workspace (see the master build brief), styled with
the NevTan brand system taken from cloud.nevtan.com: warm paper surfaces, emerald /
forest-green accents, Geist type and tight radii. Every
flow works against **dummy data** kept in your browser's `localStorage`; there is
no backend. The mock API layer (`src/mock/api.ts`) mirrors the planned NestJS
services (validation, error codes, tenant authorization), so screens can later
be pointed at the real `/api/v1` endpoints.

## Run

```bash
npm install
npm run dev        # http://localhost:5180
npm run build      # typecheck + production build
```

## Demo accounts (password `demo1234`)

| Email | Who |
| --- | --- |
| demo@nevtan.test | Alex Rivera — Owner, Nevtan Labs |
| jordan@nevtan.test | Jordan Lee — Member, Nevtan Labs |
| mei@nevtan.test | Mei Tanaka — Guest (read-only) |
| bianca@orbit.test | Bianca Torres — Owner, Orbit Studio (separate tenant) |

Seeded invitation: open `#/invite/welcome-taylor`, register as `taylor@nevtan.test`, accept.

## Flows included

- **Auth:** register (creates a private org + workspace + starter tasks), login, session restore on reload, logout.
- **Hierarchy:** Organization → Workspace → Space → Folder → List → Task → Subtask. Switch / create orgs and workspaces; create, rename, delete spaces, folders and lists; favorites.
- **Views on the same data:** List (grouped by status, inline status/priority/assignee/due editing), Board (drag-and-drop + Alt+←/→ keyboard moves, optimistic update with rollback), Calendar (drag to reschedule, unscheduled tray), Timeline.
- **Filters:** search, status, priority, assignee, sort, archived — stored in the URL; "load more" pagination.
- **Task drawer:** title, description, status, priority, assignees, start/due dates, estimate, subtasks, comments with @mentions, activity log, archive/restore/delete, copy link.
- **Collaboration:** Inbox (assigned / mentioned / commented / completed), mark read/unread, Members (roles, remove, leave), invitations (single-use, expiring, revocable; only the token hash is stored).
- **Settings:** profile, org/workspace rename, custom statuses (add, edit, reorder, delete), theme (light/dark/system), simulated latency, simulated server errors, reset demo data.
- **Global:** ⌘K / `/` search, `N` new task, toasts, loading skeletons, empty and error states, responsive layout (sidebar drawer + full-screen task panel on mobile).

## Brand system

All colour, type and radius decisions live in CSS custom properties at the top of
`src/styles.css`, so the whole app can be re-themed from one block.

| Token | Light | Role |
| --- | --- | --- |
| `--bg` / `--sidebar` | `#fbf9f4` / `#f5f2eb` | warm paper; chrome is the deeper cream |
| `--text` / `--text-2` / `--text-3` | `#0a0a0a` / `#5b5a55` / `#8a8881` | warm ink ramp |
| `--accent` / `--accent-text` | `#1d9e75` / `#0f6e56` | NevTan emerald |
| `--primary` | `#2d6e63` | forest green, used for primary buttons |
| `--danger` / `--warn` / `--good` | `#a72525` / `#9a6a13` / `#1f7a3d` | signal colours |
| `--radius` / `--radius-lg` | `6px` / `10px` | tight, editorial corners |

Type is **Geist** (and Geist Mono), loaded from Google Fonts. Uppercase, letter-spaced
micro-labels (`.eyebrow`) are used for sidebar headings, table heads, board columns and
bucket titles. Dark mode is a warm, green-cast near-black and is defined in the same block.

Decorative colours — people, workspaces and spaces — are drawn from an all-green
ramp (`#1d9e75`, `#0f6e56`, `#2d6e63`, `#1f4f47`, `#2f7d5a`, `#14776b`, `#5c7f2f`,
`#3b7d6e`), each dark enough for white initials on an avatar. There is no blue or
violet anywhere in the UI. Semantic colours are the deliberate exception: overdue is
red, "In Review" and high priority are amber, because those carry meaning.

### Explanatory graphics

Two pages carry diagrams rather than decoration, both built from the app's own
icons and CSS variables so they follow the theme:

- `src/components/HomeArt.tsx` — the home hero board illustration, and the
  "How NevTan Workspace works" panel (Space → Folder → List → Task, then the
  four views).
- `src/components/AuthArt.tsx` — the sign-in showcase: the same hierarchy as a
  chip chain, a mock of one list with its view switcher and progress, and four
  claim tiles. The mock's sample data lives in that file, not in the seed, and
  is `aria-hidden` so screen readers get the real copy instead of fake tasks.

Stored data from before a re-skin is migrated, not discarded: `migrateColors` in
`src/mock/seed.ts` repaints old hexes into the current palette and keeps every
account, task and comment. It handles v3 (violet/slate) and v4 (mixed accents).

## Tenant isolation

Every read and write goes through `requireTask → requireList → requireSpace → requireWorkspace → requireOrg`, which checks the
caller's organization membership and role. Non-members get "not found" (404), guests get 403 on writes. Try signing in as
Bianca and opening `#/list/ls_sprint`.

## Not real

No server, no real auth (passwords are stored in plain text in the mock DB), no email, no file uploads, no realtime.
Data lives in one browser profile; use a second profile/private window to act as another user.
