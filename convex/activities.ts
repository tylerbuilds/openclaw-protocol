import { query, mutation, internalQuery, internalMutation } from "./_generated/server";
import { v } from "convex/values";

// ─── Queries ─────────────────────────────────────────────────────────────────

export const listRecent = query({
  args: {
    projectId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 50;
    return await ctx.db
      .query("activities")
      .withIndex("by_timestamp", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .take(limit);
  },
});

export const listByAgent = query({
  args: {
    projectId: v.string(),
    agentId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 50;
    const activities = await ctx.db
      .query("activities")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .collect();

    return activities
      .filter((a) => a.agentId === args.agentId)
      .slice(0, limit);
  },
});

// ─── Internal Queries (for HTTP actions) ─────────────────────────────────────

export const internalListRecent = internalQuery({
  args: {
    projectId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 50;
    return await ctx.db
      .query("activities")
      .withIndex("by_timestamp", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .take(limit);
  },
});

// ─── Mutations ───────────────────────────────────────────────────────────────

export const log = mutation({
  args: {
    projectId: v.string(),
    agentId: v.optional(v.string()),
    agentName: v.optional(v.string()),
    entityType: v.union(
      v.literal("task"),
      v.literal("message"),
      v.literal("document"),
      v.literal("agent"),
      v.literal("system")
    ),
    entityId: v.optional(v.string()),
    action: v.string(),
    details: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("activities", {
      projectId: args.projectId,
      agentId: args.agentId,
      agentName: args.agentName,
      entityType: args.entityType,
      entityId: args.entityId,
      action: args.action,
      details: args.details,
      timestamp: Date.now(),
    });
  },
});

// ─── Internal Mutations (for HTTP actions) ───────────────────────────────────

export const internalLog = internalMutation({
  args: {
    projectId: v.string(),
    agentId: v.optional(v.string()),
    agentName: v.optional(v.string()),
    entityType: v.union(
      v.literal("task"),
      v.literal("message"),
      v.literal("document"),
      v.literal("agent"),
      v.literal("system")
    ),
    entityId: v.optional(v.string()),
    action: v.string(),
    details: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("activities", {
      projectId: args.projectId,
      agentId: args.agentId,
      agentName: args.agentName,
      entityType: args.entityType,
      entityId: args.entityId,
      action: args.action,
      details: args.details,
      timestamp: Date.now(),
    });
  },
});
