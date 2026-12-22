import { isPlatform, type ApiErrorBody, type CreateFollowRequest } from "@los/shared";
import type { Hono } from "hono";
import { createRequest, decideRequest, deleteRequest, findRequest, listRequests, shareAccount } from "../../auth/requests.ts";
import { RiotApiError, RiotAuthError } from "../../riot/client.ts";
import { admin, allowed, body, refused, type AppContext, type Env } from "../context.ts";

/** Follow requests: members ask, the admin answers. */
export function followRequestRoutes(api: Hono<Env>, { db, demo, engine, writable }: AppContext) {
  api.get("/follow-requests", (c) => c.json(demo ? [] : listRequests(db, c.get("user"))));

  api.post("/follow-requests", allowed("requestFollow"), writable, async (c) => {
    if (c.get("user").role === "admin") return c.json(refused("Add the account yourself.", "forbidden"), 403);
    return c.json(createRequest(db, c.get("user"), await body<CreateFollowRequest>(c)), 201);
  });

  /** Tracks the account (or finds it, when it already is) and shares it with whoever asked. */
  api.post("/follow-requests/:id/approve", admin, writable, async (c) => {
    const request = findRequest(db, Number(c.req.param("id")));
    if (!request) return c.json(refused("No such request.", "requestNotFound"), 404);
    if (request.status !== "pending") return c.json(refused("This request was already answered.", "requestDecided"), 409);
    const platform = isPlatform(request.platform) ? request.platform : "auto";
    try {
      const puuid = await engine.addAccount(request.riotId, platform, { reuse: true });
      shareAccount(db, request.userId, puuid);
      decideRequest(db, request.id, "approved");
      return c.json({ puuid });
    } catch (error) {
      if (error instanceof RiotAuthError) return c.json({ error: error.message, code: error.code } satisfies ApiErrorBody, 502);
      if (error instanceof RiotApiError) {
        return c.json({ error: error.message, code: "riotError", params: { message: error.message } } satisfies ApiErrorBody, 502);
      }
      throw error;
    }
  });

  api.post("/follow-requests/:id/decline", admin, writable, (c) => {
    const request = findRequest(db, Number(c.req.param("id")));
    if (!request) return c.json(refused("No such request.", "requestNotFound"), 404);
    if (request.status !== "pending") return c.json(refused("This request was already answered.", "requestDecided"), 409);
    decideRequest(db, request.id, "declined");
    return c.body(null, 204);
  });

  /** A member withdraws one of theirs; the admin clears any. */
  api.delete("/follow-requests/:id", writable, (c) => {
    const me = c.get("user");
    const request = findRequest(db, Number(c.req.param("id")));
    if (!request || (me.role !== "admin" && request.userId !== me.id)) return c.json(refused("No such request.", "requestNotFound"), 404);
    deleteRequest(db, request.id);
    return c.body(null, 204);
  });
}
