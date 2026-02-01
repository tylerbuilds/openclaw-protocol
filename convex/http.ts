import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";

const http = httpRouter();

// ─── Auth & CORS Config ──────────────────────────────────────────────────────

const API_KEY = process.env.MC_API_KEY ?? "";
const ALLOWED_ORIGIN = process.env.MC_ALLOWED_ORIGIN ?? "*";
const BOUND_PROJECT_ID = process.env.MC_PROJECT_ID ?? "";

function getAllowedOrigin(request?: Request): string {
  if (ALLOWED_ORIGIN === "*") return "*";
  if (!request) return ALLOWED_ORIGIN;
  const origin = request.headers.get("Origin") ?? "";
  const allowed = ALLOWED_ORIGIN.split(",").map((o) => o.trim());
  return allowed.includes(origin) ? origin : allowed[0];
}

function requireAuth(request: Request): string | null {
  if (!API_KEY) return null; // No key configured → skip auth (dev mode)
  const header = request.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (token !== API_KEY) return "Unauthorized: invalid or missing API key";
  return null;
}

function validateProjectId(projectId: string | null | undefined): { valid: true; id: string } | { valid: false; error: string } {
  if (!projectId) return { valid: false, error: "projectId is required" };
  if (BOUND_PROJECT_ID && projectId !== BOUND_PROJECT_ID) {
    return { valid: false, error: "projectId mismatch: access denied" };
  }
  return { valid: true, id: projectId };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function jsonResponse(data: unknown, status = 200, request?: Request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": getAllowedOrigin(request),
    },
  });
}

function errorResponse(message: string, status = 400, request?: Request) {
  return jsonResponse({ error: message }, status, request);
}

function corsPreflightResponse(request?: Request) {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": getAllowedOrigin(request),
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Max-Age": "86400",
    },
  });
}

// ─── CORS Preflight for all routes ───────────────────────────────────────────

const corsHandler = httpAction(async (_ctx, request) => {
  return corsPreflightResponse(request);
});

// ─── Agent Register ───────────────────────────────────────────────────────────

http.route({
  path: "/api/agents/register",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const authErr = requireAuth(request);
    if (authErr) return errorResponse(authErr, 401, request);
    try {
      const body = await request.json();
      const { projectId, agentId, name, role, level, sessionKey, isRemote, avatarSeed } = body;

      if (!agentId || !name || !role || !level || !sessionKey) {
        return errorResponse(
          "projectId, agentId, name, role, level, and sessionKey are required",
          400,
          request
        );
      }
      const projCheck = validateProjectId(projectId);
      if (!projCheck.valid) return errorResponse(projCheck.error, 403, request);

      const id = await ctx.runMutation(internal.agents.internalRegister, {
        projectId,
        agentId,
        name,
        role,
        level,
        sessionKey,
        isRemote: isRemote ?? false,
        avatarSeed,
      });

      return jsonResponse({ id, ok: true }, 201, request);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Internal error";
      return errorResponse(message, 500, request);
    }
  }),
});

http.route({
  path: "/api/agents/register",
  method: "OPTIONS",
  handler: corsHandler,
});

// ─── Agent Heartbeat ─────────────────────────────────────────────────────────

http.route({
  path: "/api/agents/heartbeat",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const authErr = requireAuth(request);
    if (authErr) return errorResponse(authErr, 401, request);
    try {
      const body = await request.json();
      const { agentId, status } = body;

      if (!agentId) {
        return errorResponse("agentId is required", 400, request);
      }

      await ctx.runMutation(internal.agents.internalHeartbeat, {
        agentId,
        status,
      });

      return jsonResponse({ ok: true }, 200, request);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Internal error";
      return errorResponse(message, 500, request);
    }
  }),
});

http.route({
  path: "/api/agents/heartbeat",
  method: "OPTIONS",
  handler: corsHandler,
});

// ─── Agent Status ────────────────────────────────────────────────────────────

