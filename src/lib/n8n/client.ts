import fs from "node:fs";
import path from "node:path";

import { logger } from "@/lib/logger";

export type N8nConfig = {
  baseUrl: string;
  apiKey: string;
  webhookBaseUrl: string;
};

export type N8nWorkflowSummary = {
  id: string;
  name: string;
  active: boolean;
  tags: Array<{ id: string; name: string }>;
  hasWebhookTrigger?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type N8nWorkflowNode = {
  id: string;
  name: string;
  type: string;
  parameters: Record<string, unknown>;
  position: [number, number];
};

export type N8nWorkflowDetail = N8nWorkflowSummary & {
  nodes: N8nWorkflowNode[];
  connections: Record<string, unknown>;
};

const CONFIG_FILENAME = "openclaw.json";

const resolveConfigPath = (): string => {
  const envPath = process.env.OPENCLAW_CONFIG;
  if (envPath) return envPath;
  const canvasDir = process.env.AGENT_CANVAS_DIR;
  if (canvasDir) return path.join(canvasDir, CONFIG_FILENAME);
  const home = process.env.HOME ?? process.env.USERPROFILE ?? "/tmp";
  return path.join(home, ".openclaw", CONFIG_FILENAME);
};

export const getN8nConfig = (): N8nConfig | null => {
  const configPath = resolveConfigPath();
  if (!fs.existsSync(configPath)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(configPath, "utf8");
    const parsed = JSON.parse(raw) as {
      integrations?: { n8n?: Partial<N8nConfig> };
    };
    const n8n = parsed?.integrations?.n8n;
    if (!n8n?.baseUrl || !n8n?.apiKey) return null;
    return {
      baseUrl: n8n.baseUrl.replace(/\/+$/, ""),
      apiKey: n8n.apiKey,
      webhookBaseUrl: (n8n.webhookBaseUrl ?? `${n8n.baseUrl}/webhook`).replace(
        /\/+$/,
        ""
      ),
    };
  } catch (err) {
    logger.error("Failed to read N8N config.", err);
    return null;
  }
};

const n8nFetch = async <T>(
  config: N8nConfig,
  urlPath: string,
  init?: RequestInit
): Promise<T> => {
  const url = `${config.baseUrl}${urlPath}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      "X-N8N-API-KEY": config.apiKey,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `N8N API ${res.status}: ${text.slice(0, 200) || res.statusText}`
    );
  }
  return res.json() as Promise<T>;
};

export const listWorkflows = async (
  config: N8nConfig
): Promise<N8nWorkflowSummary[]> => {
  const result = await n8nFetch<{ data: N8nWorkflowDetail[] }>(
    config,
    "/api/v1/workflows"
  );
  const workflows = Array.isArray(result.data) ? result.data : [];
  return workflows.map((wf) => ({
    id: wf.id,
    name: wf.name,
    active: wf.active,
    tags: wf.tags,
    hasWebhookTrigger: (wf.nodes ?? []).some(
      (n) => n.type === "n8n-nodes-base.webhook"
    ),
    createdAt: wf.createdAt,
    updatedAt: wf.updatedAt,
  }));
};

export const getWorkflow = async (
  config: N8nConfig,
  id: string
): Promise<N8nWorkflowDetail> => {
  return n8nFetch<N8nWorkflowDetail>(config, `/api/v1/workflows/${id}`);
};

export const triggerWorkflow = async (
  config: N8nConfig,
  id: string,
  payload?: Record<string, unknown>
): Promise<Record<string, unknown>> => {
  const workflow = await getWorkflow(config, id);
  const webhookNode = workflow.nodes.find(
    (node) => node.type === "n8n-nodes-base.webhook"
  );
  if (!webhookNode) {
    throw new Error(
      `Workflow "${workflow.name}" has no webhook trigger node. Cannot trigger via API.`
    );
  }
  const webhookPath =
    (webhookNode.parameters.path as string | undefined) ?? id;
  const url = `${config.webhookBaseUrl}/${webhookPath}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload ?? {}),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Webhook trigger ${res.status}: ${text.slice(0, 200) || res.statusText}`
    );
  }
  const text = await res.text();
  if (!text) return { success: true };
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { success: true, raw: text };
  }
};

export const checkHealth = async (config: N8nConfig): Promise<boolean> => {
  try {
    const res = await fetch(`${config.baseUrl}/healthz`, {
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
};
