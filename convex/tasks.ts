import { query, mutation, internalQuery, internalMutation } from "./_generated/server";
import { v } from "convex/values";

// ─── Queries ─────────────────────────────────────────────────────────────────

export const list = query({
  args: { projectId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("tasks")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))
      .collect();
  },
});

export const listByStatus = query({
  args: {
    projectId: v.string(),
    status: v.union(
      v.literal("backlog"),
      v.literal("todo"),
      v.literal("in_progress"),
      v.literal("review"),
      v.literal("done"),
      v.literal("cancelled")
    ),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("tasks")
      .withIndex("by_status", (q) =>
        q.eq("projectId", args.projectId).eq("status", args.status)
      )
      .collect();
  },
});

export const listByAgent = query({
  args: {
    projectId: v.string(),
    agentId: v.string(),
  },
  handler: async (ctx, args) => {
    const tasks = await ctx.db
      .query("tasks")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))
      .collect();

    return tasks.filter((t) => t.assignedAgentIds.includes(args.agentId));
  },
});

export const get = query({
  args: { id: v.id("tasks") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

// ─── Internal Queries (for HTTP actions) ─────────────────────────────────────

export const internalList = internalQuery({
  args: { projectId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("tasks")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))
      .collect();
  },
});

export const internalGet = internalQuery({
  args: { id: v.id("tasks") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

// ─── Transition Rules ────────────────────────────────────────────────────────

// Defines which status transitions are allowed.
// Key rule: tasks MUST go through "review" before reaching "done".
const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  backlog: ["todo", "cancelled"],
  todo: ["in_progress", "backlog", "cancelled"],
  in_progress: ["review", "todo", "cancelled"],
  review: ["done", "in_progress", "cancelled"], // done only via review
  done: ["in_progress"], // re-open
  cancelled: ["backlog"], // resurrect
};

function validateTransition(from: string, to: string): string | null {
  if (from === to) return null; // no-op is fine
  const allowed = ALLOWED_TRANSITIONS[from];
  if (!allowed || !allowed.includes(to)) {
    return `Cannot transition from "${from}" to "${to}". Allowed: ${(allowed ?? []).join(", ")}`;
  }
  return null;
}

// ─── Mutations ───────────────────────────────────────────────────────────────

export const create = mutation({
  args: {
    projectId: v.string(),
    title: v.string(),
    description: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal("backlog"),
        v.literal("todo"),
        v.literal("in_progress"),
        v.literal("review"),
        v.literal("done"),
        v.literal("cancelled")
      )
    ),
    priority: v.union(
      v.literal("critical"),
      v.literal("high"),
      v.literal("medium"),
      v.literal("low")
    ),
    assignedAgentIds: v.optional(v.array(v.string())),
    labels: v.optional(v.array(v.string())),
    storyPoints: v.optional(v.number()),
    createdBy: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("tasks", {
      projectId: args.projectId,
      title: args.title,
      description: args.description,
      status: args.status ?? "backlog",
      priority: args.priority,
      assignedAgentIds: args.assignedAgentIds ?? [],
      labels: args.labels ?? [],
      storyPoints: args.storyPoints,
      createdBy: args.createdBy,
    });
  },
});

export const update = mutation({
  args: {
    id: v.id("tasks"),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    priority: v.optional(
      v.union(
        v.literal("critical"),
        v.literal("high"),
        v.literal("medium"),
        v.literal("low")
      )
    ),
    labels: v.optional(v.array(v.string())),
    storyPoints: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { id, ...fields } = args;
    const task = await ctx.db.get(id);
    if (!task) {
      throw new Error(`Task not found: ${id}`);
    }

    const patch: Record<string, unknown> = {};
    if (fields.title !== undefined) patch.title = fields.title;
    if (fields.description !== undefined) patch.description = fields.description;
    if (fields.priority !== undefined) patch.priority = fields.priority;
    if (fields.labels !== undefined) patch.labels = fields.labels;
    if (fields.storyPoints !== undefined) patch.storyPoints = fields.storyPoints;

    if (Object.keys(patch).length > 0) {
      await ctx.db.patch(id, patch);
    }
  },
});

export const transition = mutation({
  args: {
    id: v.id("tasks"),
    status: v.union(
      v.literal("backlog"),
      v.literal("todo"),
      v.literal("in_progress"),
      v.literal("review"),
      v.literal("done"),
      v.literal("cancelled")
    ),
  },
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.id);
    if (!task) {
      throw new Error(`Task not found: ${args.id}`);
    }

    const err = validateTransition(task.status, args.status);
    if (err) throw new Error(err);

    const now = Date.now();
    const patch: Record<string, unknown> = { status: args.status };

    if (args.status === "in_progress" && !task.startedAt) {
      patch.startedAt = now;
    }
    if (args.status === "in_progress") {
      // Clear review fields when sent back for rework
      patch.reviewedBy = undefined;
      patch.reviewNote = undefined;
    }

    if (args.status === "done" || args.status === "cancelled") {
      patch.completedAt = now;
    } else if (task.completedAt) {
      patch.completedAt = undefined;
    }

    await ctx.db.patch(args.id, patch);
  },
});

