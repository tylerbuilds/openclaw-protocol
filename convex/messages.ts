import { query, mutation, internalQuery, internalMutation } from "./_generated/server";
import { v } from "convex/values";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function extractMentions(content: string): string[] {
  const regex = /@(\w[\w-]*)/g;
  const mentions: string[] = [];
  let match;
  while ((match = regex.exec(content)) !== null) {
    mentions.push(match[1]);
  }
  return [...new Set(mentions)];
}

// ─── Queries ─────────────────────────────────────────────────────────────────

export const listByTask = query({
  args: { taskId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("messages")
      .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
      .collect();
  },
});

export const listByThread = query({
  args: { threadId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("messages")
      .withIndex("by_threadId", (q) => q.eq("threadId", args.threadId))
      .collect();
  },
});

export const listRecent = query({
  args: {
    projectId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 50;
    return await ctx.db
      .query("messages")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .take(limit);
  },
});

export const getForAgent = query({
  args: {
    projectId: v.string(),
    agentId: v.string(),
  },
  handler: async (ctx, args) => {
    const messages = await ctx.db
      .query("messages")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))
      .collect();

    return messages.filter(
      (m) =>
        !m.read &&
        (m.mentions.includes(args.agentId) || m.taskId !== undefined)
    );
  },
});

// ─── Channel & DM Queries ───────────────────────────────────────────────────

/**
 * List workspace channel messages (threadId = "channel").
 * Returns latest N messages in desc order (newest first).
 */
export const listChannel = query({
  args: {
    projectId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 100;
    return await ctx.db
      .query("messages")
      .withIndex("by_threadId", (q) => q.eq("threadId", "channel"))
      .order("desc")
      .filter((q) => q.eq(q.field("projectId"), args.projectId))
      .take(limit);
  },
});

/**
 * List messages in a specific DM thread.
 * threadId format: "dm:{agentA}:{agentB}" (alphabetically sorted).
 */
export const listDM = query({
  args: {
    threadId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 100;
    return await ctx.db
      .query("messages")
      .withIndex("by_threadId", (q) => q.eq("threadId", args.threadId))
      .order("desc")
      .take(limit);
  },
});

/**
 * Build a canonical DM threadId from two agent IDs (alphabetical sort).
 */
export function buildDMThreadId(agentA: string, agentB: string): string {
  const sorted = [agentA, agentB].sort();
  return `dm:${sorted[0]}:${sorted[1]}`;
}

/**
 * List distinct DM threads an agent participates in, with latest message preview.
 */
export const listDMThreads = query({
  args: {
    projectId: v.string(),
    agentId: v.string(),
  },
  handler: async (ctx, args) => {
    // Get all messages in this project that are DM threads involving this agent
    const allMessages = await ctx.db
      .query("messages")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .collect();

    // Filter to DM threads involving this agent
    const dmPrefix = "dm:";
    const threadMap = new Map<
      string,
      { threadId: string; lastMessage: string; lastFrom: string; lastAt: number; otherAgentId: string }
    >();

    for (const msg of allMessages) {
      if (!msg.threadId?.startsWith(dmPrefix)) continue;
      // Check if this agent is a participant in the DM
      const parts = msg.threadId.slice(dmPrefix.length).split(":");
      if (parts.length !== 2) continue;
      if (!parts.includes(args.agentId)) continue;

      if (!threadMap.has(msg.threadId)) {
        const otherAgentId = parts[0] === args.agentId ? parts[1] : parts[0];
        threadMap.set(msg.threadId, {
          threadId: msg.threadId,
          lastMessage: msg.content.slice(0, 100),
          lastFrom: msg.fromAgentName,
          lastAt: msg._creationTime,
          otherAgentId,
        });
      }
    }

    return [...threadMap.values()];
  },
});

// ─── Internal Queries (for HTTP actions) ─────────────────────────────────────

