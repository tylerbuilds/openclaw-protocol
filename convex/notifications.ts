import { query, mutation, internalQuery, internalMutation } from "./_generated/server";
import { v } from "convex/values";

// ─── Queries ─────────────────────────────────────────────────────────────────

export const getUnread = query({
  args: {
    projectId: v.string(),
    targetAgentId: v.string(),
  },
  handler: async (ctx, args) => {
    const notifications = await ctx.db
      .query("notifications")
      .withIndex("by_targetAgentId", (q) =>
        q
          .eq("projectId", args.projectId)
          .eq("targetAgentId", args.targetAgentId)
      )
      .collect();

    return notifications.filter((n) => !n.read);
  },
});

export const getUndelivered = query({
  args: { projectId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("notifications")
      .withIndex("by_delivered", (q) =>
        q.eq("projectId", args.projectId).eq("delivered", false)
      )
      .collect();
  },
});

export const listAll = query({
  args: {
    projectId: v.string(),
    targetAgentId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 100;
    return await ctx.db
      .query("notifications")
      .withIndex("by_targetAgentId", (q) =>
        q
          .eq("projectId", args.projectId)
          .eq("targetAgentId", args.targetAgentId)
      )
      .order("desc")
      .take(limit);
  },
});

// ─── Internal Queries (for HTTP actions) ─────────────────────────────────────

export const internalGetUndelivered = internalQuery({
  args: {
    projectId: v.string(),
    targetAgentId: v.string(),
  },
  handler: async (ctx, args) => {
    const notifications = await ctx.db
      .query("notifications")
      .withIndex("by_targetAgentId", (q) =>
        q
          .eq("projectId", args.projectId)
          .eq("targetAgentId", args.targetAgentId)
      )
      .collect();

    return notifications.filter((n) => !n.delivered);
  },
});

export const internalGetAllUndelivered = internalQuery({
  args: {
    projectId: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("notifications")
      .withIndex("by_delivered", (q) =>
        q.eq("projectId", args.projectId).eq("delivered", false)
      )
      .collect();
  },
});

// ─── Mutations ───────────────────────────────────────────────────────────────

export const create = mutation({
  args: {
    projectId: v.string(),
    targetAgentId: v.string(),
    type: v.union(
      v.literal("mention"),
      v.literal("assign"),
      v.literal("comment"),
      v.literal("status_change"),
      v.literal("system")
    ),
    sourceAgentId: v.optional(v.string()),
    referenceId: v.optional(v.string()),
    referenceType: v.optional(v.string()),
    message: v.string(),
    threadId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("notifications", {
      projectId: args.projectId,
      targetAgentId: args.targetAgentId,
      type: args.type,
      sourceAgentId: args.sourceAgentId,
      referenceId: args.referenceId,
      referenceType: args.referenceType,
      message: args.message,
      read: false,
      delivered: false,
      threadId: args.threadId,
    });
  },
});

export const markRead = mutation({
  args: { id: v.id("notifications") },
  handler: async (ctx, args) => {
    const notification = await ctx.db.get(args.id);
    if (!notification) {
      throw new Error(`Notification not found: ${args.id}`);
    }
    await ctx.db.patch(args.id, { read: true });
  },
});

export const markDelivered = mutation({
  args: { id: v.id("notifications") },
  handler: async (ctx, args) => {
    const notification = await ctx.db.get(args.id);
    if (!notification) {
      throw new Error(`Notification not found: ${args.id}`);
    }
    await ctx.db.patch(args.id, { delivered: true });
  },
});

export const markAllRead = mutation({
  args: {
    projectId: v.string(),
    targetAgentId: v.string(),
  },
  handler: async (ctx, args) => {
    const notifications = await ctx.db
      .query("notifications")
      .withIndex("by_targetAgentId", (q) =>
        q
          .eq("projectId", args.projectId)
          .eq("targetAgentId", args.targetAgentId)
      )
      .collect();

    const unread = notifications.filter((n) => !n.read);
    for (const n of unread) {
      await ctx.db.patch(n._id, { read: true });
    }

    return { marked: unread.length };
  },
});

// ─── Internal Mutations (for HTTP actions) ───────────────────────────────────

export const internalMarkDelivered = internalMutation({
  args: { id: v.id("notifications") },
  handler: async (ctx, args) => {
    const notification = await ctx.db.get(args.id);
    if (!notification) {
      throw new Error(`Notification not found: ${args.id}`);
    }
    await ctx.db.patch(args.id, { delivered: true });
  },
});
