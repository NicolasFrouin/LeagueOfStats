import {
  DEFAULT_PERMISSIONS,
  INVITE_DAYS,
  isPermission,
  PERMISSIONS,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  normalizeUsername,
  RESET_HOURS,
  USERNAME_PATTERN,
  type InviteDto,
  type InviteInfoDto,
  type InviteLinkDto,
  type ManagedUserDto,
  type Permission,
  type Role,
  type UserDto,
} from "@los/shared";
import { and, asc, count, eq, gt, inArray, lt, ne, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { accounts, invites, sessions, userAccounts, users } from "../db/schema.ts";
import { UserError } from "../sync/engine.ts";

export const SESSION_DAYS = 30;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
/** A session in use is extended at most once an hour, not on every request. */
const TOUCH_MS = 60 * 60 * 1000;

export function checkUsername(raw: string): string {
  const username = normalizeUsername(raw ?? "");
  if (!USERNAME_PATTERN.test(username)) throw new UserError("invalidUsername", "2 to 32 letters, digits, dots, dashes or underscores.");
  return username;
}

export function checkPassword(password: string): string {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new UserError("weakPassword", `At least ${MIN_PASSWORD_LENGTH} characters.`, { min: MIN_PASSWORD_LENGTH });
  }
  return password;
}

const hash = (password: string) => Bun.password.hash(password, { algorithm: "argon2id" });

/** Verifying against this when the username is unknown keeps both answers equally slow. */
let decoy: Promise<string> | null = null;

type UserRow = typeof users.$inferSelect;

/** The member's settings over the defaults; anything unreadable counts as unset. */
function storedPermissions(json: string): Partial<Record<Permission, boolean>> {
  try {
    const parsed = JSON.parse(json) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(parsed).filter(([key, value]) => isPermission(key) && typeof value === "boolean"));
  } catch {
    return {};
  }
}

export const permissionsOf = (u: Pick<UserRow, "role" | "permissions">): Permission[] => {
  if (u.role === "admin") return [...PERMISSIONS];
  const set = { ...DEFAULT_PERMISSIONS, ...storedPermissions(u.permissions) };
  return PERMISSIONS.filter((p) => set[p]);
};

export const toDto = (u: Pick<UserRow, "id" | "username" | "role" | "permissions">): UserDto => ({ id: u.id, username: u.username, role: u.role, permissions: permissionsOf(u) });

/** The admin can do everything; a member what the admin allowed. */
export const can = (user: UserDto, permission: Permission) => user.role === "admin" || user.permissions.includes(permission);

/** Changes only the permissions given; the admin's never change. No longer allowed to invite: their unused invitations stop working. */
export function setPermissions(db: Db, userId: number, changes: Partial<Record<string, unknown>>) {
  const user = findUser(db, userId);
  if (!user || user.role === "admin") return;
  const next = { ...storedPermissions(user.permissions) };
  for (const [key, value] of Object.entries(changes)) if (isPermission(key) && typeof value === "boolean") next[key] = value;
  db.transaction((tx) => {
    tx.update(users).set({ permissions: JSON.stringify(next) }).where(eq(users.id, userId)).run();
    if (!permissionsOf({ role: user.role, permissions: JSON.stringify(next) }).includes("invite")) {
      tx.delete(invites).where(and(eq(invites.createdBy, userId), eq(invites.kind, "invite"))).run();
    }
  });
}

export const userCount = (db: Db) => db.select({ n: count() }).from(users).get()?.n ?? 0;

export async function createUser(
  db: Db,
  input: { username: string; password: string; role: Role; puuids?: string[] },
  { onlyIfFirst = false } = {},
): Promise<UserDto> {
  const username = checkUsername(input.username);
  const passwordHash = await hash(checkPassword(input.password));
  // Checked after hashing, with no await before the insert, so two first sign-ups cannot both become admin.
  if (onlyIfFirst && userCount(db) > 0) throw new UserError("setupDone", "The admin account already exists.");
  if (db.select().from(users).where(eq(users.username, username)).get()) throw new UserError("usernameTaken", "This username is taken.");
  const user = db.insert(users).values({ username, passwordHash, role: input.role, createdAt: Date.now() }).returning().get();
  if (input.role === "member") setShared(db, user.id, input.puuids ?? []);
  return toDto(user);
}

/** The first account: only while nobody has one, so it cannot be used to take over an instance. */
export async function createFirstAdmin(db: Db, credentials: { username: string; password: string }): Promise<UserDto> {
  if (userCount(db) > 0) throw new UserError("setupDone", "The admin account already exists.");
  return createUser(db, { ...credentials, role: "admin" }, { onlyIfFirst: true });
}

export async function verifyCredentials(db: Db, rawUsername: string, password: string): Promise<UserDto | null> {
  const user = db.select().from(users).where(eq(users.username, normalizeUsername(String(rawUsername ?? "")))).get();
  const candidate = typeof password === "string" && password.length <= MAX_PASSWORD_LENGTH ? password : "";
  // One verification whatever was sent: answering faster for a real username would tell that it exists.
  const matches = await Bun.password.verify(candidate || "x", user ? user.passwordHash : await (decoy ??= hash(crypto.randomUUID())));
  return user && candidate && matches ? toDto(user) : null;
}

