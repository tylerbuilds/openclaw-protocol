import { NextResponse } from "next/server";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { logger } from "@/lib/logger";
import type { ProjectTileClawMeta } from "@/lib/projects/types";
import { resolveStateDir } from "@/lib/clawdbot/paths";
import { resolveGatewayConfig } from "@/lib/clawdbot/gateway";

export const runtime = "nodejs";

const CLAWDBOT_DIR_PREFIX = ".clawdbot-";
const CONFIG_FILENAMES = ["moltbot.json", "openclaw.json", "clawdbot.json"] as const;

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

type AgentConfig = {
  // personabuilder format
  profile?: { name?: string };
  persona?: { source?: string };
  // clawbuilder format
  meta?: { profile?: string; createdBy?: string };
  agents?: { defaults?: { model?: string; compaction?: { mode?: string }; maxConcurrent?: number } };
  channels?: { telegram?: { botToken?: string; dmPolicy?: string; groupPolicy?: string; streamMode?: string } };
  hooks?: { internal?: { enabled?: boolean } };
  // shared
  gateway?: { port?: number; auth?: { token?: string } };
  service?: { name?: string };
  models?: Record<string, unknown>;
};

const resolveProfileName = (config: AgentConfig, slug: string): string => {
  // personabuilder stores profile.name
  if (config.profile?.name) return config.profile.name;
  // clawbuilder stores meta.profile as a slug string
  if (config.meta?.profile && typeof config.meta.profile === "string") return config.meta.profile;
  return slug;
};

const resolveDefaultModel = (config: AgentConfig): string | null => {
  const model = config.agents?.defaults?.model;
  if (typeof model === "string" && model.trim()) return model.trim();
  return null;
};

const readAgentConfig = (dir: string): AgentConfig | null => {
  for (const filename of CONFIG_FILENAMES) {
    const configPath = path.join(dir, filename);
    if (fs.existsSync(configPath)) {
      try {
        const raw = fs.readFileSync(configPath, "utf8");
        return JSON.parse(raw) as AgentConfig;
      } catch (err) {
        logger.warn(`Malformed config at ${configPath}: ${err instanceof Error ? err.message : "parse error"}`);
        continue;
      }
    }
  }
  return null;
};

const discoverAgents = (): DiscoveredAgent[] => {
  const home = os.homedir();
  const agents: DiscoveredAgent[] = [];

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(home, { withFileTypes: true });
  } catch {
    return agents;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (!entry.name.startsWith(CLAWDBOT_DIR_PREFIX)) continue;

    const slug = entry.name.slice(CLAWDBOT_DIR_PREFIX.length);
    if (!slug) continue;

    const dir = path.join(home, entry.name);
    const config = readAgentConfig(dir);
    if (!config) continue;

    const gatewayPort = config.gateway?.port ?? 0;
    const workspaceSub = path.join(dir, "workspace");
    const hasSoulFile =
      fs.existsSync(path.join(dir, "SOUL.md")) ||
      (fs.existsSync(workspaceSub) && fs.existsSync(path.join(workspaceSub, "SOUL.md")));

    agents.push({
      slug,
      profileName: resolveProfileName(config, slug),
      stateDir: dir,
      gatewayPort,
      gatewayToken: config.gateway?.auth?.token ?? null,
      serviceName: config.service?.name ?? null,
      personaSource: config.persona?.source ?? null,
      defaultModel: resolveDefaultModel(config),
      telegramBotToken: config.channels?.telegram?.botToken ?? null,
      dmPolicy: config.channels?.telegram?.dmPolicy ?? null,
      groupPolicy: config.channels?.telegram?.groupPolicy ?? null,
      streamMode: config.channels?.telegram?.streamMode ?? null,
      hooksEnabled: config.hooks?.internal?.enabled ?? null,
      compactionMode: config.agents?.defaults?.compaction?.mode ?? null,
      maxConcurrent: config.agents?.defaults?.maxConcurrent ?? null,
      hasSoulFile,
    });
  }

  return agents;
};

