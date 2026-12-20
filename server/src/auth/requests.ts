import { isPlatform, type CreateFollowRequest, type FollowRequestDto, type FollowRequestStatus, type Platform, type UserDto } from "@los/shared";
import { and, desc, eq, gt, or, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { followRequests, userAccounts, users } from "../db/schema.ts";
import { UserError } from "../sync/engine.ts";

/** A member can have this many requests waiting at once. */
export const MAX_PENDING = 5;
const MESSAGE_LENGTH = 300;
/** Decided requests stay in the lists this long, so members see the answer. */
const KEEP_DECIDED_MS = 30 * 24 * 60 * 60 * 1000;

type Row = typeof followRequests.$inferSelect;

function toDto(row: Row, username: string): FollowRequestDto {
  return {
    id: row.id,
    riotId: row.riotId,
    platform: row.platform as Platform | "auto",
    message: row.message,
    status: row.status,
    createdAt: row.createdAt,
    decidedAt: row.decidedAt,
    username,
  };
}

/** Waiting ones first, then the answers of the last 30 days, newest first. A member sees only their own. */
export function listRequests(db: Db, user: UserDto, now = Date.now()): FollowRequestDto[] {
  const recent = or(eq(followRequests.status, "pending"), gt(followRequests.decidedAt, now - KEEP_DECIDED_MS));
  return db
    .select({ request: followRequests, username: users.username })
    .from(followRequests)
    .innerJoin(users, eq(users.id, followRequests.userId))
    .where(user.role === "admin" ? recent : and(recent, eq(followRequests.userId, user.id)))
    .orderBy(sql`${followRequests.status} = 'pending' DESC`, desc(followRequests.createdAt))
    .all()
    .map((r) => toDto(r.request, r.username));
}

export function pendingRequests(db: Db) {
  return db.select({ n: sql<number>`count(*)` }).from(followRequests).where(eq(followRequests.status, "pending")).get()?.n ?? 0;
}

export function createRequest(db: Db, user: UserDto, request: Partial<CreateFollowRequest>, now = Date.now()): FollowRequestDto {
  const [gameName, tagLine] = String(request.riotId ?? "")
    .split("#")
    .map((s) => s.trim());
  if (!gameName || !tagLine) throw new UserError("invalidRiotId", 'Use the full Riot ID, like "Name#EUW".');
  const platform = request.platform && isPlatform(request.platform) ? request.platform : "auto";
  const waiting = db
    .select({ n: sql<number>`count(*)` })
    .from(followRequests)
    .where(and(eq(followRequests.userId, user.id), eq(followRequests.status, "pending")))
    .get()?.n ?? 0;
  if (waiting >= MAX_PENDING) throw new UserError("tooManyRequests", `You can have ${MAX_PENDING} requests waiting at once.`, { max: MAX_PENDING });
  const row = db
    .insert(followRequests)
    .values({
      userId: user.id,
      riotId: `${gameName}#${tagLine}`,
      platform,
      message: String(request.message ?? "").trim().slice(0, MESSAGE_LENGTH),
      createdAt: now,
    })
    .returning()
    .get();
  return toDto(row, user.username);
}

export function findRequest(db: Db, id: number) {
  return db.select().from(followRequests).where(eq(followRequests.id, id)).get();
}

export function decideRequest(db: Db, id: number, status: Exclude<FollowRequestStatus, "pending">, now = Date.now()) {
  db.update(followRequests).set({ status, decidedAt: now }).where(eq(followRequests.id, id)).run();
}

export function deleteRequest(db: Db, id: number) {
  db.delete(followRequests).where(eq(followRequests.id, id)).run();
}

/** Lets a member see one more account (the admin already sees them all). */
export function shareAccount(db: Db, userId: number, puuid: string) {
  const user = db.select({ role: users.role }).from(users).where(eq(users.id, userId)).get();
  if (user?.role === "member") db.insert(userAccounts).values({ userId, puuid }).onConflictDoNothing().run();
}
