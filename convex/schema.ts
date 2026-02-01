import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  agents: defineTable({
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
    status: v.union(
      v.literal("idle"),
      v.literal("running"),
      v.literal("error"),
      v.literal("offline")
    ),
    sessionKey: v.string(),
    isRemote: v.boolean(),
    lastSeen: v.number(),
    avatarSeed: v.optional(v.string()),
    meta: v.optional(v.record(v.string(), v.string())),
  })
    .index("by_projectId", ["projectId"])
    .index("by_agentId", ["agentId"])
    .index("by_sessionKey", ["sessionKey"]),

  tasks: defineTable({
    projectId: v.string(),
    title: v.string(),
    description: v.optional(v.string()),
    status: v.union(
      v.literal("backlog"),
      v.literal("todo"),
      v.literal("in_progress"),
      v.literal("review"),
      v.literal("done"),
      v.literal("cancelled")
    ),
    priority: v.union(
      v.literal("critical"),
      v.literal("high"),
      v.literal("medium"),
      v.literal("low")
    ),
    assignedAgentIds: v.array(v.string()),
    labels: v.array(v.string()),
    storyPoints: v.optional(v.number()),
    createdBy: v.optional(v.string()),
    startedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    reviewedBy: v.optional(v.string()),
    reviewNote: v.optional(v.string()),
  })
    .index("by_projectId", ["projectId"])
    .index("by_status", ["projectId", "status"]),

  messages: defineTable({
    projectId: v.string(),
    taskId: v.optional(v.string()),
    threadId: v.optional(v.string()),
    fromAgentId: v.string(),
    fromAgentName: v.string(),
    authorType: v.union(v.literal("agent"), v.literal("user")),
    content: v.string(),
    mentions: v.array(v.string()),
    read: v.boolean(),
  })
    .index("by_projectId", ["projectId"])
    .index("by_taskId", ["taskId"])
    .index("by_threadId", ["threadId"]),

  activities: defineTable({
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
    timestamp: v.number(),
  })
    .index("by_projectId", ["projectId"])
    .index("by_timestamp", ["projectId", "timestamp"]),

  documents: defineTable({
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
    version: v.number(),
  })
    .index("by_projectId", ["projectId"])
    .index("by_attachedTaskId", ["attachedTaskId"]),

  notifications: defineTable({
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
    read: v.boolean(),
    delivered: v.boolean(),
    threadId: v.optional(v.string()),
  })
    .index("by_projectId", ["projectId"])
    .index("by_targetAgentId", ["projectId", "targetAgentId"])
    .index("by_delivered", ["projectId", "delivered"]),

  subscriptions: defineTable({
    projectId: v.string(),
    agentId: v.string(),
    threadId: v.string(),
  })
    .index("by_agentId", ["agentId"])
    .index("by_threadId", ["threadId"])
    .index("by_agentId_threadId", ["agentId", "threadId"]),
});
