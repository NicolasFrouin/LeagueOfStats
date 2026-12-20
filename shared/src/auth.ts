/** Who can do what: the admin manages accounts and users; a member reads the accounts shared with them. */
export type Role = "admin" | "member";

/** Usernames are compared in lowercase: letters, digits, dot, dash and underscore. */
export const USERNAME_PATTERN = /^[a-z0-9._-]{2,32}$/;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 200;

export const normalizeUsername = (username: string) => username.trim().toLowerCase();

/** What the admin lets each member do; the admin can do all of it. Names are in the dictionaries (permissions). */
export const PERMISSIONS = ["requestFollow", "addAccounts", "invite", "changeColor", "sync", "liveScout"] as const;
export type Permission = (typeof PERMISSIONS)[number];
export const isPermission = (value: unknown): value is Permission => PERMISSIONS.includes(value as Permission);

/** What a member may do until the admin decides otherwise, new members included. */
export const DEFAULT_PERMISSIONS: Record<Permission, boolean> = {
  requestFollow: true,
  addAccounts: false,
  invite: false,
  changeColor: true,
  sync: true,
  liveScout: true,
};

export interface UserDto {
  id: number;
  username: string;
  role: Role;
  /** What this user may do: every permission for the admin. */
  permissions: Permission[];
}

/** `user` is null when signed out; `setupRequired` when nobody has an account yet and the first one becomes the admin. */
export interface MeDto {
  user: UserDto | null;
  setupRequired: boolean;
}

/** A user as the admin sees it, with the accounts shared with them. */
export interface ManagedUserDto extends UserDto {
  createdAt: number;
  lastSeenAt: number | null;
  puuids: string[];
}

export interface Credentials {
  username: string;
  password: string;
}

/** The admin changes what a member sees, or what they may do (only the permissions given change). */
export interface UpdateUserRequest {
  puuids?: string[];
  permissions?: Partial<Record<Permission, boolean>>;
}

/** A member with the invite permission makes links that share accounts they see themselves. */
export interface CreateInviteRequest {
  puuids: string[];
}

/** How long a link works. */
export const INVITE_DAYS = 7;
export const RESET_HOURS = 24;

export type LinkKind = "invite" | "reset";

/** A link not used yet, as the admin sees it; the link itself is shown once, when it is made. */
export interface InviteDto {
  id: number;
  kind: LinkKind;
  /** Whose password a reset link changes. */
  username: string | null;
  /** The accounts an invitation shares. */
  puuids: string[];
  /** Who made the link; null for links made before it was recorded. */
  invitedBy: string | null;
  createdAt: number;
  expiresAt: number;
}

export interface InviteLinkDto {
  invite: InviteDto;
  /** Goes in the link: /invite/<token>. Only its hash is stored. */
  token: string;
}

/** What the person opening a link needs to know. */
export interface InviteInfoDto {
  kind: LinkKind;
  username: string | null;
  expiresAt: number;
}

/** Opening an invitation: username and password; a reset link: password only. */
export interface AcceptInviteRequest {
  username?: string;
  password: string;
}

/** Anyone changes their own username or password, with their current password. */
export interface UpdateOwnAccountRequest {
  currentPassword: string;
  username?: string;
  newPassword?: string;
}