const discoverMainGatewayAgents = (): DiscoveredAgent[] => {
  const results: DiscoveredAgent[] = [];
  try {
    const stateDir = resolveStateDir();
    const configPath = [
      path.join(stateDir, "openclaw.json"),
      path.join(stateDir, "clawdbot.json"),
      path.join(stateDir, "moltbot.json"),
    ].find((p) => fs.existsSync(p));
    if (!configPath) return results;

    const raw = fs.readFileSync(configPath, "utf8");
    const config = JSON.parse(raw) as AgentConfig;
    const gwConfig = resolveGatewayConfig(config as Record<string, unknown>);
    const portMatch = gwConfig.gatewayUrl.match(/:(\d+)$/);
    const port = portMatch ? parseInt(portMatch[1], 10) : 0;
    if (!port) return results;

    const token = gwConfig.token || null;

    // Zeus — the main gateway / system agent
    results.push({
      slug: "zeus-main",
      profileName: "Zeus",
      stateDir,
      gatewayPort: port,
      gatewayToken: token,
      serviceName: config.service?.name ?? null,
      source: "external",
    });

    // Molty — the default "main" agent on the same gateway
    const mainAgentDir = path.join(stateDir, "agents", "main");
    if (fs.existsSync(mainAgentDir)) {
      results.push({
        slug: "molty-main",
        profileName: "Molty",
        stateDir,
        gatewayPort: port,
        gatewayToken: token,
        serviceName: config.service?.name ?? null,
        source: "external",
      });
    }
  } catch {
    // ignore
  }
  return results;
};

export async function GET() {
  try {
    const [agents, presets] = await Promise.all([
      discoverAgents(),
      fetchPresets(),
    ]);
    const mainAgents = discoverMainGatewayAgents();
    agents.unshift(...mainAgents);
    return NextResponse.json({ agents, presets });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to discover ClawBuilder agents.";
    logger.error(message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

type DeployPayload = {
  projectId: string;
  name: string;
  slug: string;
  parentTileId?: string | null;
};

const PERSONABUILDER_URL =
  process.env.CLAWBUILDER_URL ?? "http://127.0.0.1:3779";

export type AgentPreset = {
  id: string;
  name: string;
  desc: string;
  archetype: string;
};

const fetchPresets = async (): Promise<AgentPreset[]> => {
  try {
    const res = await fetch(`${PERSONABUILDER_URL}/api/presets`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { ok?: boolean; presets?: AgentPreset[] };
    return Array.isArray(data.presets) ? data.presets : [];
  } catch {
    return [];
  }
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as DeployPayload;
    const { projectId, name, slug, parentTileId } = body;

    if (!projectId || !name || !slug) {
      return NextResponse.json(
        { error: "projectId, name, and slug are required." },
        { status: 400 }
      );
    }

    const deployRes = await fetch(`${PERSONABUILDER_URL}/api/deploy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, slug }),
    });

    const deployData = (await deployRes.json()) as Record<string, unknown>;

    if (!deployRes.ok) {
      const errMsg =
        typeof deployData?.error === "string"
          ? deployData.error
          : `ClawBuilder deploy failed with status ${deployRes.status}.`;
      return NextResponse.json({ error: errMsg }, { status: deployRes.status });
    }

    const gatewayPort =
      typeof deployData?.gatewayPort === "number" ? deployData.gatewayPort : 0;
    const stateDir =
      typeof deployData?.stateDir === "string"
        ? deployData.stateDir
        : path.join(os.homedir(), `${CLAWDBOT_DIR_PREFIX}${slug}`);

    const gatewayToken =
      typeof deployData?.gatewayToken === "string" ? deployData.gatewayToken : null;

    const clawMeta: ProjectTileClawMeta = {
      profileSlug: slug,
      stateDir,
      gatewayPort,
      gatewayToken,
      serviceName:
        typeof deployData?.serviceName === "string"
          ? deployData.serviceName
          : null,
      dmPolicy: typeof deployData?.dmPolicy === "string" ? deployData.dmPolicy : null,
      groupPolicy: typeof deployData?.groupPolicy === "string" ? deployData.groupPolicy : null,
      streamMode: typeof deployData?.streamMode === "string" ? deployData.streamMode : null,
      hooksEnabled: typeof deployData?.hooksEnabled === "boolean" ? deployData.hooksEnabled : null,
      compactionMode: typeof deployData?.compactionMode === "string" ? deployData.compactionMode : null,
      maxConcurrent: typeof deployData?.maxConcurrent === "number" ? deployData.maxConcurrent : null,
    };

    return NextResponse.json({
      deployed: true,
      slug,
      clawMeta,
      parentTileId: parentTileId ?? null,
      log: deployData,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to deploy ClawBuilder agent.";
    logger.error(message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
