import type { CreateInviteRequest, UpdateUserRequest } from "@los/shared";
import type { Hono } from "hono";
import { createInvite, createResetLink, deleteInvite, deleteUser, findInvite, findUser, listInvites, listUsers, setPermissions, setShared } from "../../auth/users.ts";
import { admin, allowed, body, refused, type AppContext, type Env } from "../context.ts";

/** The people of the app: the admin's list, and invitations. */
export function userRoutes(api: Hono<Env>, { db, demo, visible, writable }: AppContext) {
  // --- Users (admin) ---

  api.get("/users", admin, (c) => c.json(demo ? [] : listUsers(db)));

  /**
   * Which accounts a member sees, and what they may do. Accounts are created by invitation only: the admin never knows
   * a password. The admin's own access never changes.
   */
  api.patch("/users/:id", admin, writable, async (c) => {
    const target = findUser(db, Number(c.req.param("id")));
    if (!target) return c.json(refused("No such user.", "userNotFound"), 404);
    const request = await body<UpdateUserRequest>(c);
    if (target.role === "member") {
      if (Array.isArray(request.puuids)) setShared(db, target.id, request.puuids.map(String));
      if (request.permissions && typeof request.permissions === "object") setPermissions(db, target.id, request.permissions);
    }
    return c.body(null, 204);
  });

  /** A link that lets a member choose a new password. Not for yourself: Your account asks for the current one. */
  api.post("/users/:id/reset-link", admin, writable, (c) => {
    const target = findUser(db, Number(c.req.param("id")));
    if (!target) return c.json(refused("No such user.", "userNotFound"), 404);
    if (target.id === c.get("user").id) return c.json(refused("Change your own password in Your account.", "forbidden"), 403);
    return c.json(createResetLink(db, target.id, c.get("user").id), 201);
  });

  // --- Invitations: the admin's, and those of members allowed to invite ---

  api.get("/invites", allowed("invite"), (c) => c.json(demo ? [] : listInvites(db, c.get("user"))));

  /** A member shares only accounts they see themselves. */
  api.post("/invites", allowed("invite"), writable, async (c) => {
    const request = await body<CreateInviteRequest>(c);
    const seen = new Set(visible(c));
    const puuids = (Array.isArray(request.puuids) ? request.puuids.map(String) : []).filter((p) => seen.has(p));
    return c.json(createInvite(db, puuids, c.get("user").id), 201);
  });

  /** The admin revokes any link; a member their own invitations. */
  api.delete("/invites/:id", allowed("invite"), writable, (c) => {
    const me = c.get("user");
    const link = findInvite(db, Number(c.req.param("id")));
    if (link && (me.role === "admin" || (link.kind === "invite" && link.createdBy === me.id))) deleteInvite(db, link.id);
    return c.body(null, 204);
  });

  api.delete("/users/:id", admin, writable, (c) => {
    const id = Number(c.req.param("id"));
    if (id === c.get("user").id) return c.json(refused("You cannot delete your own account.", "cannotDeleteSelf"), 400);
    if (!findUser(db, id)) return c.json(refused("No such user.", "userNotFound"), 404);
    deleteUser(db, id);
    return c.body(null, 204);
  });
}
