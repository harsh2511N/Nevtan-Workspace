// Domain model for the mockup. Mirrors the Prisma models described in the
// master brief (User, Organization, OrganizationMember, Workspace, Space,
// Folder, TaskList, TaskStatus, Task, TaskAssignee, TaskComment) plus the
// recommended additions (TaskActivity, Notification, OrganizationInvitation).

export type OrgRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'GUEST';
export type Priority = 'urgent' | 'high' | 'normal' | 'low';

export const PRIORITIES: Priority[] = ['urgent', 'high', 'normal', 'low'];
export const ROLES: OrgRole[] = ['OWNER', 'ADMIN', 'MEMBER', 'GUEST'];
export const ROLE_RANK: Record<OrgRole, number> = { OWNER: 4, ADMIN: 3, MEMBER: 2, GUEST: 1 };

export interface User {
  id: string;
  name: string;
  email: string;
  /** MOCK ONLY — a real backend stores a password hash (argon2/bcrypt). */
  password: string;
  color: string;
  title?: string;
  createdAt: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
}

export interface OrgMember {
  orgId: string;
  userId: string;
  role: OrgRole;
  joinedAt: string;
}

export interface Workspace {
  id: string;
  orgId: string;
  name: string;
  color: string;
  createdAt: string;
}

export interface Space {
  id: string;
  workspaceId: string;
  name: string;
  color: string;
  createdAt: string;
}

export interface Folder {
  id: string;
  spaceId: string;
  name: string;
}

export interface TaskList {
  id: string;
  spaceId: string;
  folderId: string | null;
  name: string;
  createdAt: string;
}

export interface TaskStatus {
  id: string;
  workspaceId: string;
  name: string;
  color: string;
  position: number;
  isDone: boolean;
}

export interface Task {
  id: string;
  listId: string;
  parentId: string | null;
  title: string;
  description: string;
  statusId: string;
  priority: Priority;
  assigneeIds: string[];
  startDate: string | null; // YYYY-MM-DD
  dueDate: string | null; // YYYY-MM-DD
  estimateMinutes: number | null;
  position: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface TaskComment {
  id: string;
  taskId: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export interface TaskActivity {
  id: string;
  taskId: string;
  actorId: string;
  action: string;
  createdAt: string;
}

export interface Notification {
  id: string;
  userId: string;
  actorId: string;
  type: 'assigned' | 'mentioned' | 'commented' | 'completed' | 'invite_accepted';
  text: string;
  taskId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface Invitation {
  id: string;
  orgId: string;
  email: string;
  role: OrgRole;
  /** Only the hash is stored; the raw token is shown once at creation. */
  tokenHash: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  invitedBy: string;
  createdAt: string;
}

export interface Favorite {
  userId: string;
  listId: string;
}

export interface DB {
  version: number;
  users: User[];
  orgs: Organization[];
  orgMembers: OrgMember[];
  workspaces: Workspace[];
  spaces: Space[];
  folders: Folder[];
  lists: TaskList[];
  statuses: TaskStatus[];
  tasks: Task[];
  comments: TaskComment[];
  activities: TaskActivity[];
  notifications: Notification[];
  invitations: Invitation[];
  favorites: Favorite[];
}