export const internalListChannel = internalQuery({
  args: {
    projectId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 100;
    return await ctx.db
      .query("messages")
      .withIndex("by_threadId", (q) => q.eq("threadId", "channel"))
      .order("desc")
      .filter((q) => q.eq(q.field("projectId"), args.projectId))
      .take(limit);
  },
});

export const internalListDM = internalQuery({
  args: {
    threadId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit ?? 100;
    return await ctx.db
      .query("messages")
      .withIndex("by_threadId", (q) => q.eq("threadId", args.threadId))
      .order("desc")
      .take(limit);
  },
});

export const internalListDMThreads = internalQuery({
  args: {
    projectId: v.string(),
    agentId: v.string(),
  },
  handler: async (ctx, args) => {
    const allMessages = await ctx.db
      .query("messages")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .collect();

    const dmPrefix = "dm:";
    const threadMap = new Map<
      string,
      { threadId: string; lastMessage: string; lastFrom: string; lastAt: number; otherAgentId: string }
    >();

    for (const msg of allMessages) {
      if (!msg.threadId?.startsWith(dmPrefix)) continue;
      const parts = msg.threadId.slice(dmPrefix.length).split(":");
      if (parts.length !== 2) continue;
      if (!parts.includes(args.agentId)) continue;

      if (!threadMap.has(msg.threadId)) {
        const otherAgentId = parts[0] === args.agentId ? parts[1] : parts[0];
        threadMap.set(msg.threadId, {
          threadId: msg.threadId,
          lastMessage: msg.content.slice(0, 100),
          lastFrom: msg.fromAgentName,
          lastAt: msg._creationTime,
          otherAgentId,
        });
      }
    }

    return [...threadMap.values()];
  },
});

export const internalListByTask = internalQuery({
  args: { taskId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("messages")
      .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
      .collect();
  },
});

export const internalGetForAgent = internalQuery({
  args: {
    projectId: v.string(),
    agentId: v.string(),
  },
  handler: async (ctx, args) => {
    const messages = await ctx.db
      .query("messages")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))
      .collect();

    return messages.filter(
      (m) =>
        !m.read &&
        (m.mentions.includes(args.agentId) || m.taskId !== undefined)
    );
  },
});

// ─── Constants ──────────────────────────────────────────────────────────────

const MAX_CONTENT_LENGTH = 10_000;

// ─── Mutations ───────────────────────────────────────────────────────────────