http.route({
  path: "/api/agents/status",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const authErr = requireAuth(request);
    if (authErr) return errorResponse(authErr, 401, request);
    try {
      const body = await request.json();
      const { agentId, status } = body;

      if (!agentId || !status) {
        return errorResponse("agentId and status are required", 400, request);
      }

      await ctx.runMutation(internal.agents.internalUpdateStatus, {
        agentId,
        status,
      });

      return jsonResponse({ ok: true }, 200, request);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Internal error";
      return errorResponse(message, 500, request);
    }
  }),
});

http.route({
  path: "/api/agents/status",
  method: "OPTIONS",
  handler: corsHandler,
});

// ─── Tasks: List ─────────────────────────────────────────────────────────────

http.route({
  path: "/api/tasks",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const authErr = requireAuth(request);
    if (authErr) return errorResponse(authErr, 401, request);
    try {
      const url = new URL(request.url);
      const projectId = url.searchParams.get("projectId");
      const projCheck = validateProjectId(projectId);
      if (!projCheck.valid) return errorResponse(projCheck.error, 403, request);

      const tasks = await ctx.runQuery(internal.tasks.internalList, {
        projectId: projCheck.id,
      });

      return jsonResponse(tasks, 200, request);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Internal error";
      return errorResponse(message, 500, request);
    }
  }),
});

http.route({
  path: "/api/tasks",
  method: "OPTIONS",
  handler: corsHandler,
});

// ─── Tasks: Create ───────────────────────────────────────────────────────────

http.route({
  path: "/api/tasks",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const authErr = requireAuth(request);
    if (authErr) return errorResponse(authErr, 401, request);
    try {
      const body = await request.json();
      const {
        projectId,
        title,
        description,
        status,
        priority,
        assignedAgentIds,
        labels,
        storyPoints,
        createdBy,
      } = body;

      if (!title || !priority) {
        return errorResponse("projectId, title, and priority are required", 400, request);
      }
      const projCheck = validateProjectId(projectId);
      if (!projCheck.valid) return errorResponse(projCheck.error, 403, request);

      const taskId = await ctx.runMutation(internal.tasks.internalCreate, {
        projectId,
        title,
        description,
        status,
        priority,
        assignedAgentIds,
        labels,
        storyPoints,
        createdBy,
      });

      return jsonResponse({ id: taskId }, 201, request);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Internal error";
      return errorResponse(message, 500, request);
    }
  }),
});

// ─── Tasks: Transition ───────────────────────────────────────────────────────

http.route({
  path: "/api/tasks/transition",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const authErr = requireAuth(request);
    if (authErr) return errorResponse(authErr, 401, request);
    try {
      const body = await request.json();
      const { id, status } = body;

      if (!id || !status) {
        return errorResponse("id and status are required", 400, request);
      }

      await ctx.runMutation(internal.tasks.internalTransition, {
        id: id as Id<"tasks">,
        status,
      });

      return jsonResponse({ ok: true }, 200, request);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Internal error";
      return errorResponse(message, 500, request);
    }
  }),
});

http.route({
  path: "/api/tasks/transition",
  method: "OPTIONS",
  handler: corsHandler,
});

// ─── Tasks: Review (Approve / Reject) ───────────────────────────────────────

http.route({
  path: "/api/tasks/review",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const authErr = requireAuth(request);
    if (authErr) return errorResponse(authErr, 401, request);
    try {
      const body = await request.json();
      const { id, approved, reviewerId, note } = body;

      if (!id || typeof approved !== "boolean" || !reviewerId) {
        return errorResponse(
          "id, approved (boolean), and reviewerId are required",
          400,
          request
        );
      }

      await ctx.runMutation(internal.tasks.internalReview, {
        id: id as Id<"tasks">,
        approved,
        reviewerId,
        note,
      });

      return jsonResponse({ ok: true, action: approved ? "approved" : "rejected" }, 200, request);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Internal error";
      return errorResponse(message, 500, request);
    }
  }),
});

http.route({
  path: "/api/tasks/review",
  method: "OPTIONS",
  handler: corsHandler,
});

// ─── Messages: Send ──────────────────────────────────────────────────────────