export const review = mutation({
  args: {
    id: v.id("tasks"),
    approved: v.boolean(),
    reviewerId: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.id);
    if (!task) {
      throw new Error(`Task not found: ${args.id}`);
    }
    if (task.status !== "review") {
      throw new Error(`Task must be in "review" status to approve/reject (current: "${task.status}")`);
    }

    const now = Date.now();
    if (args.approved) {
      await ctx.db.patch(args.id, {
        status: "done",
        completedAt: now,
        reviewedBy: args.reviewerId,
        reviewNote: args.note,
      });
    } else {
      await ctx.db.patch(args.id, {
        status: "in_progress",
        reviewedBy: args.reviewerId,
        reviewNote: args.note ?? "Rejected — needs rework",
        completedAt: undefined,
      });
    }
  },
});

export const assign = mutation({
  args: {
    id: v.id("tasks"),
    assignedAgentIds: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.id);
    if (!task) {
      throw new Error(`Task not found: ${args.id}`);
    }

    await ctx.db.patch(args.id, {
      assignedAgentIds: args.assignedAgentIds,
    });
  },
});

// ─── Internal Mutations (for HTTP actions) ───────────────────────────────────

export const internalCreate = internalMutation({
  args: {
    projectId: v.string(),
    title: v.string(),
    description: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal("backlog"),
        v.literal("todo"),
        v.literal("in_progress"),
        v.literal("review"),
        v.literal("done"),
        v.literal("cancelled")
      )
    ),
    priority: v.union(
      v.literal("critical"),
      v.literal("high"),
      v.literal("medium"),
      v.literal("low")
    ),
    assignedAgentIds: v.optional(v.array(v.string())),
    labels: v.optional(v.array(v.string())),
    storyPoints: v.optional(v.number()),
    createdBy: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("tasks", {
      projectId: args.projectId,
      title: args.title,
      description: args.description,
      status: args.status ?? "backlog",
      priority: args.priority,
      assignedAgentIds: args.assignedAgentIds ?? [],
      labels: args.labels ?? [],
      storyPoints: args.storyPoints,
      createdBy: args.createdBy,
    });
  },
});

export const internalTransition = internalMutation({
  args: {
    id: v.id("tasks"),
    status: v.union(
      v.literal("backlog"),
      v.literal("todo"),
      v.literal("in_progress"),
      v.literal("review"),
      v.literal("done"),
      v.literal("cancelled")
    ),
  },
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.id);
    if (!task) {
      throw new Error(`Task not found: ${args.id}`);
    }

    const err = validateTransition(task.status, args.status);
    if (err) throw new Error(err);

    const now = Date.now();
    const patch: Record<string, unknown> = { status: args.status };

    if (args.status === "in_progress" && !task.startedAt) {
      patch.startedAt = now;
    }
    if (args.status === "in_progress") {
      patch.reviewedBy = undefined;
      patch.reviewNote = undefined;
    }

    if (args.status === "done" || args.status === "cancelled") {
      patch.completedAt = now;
    } else if (task.completedAt) {
      patch.completedAt = undefined;
    }

    await ctx.db.patch(args.id, patch);
  },
});

export const internalReview = internalMutation({
  args: {
    id: v.id("tasks"),
    approved: v.boolean(),
    reviewerId: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.id);
    if (!task) {
      throw new Error(`Task not found: ${args.id}`);
    }
    if (task.status !== "review") {
      throw new Error(`Task must be in "review" status to approve/reject (current: "${task.status}")`);
    }

    const now = Date.now();
    if (args.approved) {
      await ctx.db.patch(args.id, {
        status: "done",
        completedAt: now,
        reviewedBy: args.reviewerId,
        reviewNote: args.note,
      });
    } else {
      await ctx.db.patch(args.id, {
        status: "in_progress",
        reviewedBy: args.reviewerId,
        reviewNote: args.note ?? "Rejected — needs rework",
        completedAt: undefined,
      });
    }
  },
});