export const send = mutation({
  args: {
    projectId: v.string(),
    taskId: v.optional(v.string()),
    threadId: v.optional(v.string()),
    fromAgentId: v.string(),
    fromAgentName: v.string(),
    authorType: v.union(v.literal("agent"), v.literal("user")),
    content: v.string(),
  },
  handler: async (ctx, args) => {
    if (args.content.length > MAX_CONTENT_LENGTH) {
      throw new Error(`Content exceeds ${MAX_CONTENT_LENGTH} character limit`);
    }

    // Verify agent exists (H3: agent identity check)
    if (args.authorType === "agent") {
      const sender = await ctx.db
        .query("agents")
        .withIndex("by_agentId", (q) => q.eq("agentId", args.fromAgentId))
        .first();
      if (!sender) {
        throw new Error(`Agent not found: ${args.fromAgentId}`);
      }
    }

    const mentions = extractMentions(args.content);
    const effectiveThreadId = args.threadId ?? args.taskId;

    // Insert the message
    const messageId = await ctx.db.insert("messages", {
      projectId: args.projectId,
      taskId: args.taskId,
      threadId: args.threadId,
      fromAgentId: args.fromAgentId,
      fromAgentName: args.fromAgentName,
      authorType: args.authorType,
      content: args.content,
      mentions,
      read: false,
    });

    // Auto-subscribe sender to thread
    if (effectiveThreadId) {
      const existingSubs = await ctx.db
        .query("subscriptions")
        .withIndex("by_agentId", (q) => q.eq("agentId", args.fromAgentId))
        .collect();
      const alreadySubscribed = existingSubs.some(
        (s) => s.threadId === effectiveThreadId
      );
      if (!alreadySubscribed) {
        await ctx.db.insert("subscriptions", {
          projectId: args.projectId,
          agentId: args.fromAgentId,
          threadId: effectiveThreadId,
        });
      }
    }

    // Resolve mentioned agents and create notifications
    if (mentions.length > 0) {
      const allAgents = await ctx.db
        .query("agents")
        .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))
        .collect();

      const isAllMention = mentions.some((m) => m.toLowerCase() === "all");
      const targetAgents = isAllMention
        ? allAgents.filter((a) => a.agentId !== args.fromAgentId)
        : allAgents.filter(
            (a) =>
              a.agentId !== args.fromAgentId &&
              mentions.some(
                (m) =>
                  m.toLowerCase() === a.name.toLowerCase() ||
                  m.toLowerCase() === a.agentId.toLowerCase()
              )
          );

      for (const agent of targetAgents) {
        await ctx.db.insert("notifications", {
          projectId: args.projectId,
          targetAgentId: agent.agentId,
          type: "mention",
          sourceAgentId: args.fromAgentId,
          referenceId: args.taskId,
          referenceType: args.taskId ? "task" : undefined,
          message: `@${args.fromAgentName} mentioned you: ${args.content.slice(0, 200)}`,
          read: false,
          delivered: false,
          threadId: effectiveThreadId,
        });
      }
    }

    // Notify thread subscribers (except sender and already-mentioned agents)
    if (effectiveThreadId) {
      const subscribers = await ctx.db
        .query("subscriptions")
        .withIndex("by_threadId", (q) => q.eq("threadId", effectiveThreadId))
        .collect();

      // Build agent lookup map once instead of querying per subscriber (N+1 fix)
      const subAgentIds = subscribers
        .filter((s) => s.agentId !== args.fromAgentId)
        .map((s) => s.agentId);
      const agentMap = new Map<string, { name: string; agentId: string }>();
      for (const id of subAgentIds) {
        if (!agentMap.has(id)) {
          const agent = await ctx.db
            .query("agents")
            .withIndex("by_agentId", (q) => q.eq("agentId", id))
            .first();
          if (agent) agentMap.set(id, agent);
        }
      }

      const mentionedLower = new Set(mentions.map((m) => m.toLowerCase()));
      for (const sub of subscribers) {
        if (sub.agentId === args.fromAgentId) continue;
        const agent = agentMap.get(sub.agentId);
        if (
          agent &&
          (mentionedLower.has(agent.name.toLowerCase()) ||
            mentionedLower.has(agent.agentId.toLowerCase()))
        ) {
          continue;
        }

        await ctx.db.insert("notifications", {
          projectId: args.projectId,
          targetAgentId: sub.agentId,
          type: "comment",
          sourceAgentId: args.fromAgentId,
          referenceId: args.taskId,
          referenceType: args.taskId ? "task" : undefined,
          message: `@${args.fromAgentName} commented: ${args.content.slice(0, 200)}`,
          read: false,
          delivered: false,
          threadId: effectiveThreadId,
        });
      }
    }

    return messageId;
  },
});

export const markRead = mutation({
  args: { id: v.id("messages") },
  handler: async (ctx, args) => {
    const message = await ctx.db.get(args.id);
    if (!message) {
      throw new Error(`Message not found: ${args.id}`);
    }
    await ctx.db.patch(args.id, { read: true });
  },
});

// ─── Internal Mutations (for HTTP actions) ───────────────────────────────────

