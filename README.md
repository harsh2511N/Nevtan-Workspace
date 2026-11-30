# Nevtan Workspace — clickable mockup

A frontend-only mockup of Nevtan Workspace (see the master build brief). Every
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

## Tenant isolation

Every read and write goes through `requireTask → requireList → requireSpace → requireWorkspace → requireOrg`, which checks the
caller's organization membership and role. Non-members get "not found" (404), guests get 403 on writes. Try signing in as
Bianca and opening `#/list/ls_sprint`.

## Not real

No server, no real auth (passwords are stored in plain text in the mock DB), no email, no file uploads, no realtime.
Data lives in one browser profile; use a second profile/private window to act as another user.
