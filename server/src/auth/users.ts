import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, normalizeUsername, USERNAME_PATTERN, type ManagedUserDto, type Role, type UserDto } from "@los/shared";
import { and, asc, count, eq, inArray, lt, ne, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { accounts, sessions, userAccounts, users } from "../db/schema.ts";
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

export const toDto = (u: { id: number; username: string; role: Role }): UserDto => ({ id: u.id, username: u.username, role: u.role });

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
  if (!user) {
    decoy ??= hash(crypto.randomUUID());
    await Bun.password.verify(candidate || "x", await decoy);
    return null;
  }
  return candidate && (await Bun.password.verify(candidate, user.passwordHash)) ? toDto(user) : null;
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

export async function setPassword(db: Db, userId: number, password: string) {
  db.update(users).set({ passwordHash: await hash(checkPassword(password)) }).where(eq(users.id, userId)).run();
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