export const internalSend = internalMutation({
  args: {
    projectId: v.string(),
    taskId: v.optional(v.string()),
    threadId: v.optional(v.string()),
    fromAgentId: v.string(),
    fromAgentName: v.string(),
    authorType: v.union(v.literal("agent"), v.literal("user")),
    content: v.string(),
  },
  handler: async (ctx, args) => {
    if (args.content.length > MAX_CONTENT_LENGTH) {
      throw new Error(`Content exceeds ${MAX_CONTENT_LENGTH} character limit`);
    }

    // Verify agent exists (H3: agent identity check)
    if (args.authorType === "agent") {
      const sender = await ctx.db
        .query("agents")
        .withIndex("by_agentId", (q) => q.eq("agentId", args.fromAgentId))
        .first();
      if (!sender) {
        throw new Error(`Agent not found: ${args.fromAgentId}`);
      }
    }

    const mentions = extractMentions(args.content);
    const effectiveThreadId = args.threadId ?? args.taskId;

    const messageId = await ctx.db.insert("messages", {
      projectId: args.projectId,
      taskId: args.taskId,
      threadId: args.threadId,
      fromAgentId: args.fromAgentId,
      fromAgentName: args.fromAgentName,
      authorType: args.authorType,
      content: args.content,
      mentions,
      read: false,
    });

    // Auto-subscribe sender to thread
    if (effectiveThreadId) {
      const existingSubs = await ctx.db
        .query("subscriptions")
        .withIndex("by_agentId", (q) => q.eq("agentId", args.fromAgentId))
        .collect();
      if (!existingSubs.some((s) => s.threadId === effectiveThreadId)) {
        await ctx.db.insert("subscriptions", {
          projectId: args.projectId,
          agentId: args.fromAgentId,
          threadId: effectiveThreadId,
        });
      }
    }

    // Create notifications for mentioned agents
    if (mentions.length > 0) {
      const allAgents = await ctx.db
        .query("agents")
        .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))
        .collect();

      const isAllMention = mentions.some((m) => m.toLowerCase() === "all");
      const targetAgents = isAllMention
        ? allAgents.filter((a) => a.agentId !== args.fromAgentId)
        : allAgents.filter(
            (a) =>
              a.agentId !== args.fromAgentId &&
              mentions.some(
                (m) =>
                  m.toLowerCase() === a.name.toLowerCase() ||
                  m.toLowerCase() === a.agentId.toLowerCase()
              )
          );

      for (const agent of targetAgents) {
        await ctx.db.insert("notifications", {
          projectId: args.projectId,
          targetAgentId: agent.agentId,
          type: "mention",
          sourceAgentId: args.fromAgentId,
          referenceId: args.taskId,
          referenceType: args.taskId ? "task" : undefined,
          message: `@${args.fromAgentName} mentioned you: ${args.content.slice(0, 200)}`,
          read: false,
          delivered: false,
          threadId: effectiveThreadId,
        });
      }
    }

    // Notify thread subscribers (except sender and already-mentioned agents)
    if (effectiveThreadId) {
      const subscribers = await ctx.db
        .query("subscriptions")
        .withIndex("by_threadId", (q) => q.eq("threadId", effectiveThreadId))
        .collect();

      const subAgentIds = subscribers
        .filter((s) => s.agentId !== args.fromAgentId)
        .map((s) => s.agentId);
      const agentMap = new Map<string, { name: string; agentId: string }>();
      for (const id of subAgentIds) {
        if (!agentMap.has(id)) {
          const agent = await ctx.db
            .query("agents")
            .withIndex("by_agentId", (q) => q.eq("agentId", id))
            .first();
          if (agent) agentMap.set(id, agent);
        }
      }

      const mentionedLower = new Set(mentions.map((m) => m.toLowerCase()));
      for (const sub of subscribers) {
        if (sub.agentId === args.fromAgentId) continue;
        const agent = agentMap.get(sub.agentId);
        if (
          agent &&
          (mentionedLower.has(agent.name.toLowerCase()) ||
            mentionedLower.has(agent.agentId.toLowerCase()))
        ) {
          continue;
        }

        await ctx.db.insert("notifications", {
          projectId: args.projectId,
          targetAgentId: sub.agentId,
          type: "comment",
          sourceAgentId: args.fromAgentId,
          referenceId: args.taskId,
          referenceType: args.taskId ? "task" : undefined,
          message: `@${args.fromAgentName} commented: ${args.content.slice(0, 200)}`,
          read: false,
          delivered: false,
          threadId: effectiveThreadId,
        });
      }
    }

    return messageId;
  },
});
