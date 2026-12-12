/** Who can do what: the admin manages accounts and users; a member reads the accounts shared with them. */
export type Role = "admin" | "member";

/** Usernames are compared in lowercase: letters, digits, dot, dash and underscore. */
export const USERNAME_PATTERN = /^[a-z0-9._-]{2,32}$/;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 200;

export const normalizeUsername = (username: string) => username.trim().toLowerCase();

export interface UserDto {
  id: number;
  username: string;
  role: Role;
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

export interface CreateUserRequest extends Credentials {
  puuids: string[];
}

/** The admin resets a password or changes what a member sees. */
export interface UpdateUserRequest {
  password?: string;
  puuids?: string[];
}

/** Anyone changes their own username or password, with their current password. */
export interface UpdateOwnAccountRequest {
  currentPassword: string;
  username?: string;
  newPassword?: string;
}
