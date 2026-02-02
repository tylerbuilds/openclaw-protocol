import type {
  ProjectDeleteResult,
  ProjectDiscordChannelCreatePayload,
  ProjectDiscordChannelCreateResult,
  ProjectCreateOrOpenPayload,
  ProjectCreateOrOpenResult,
  ProjectTileClawMeta,
  ProjectTileCreatePayload,
  ProjectTileCreateResult,
  ProjectTileDeleteResult,
  ProjectTileUpdatePayload,
  ProjectTileUpdateResult,
  ProjectTileHeartbeatResult,
  ProjectTileHeartbeatUpdatePayload,
  ProjectTileWorkspaceFilesResult,
  ProjectTileWorkspaceFilesUpdatePayload,
  ProjectsStore,
} from "./types";
import { fetchJson } from "@/lib/http";

export const fetchProjectsStore = async (): Promise<ProjectsStore> => {
  return fetchJson<ProjectsStore>("/api/projects", { cache: "no-store" });
};

export const createOrOpenProject = async (
  payload: ProjectCreateOrOpenPayload
): Promise<ProjectCreateOrOpenResult> => {
  return fetchJson<ProjectCreateOrOpenResult>("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
};

export const saveProjectsStore = async (store: ProjectsStore): Promise<ProjectsStore> => {
  return fetchJson<ProjectsStore>("/api/projects", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(store),
  });
};

export const deleteProject = async (projectId: string): Promise<ProjectDeleteResult> => {
  return fetchJson<ProjectDeleteResult>(`/api/projects/${projectId}`, {
    method: "DELETE",
  });
};

export const createProjectDiscordChannel = async (
  projectId: string,
  payload: ProjectDiscordChannelCreatePayload
): Promise<ProjectDiscordChannelCreateResult> => {
  return fetchJson<ProjectDiscordChannelCreateResult>(`/api/projects/${projectId}/discord`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
};

export const createProjectTile = async (
  projectId: string,
  payload: ProjectTileCreatePayload
): Promise<ProjectTileCreateResult> => {
  return fetchJson<ProjectTileCreateResult>(`/api/projects/${projectId}/tiles`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
};

export const deleteProjectTile = async (
  projectId: string,
  tileId: string
): Promise<ProjectTileDeleteResult> => {
  return fetchJson<ProjectTileDeleteResult>(`/api/projects/${projectId}/tiles/${tileId}`, {
    method: "DELETE",
  });
};

export const updateProjectTile = async (
  projectId: string,
  tileId: string,
  payload: ProjectTileUpdatePayload
): Promise<ProjectTileUpdateResult> => {
  return fetchJson<ProjectTileUpdateResult>(`/api/projects/${projectId}/tiles/${tileId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
};

export const updateProjectTileParent = async (
  projectId: string,
  tileId: string,
  parentId: string | null
): Promise<ProjectTileUpdateResult> => {
  return fetchJson<ProjectTileUpdateResult>(`/api/projects/${projectId}/tiles/${tileId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ parentId }),
  });
};

export const fetchProjectTileWorkspaceFiles = async (
  projectId: string,
  tileId: string
): Promise<ProjectTileWorkspaceFilesResult> => {
  return fetchJson<ProjectTileWorkspaceFilesResult>(
    `/api/projects/${projectId}/tiles/${tileId}/workspace-files`,
    { cache: "no-store" }
  );
};

