import { NextResponse } from "next/server";

import { logger } from "@/lib/logger";
import { resolveAgentWorkspaceDir } from "@/lib/projects/agentWorkspace";
import {
  provisionWorkspaceFiles,
  readWorkspaceFiles,
  writeWorkspaceFiles,
  syncWorkspaceFilesToStateDir,
} from "@/lib/projects/workspaceFiles.server";
import { resolveProjectTileFromParams } from "@/lib/projects/resolve.server";
import type { ProjectTileWorkspaceFilesUpdatePayload } from "@/lib/projects/types";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; tileId: string }> }
) {
  try {
    const resolved = await resolveProjectTileFromParams(context.params);
    if (!resolved.ok) {
      return resolved.response;
    }
    const { projectId: resolvedProjectId, tile } = resolved;
    const workspaceDir = resolveAgentWorkspaceDir(resolvedProjectId, tile.agentId);
    provisionWorkspaceFiles(workspaceDir);
    const files = readWorkspaceFiles(workspaceDir);
    return NextResponse.json({ files });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load workspace files.";
    logger.error(message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ projectId: string; tileId: string }> }
) {
  try {
    const resolved = await resolveProjectTileFromParams(context.params);
    if (!resolved.ok) {
      return resolved.response;
    }
    const { projectId: resolvedProjectId, tile } = resolved;
    const workspaceDir = resolveAgentWorkspaceDir(resolvedProjectId, tile.agentId);
    provisionWorkspaceFiles(workspaceDir);

    const body = (await request.json()) as ProjectTileWorkspaceFilesUpdatePayload;
    if (!body || !Array.isArray(body.files)) {
      return NextResponse.json({ error: "Files payload is invalid." }, { status: 400 });
    }

    const result = writeWorkspaceFiles(workspaceDir, body.files);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    // Sync workspace files back to clawbuilder state directory
    if (tile.clawMeta?.stateDir) {
      const sync = syncWorkspaceFilesToStateDir(tile.clawMeta.stateDir, body.files);
      if (sync.warnings.length > 0) {
        logger.warn(`Workspace sync: ${sync.warnings.join(" ")}`);
      }
    }

    return NextResponse.json({ files: result.files });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save workspace files.";
    logger.error(message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
