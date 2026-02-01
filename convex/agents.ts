import { query, mutation, internalQuery, internalMutation } from "./_generated/server";
import { v } from "convex/values";

// ─── Queries ─────────────────────────────────────────────────────────────────

export const list = query({
  args: { projectId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("agents")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))
      .collect();
  },
});

export const get = query({
  args: { agentId: v.string() },
  handler: async (ctx, args) => {
    const results = await ctx.db
      .query("agents")
      .withIndex("by_agentId", (q) => q.eq("agentId", args.agentId))
      .first();
    return results;
  },
});

export const getBySessionKey = query({
  args: { sessionKey: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("agents")
      .withIndex("by_sessionKey", (q) => q.eq("sessionKey", args.sessionKey))
      .first();
  },
});

// ─── Internal Queries (for HTTP actions) ─────────────────────────────────────

export const internalGet = internalQuery({
  args: { agentId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("agents")
      .withIndex("by_agentId", (q) => q.eq("agentId", args.agentId))
      .first();
  },
});

// ─── Mutations ───────────────────────────────────────────────────────────────

export const register = mutation({
  args: {
    projectId: v.string(),
    agentId: v.string(),
    name: v.string(),
    role: v.union(
      v.literal("coding"),
      v.literal("research"),
      v.literal("marketing"),
      v.literal("overseer"),
      v.literal("pm"),
      v.literal("analyst"),
      v.literal("content")
    ),
    level: v.union(
      v.literal("intern"),
      v.literal("specialist"),
      v.literal("lead")
    ),
    sessionKey: v.string(),
    isRemote: v.boolean(),
    avatarSeed: v.optional(v.string()),
    meta: v.optional(v.record(v.string(), v.string())),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("agents")
      .withIndex("by_agentId", (q) => q.eq("agentId", args.agentId))
      .first();

    const now = Date.now();

    if (existing) {
      await ctx.db.patch(existing._id, {
        name: args.name,
        role: args.role,
        level: args.level,
        sessionKey: args.sessionKey,
        isRemote: args.isRemote,
        status: "idle" as const,
        lastSeen: now,
        avatarSeed: args.avatarSeed,
        meta: args.meta,
      });
      return existing._id;
    }

    return await ctx.db.insert("agents", {
      projectId: args.projectId,
      agentId: args.agentId,
      name: args.name,
      role: args.role,
      level: args.level,
      status: "idle",
      sessionKey: args.sessionKey,
      isRemote: args.isRemote,
      lastSeen: now,
      avatarSeed: args.avatarSeed,
      meta: args.meta,
    });
  },
});

export const updateStatus = mutation({
  args: {
    agentId: v.string(),
    status: v.union(
      v.literal("idle"),
      v.literal("running"),
      v.literal("error"),
      v.literal("offline")
    ),
  },
  handler: async (ctx, args) => {
    const agent = await ctx.db
      .query("agents")
      .withIndex("by_agentId", (q) => q.eq("agentId", args.agentId))
      .first();

    if (!agent) {
      throw new Error(`Agent not found: ${args.agentId}`);
    }

    await ctx.db.patch(agent._id, {
      status: args.status,
      lastSeen: Date.now(),
    });
  },
});

export const heartbeat = mutation({
  args: {
    agentId: v.string(),
    status: v.optional(
      v.union(
        v.literal("idle"),
        v.literal("running"),
        v.literal("error"),
        v.literal("offline")
      )
    ),
  },
  handler: async (ctx, args) => {
    const agent = await ctx.db
      .query("agents")
      .withIndex("by_agentId", (q) => q.eq("agentId", args.agentId))
      .first();

    if (!agent) {
      throw new Error(`Agent not found: ${args.agentId}`);
    }

    const patch: { lastSeen: number; status?: "idle" | "running" | "error" | "offline" } = {
      lastSeen: Date.now(),
    };
    if (args.status) {
      patch.status = args.status;
    }

    await ctx.db.patch(agent._id, patch);
  },
});

export const promote = mutation({
  args: {
    agentId: v.string(),
    level: v.union(
      v.literal("intern"),
      v.literal("specialist"),
      v.literal("lead")
    ),
  },
  handler: async (ctx, args) => {
    const agent = await ctx.db
      .query("agents")
      .withIndex("by_agentId", (q) => q.eq("agentId", args.agentId))
      .first();

    if (!agent) {
      throw new Error(`Agent not found: ${args.agentId}`);
    }

    await ctx.db.patch(agent._id, { level: args.level });
  },
});

// ─── Internal Mutations (for HTTP actions) ───────────────────────────────────

export const internalRegister = internalMutation({
  args: {
    projectId: v.string(),
    agentId: v.string(),
    name: v.string(),
    role: v.union(
      v.literal("coding"),
      v.literal("research"),
      v.literal("marketing"),
      v.literal("overseer"),
      v.literal("pm"),
      v.literal("analyst"),
      v.literal("content")
    ),
    level: v.union(
      v.literal("intern"),
      v.literal("specialist"),
      v.literal("lead")
    ),
    sessionKey: v.string(),
    isRemote: v.boolean(),
    avatarSeed: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("agents")
      .withIndex("by_agentId", (q) => q.eq("agentId", args.agentId))
      .first();

    const now = Date.now();

    if (existing) {
      await ctx.db.patch(existing._id, {
        name: args.name,
        role: args.role,
        level: args.level,
        sessionKey: args.sessionKey,
        isRemote: args.isRemote,
        status: "idle" as const,
        lastSeen: now,
        avatarSeed: args.avatarSeed,
      });
      return existing._id;
    }

    return await ctx.db.insert("agents", {
      projectId: args.projectId,
      agentId: args.agentId,
      name: args.name,
      role: args.role,
      level: args.level,
      status: "idle",
      sessionKey: args.sessionKey,
      isRemote: args.isRemote,
      lastSeen: now,
      avatarSeed: args.avatarSeed,
    });
  },
});

export const internalHeartbeat = internalMutation({
  args: {
    agentId: v.string(),
    status: v.optional(
      v.union(
        v.literal("idle"),
        v.literal("running"),
        v.literal("error"),
        v.literal("offline")
      )
    ),
  },
  handler: async (ctx, args) => {
    const agent = await ctx.db
      .query("agents")
      .withIndex("by_agentId", (q) => q.eq("agentId", args.agentId))
      .first();

    if (!agent) {
      throw new Error(`Agent not found: ${args.agentId}`);
    }

    const patch: { lastSeen: number; status?: "idle" | "running" | "error" | "offline" } = {
      lastSeen: Date.now(),
    };
    if (args.status) {
      patch.status = args.status;
    }

    await ctx.db.patch(agent._id, patch);
  },
});

export const internalUpdateStatus = internalMutation({
  args: {
    agentId: v.string(),
    status: v.union(
      v.literal("idle"),
      v.literal("running"),
      v.literal("error"),
      v.literal("offline")
    ),
  },
  handler: async (ctx, args) => {
    const agent = await ctx.db
      .query("agents")
      .withIndex("by_agentId", (q) => q.eq("agentId", args.agentId))
      .first();

    if (!agent) {
      throw new Error(`Agent not found: ${args.agentId}`);
    }

    await ctx.db.patch(agent._id, {
      status: args.status,
      lastSeen: Date.now(),
    });
  },
});
