import { NextResponse } from "next/server";

import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { logger } from "@/lib/logger";
import type {
  ProjectTile,
  ProjectTileClawMeta,
  ProjectTileCreatePayload,
  ProjectTileCreateResult,
  ProjectTileRole,
  ProjectTileSource,
} from "@/lib/projects/types";
import { resolveAgentWorkspaceDir } from "@/lib/projects/agentWorkspace";
import { resolveStateDir } from "@/lib/clawdbot/paths";
import { resolveProjectFromParams } from "@/lib/projects/resolve.server";
import {
  updateClawdbotConfig,
  upsertAgentEntry,
} from "@/lib/clawdbot/config";
import { generateAgentId } from "@/lib/ids/agentId";
import { provisionWorkspaceFiles, writeWorkspaceFiles } from "@/lib/projects/workspaceFiles.server";
import { addTileToProject, updateTileInProject, saveStore } from "../../store";
import { buildSessionKey } from "@/lib/projects/sessionKey";

export const runtime = "nodejs";

const ROLE_VALUES: ProjectTileRole[] = ["coding", "research", "marketing", "overseer"];
const SOURCE_VALUES: ProjectTileSource[] = ["studio", "clawbuilder", "external"];

const copyAuthProfiles = (agentId: string): string[] => {
  const warnings: string[] = [];
  const stateDir = resolveStateDir();
  const sourceAgentId = process.env.CLAWDBOT_DEFAULT_AGENT_ID ?? "main";
  const source = path.join(stateDir, "agents", sourceAgentId, "agent", "auth-profiles.json");
  const destination = path.join(stateDir, "agents", agentId, "agent", "auth-profiles.json");

  if (fs.existsSync(destination)) {
    return warnings;
  }
  if (!fs.existsSync(source)) {
    warnings.push(`No auth profiles found at ${source}; agent may need login.`);
    return warnings;
  }
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
  return warnings;
};