const sha256 = (token: string) => new Bun.CryptoHasher("sha256").update(token).digest("hex");

/** Returns the cookie's token; only its hash is stored. */
export function createSession(db: Db, userId: number): string {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  const now = Date.now();
  db.insert(sessions).values({ id: sha256(token), userId, createdAt: now, lastSeenAt: now, expiresAt: now + SESSION_MS }).run();
  db.delete(sessions).where(lt(sessions.expiresAt, now)).run();
  return token;
}

/** The signed-in user, and whether the session was just extended (the cookie then needs a new expiry too). */
export function sessionUser(db: Db, token: string | undefined): { user: UserDto; extended: boolean } | null {
  if (!token || token.length > 100) return null;
  const id = sha256(token);
  const row = db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, id))
    .get();
  const now = Date.now();
  if (!row || row.session.expiresAt <= now) return null;
  const extended = now - row.session.lastSeenAt > TOUCH_MS;
  if (extended) db.update(sessions).set({ lastSeenAt: now, expiresAt: now + SESSION_MS }).where(eq(sessions.id, id)).run();
  return { user: toDto(row.user), extended };
}

export function deleteSession(db: Db, token: string | undefined) {
  if (token) db.delete(sessions).where(eq(sessions.id, sha256(token))).run();
}

/** Signs a user out everywhere, except the browser that asked, if any. */
export function deleteSessions(db: Db, userId: number, keepToken?: string) {
  const keep = keepToken ? sha256(keepToken) : null;
  db.delete(sessions)
    .where(keep ? and(eq(sessions.userId, userId), ne(sessions.id, keep)) : eq(sessions.userId, userId))
    .run();
}

/** Tracked accounts this user may see, oldest first: all of them for an admin, the shared ones for a member. */
export function visiblePuuids(db: Db, user: UserDto): string[] {
  if (user.role === "admin") return db.select({ puuid: accounts.puuid }).from(accounts).orderBy(asc(accounts.addedAt)).all().map((r) => r.puuid);
  return db
    .select({ puuid: accounts.puuid })
    .from(userAccounts)
    .innerJoin(accounts, eq(accounts.puuid, userAccounts.puuid))
    .where(eq(userAccounts.userId, user.id))
    .orderBy(asc(accounts.addedAt))
    .all()
    .map((r) => r.puuid);
}

export function setShared(db: Db, userId: number, puuids: string[]) {
  const known = puuids.length
    ? db.select({ puuid: accounts.puuid }).from(accounts).where(inArray(accounts.puuid, puuids)).all().map((r) => r.puuid)
    : [];
  db.transaction((tx) => {
    tx.delete(userAccounts).where(eq(userAccounts.userId, userId)).run();
    for (const puuid of new Set(known)) tx.insert(userAccounts).values({ userId, puuid }).run();
  });
}

export function listUsers(db: Db): ManagedUserDto[] {
  const shared = db.select().from(userAccounts).all();
  const seen = new Map(
    db
      .select({ userId: sessions.userId, last: sql<number>`max(${sessions.lastSeenAt})` })
      .from(sessions)
      .groupBy(sessions.userId)
      .all()
      .map((r) => [r.userId, r.last]),
  );
  return db
    .select()
    .from(users)
    .orderBy(asc(users.createdAt))
    .all()
    .map((u) => ({
      ...toDto(u),
      createdAt: u.createdAt,
      lastSeenAt: seen.get(u.id) ?? null,
      puuids: shared.filter((s) => s.userId === u.id).map((s) => s.puuid),
    }));
}

export function findUser(db: Db, id: number) {
  return db.select().from(users).where(eq(users.id, id)).get() ?? null;
}

/** A reset link still waiting for this person stops working: whoever has it could undo the change. */
export async function setPassword(db: Db, userId: number, password: string) {
  db.update(users).set({ passwordHash: await hash(checkPassword(password)) }).where(eq(users.id, userId)).run();
  dropResetLinks(db, userId);
}

export function renameUser(db: Db, userId: number, rawUsername: string) {
  const username = checkUsername(rawUsername);
  const taken = db.select().from(users).where(eq(users.username, username)).get();
  if (taken && taken.id !== userId) throw new UserError("usernameTaken", "This username is taken.");
  db.update(users).set({ username }).where(eq(users.id, userId)).run();
}

export function deleteUser(db: Db, userId: number) {
  db.delete(users).where(eq(users.id, userId)).run();
}

// --- One-time links ---

const newToken = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");

type InviteRow = typeof invites.$inferSelect;