export const updateProjectTileWorkspaceFiles = async (
  projectId: string,
  tileId: string,
  payload: ProjectTileWorkspaceFilesUpdatePayload
): Promise<ProjectTileWorkspaceFilesResult> => {
  return fetchJson<ProjectTileWorkspaceFilesResult>(
    `/api/projects/${projectId}/tiles/${tileId}/workspace-files`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
};

export const fetchProjectTileHeartbeat = async (
  projectId: string,
  tileId: string
): Promise<ProjectTileHeartbeatResult> => {
  return fetchJson<ProjectTileHeartbeatResult>(
    `/api/projects/${projectId}/tiles/${tileId}/heartbeat`,
    { cache: "no-store" }
  );
};

export const uploadProjectTileAvatar = async (
  projectId: string,
  tileId: string,
  file: File
): Promise<{ avatarImageUrl: string }> => {
  const formData = new FormData();
  formData.append("image", file);
  const response = await fetch(`/api/projects/${projectId}/tiles/${tileId}/avatar`, {
    method: "POST",
    body: formData,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? "Failed to upload avatar.");
  }
  return response.json() as Promise<{ avatarImageUrl: string }>;
};

export const deleteProjectTileAvatar = async (
  projectId: string,
  tileId: string
): Promise<{ avatarImageUrl: null }> => {
  const response = await fetch(`/api/projects/${projectId}/tiles/${tileId}/avatar`, {
    method: "DELETE",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? "Failed to delete avatar.");
  }
  return response.json() as Promise<{ avatarImageUrl: null }>;
};

export const updateProjectTileHeartbeat = async (
  projectId: string,
  tileId: string,
  payload: ProjectTileHeartbeatUpdatePayload
): Promise<ProjectTileHeartbeatResult> => {
  return fetchJson<ProjectTileHeartbeatResult>(
    `/api/projects/${projectId}/tiles/${tileId}/heartbeat`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
};

// ── N8N integration ──────────────────────────────────────────────────────

export type N8nWorkflowListItem = {
  id: string;
  name: string;
  active: boolean;
  tags: Array<{ id: string; name: string }>;
  hasWebhookTrigger?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type N8nWorkflowsResult = {
  workflows: N8nWorkflowListItem[];
};

export type N8nStatusResult = {
  available: boolean;
  reason?: string;
};

export type N8nTriggerResult = {
  result: Record<string, unknown>;
};

export const fetchN8nWorkflows = async (): Promise<N8nWorkflowsResult> => {
  return fetchJson<N8nWorkflowsResult>("/api/n8n/workflows", {
    cache: "no-store",
  });
};

export const fetchN8nStatus = async (): Promise<N8nStatusResult> => {
  return fetchJson<N8nStatusResult>("/api/n8n/status", { cache: "no-store" });
};

export const triggerN8nWorkflow = async (
  workflowId: string,
  payload?: Record<string, unknown>
): Promise<N8nTriggerResult> => {
  return fetchJson<N8nTriggerResult>(
    `/api/n8n/workflows/${workflowId}/trigger`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload ?? {}),
    }
  );
};

// ── ClawBuilder ──────────────────────────────────────────────────────────

export type DiscoveredAgent = {
  slug: string;
  profileName: string;
  stateDir: string;
  gatewayPort: number;
  gatewayToken?: string | null;
  serviceName?: string | null;
  personaSource?: string | null;
  defaultModel?: string | null;
  telegramBotToken?: string | null;
  dmPolicy?: string | null;
  groupPolicy?: string | null;
  streamMode?: string | null;
  hooksEnabled?: boolean | null;
  compactionMode?: string | null;
  maxConcurrent?: number | null;
  hasSoulFile?: boolean;
  source?: "clawbuilder" | "external";
};

export type AgentPreset = {
  id: string;
  name: string;
  desc: string;
  archetype: string;
};

export type DiscoverClawBuilderAgentsResult = {
  agents: DiscoveredAgent[];
  presets?: AgentPreset[];
};

export type DeployClawBuilderAgentResult = {
  deployed: boolean;
  slug: string;
  clawMeta: ProjectTileClawMeta;
  parentTileId: string | null;
  log: Record<string, unknown>;
};

export const discoverClawBuilderAgents =
  async (): Promise<DiscoverClawBuilderAgentsResult> => {
    return fetchJson<DiscoverClawBuilderAgentsResult>("/api/clawbuilder", {
      cache: "no-store",
    });
  };

export const deployClawBuilderAgent = async (
  projectId: string,
  payload: { name: string; slug: string; parentTileId?: string | null }
): Promise<DeployClawBuilderAgentResult> => {
  return fetchJson<DeployClawBuilderAgentResult>("/api/clawbuilder", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectId, ...payload }),
  });
};

export const importClawBuilderAgent = async (
  projectId: string,
  agent: DiscoveredAgent,
  parentTileId: string | null
): Promise<ProjectTileCreateResult> => {
  return fetchJson<ProjectTileCreateResult>(
    `/api/projects/${projectId}/tiles`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: agent.profileName,
        role: "coding" as const,
        parentId: parentTileId,
        source: agent.source ?? "clawbuilder",
        stateDir: agent.stateDir,
        gatewayPort: agent.gatewayPort ?? null,
        gatewayToken: agent.gatewayToken ?? null,
        personaSlug: agent.slug,
        personaSource: agent.personaSource || null,
        model: agent.defaultModel || null,
        telegramBotToken: agent.telegramBotToken || null,
        serviceName: agent.serviceName || null,
        dmPolicy: agent.dmPolicy ?? null,
        groupPolicy: agent.groupPolicy ?? null,
        streamMode: agent.streamMode ?? null,
        hooksEnabled: agent.hooksEnabled ?? null,
        compactionMode: agent.compactionMode ?? null,
        maxConcurrent: agent.maxConcurrent ?? null,
      }),
    }
  );
};