export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  try {
    const body = (await request.json()) as ProjectTileCreatePayload;
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const role = body?.role;
    if (!name) {
      return NextResponse.json({ error: "Tile name is required." }, { status: 400 });
    }
    if (!role || !ROLE_VALUES.includes(role)) {
      return NextResponse.json({ error: "Tile role is invalid." }, { status: 400 });
    }

    const parentId =
      typeof body?.parentId === "string" ? body.parentId.trim() || null : null;
    const source =
      typeof body?.source === "string" && SOURCE_VALUES.includes(body.source as ProjectTileSource)
        ? (body.source as ProjectTileSource)
        : null;
    const rawStateDir =
      typeof body?.stateDir === "string" ? body.stateDir.trim() || null : null;
    const stateDir = rawStateDir ? path.resolve(rawStateDir) : null;
    const clawdBotPrefix = path.resolve(os.homedir(), ".clawdbot-");
    if (stateDir && source !== "external" && !stateDir.startsWith(clawdBotPrefix)) {
      return NextResponse.json(
        { error: "stateDir must be within ~/.clawdbot-*" },
        { status: 400 }
      );
    }

    const resolved = await resolveProjectFromParams(context.params);
    if (!resolved.ok) {
      return resolved.response;
    }
    const { store, projectId: resolvedProjectId, project } = resolved;

    if (parentId && !project.tiles.some((entry) => entry.id === parentId)) {
      return NextResponse.json(
        { error: `Parent tile not found: ${parentId}` },
        { status: 400 }
      );
    }

    const tileId = randomUUID();
    const projectSlug = path.basename(project.repoPath);
    let agentId = "";
    try {
      agentId = generateAgentId({ projectSlug, tileName: name });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Invalid agent name.";
      return NextResponse.json({ error: message }, { status: 400 });
    }
    if (project.tiles.some((entry) => entry.agentId === agentId)) {
      return NextResponse.json(
        { error: `Agent id already exists: ${agentId}` },
        { status: 409 }
      );
    }
    const sessionKey = buildSessionKey(agentId);
    const offset = project.tiles.length * 36;
    const workspaceDir = resolveAgentWorkspaceDir(resolvedProjectId, agentId);

    // Build clawMeta for clawbuilder-sourced and external agents
    let clawMeta: ProjectTileClawMeta | null = null;
    if (source === "clawbuilder" && stateDir) {
      const slug = path.basename(stateDir).replace(/^\.clawdbot-/, "");
      clawMeta = {
        profileSlug: typeof body?.personaSlug === "string" ? body.personaSlug : slug,
        stateDir,
        gatewayPort: typeof body?.gatewayPort === "number" ? body.gatewayPort : 0,
        gatewayToken: typeof body?.gatewayToken === "string" ? body.gatewayToken : null,
        serviceName: typeof body?.serviceName === "string" ? body.serviceName : null,
        dmPolicy: typeof body?.dmPolicy === "string" ? body.dmPolicy : null,
        groupPolicy: typeof body?.groupPolicy === "string" ? body.groupPolicy : null,
        streamMode: typeof body?.streamMode === "string" ? body.streamMode : null,
        hooksEnabled: typeof body?.hooksEnabled === "boolean" ? body.hooksEnabled : null,
        compactionMode: typeof body?.compactionMode === "string" ? body.compactionMode : null,
        maxConcurrent: typeof body?.maxConcurrent === "number" ? body.maxConcurrent : null,
      };
    } else if (source === "external" && typeof body?.gatewayPort === "number" && body.gatewayPort > 0) {
      clawMeta = {
        profileSlug: name.toLowerCase().replace(/\s+/g, "-"),
        stateDir: stateDir ?? "",
        gatewayPort: body.gatewayPort,
        gatewayToken: typeof body?.gatewayToken === "string" ? body.gatewayToken : null,
        serviceName: typeof body?.serviceName === "string" ? body.serviceName : null,
      };
    }

    // Use model from clawbuilder config if available, otherwise default
    const model = (typeof body?.model === "string" && body.model.trim())
      ? body.model.trim()
      : "openai-codex/gpt-5.2-codex";

    const tile: ProjectTile = {
      id: tileId,
      name,
      agentId,
      role,
      sessionKey,
      model,
      thinkingLevel: null,
      avatarSeed: agentId,
      position: { x: 80 + offset, y: 200 + offset },
      size: { width: 420, height: 520 },
      parentId,
      source,
      clawMeta,
      telegramBotToken: typeof body?.telegramBotToken === "string" ? body.telegramBotToken : null,
      personaSlug: typeof body?.personaSlug === "string" ? body.personaSlug : null,
    };

    let currentStore = addTileToProject(store, resolvedProjectId, tile);

    const { warnings: workspaceWarnings } = provisionWorkspaceFiles(workspaceDir);
    const warnings = [...workspaceWarnings, ...copyAuthProfiles(agentId)];

    // Copy persona files from stateDir if provided
    // Check both flat layout (personabuilder) and workspace/ subdirectory (clawbuilder)
    if (stateDir && fs.existsSync(stateDir) && fs.statSync(stateDir).isDirectory()) {
      const personaFiles: Array<{ name: string; content: string }> = [];
      const workspaceSubdir = path.join(stateDir, "workspace");
      const hasWorkspaceSubdir = fs.existsSync(workspaceSubdir) && fs.statSync(workspaceSubdir).isDirectory();
      try {
        const filesToCopy = ["SOUL.md", "IDENTITY.md", "MEMORY.md", "AGENTS.md", "USER.md"];
        for (const fileName of filesToCopy) {
          // Try flat layout first, then workspace/ subdirectory
          const flatPath = path.join(stateDir, fileName);
          const nestedPath = hasWorkspaceSubdir ? path.join(workspaceSubdir, fileName) : null;
          const filePath = fs.existsSync(flatPath) ? flatPath : (nestedPath && fs.existsSync(nestedPath) ? nestedPath : null);
          if (filePath) {
            personaFiles.push({ name: fileName, content: fs.readFileSync(filePath, "utf8") });
          }
        }
      } catch (err) {
        warnings.push(`Failed to read persona files: ${err instanceof Error ? err.message : "unknown"}`);
      }
      if (personaFiles.length > 0) {
        const writeResult = writeWorkspaceFiles(workspaceDir, personaFiles);
        if (!writeResult.ok) {
          warnings.push(`Failed to copy persona files: ${writeResult.error}`);
        }
      }
      try {
        const avatarSrc = path.join(stateDir, "avatar.png");
        if (fs.existsSync(avatarSrc)) {
          const avatarDest = path.join(workspaceDir, "avatar.png");
          fs.copyFileSync(avatarSrc, avatarDest);
          tile.avatarImageUrl = `/api/projects/${resolvedProjectId}/tiles/${tileId}/avatar`;
          currentStore = updateTileInProject(currentStore, resolvedProjectId, tileId, {
            avatarImageUrl: tile.avatarImageUrl,
          });
        }
      } catch (err) {
        warnings.push(`Failed to copy avatar: ${err instanceof Error ? err.message : "unknown"}`);
      }
    }

    saveStore(currentStore);

    const { warnings: configWarnings } = updateClawdbotConfig((config) =>
      upsertAgentEntry(config, {
        agentId,
        agentName: name,
        workspaceDir,
      })
    );
    warnings.push(...configWarnings);
    if (warnings.length > 0) {
      logger.warn(`Tile created with warnings: ${warnings.join(" ")}`);
    }

    const result: ProjectTileCreateResult = {
      store: currentStore,
      tile,
      warnings,
    };
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create tile.";
    logger.error(message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
