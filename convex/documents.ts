import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

// ─── Queries ─────────────────────────────────────────────────────────────────

export const list = query({
  args: { projectId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("documents")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))
      .collect();
  },
});

export const listByTask = query({
  args: { attachedTaskId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("documents")
      .withIndex("by_attachedTaskId", (q) =>
        q.eq("attachedTaskId", args.attachedTaskId)
      )
      .collect();
  },
});

export const get = query({
  args: { id: v.id("documents") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

// ─── Mutations ───────────────────────────────────────────────────────────────

export const create = mutation({
  args: {
    projectId: v.string(),
    title: v.string(),
    content: v.string(),
    type: v.union(
      v.literal("deliverable"),
      v.literal("research"),
      v.literal("protocol"),
      v.literal("note")
    ),
    attachedTaskId: v.optional(v.string()),
    authorAgentId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("documents", {
      projectId: args.projectId,
      title: args.title,
      content: args.content,
      type: args.type,
      attachedTaskId: args.attachedTaskId,
      authorAgentId: args.authorAgentId,
      version: 1,
    });
  },
});

export const update = mutation({
  args: {
    id: v.id("documents"),
    title: v.optional(v.string()),
    content: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const doc = await ctx.db.get(args.id);
    if (!doc) {
      throw new Error(`Document not found: ${args.id}`);
    }

    const patch: Record<string, unknown> = {
      version: doc.version + 1,
    };
    if (args.title !== undefined) patch.title = args.title;
    if (args.content !== undefined) patch.content = args.content;

    await ctx.db.patch(args.id, patch);
  },
});

export const attach = mutation({
  args: {
    id: v.id("documents"),
    attachedTaskId: v.string(),
  },
  handler: async (ctx, args) => {
    const doc = await ctx.db.get(args.id);
    if (!doc) {
      throw new Error(`Document not found: ${args.id}`);
    }

    await ctx.db.patch(args.id, {
      attachedTaskId: args.attachedTaskId,
    });
  },
});
