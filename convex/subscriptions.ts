import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

// ─── Queries ─────────────────────────────────────────────────────────────────

export const getSubscribers = query({
  args: { threadId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("subscriptions")
      .withIndex("by_threadId", (q) => q.eq("threadId", args.threadId))
      .collect();
  },
});

export const isSubscribed = query({
  args: {
    agentId: v.string(),
    threadId: v.string(),
  },
  handler: async (ctx, args) => {
    const subs = await ctx.db
      .query("subscriptions")
      .withIndex("by_agentId", (q) => q.eq("agentId", args.agentId))
      .collect();

    return subs.some((s) => s.threadId === args.threadId);
  },
});

// ─── Mutations ───────────────────────────────────────────────────────────────

export const subscribe = mutation({
  args: {
    projectId: v.string(),
    agentId: v.string(),
    threadId: v.string(),
  },
  handler: async (ctx, args) => {
    // Check for existing subscription to avoid duplicates
    const existing = await ctx.db
      .query("subscriptions")
      .withIndex("by_agentId", (q) => q.eq("agentId", args.agentId))
      .collect();

    const alreadySubscribed = existing.some(
      (s) => s.threadId === args.threadId
    );

    if (alreadySubscribed) {
      return null;
    }

    return await ctx.db.insert("subscriptions", {
      projectId: args.projectId,
      agentId: args.agentId,
      threadId: args.threadId,
    });
  },
});

export const unsubscribe = mutation({
  args: {
    agentId: v.string(),
    threadId: v.string(),
  },
  handler: async (ctx, args) => {
    const subs = await ctx.db
      .query("subscriptions")
      .withIndex("by_agentId", (q) => q.eq("agentId", args.agentId))
      .collect();

    const sub = subs.find((s) => s.threadId === args.threadId);
    if (sub) {
      await ctx.db.delete(sub._id);
      return true;
    }
    return false;
  },
});