/** What an invitation gives today: only accounts its author still sees, so access taken from them does not live on in their links. */
function invitedPuuids(db: Db, row: InviteRow): string[] {
  const puuids = JSON.parse(row.puuids) as string[];
  // Links from before authors were kept: only the admin could make them.
  if (!row.createdBy) return puuids;
  const author = findUser(db, row.createdBy);
  const seen = new Set(author ? visiblePuuids(db, toDto(author)) : []);
  return puuids.filter((p) => seen.has(p));
}

function inviteDto(db: Db, row: InviteRow): InviteDto {
  return {
    id: row.id,
    kind: row.kind,
    username: row.userId ? (findUser(db, row.userId)?.username ?? null) : null,
    puuids: invitedPuuids(db, row),
    invitedBy: row.createdBy ? (findUser(db, row.createdBy)?.username ?? null) : null,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
  };
}

function dropExpiredLinks(db: Db) {
  db.delete(invites).where(lt(invites.expiresAt, Date.now())).run();
}

/** An invitation for someone new, who will see `puuids`. */
export function createInvite(db: Db, puuids: string[], createdBy: number): InviteLinkDto {
  dropExpiredLinks(db);
  const token = newToken();
  const now = Date.now();
  const known = puuids.length ? db.select({ puuid: accounts.puuid }).from(accounts).where(inArray(accounts.puuid, puuids)).all().map((r) => r.puuid) : [];
  const row = db
    .insert(invites)
    .values({ tokenHash: sha256(token), kind: "invite", puuids: JSON.stringify([...new Set(known)]), createdBy, createdAt: now, expiresAt: now + INVITE_DAYS * 24 * 60 * 60 * 1000 })
    .returning()
    .get();
  return { invite: inviteDto(db, row), token };
}

function dropResetLinks(db: Db, userId: number) {
  db.delete(invites).where(and(eq(invites.userId, userId), eq(invites.kind, "reset"))).run();
}

/** A new password link for a member; it replaces any earlier one for them. */
export function createResetLink(db: Db, userId: number, createdBy: number): InviteLinkDto {
  dropExpiredLinks(db);
  dropResetLinks(db, userId);
  const token = newToken();
  const now = Date.now();
  const row = db
    .insert(invites)
    .values({ tokenHash: sha256(token), kind: "reset", userId, createdBy, createdAt: now, expiresAt: now + RESET_HOURS * 60 * 60 * 1000 })
    .returning()
    .get();
  return { invite: inviteDto(db, row), token };
}

/** Every link not used yet for the admin; a member's own invitations for them. */
export function listInvites(db: Db, user: UserDto): InviteDto[] {
  dropExpiredLinks(db);
  return db
    .select()
    .from(invites)
    .where(user.role === "admin" ? undefined : and(eq(invites.createdBy, user.id), eq(invites.kind, "invite")))
    .orderBy(asc(invites.createdAt))
    .all()
    .map((row) => inviteDto(db, row));
}

export const findInvite = (db: Db, id: number) => db.select().from(invites).where(eq(invites.id, id)).get() ?? null;

export function deleteInvite(db: Db, id: number) {
  db.delete(invites).where(eq(invites.id, id)).run();
}

function liveLink(db: Db, token: string): InviteRow | null {
  if (!token || token.length > 100) return null;
  return db.select().from(invites).where(and(eq(invites.tokenHash, sha256(token)), gt(invites.expiresAt, Date.now()))).get() ?? null;
}

export function linkInfo(db: Db, token: string): InviteInfoDto | null {
  const row = liveLink(db, token);
  return row ? { kind: row.kind, username: row.userId ? (findUser(db, row.userId)?.username ?? null) : null, expiresAt: row.expiresAt } : null;
}

/**
 * Uses a link: an invitation creates the member, a reset sets the password and signs that person out everywhere.
 * The link is claimed (deleted) with no await between the check and the write, so it works exactly once.
 */
export async function acceptLink(db: Db, token: string, input: { username?: string; password: string }): Promise<UserDto> {
  const found = liveLink(db, token);
  if (!found) throw new UserError("inviteInvalid", "This link has expired or was already used.");
  const username = found.kind === "invite" ? checkUsername(input.username ?? "") : null;
  const passwordHash = await hash(checkPassword(input.password));

  if (username && db.select().from(users).where(eq(users.username, username)).get()) throw new UserError("usernameTaken", "This username is taken.");
  const claimed = db.delete(invites).where(and(eq(invites.id, found.id), gt(invites.expiresAt, Date.now()))).returning().get();
  if (!claimed) throw new UserError("inviteInvalid", "This link has expired or was already used.");

  if (claimed.kind === "reset") {
    const user = claimed.userId ? findUser(db, claimed.userId) : null;
    if (!user) throw new UserError("inviteInvalid", "This link has expired or was already used.");
    db.update(users).set({ passwordHash }).where(eq(users.id, user.id)).run();
    deleteSessions(db, user.id);
    return toDto(user);
  }
  const user = db.insert(users).values({ username: username!, passwordHash, role: "member", createdAt: Date.now() }).returning().get();
  setShared(db, user.id, invitedPuuids(db, claimed));
  return toDto(user);
}
