/**
 * Server-side Convex bridge for API routes.
 *
 * Use this in Next.js API routes or server actions to interact
 * with Convex from the server side (e.g., as a proxy for agents
 * that can't reach Convex directly).
 */

import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../convex/_generated/api";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;

function getClient(): ConvexHttpClient {
  if (!convexUrl) {
    throw new Error("NEXT_PUBLIC_CONVEX_URL not configured");
  }
  return new ConvexHttpClient(convexUrl);
}

// ─── Agents ──────────────────────────────────────────────────────────────────

export async function listAgents(projectId: string) {
  const client = getClient();
  return client.query(api.agents.list, { projectId });
}

export async function getAgent(agentId: string) {
  const client = getClient();
  return client.query(api.agents.get, { agentId });
}

export async function registerAgent(args: {
  projectId: string;
  agentId: string;
  name: string;
  role: "coding" | "research" | "marketing" | "overseer" | "pm" | "analyst" | "content";
  level: "intern" | "specialist" | "lead";
  sessionKey: string;
  isRemote: boolean;
  avatarSeed?: string;
}) {
  const client = getClient();
  return client.mutation(api.agents.register, args);
}

export async function agentHeartbeat(agentId: string, status?: "idle" | "running" | "error" | "offline") {
  const client = getClient();
  return client.mutation(api.agents.heartbeat, { agentId, status });
}

// ─── Tasks ───────────────────────────────────────────────────────────────────

export async function listTasks(projectId: string) {
  const client = getClient();
  return client.query(api.tasks.list, { projectId });
}

export async function listTasksByStatus(
  projectId: string,
  status: "backlog" | "todo" | "in_progress" | "review" | "done" | "cancelled"
) {
  const client = getClient();
  return client.query(api.tasks.listByStatus, { projectId, status });
}

export async function createTask(args: {
  projectId: string;
  title: string;
  description?: string;
  status?: "backlog" | "todo" | "in_progress" | "review" | "done" | "cancelled";
  priority: "critical" | "high" | "medium" | "low";
  assignedAgentIds?: string[];
  labels?: string[];
  storyPoints?: number;
  createdBy?: string;
}) {
  const client = getClient();
  return client.mutation(api.tasks.create, {
    ...args,
    assignedAgentIds: args.assignedAgentIds ?? [],
    labels: args.labels ?? [],
  });
}

export async function transitionTask(
  id: string,
  status: "backlog" | "todo" | "in_progress" | "review" | "done" | "cancelled"
) {
  const client = getClient();
  // The id needs to be cast to the Convex ID type at runtime
  return client.mutation(api.tasks.transition, { id: id as never, status });
}

// ─── Messages ────────────────────────────────────────────────────────────────

export async function sendMessage(args: {
  projectId: string;
  taskId?: string;
  threadId?: string;
  fromAgentId: string;
  fromAgentName: string;
  authorType?: "agent" | "user";
  content: string;
}) {
  const client = getClient();
  return client.mutation(api.messages.send, {
    ...args,
    authorType: args.authorType ?? "agent",
  });
}

export async function listMessagesByTask(taskId: string) {
  const client = getClient();
  return client.query(api.messages.listByTask, { taskId });
}

// ─── Activities ──────────────────────────────────────────────────────────────

export async function logActivity(args: {
  projectId: string;
  agentId?: string;
  agentName?: string;
  entityType: "task" | "message" | "document" | "agent" | "system";
  entityId?: string;
  action: string;
  details?: string;
}) {
  const client = getClient();
  return client.mutation(api.activities.log, args);
}

export async function listRecentActivities(projectId: string, limit?: number) {
  const client = getClient();
  return client.query(api.activities.listRecent, { projectId, limit });
}

// ─── Notifications ───────────────────────────────────────────────────────────

export async function getUnreadNotifications(
  projectId: string,
  targetAgentId: string
) {
  const client = getClient();
  return client.query(api.notifications.getUnread, {
    projectId,
    targetAgentId,
  });
}

export async function createNotification(args: {
  projectId: string;
  targetAgentId: string;
  type: "mention" | "assign" | "comment" | "status_change" | "system";
  sourceAgentId?: string;
  referenceId?: string;
  referenceType?: string;
  message: string;
  threadId?: string;
}) {
  const client = getClient();
  return client.mutation(api.notifications.create, args);
}

// ─── Documents ───────────────────────────────────────────────────────────────

export async function listDocuments(projectId: string) {
  const client = getClient();
  return client.query(api.documents.list, { projectId });
}

export async function createDocument(args: {
  projectId: string;
  title: string;
  content: string;
  type: "deliverable" | "research" | "protocol" | "note";
  attachedTaskId?: string;
  authorAgentId?: string;
}) {
  const client = getClient();
  return client.mutation(api.documents.create, args);
}