http.route({
  path: "/api/messages",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const authErr = requireAuth(request);
    if (authErr) return errorResponse(authErr, 401, request);
    try {
      const body = await request.json();
      const {
        projectId,
        taskId,
        threadId,
        fromAgentId,
        fromAgentName,
        authorType,
        content,
      } = body;

      if (!fromAgentId || !fromAgentName || !content) {
        return errorResponse(
          "projectId, fromAgentId, fromAgentName, and content are required",
          400,
          request
        );
      }
      const projCheck = validateProjectId(projectId);
      if (!projCheck.valid) return errorResponse(projCheck.error, 403, request);

      // Enforce content length limit
      if (typeof content === "string" && content.length > 10000) {
        return errorResponse("content exceeds 10000 character limit", 400, request);
      }

      const messageId = await ctx.runMutation(internal.messages.internalSend, {
        projectId,
        taskId,
        threadId,
        fromAgentId,
        fromAgentName,
        authorType: authorType ?? "agent",
        content,
      });

      return jsonResponse({ id: messageId }, 201, request);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Internal error";
      return errorResponse(message, 500, request);
    }
  }),
});

http.route({
  path: "/api/messages",
  method: "OPTIONS",
  handler: corsHandler,
});

// ─── Messages: Get ───────────────────────────────────────────────────────────

http.route({
  path: "/api/messages",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const authErr = requireAuth(request);
    if (authErr) return errorResponse(authErr, 401, request);
    try {
      const url = new URL(request.url);
      const taskId = url.searchParams.get("taskId");
      const threadId = url.searchParams.get("threadId");
      const agentId = url.searchParams.get("agentId");
      const projectId = url.searchParams.get("projectId");
      const limitParam = url.searchParams.get("limit");
      const limit = limitParam ? Math.min(Math.max(parseInt(limitParam, 10) || 100, 1), 500) : 100;

      // Thread-based: channel or DM messages
      if (threadId && projectId) {
        const projCheck = validateProjectId(projectId);
        if (!projCheck.valid) return errorResponse(projCheck.error, 403, request);

        if (threadId === "channel") {
          const messages = await ctx.runQuery(
            internal.messages.internalListChannel,
            { projectId: projCheck.id, limit }
          );
          return jsonResponse(messages, 200, request);
        }
        // DM or custom thread
        const messages = await ctx.runQuery(
          internal.messages.internalListDM,
          { threadId, limit }
        );
        return jsonResponse(messages, 200, request);
      }

      // Task-based: messages for a specific task
      if (taskId) {
        const messages = await ctx.runQuery(
          internal.messages.internalListByTask,
          { taskId }
        );
        return jsonResponse(messages, 200, request);
      }

      // Agent-based: unread messages for an agent
      if (agentId && projectId) {
        const projCheck = validateProjectId(projectId);
        if (!projCheck.valid) return errorResponse(projCheck.error, 403, request);
        const messages = await ctx.runQuery(
          internal.messages.internalGetForAgent,
          { projectId: projCheck.id, agentId }
        );
        return jsonResponse(messages, 200, request);
      }

      return errorResponse(
        "Provide threadId+projectId, taskId, or agentId+projectId as query params",
        400,
        request
      );
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Internal error";
      return errorResponse(message, 500, request);
    }
  }),
});

// ─── Messages: DM Threads ───────────────────────────────────────────────────

http.route({
  path: "/api/messages/threads",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const authErr = requireAuth(request);
    if (authErr) return errorResponse(authErr, 401, request);
    try {
      const url = new URL(request.url);
      const projectId = url.searchParams.get("projectId");
      const agentId = url.searchParams.get("agentId");

      if (!agentId) {
        return errorResponse("agentId is required", 400, request);
      }
      const projCheck = validateProjectId(projectId);
      if (!projCheck.valid) return errorResponse(projCheck.error, 403, request);

      const threads = await ctx.runQuery(
        internal.messages.internalListDMThreads,
        { projectId: projCheck.id, agentId }
      );

      return jsonResponse(threads, 200, request);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Internal error";
      return errorResponse(message, 500, request);
    }
  }),
});

http.route({
  path: "/api/messages/threads",
  method: "OPTIONS",
  handler: corsHandler,
});

// ─── Activities: Log ─────────────────────────────────────────────────────────

http.route({
  path: "/api/activities",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const authErr = requireAuth(request);
    if (authErr) return errorResponse(authErr, 401, request);
    try {
      const body = await request.json();
      const {
        projectId,
        agentId,
        agentName,
        entityType,
        entityId,
        action,
        details,
      } = body;

      if (!entityType || !action) {
        return errorResponse(
          "projectId, entityType, and action are required",
          400,
          request
        );
      }
      const projCheck = validateProjectId(projectId);
      if (!projCheck.valid) return errorResponse(projCheck.error, 403, request);

      const activityId = await ctx.runMutation(
        internal.activities.internalLog,
        {
          projectId,
          agentId,
          agentName,
          entityType,
          entityId,
          action,
          details,
        }
      );

      return jsonResponse({ id: activityId }, 201, request);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Internal error";
      return errorResponse(message, 500, request);
    }
  }),
});

http.route({
  path: "/api/activities",
  method: "OPTIONS",
  handler: corsHandler,
});

// ─── Activities: List ────────────────────────────────────────────────────────

http.route({
  path: "/api/activities",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const authErr = requireAuth(request);
    if (authErr) return errorResponse(authErr, 401, request);
    try {
      const url = new URL(request.url);
      const projectId = url.searchParams.get("projectId");
      const limitParam = url.searchParams.get("limit");

      const projCheck = validateProjectId(projectId);
      if (!projCheck.valid) return errorResponse(projCheck.error, 403, request);

      const raw = limitParam ? parseInt(limitParam, 10) : 50;
      const limit = Math.min(Math.max(Number.isFinite(raw) ? raw : 50, 1), 500);

      const activities = await ctx.runQuery(
        internal.activities.internalListRecent,
        { projectId: projCheck.id, limit }
      );

      return jsonResponse(activities, 200, request);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Internal error";
      return errorResponse(message, 500, request);
    }
  }),
});

// ─── Notifications: Get Undelivered ──────────────────────────────────────────

http.route({
  path: "/api/notifications",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const authErr = requireAuth(request);
    if (authErr) return errorResponse(authErr, 401, request);
    try {
      const url = new URL(request.url);
      const projectId = url.searchParams.get("projectId");
      const targetAgentId = url.searchParams.get("agentId");

      const projCheck = validateProjectId(projectId);
      if (!projCheck.valid) return errorResponse(projCheck.error, 403, request);

      // If agentId provided, get undelivered for that agent only
      // Otherwise, get all undelivered (used by notification daemon)
      const notifications = targetAgentId
        ? await ctx.runQuery(
            internal.notifications.internalGetUndelivered,
            { projectId: projCheck.id, targetAgentId }
          )
        : await ctx.runQuery(
            internal.notifications.internalGetAllUndelivered,
            { projectId: projCheck.id }
          );

      return jsonResponse(notifications, 200, request);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Internal error";
      return errorResponse(message, 500, request);
    }
  }),
});

http.route({
  path: "/api/notifications",
  method: "OPTIONS",
  handler: corsHandler,
});

// ─── Notifications: Mark Delivered ───────────────────────────────────────────

http.route({
  path: "/api/notifications/delivered",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const authErr = requireAuth(request);
    if (authErr) return errorResponse(authErr, 401, request);
    try {
      const body = await request.json();
      const { id } = body;

      if (!id) {
        return errorResponse("id is required", 400, request);
      }

      await ctx.runMutation(internal.notifications.internalMarkDelivered, {
        id: id as Id<"notifications">,
      });

      return jsonResponse({ ok: true }, 200, request);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Internal error";
      return errorResponse(message, 500, request);
    }
  }),
});

http.route({
  path: "/api/notifications/delivered",
  method: "OPTIONS",
  handler: corsHandler,
});

export default http;
